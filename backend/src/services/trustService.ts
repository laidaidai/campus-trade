import pool from '../config/database';
import { RowDataPacket } from 'mysql2/promise';
import { getSecuritySettings } from '../utils/antiAbuse';
import { sendDirectSystemMessage } from './systemNotificationService';
import * as TrustModel from '../models/trustModel';
import { TrustLevel, TrustEventType, TRUST_LEVEL_LABELS, TRUST_LEVEL_ORDER } from '../models/trustModel';

/**
 * 信用分级服务：
 * - 降级只能由终局裁决派生（超期未履行）或管理员带理由手动调整触发，全部写入 user_trust_events；
 * - dishonest 冻结全部在售商品、禁止下单与发布；restricted 禁止发布新品；
 * - 履行确认可回升一级；warned 满 N 天无新纠纷自动恢复；restricted/dishonest 须申诉 + 管理员复核。
 */

const LEVELS: TrustLevel[] = ['normal', 'warned', 'restricted', 'dishonest'];

/** 冻结失信用户全部在售/预定商品（纠纷冻结的商品不重复处理） */
const freezeUserProducts = async (userId: number): Promise<void> => {
  await pool.query(
    `UPDATE products SET status = 'frozen' WHERE seller_id = ? AND status IN ('available','reserved')`,
    [userId]
  );
};

/** 解除失信冻结：只恢复没有未结案纠纷的冻结商品，纠纷冻结由纠纷结案流程恢复 */
const unfreezeUserProducts = async (userId: number): Promise<void> => {
  await pool.query(
    `UPDATE products p
        SET p.status = 'available'
      WHERE p.seller_id = ? AND p.status = 'frozen'
        AND NOT EXISTS (
          SELECT 1 FROM orders o
          JOIN order_disputes d ON d.order_id = o.id
         WHERE o.product_id = p.id
           AND d.status IN ('open','processing','resolved','rejected')
        )`,
    [userId]
  );
};

/**
 * 应用信用变更（唯一入口，强制留痕）。
 * 返回是否发生实际变更；同等级不重复写事件。
 */
export const applyTrustChange = async (
  userId: number,
  toLevel: TrustLevel,
  input: {
    eventType: TrustEventType;
    reason: string;
    operatorId?: number | null;
    disputeId?: number | null;
    notify?: boolean;
  }
): Promise<{ changed: boolean; from: TrustLevel; to: TrustLevel }> => {
  const from = await TrustModel.getUserTrustLevel(userId);
  if (from === toLevel) return { changed: false, from, to: toLevel };

  await TrustModel.setUserTrustLevel(userId, toLevel);
  await TrustModel.insertTrustEvent({
    userId,
    disputeId: input.disputeId ?? null,
    eventType: input.eventType,
    fromLevel: from,
    toLevel,
    reason: input.reason,
    operatorId: input.operatorId ?? null,
  });

  // 交易限制联动
  if (toLevel === 'dishonest') {
    await freezeUserProducts(userId);
  } else if (from === 'dishonest') {
    await unfreezeUserProducts(userId);
  }

  if (input.notify !== false) {
    const downgraded = TRUST_LEVEL_ORDER[toLevel] > TRUST_LEVEL_ORDER[from];
    const limitNotes: Record<TrustLevel, string> = {
      normal: '交易功能不受限制。',
      warned: '商品页与主页将展示信用提醒徽标。',
      restricted: '暂停发布新商品；在售商品保留并标注风险，已有订单可继续履行。',
      dishonest: '全部在售商品已暂停交易，暂停下单与发布；主页将公示失信状态。',
    };
    await sendDirectSystemMessage({
      userId,
      category: 'account_security',
      severity: downgraded ? 'warning' : 'info',
      title: `信用等级已调整为「${TRUST_LEVEL_LABELS[toLevel]}」`,
      content: [
        `您的信用等级由「${TRUST_LEVEL_LABELS[from]}」调整为「${TRUST_LEVEL_LABELS[toLevel]}」。`,
        `原因：${input.reason}`,
        limitNotes[toLevel],
        downgraded
          ? '如对此处理有异议，可在个人中心「信用记录」提交一次申诉（说明 + 凭证），复核期间限制维持。履行裁决义务经确认后可回升一级。'
          : '继续保持良好交易记录即可。',
      ].join('\n'),
      actionUrl: '/profile?menu=trust',
      actionLabel: '查看信用记录',
      relatedType: 'user',
      relatedId: userId,
    }).catch((error) => console.error('[trust] 信用变更通知失败:', error));
  }

  return { changed: true, from, to: toLevel };
};

/** 超期未履行 → 按败诉次数派生降级（只降不升，不覆盖更重的现有等级） */
export const deriveDowngradeForOverdue = async (userId: number, disputeId: number): Promise<void> => {
  const cfg = await getSecuritySettings();
  const losses = await TrustModel.countOverdueLosses(userId);
  const target: TrustLevel =
    losses >= cfg.trustDishonestLosses ? 'dishonest' :
    losses >= cfg.trustRestrictedLosses ? 'restricted' : 'warned';
  const current = await TrustModel.getUserTrustLevel(userId);
  if (TRUST_LEVEL_ORDER[target] <= TRUST_LEVEL_ORDER[current]) return;
  await applyTrustChange(userId, target, {
    eventType: 'downgrade',
    disputeId,
    reason: `纠纷 #${disputeId} 裁决义务未按期履行（累计 ${losses} 次）`,
  });
};

/** 履行确认 → 回升一级（restricted/dishonest 也可经履行确认回升，申诉之外的正向通道） */
export const upgradeForFulfillment = async (userId: number, disputeId: number): Promise<void> => {
  const current = await TrustModel.getUserTrustLevel(userId);
  const idx = TRUST_LEVEL_ORDER[current];
  if (idx <= 0) return;
  const target = LEVELS[idx - 1];
  await applyTrustChange(userId, target, {
    eventType: 'upgrade',
    disputeId,
    reason: `纠纷 #${disputeId} 裁决义务已履行并获确认`,
  });
};

/** 信用巡检：履行超期降级、单次超期过久升级、warned 时间衰减恢复 */
export const sweepTrustLifecycle = async (): Promise<void> => {
  const cfg = await getSecuritySettings();

  // 1. 履行超期 → 标记 overdue + 派生降级 + 通知
  const overdue = await TrustModel.findOverdueFulfillments();
  for (const d of overdue) {
    const marked = await TrustModel.markFulfillmentOverdue(d.id);
    if (!marked) continue;
    await deriveDowngradeForOverdue(d.liable_user_id, d.id);
    await sendDirectSystemMessage({
      userId: d.liable_user_id,
      category: 'order_dispute',
      severity: 'warning',
      title: `订单 #${d.order_id} 裁决义务已超期`,
      content: '裁决确定的退款 / 退货 / 补偿义务未在期限内履行，已计入信用记录。尽快线下履行并在纠纷详情标记「已履行」，经对方或管理员确认后可回升信用等级。',
      actionUrl: '/profile?menu=orders',
      actionLabel: '查看订单',
      relatedType: 'order_dispute',
      relatedId: d.order_id,
    }).catch(() => {});
  }

  // 2. 单次超期再过一个履行周期仍未履行：warned → restricted
  const escalations = await TrustModel.findEscalationCandidates(cfg.disputeFulfillmentDays);
  for (const e of escalations) {
    await applyTrustChange(e.liable_user_id, 'restricted', {
      eventType: 'downgrade',
      disputeId: e.dispute_id,
      reason: `纠纷 #${e.dispute_id} 裁决义务超期过久仍未履行`,
    });
  }

  // 3. warned 满 N 天无新纠纷 → 自动恢复 normal
  const recovered = await TrustModel.findWarnedRecoveryCandidates(cfg.trustRecoveryDays);
  for (const userId of recovered) {
    await applyTrustChange(userId, 'normal', {
      eventType: 'upgrade',
      reason: `连续 ${cfg.trustRecoveryDays} 天无新纠纷，信用自动恢复`,
    });
  }

  if (overdue.length || escalations.length || recovered.length) {
    console.log(`[trust] 巡检：超期 ${overdue.length}，升级 ${escalations.length}，自动恢复 ${recovered.length}`);
  }
};