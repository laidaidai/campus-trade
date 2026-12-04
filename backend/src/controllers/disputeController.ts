import { Request, Response } from 'express';
import * as OrderModel from '../models/orderModel';
import * as DisputeModel from '../models/disputeModel';
import { sendDirectSystemMessage } from '../services/systemNotificationService';
import { upgradeForFulfillment } from '../services/trustService';
import { toPositiveInt } from '../utils/validation';

const normalizeAttachments = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => String(item || '').trim())
    .filter((item) => /^\/uploads\/[A-Za-z0-9_./-]+$/.test(item))
    .slice(0, 3);
};

const notifyDispute = async (input: {
  userIds: number[];
  title: string;
  content: string;
  severity?: 'info' | 'warning' | 'danger';
  relatedId: number;
}) => {
  const unique = Array.from(new Set(input.userIds.map(Number).filter(Boolean)));
  await Promise.all(
    unique.map((userId) =>
      sendDirectSystemMessage({
        userId,
        category: 'order_dispute',
        severity: input.severity || 'info',
        title: input.title,
        content: input.content,
        actionUrl: '/profile?menu=orders',
        actionLabel: '查看订单纠纷',
        relatedType: 'order_dispute',
        relatedId: input.relatedId,
        senderName: '校园交易平台',
      }).catch((error) => console.error('[Dispute] 通知发送失败:', error))
    )
  );
};

/** 用户发起平台介入（买家或卖家均可，一单一纠纷） */
export const createDispute = async (req: Request, res: Response): Promise<void> => {
  try {
    const orderId = toPositiveInt(req.params.id);
    const userId = Number((req as any).user?.userId);
    if (!orderId || !userId) {
      res.status(400).json({ success: false, message: '参数不合法' });
      return;
    }
    const order = await OrderModel.getOrderById(orderId);
    if (!order) {
      res.status(404).json({ success: false, message: '订单不存在' });
      return;
    }
    const isBuyer = Number(order.buyer_id) === userId;
    const isSeller = Number(order.seller_id) === userId;
    if (!isBuyer && !isSeller) {
      res.status(403).json({ success: false, message: '无权操作此订单' });
      return;
    }
    if (!['confirmed', 'shipped', 'completed'].includes(String(order.status))) {
      res.status(400).json({ success: false, message: '当前订单状态暂不支持申请平台介入' });
      return;
    }
    if (order.dispute) {
      res.status(409).json({ success: false, message: '该订单已提交过纠纷，请在原纠纷中补充说明' });
      return;
    }

    const reason = String(req.body?.reason || '');
    const validReasons: DisputeModel.DisputeReason[] = ['not_received', 'not_as_described', 'refund', 'other'];
    if (!validReasons.includes(reason as DisputeModel.DisputeReason)) {
      res.status(400).json({ success: false, message: '请选择纠纷类型' });
      return;
    }
    const description = req.body?.description === undefined || req.body?.description === null
      ? ''
      : String(req.body.description).trim();
    if (description.length < 5 || description.length > 1000) {
      res.status(400).json({ success: false, message: '请填写 5-1000 字的纠纷说明' });
      return;
    }

    const attachments = normalizeAttachments(req.body?.attachments);
    let disputeId: number;
    try {
      disputeId = await DisputeModel.createDisputeRecord({
        orderId,
        buyerId: Number(order.buyer_id),
        sellerId: Number(order.seller_id),
        initiatorId: userId,
        reason: reason as DisputeModel.DisputeReason,
        description,
        attachments,
      });
    } catch (error: any) {
      if (error?.code === 'ER_DUP_ENTRY') {
        res.status(409).json({ success: false, message: '该订单已提交过纠纷，请勿重复提交' });
        return;
      }
      throw error;
    }

    const initiatorName = isBuyer ? order.buyer_name : order.seller_name;
    const reasonLabel = DisputeModel.DISPUTE_REASON_LABELS[reason as DisputeModel.DisputeReason];
    const evidenceCount = Array.isArray(order.evidence) ? order.evidence.length : 0;
    await notifyDispute({
      userIds: [Number(order.buyer_id), Number(order.seller_id)],
      title: `订单 #${orderId} 已申请平台介入`,
      content: `${initiatorName || '用户'} 就「${order.product_title || `#${order.product_id}`}」申请平台介入：${reasonLabel}。${description.slice(0, 100)} 纠纷处理期间商品已暂停交易，订单需待结案后才能确认完成。${evidenceCount ? `已自动关联双方上传的 ${evidenceCount} 张交易凭证作为处理依据。` : '双方可在订单详情继续上传转账截图 / 面交照片作为处理依据。'}`,
      severity: 'warning',
      relatedId: orderId,
    });

    res.status(201).json({ success: true, message: '平台介入申请已提交', data: { id: disputeId } });
  } catch (error) {
    console.error('[Dispute] 发起纠纷失败:', error);
    res.status(500).json({ success: false, message: '提交纠纷失败' });
  }
};

/** 用户在纠纷线程中补充说明 */
export const addDisputeMessage = async (req: Request, res: Response): Promise<void> => {
  try {
    const orderId = toPositiveInt(req.params.id);
    const disputeId = toPositiveInt(req.params.disputeId);
    const userId = Number((req as any).user?.userId);
    if (!orderId || !disputeId || !userId) {
      res.status(400).json({ success: false, message: '参数不合法' });
      return;
    }
    const order = await OrderModel.getOrderById(orderId);
    if (!order || !order.dispute || Number(order.dispute.id) !== disputeId) {
      res.status(404).json({ success: false, message: '纠纷记录不存在' });
      return;
    }
    const isBuyer = Number(order.buyer_id) === userId;
    const isSeller = Number(order.seller_id) === userId;
    if (!isBuyer && !isSeller) {
      res.status(403).json({ success: false, message: '无权操作此纠纷' });
      return;
    }
    if (!['open', 'processing'].includes(String(order.dispute.status))) {
      res.status(400).json({ success: false, message: '纠纷已结束，无法继续补充' });
      return;
    }
    const content = req.body?.content === undefined || req.body?.content === null
      ? ''
      : String(req.body.content).trim();
    const attachments = normalizeAttachments(req.body?.attachments);
    if ((!content && attachments.length === 0) || content.length > 1000) {
      res.status(400).json({ success: false, message: '请填写 1-1000 字的补充说明，或上传 1-3 张凭证图片' });
      return;
    }

    await DisputeModel.addDisputeMessage({
      disputeId,
      senderId: userId,
      senderRole: isBuyer ? 'buyer' : 'seller',
      content: content || '[图片凭证]',
      attachments,
    });

    const counterpartId = isBuyer ? Number(order.seller_id) : Number(order.buyer_id);
    await notifyDispute({
      userIds: [counterpartId],
      title: `订单 #${orderId} 纠纷有新说明`,
      content: `${isBuyer ? order.buyer_name : order.seller_name} 补充了纠纷说明：${(content || `上传了 ${attachments.length} 张凭证图片`).slice(0, 120)}`,
      severity: 'info',
      relatedId: orderId,
    });

    res.json({ success: true, message: '补充说明已提交' });
  } catch (error) {
    console.error('[Dispute] 补充纠纷说明失败:', error);
    res.status(500).json({ success: false, message: '提交补充说明失败' });
  }
};

/** 发起人撤销纠纷（仅待受理 / 处理中） */
export const cancelDispute = async (req: Request, res: Response): Promise<void> => {
  try {
    const orderId = toPositiveInt(req.params.id);
    const disputeId = toPositiveInt(req.params.disputeId);
    const userId = Number((req as any).user?.userId);
    if (!orderId || !disputeId || !userId) {
      res.status(400).json({ success: false, message: '参数不合法' });
      return;
    }
    const order = await OrderModel.getOrderById(orderId);
    if (!order || !order.dispute || Number(order.dispute.id) !== disputeId) {
      res.status(404).json({ success: false, message: '纠纷记录不存在' });
      return;
    }
    if (Number(order.dispute.initiator_id) !== userId) {
      res.status(403).json({ success: false, message: '只有发起人可以撤销纠纷' });
      return;
    }
    const cancelled = await DisputeModel.cancelDisputeByUser(disputeId, userId);
    if (!cancelled) {
      res.status(409).json({ success: false, message: '当前状态无法撤销' });
      return;
    }
    await notifyDispute({
      userIds: [Number(order.buyer_id), Number(order.seller_id)],
      title: `订单 #${orderId} 纠纷已撤销`,
      content: '发起人已撤销平台介入申请，订单与交易记录保持不变，商品交易限制已解除。',
      severity: 'info',
      relatedId: orderId,
    });
    res.json({ success: true, message: '纠纷已撤销' });
  } catch (error) {
    console.error('[Dispute] 撤销纠纷失败:', error);
    res.status(500).json({ success: false, message: '撤销纠纷失败' });
  }
};

/** 败诉方标记裁决义务已线下履行（待对方或管理员确认） */
export const claimFulfillment = async (req: Request, res: Response): Promise<void> => {
  try {
    const orderId = toPositiveInt(req.params.id);
    const disputeId = toPositiveInt(req.params.disputeId);
    const userId = Number((req as any).user?.userId);
    if (!orderId || !disputeId || !userId) {
      res.status(400).json({ success: false, message: '参数不合法' });
      return;
    }
    const order = await OrderModel.getOrderById(orderId);
    if (!order || !order.dispute || Number(order.dispute.id) !== disputeId) {
      res.status(404).json({ success: false, message: '纠纷记录不存在' });
      return;
    }
    const dispute = order.dispute;
    if (Number(dispute.liable_user_id) !== userId) {
      res.status(403).json({ success: false, message: '只有裁决确定的履行义务方可以标记履行' });
      return;
    }
    const ok = await DisputeModel.claimFulfillment(disputeId, userId);
    if (!ok) {
      res.status(409).json({ success: false, message: '当前履行状态不可标记（可能已确认或无需履行）' });
      return;
    }
    const counterpart = userId === Number(order.buyer_id) ? Number(order.seller_id) : Number(order.buyer_id);
    await notifyDispute({
      userIds: [counterpart],
      title: `订单 #${orderId} 对方已标记履行裁决义务`,
      content: '对方表示已按裁决完成线下退款 / 退货 / 补偿。请核实实际到账或交接情况后，在订单纠纷详情中点击「确认履行」；确认后对方信用等级将按规则回升。如未履行请勿确认，可联系管理员核实。',
      severity: 'info',
      relatedId: orderId,
    });
    res.json({ success: true, message: '已标记履行，等待对方或管理员确认' });
  } catch (error) {
    console.error('[Dispute] 标记履行失败:', error);
    res.status(500).json({ success: false, message: '标记履行失败' });
  }
};

/** 对方确认履行完成 → 触发履行方信用回升 */
export const confirmFulfillment = async (req: Request, res: Response): Promise<void> => {
  try {
    const orderId = toPositiveInt(req.params.id);
    const disputeId = toPositiveInt(req.params.disputeId);
    const userId = Number((req as any).user?.userId);
    if (!orderId || !disputeId || !userId) {
      res.status(400).json({ success: false, message: '参数不合法' });
      return;
    }
    const order = await OrderModel.getOrderById(orderId);
    if (!order || !order.dispute || Number(order.dispute.id) !== disputeId) {
      res.status(404).json({ success: false, message: '纠纷记录不存在' });
      return;
    }
    const dispute = order.dispute;
    const isBuyer = Number(order.buyer_id) === userId;
    const isSeller = Number(order.seller_id) === userId;
    if (!isBuyer && !isSeller) {
      res.status(403).json({ success: false, message: '只有订单双方可以确认履行' });
      return;
    }
    if (Number(dispute.liable_user_id) === userId) {
      res.status(403).json({ success: false, message: '履行义务方不能自行确认，请等待对方或管理员核实' });
      return;
    }
    if (dispute.fulfillment_status !== 'claimed') {
      res.status(409).json({ success: false, message: '对方尚未标记履行，暂无可确认的履行声明' });
      return;
    }
    const ok = await DisputeModel.confirmFulfillment(disputeId);
    if (!ok) {
      res.status(409).json({ success: false, message: '当前履行状态不可确认' });
      return;
    }
    await upgradeForFulfillment(Number(dispute.liable_user_id), disputeId);
    await notifyDispute({
      userIds: [Number(order.buyer_id), Number(order.seller_id)],
      title: `订单 #${orderId} 裁决履行已确认`,
      content: '对方已确认裁决义务履行完成，履行记录已计入双方交易档案。',
      severity: 'info',
      relatedId: orderId,
    });
    res.json({ success: true, message: '已确认履行完成' });
  } catch (error) {
    console.error('[Dispute] 确认履行失败:', error);
    res.status(500).json({ success: false, message: '确认履行失败' });
  }
};
