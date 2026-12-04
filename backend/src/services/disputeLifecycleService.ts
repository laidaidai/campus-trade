import { closeExpiredAppeals, DISPUTE_RESOLUTION_LABELS, DisputeResolution } from '../models/disputeModel';
import { sendDirectSystemMessage } from './systemNotificationService';
import { sweepTrustLifecycle } from './trustService';
import pool from '../config/database';
import { RowDataPacket } from 'mysql2/promise';
import { findHandoverStale, markHandoverAlerted } from '../models/orderModel';
import { getSecuritySettings } from '../utils/antiAbuse';

/**
 * 纠纷生命周期巡检：
 * 裁决（resolved/rejected）后进入申诉期，期满自动置 closed 终态并按裁决恢复商品状态，
 * 保证纠纷不会因一方不配合而死锁。每小时执行一次，启动 10 秒后首扫。
 */

let timer: NodeJS.Timeout | null = null;

const sweep = async (): Promise<void> => {
  try {
    const closedList = await closeExpiredAppeals();
    for (const dispute of closedList) {
      const resolutionLabel = dispute.resolution
        ? DISPUTE_RESOLUTION_LABELS[dispute.resolution as DisputeResolution] || ''
        : '';
      const recipients = Array.from(new Set([dispute.buyer_id, dispute.seller_id].filter(Boolean)));
      await Promise.all(
        recipients.map((uid) =>
          sendDirectSystemMessage({
            userId: uid,
            category: 'order_dispute',
            severity: 'info',
            title: `订单 #${dispute.order_id} 纠纷已结案`,
            content: `申诉期已届满，纠纷自动结案。${resolutionLabel ? `处理结果：${resolutionLabel}。` : ''}商品与订单的相关限制已解除；如对方未按裁决履行线下义务，可保留转账/面交凭证并通过站内消息联系管理员。`,
            actionUrl: '/profile?menu=orders',
            actionLabel: '查看订单',
            relatedType: 'order_dispute',
            relatedId: dispute.order_id,
          }).catch((error) => console.error('[dispute] 结案通知发送失败:', error))
        )
      );
    }
    if (closedList.length > 0) {
      console.log(`[dispute] 申诉期届满自动结案 ${closedList.length} 条`);
    }
  } catch (error) {
    console.error('[dispute] 申诉期巡检失败:', error);
  }

  // 信用巡检：履行超期降级 / 超期过久升级 / warned 时间衰减恢复
  try {
    await sweepTrustLifecycle();
  } catch (error) {
    console.error('[trust] 信用巡检失败:', error);
  }

  // 双向确认超时：单方确认超 N 小时对方无响应 → 提醒管理员介入（不自动完成）
  try {
    const cfg = await getSecuritySettings();
    const stale = await findHandoverStale(cfg.handoverConfirmHours);
    if (stale.length) {
      const [adminRows] = await pool.query<RowDataPacket[]>(
        `SELECT id FROM users WHERE role IN ('admin','super_admin','moderator') AND status = 'active'`
      );
      for (const order of stale) {
        const buyerDone = !!(order as any).buyer_received_at;
        const waitingSide = buyerDone ? '卖家未确认交付' : '买家未确认收货';
        await Promise.all(
          adminRows.map((admin) =>
            sendDirectSystemMessage({
              userId: Number(admin.id),
              category: 'order_dispute',
              severity: 'warning',
              title: `订单 #${order.id} 双向确认超时`,
              content: `${buyerDone ? '买家' : '卖家'}已确认超过 ${cfg.handoverConfirmHours} 小时，${waitingSide}。订单不会自动完成，请站内联系双方核实交易实际情况；如有争议可引导发起平台介入。商品：${(order as any).product_title || `#${order.product_id}`}，买家 ${(order as any).buyer_name || order.buyer_id} / 卖家 ${(order as any).seller_name || order.seller_id}。`,
              actionUrl: `/admin/orders?open=${order.id}`,
              actionLabel: '查看订单',
              relatedType: 'order_dispute',
              relatedId: order.id,
            }).catch(() => {})
          )
        );
        await markHandoverAlerted(order.id);
      }
      console.log(`[handover] 双向确认超时提醒 ${stale.length} 单`);
    }
  } catch (error) {
    console.error('[handover] 双向确认巡检失败:', error);
  }
};

export const startDisputeLifecycleScheduler = (): void => {
  if (timer) return;
  setTimeout(() => { void sweep(); }, 10_000);
  timer = setInterval(() => { void sweep(); }, 60 * 60 * 1000);
  console.log('✅ 纠纷申诉期自动结案巡检已启动（每小时）');
};