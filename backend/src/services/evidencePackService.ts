import path from 'path';
import fs from 'fs';
import PDFDocument from 'pdfkit';
import { Response } from 'express';
import * as OrderModel from '../models/orderModel';
import * as DisputeModel from '../models/disputeModel';
import * as MessageModel from '../models/messageModel';
import pool from '../config/database';
import { RowDataPacket } from 'mysql2/promise';

/**
 * 交易证据包导出（PDF）：
 * 订单信息 + 双方用户名 + 全量时间线 + 聊天摘要 + 交易凭证图 + 纠纷裁决书。
 * 用途：线下向学校保卫处 / 警方提交。平台不代管交易款，不承诺追回资金。
 */

const FONT_PATH = path.join(__dirname, '../../assets/fonts/NotoSansCJKsc-Regular.otf');
const UPLOADS_DIR = path.join(__dirname, '../../uploads');

const fmt = (value: unknown): string => {
  if (!value) return '—';
  const d = new Date(value as string);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const STATUS_LABEL: Record<string, string> = {
  pending: '待卖家确认',
  confirmed: '已确认（待交易）',
  paid: '已付款',
  shipped: '已发货',
  completed: '已完成',
  cancelled: '已取消',
};

/** 将 /uploads/ 相对路径安全映射到本地文件（防目录穿越） */
const resolveUpload = (url: string): string | null => {
  if (!/^\/uploads\/[A-Za-z0-9_./-]+$/.test(url)) return null;
  const rel = url.replace(/^\/uploads\//, '');
  const abs = path.resolve(UPLOADS_DIR, rel);
  if (!abs.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) return null;
  return fs.existsSync(abs) ? abs : null;
};

export const exportEvidencePack = async (order: OrderModel.Order, res: Response): Promise<void> => {
  const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="campus-trade-order-${order.id}-evidence.pdf"`
  );
  doc.pipe(res);
  doc.registerFont('cjk', FONT_PATH);
  doc.font('cjk');

  const section = (title: string) => {
    doc.moveDown(0.8);
    doc.fontSize(13).fillColor('#1f2d3d').text(title);
    doc.moveDown(0.2);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#d8e5f4').lineWidth(0.8).stroke();
    doc.moveDown(0.4);
    doc.fontSize(10).fillColor('#333333');
  };
  const kv = (k: string, v: string) => {
    doc.fontSize(10).fillColor('#5b6b7f').text(`${k}：`, { continued: true });
    doc.fillColor('#1f2d3d').text(v || '—');
  };
  const para = (text: string) => {
    doc.fontSize(10).fillColor('#333333').text(text, { lineGap: 2 });
    doc.moveDown(0.3);
  };

  // ===== 封面头 =====
  doc.fontSize(20).fillColor('#1f2d3d').text('校园交易 · 交易证据包');
  doc.moveDown(0.3);
  doc.fontSize(10).fillColor('#5b6b7f').text(`订单编号 #${order.id} · 导出时间 ${fmt(new Date())}`);
  doc.moveDown(0.5);
  doc.fontSize(9).fillColor('#8a6a2f').text(
    '声明：本平台仅提供校园闲置信息撮合服务，不代管交易款、不承诺追回资金。本证据包由平台按留存记录生成，供双方线下协商、向学校保卫处或公安机关提交时参考。',
    { lineGap: 2 }
  );

  // ===== 订单信息 =====
  section('一、订单信息');
  kv('商品', String((order as any).product_title || `商品 #${order.product_id}`));
  kv('成交价格', `¥${Number(order.price).toFixed(2)}（线下支付，平台不经手资金）`);
  kv('交易方式', order.delivery_mode === 'meetup' ? '同校面交' : '邮寄');
  if (order.delivery_mode === 'meetup') {
    kv('面交地点', String(order.meetup_place || '—'));
    if (order.meetup_time) kv('约定时间', String(order.meetup_time));
  }
  kv('买家', String((order as any).buyer_name || `用户 #${order.buyer_id}`));
  kv('卖家', String((order as any).seller_name || `用户 #${order.seller_id}`));
  kv('订单状态', STATUS_LABEL[order.status] || order.status);
  if (order.remark) kv('订单备注', String(order.remark));

  // ===== 时间线 =====
  section('二、交易时间线');
  const timeline: Array<[string, unknown]> = [
    ['买家发起交易请求', order.created_at],
    ['卖家确认订单', order.confirmed_at],
    ['买家确认线下交易风险告知', (order as any).risk_ack_at],
    ['卖家发货', order.shipped_at],
    ['买家确认收货 / 面交完成', (order as any).buyer_received_at],
    ['卖家确认交付', (order as any).seller_delivered_at],
    ['订单完成（双方确认）', order.completed_at],
    ['订单取消', order.cancelled_at],
  ];
  for (const [label, at] of timeline) {
    if (at) kv(label, fmt(at));
  }

  // ===== 聊天摘要 =====
  section('三、双方沟通摘要（最近 50 条）');
  // orders 表不落会话ID，按 商品+买家+卖家 唯一定位会话
  const [convRows] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM conversations WHERE product_id = ? AND buyer_id = ? AND seller_id = ? LIMIT 1',
    [order.product_id, order.buyer_id, order.seller_id]
  );
  const conversationId = convRows[0] ? Number(convRows[0].id) : 0;
  if (conversationId) {
    const messages = await MessageModel.getConversationMessages(conversationId, 50, 0);
    if (messages.length) {
      for (const m of messages) {
        const content = String((m as any).content || '').slice(0, 200);
        doc.fontSize(9).fillColor('#5b6b7f').text(
          `[${fmt(m.created_at)}] ${(m as any).sender_name || '用户'}：`,
          { continued: true }
        );
        doc.fillColor('#333333').text(content, { lineGap: 1 });
      }
    } else {
      para('无聊天记录。');
    }
  } else {
    para('未关联会话。');
  }

  // ===== 交易凭证 =====
  section('四、交易凭证（双方上传，只增不删）');
  const evidence = await OrderModel.listOrderEvidence(order.id);
  if (!evidence.length) {
    para('双方未上传交易凭证。');
  }
  for (const e of evidence) {
    doc.fontSize(9).fillColor('#5b6b7f').text(
      `凭证 #${e.id} · ${e.uploader_name || `用户 #${e.uploader_id}`} 上传于 ${fmt(e.created_at)}${e.note ? ` · 备注：${e.note}` : ''}`
    );
    const file = resolveUpload(e.image_url);
    if (file) {
      try {
        if (doc.y > 560) doc.addPage();
        doc.moveDown(0.2);
        doc.image(file, { fit: [420, 300] });
        doc.moveDown(0.4);
      } catch {
        para(`（图片格式无法嵌入，请在平台查看原图：${e.image_url}）`);
      }
    } else {
      para(`（原图文件缺失，平台记录路径：${e.image_url}）`);
    }
  }

  // ===== 纠纷与裁决 =====
  const dispute = await DisputeModel.getOrderDispute(order.id);
  section('五、平台介入与裁决');
  if (!dispute) {
    para('该订单未发起平台介入。');
  } else {
    kv('纠纷编号', `#${dispute.id}`);
    kv('发起方', String((dispute as any).initiator_name || `用户 #${dispute.initiator_id}`));
    kv('问题类型', DisputeModel.DISPUTE_REASON_LABELS[dispute.reason as DisputeModel.DisputeReason] || dispute.reason);
    kv('发起时间', fmt(dispute.created_at));
    kv('当前状态', DisputeModel.DISPUTE_STATUS_LABELS[dispute.status as DisputeModel.DisputeStatus] || dispute.status);
    para(`纠纷说明：${dispute.description || '—'}`);
    if (dispute.resolution) {
      doc.moveDown(0.3);
      doc.fontSize(11).fillColor('#1f2d3d').text('裁决书');
      doc.fontSize(10).fillColor('#333333');
      kv('裁决结果', DisputeModel.DISPUTE_RESOLUTION_LABELS[dispute.resolution as DisputeModel.DisputeResolution] || String(dispute.resolution));
      kv('裁决说明', String(dispute.resolution_note || '—'));
      kv('处理管理员', String((dispute as any).handled_by_name || '—'));
      if (dispute.appeal_deadline) kv('申诉期截止', fmt(dispute.appeal_deadline));
      if (dispute.closed_at) kv('结案时间', fmt(dispute.closed_at));
      if (dispute.liable_user_id) {
        const liableName = Number(dispute.liable_user_id) === Number(order.buyer_id)
          ? (order as any).buyer_name : (order as any).seller_name;
        kv('履行义务方', String(liableName || `用户 #${dispute.liable_user_id}`));
        kv('履行状态', DisputeModel.FULFILLMENT_STATUS_LABELS[dispute.fulfillment_status] || dispute.fulfillment_status);
        if (dispute.fulfillment_deadline) kv('履行期限', fmt(dispute.fulfillment_deadline));
        if (dispute.fulfillment_confirmed_at) kv('履行确认时间', fmt(dispute.fulfillment_confirmed_at));
      }
      doc.moveDown(0.2);
      doc.fontSize(9).fillColor('#8a6a2f').text(
        '裁决为平台依据双方凭证作出的居中处理意见；退款 / 退货 / 补偿由义务方线下履行，平台不代管交易款、不承诺追回资金。',
        { lineGap: 2 }
      );
      doc.fontSize(10).fillColor('#333333');
    }
    const messages = (dispute as any).messages || [];
    if (messages.length) {
      doc.moveDown(0.4);
      doc.fontSize(11).fillColor('#1f2d3d').text('纠纷沟通记录');
      for (const m of messages) {
        doc.fontSize(9).fillColor('#5b6b7f').text(
          `[${fmt(m.created_at)}] ${m.sender_role === 'admin' ? `管理员 ${m.sender_name || ''}` : m.sender_name || '用户'}：`,
          { continued: true }
        );
        doc.fillColor('#333333').text(String(m.content || '').slice(0, 300), { lineGap: 1 });
      }
    }
    const attachments: string[] = Array.isArray(dispute.attachments) ? dispute.attachments : [];
    if (attachments.length) {
      doc.moveDown(0.4);
      doc.fontSize(11).fillColor('#1f2d3d').text('纠纷举证图片');
      for (const url of attachments) {
        const file = resolveUpload(url);
        if (file) {
          try {
            if (doc.y > 560) doc.addPage();
            doc.moveDown(0.2);
            doc.image(file, { fit: [420, 300] });
            doc.moveDown(0.4);
          } catch {
            para(`（图片格式无法嵌入：${url}）`);
          }
        } else {
          para(`（原图文件缺失：${url}）`);
        }
      }
    }
  }

  // ===== 页脚页码 =====
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.fontSize(8).fillColor('#9aa7b8').text(
      `校园交易 · 订单 #${order.id} 证据包 · 第 ${i + 1} / ${range.count} 页`,
      50, 812, { width: 495, align: 'center' }
    );
  }
  doc.end();
};