import { Request, Response } from 'express';
import * as TrustModel from '../models/trustModel';
import * as DisputeModel from '../models/disputeModel';
import { getSecuritySettings } from '../utils/antiAbuse';
import { toPositiveInt } from '../utils/validation';

const normalizeAttachments = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => String(item || '').trim())
    .filter((item) => /^\/uploads\/[A-Za-z0-9_./-]+$/.test(item))
    .slice(0, 3);
};

const LEVEL_LIMITS: Record<TrustModel.TrustLevel, string> = {
  normal: '交易功能不受限制。',
  warned: '商品页与个人主页展示信用提醒徽标；保持良好交易记录，期满且无新纠纷将自动恢复正常。',
  restricted: '暂停发布新商品；在售商品保留并标注风险，已有订单可继续履行。履行裁决义务经确认后可回升，或提交申诉由管理员复核。',
  dishonest: '全部在售商品已暂停交易，暂停下单与发布；个人主页公示失信状态。履行裁决义务经确认后可回升，或提交申诉由管理员复核。',
};

/** 本人信用页：等级 + 限制说明 + 事件流水（申诉凭证仅本人可见） */
export const getMyTrust = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = Number((req as any).user?.userId);
    if (!userId) { res.status(401).json({ success: false, message: '未登录' }); return; }
    const [level, events, overdue, cfg] = await Promise.all([
      TrustModel.getUserTrustLevel(userId),
      TrustModel.listUserTrustEvents(userId, 100),
      TrustModel.countOverdueLosses(userId),
      getSecuritySettings(),
    ]);
    res.json({
      success: true,
      data: {
        trust_level: level,
        trust_level_label: TrustModel.TRUST_LEVEL_LABELS[level],
        limit_note: LEVEL_LIMITS[level],
        overdue_losses: overdue,
        appeal_pending: events.some((e) => e.event_type === 'appeal' && e.appeal_status === 'pending'),
        can_appeal: level === 'restricted' || level === 'dishonest',
        rules: {
          fulfillment_days: cfg.disputeFulfillmentDays,
          restricted_losses: cfg.trustRestrictedLosses,
          dishonest_losses: cfg.trustDishonestLosses,
          recovery_days: cfg.trustRecoveryDays,
        },
        events: events.map((e) => ({
          id: e.id,
          dispute_id: e.dispute_id,
          event_type: e.event_type,
          event_label: TrustModel.TRUST_EVENT_LABELS[e.event_type],
          from_level: e.from_level,
          from_label: TrustModel.TRUST_LEVEL_LABELS[e.from_level],
          to_level: e.to_level,
          to_label: TrustModel.TRUST_LEVEL_LABELS[e.to_level],
          reason: e.reason,
          attachments: e.attachments,
          appeal_status: e.appeal_status,
          review_note: e.review_note,
          reviewed_at: e.reviewed_at,
          created_at: e.created_at,
        })),
      },
    });
  } catch (error) {
    console.error('[Trust] 获取我的信用失败:', error);
    res.status(500).json({ success: false, message: '获取信用信息失败' });
  }
};

/**
 * 信用申诉：restricted/dishonest 可提交，一次机会（pending 唯一），
 * 复核期间限制维持；复核结果由管理员书面说明。
 */
export const submitAppeal = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = Number((req as any).user?.userId);
    if (!userId) { res.status(401).json({ success: false, message: '未登录' }); return; }
    const { reason, dispute_id, attachments } = req.body || {};
    const reasonText = typeof reason === 'string' ? reason.trim() : '';
    if (reasonText.length < 10 || reasonText.length > 1000) {
      res.status(400).json({ success: false, message: '申诉说明须为 10-1000 字，请写明事实与依据' });
      return;
    }
    const files = normalizeAttachments(attachments);
    const level = await TrustModel.getUserTrustLevel(userId);
    if (level !== 'restricted' && level !== 'dishonest') {
      res.status(403).json({ success: false, message: '当前信用等级无需申诉；履行裁决义务经确认后即可回升' });
      return;
    }
    if (await TrustModel.hasPendingAppeal(userId)) {
      res.status(409).json({ success: false, message: '已有申诉正在复核，请等待复核结果' });
      return;
    }
    let disputeId: number | null = null;
    const parsedDispute = toPositiveInt(dispute_id);
    if (parsedDispute) {
      const detail = await DisputeModel.getDisputeDetailAdmin(parsedDispute);
      if (!detail || (Number(detail.buyer_id) !== userId && Number(detail.seller_id) !== userId)) {
        res.status(400).json({ success: false, message: '关联纠纷不存在或与您无关' });
        return;
      }
      disputeId = parsedDispute;
    }
    await TrustModel.insertTrustEvent({
      userId,
      disputeId,
      eventType: 'appeal',
      fromLevel: level,
      toLevel: level,
      reason: reasonText,
      attachments: files,
      appealStatus: 'pending',
    });
    res.json({ success: true, message: '申诉已提交，管理员复核期间当前限制维持，结果将站内通知' });
  } catch (error) {
    console.error('[Trust] 提交申诉失败:', error);
    res.status(500).json({ success: false, message: '提交申诉失败' });
  }
};