import pool from '../config/database';
import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';

export type TrustLevel = 'normal' | 'warned' | 'restricted' | 'dishonest';
export type TrustEventType = 'downgrade' | 'upgrade' | 'appeal' | 'manual';

export const TRUST_LEVEL_LABELS: Record<TrustLevel, string> = {
  normal: '信用正常',
  warned: '信用提醒',
  restricted: '交易受限',
  dishonest: '失信公示',
};

export const TRUST_LEVEL_ORDER: Record<TrustLevel, number> = {
  normal: 0,
  warned: 1,
  restricted: 2,
  dishonest: 3,
};

export const TRUST_EVENT_LABELS: Record<TrustEventType, string> = {
  downgrade: '信用降级',
  upgrade: '信用回升',
  appeal: '信用申诉',
  manual: '管理员调整',
};

export interface TrustEventRow extends RowDataPacket {
  id: number;
  user_id: number;
  dispute_id: number | null;
  event_type: TrustEventType;
  from_level: TrustLevel;
  to_level: TrustLevel;
  reason: string | null;
  attachments: string[] | null;
  operator_id: number | null;
  appeal_status: 'pending' | 'approved' | 'rejected' | null;
  review_note: string | null;
  reviewed_by: number | null;
  reviewed_at: Date | null;
  created_at: Date;
}

const parseAttachments = (raw: unknown): string[] => {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
};

export const getUserTrustLevel = async (userId: number): Promise<TrustLevel> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT trust_level FROM users WHERE id = ? LIMIT 1',
    [userId]
  );
  return (rows[0]?.trust_level as TrustLevel) || 'normal';
};

export const setUserTrustLevel = async (userId: number, level: TrustLevel): Promise<void> => {
  await pool.query('UPDATE users SET trust_level = ? WHERE id = ?', [level, userId]);
};

export const insertTrustEvent = async (input: {
  userId: number;
  disputeId?: number | null;
  eventType: TrustEventType;
  fromLevel: TrustLevel;
  toLevel: TrustLevel;
  reason?: string | null;
  attachments?: string[];
  operatorId?: number | null;
  appealStatus?: 'pending' | 'approved' | 'rejected' | null;
}): Promise<number> => {
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO user_trust_events
      (user_id, dispute_id, event_type, from_level, to_level, reason, attachments, operator_id, appeal_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.userId,
      input.disputeId ?? null,
      input.eventType,
      input.fromLevel,
      input.toLevel,
      input.reason ?? null,
      JSON.stringify(input.attachments || []),
      input.operatorId ?? null,
      input.appealStatus ?? null,
    ]
  );
  return result.insertId;
};

/** 本人信用页：等级 + 事件流水（申诉凭证仅本人可见） */
export const listUserTrustEvents = async (userId: number, limit = 50): Promise<TrustEventRow[]> => {
  const [rows] = await pool.query<TrustEventRow[]>(
    `SELECT * FROM user_trust_events WHERE user_id = ? ORDER BY id DESC LIMIT ?`,
    [userId, limit]
  );
  return rows.map((r) => ({ ...r, attachments: parseAttachments(r.attachments) }));
};

/** 未按期履行裁决义务的败诉次数（信用降级依据） */
export const countOverdueLosses = async (userId: number): Promise<number> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt FROM order_disputes WHERE liable_user_id = ? AND fulfillment_status = 'overdue'`,
    [userId]
  );
  return Number(rows[0]?.cnt || 0);
};

export const hasPendingAppeal = async (userId: number): Promise<boolean> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM user_trust_events WHERE user_id = ? AND event_type = 'appeal' AND appeal_status = 'pending' LIMIT 1`,
    [userId]
  );
  return rows.length > 0;
};

/**
 * 公开信用信息（隐私最小化）：仅等级、近 180 天已裁决纠纷数与申诉状态，
 * 不含纠纷内容、凭证与对方身份。
 */
export const getPublicTrustInfo = async (
  userId: number
): Promise<{ trust_level: TrustLevel; adjudicated_disputes_180d: number; appeal_pending: boolean }> => {
  const level = await getUserTrustLevel(userId);
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt FROM order_disputes
      WHERE (buyer_id = ? OR seller_id = ?)
        AND status IN ('resolved','rejected','closed')
        AND COALESCE(closed_at, updated_at) >= DATE_SUB(NOW(), INTERVAL 180 DAY)`,
    [userId, userId]
  );
  return {
    trust_level: level,
    adjudicated_disputes_180d: Number(countRows[0]?.cnt || 0),
    appeal_pending: await hasPendingAppeal(userId),
  };
};

/** 后台申诉队列 */
export const listAppealsAdmin = async (status: string, limit: number, offset: number) => {
  const where: string[] = [`e.event_type = 'appeal'`];
  const params: any[] = [];
  if (status && status !== 'all') {
    where.push('e.appeal_status = ?');
    params.push(status);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT e.*, u.username, u.trust_level AS current_level,
            r.username AS reviewer_name
       FROM user_trust_events e
       LEFT JOIN users u ON u.id = e.user_id
       LEFT JOIN users r ON r.id = e.reviewed_by
       ${whereSql}
       ORDER BY FIELD(e.appeal_status, 'pending', 'approved', 'rejected'), e.id DESC
       LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM user_trust_events e ${whereSql}`,
    params
  );
  return {
    items: rows.map((r) => ({ ...r, attachments: parseAttachments(r.attachments) })),
    total: Number(countRows[0]?.total || 0),
  };
};

export const getAppealById = async (id: number): Promise<TrustEventRow | null> => {
  const [rows] = await pool.query<TrustEventRow[]>(
    `SELECT e.*, u.username FROM user_trust_events e
       LEFT JOIN users u ON u.id = e.user_id
      WHERE e.id = ? AND e.event_type = 'appeal' LIMIT 1`,
    [id]
  );
  if (!rows[0]) return null;
  return { ...rows[0], attachments: parseAttachments(rows[0].attachments) };
};

export const reviewAppealRecord = async (
  id: number,
  decision: 'approved' | 'rejected',
  reviewNote: string,
  adminId: number
): Promise<boolean> => {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE user_trust_events
        SET appeal_status = ?, review_note = ?, reviewed_by = ?, reviewed_at = NOW()
      WHERE id = ? AND event_type = 'appeal' AND appeal_status = 'pending'`,
    [decision, reviewNote, adminId, id]
  );
  return result.affectedRows > 0;
};

/** warned 自动恢复候选：降级满 N 天且期间无新纠纷 */
export const findWarnedRecoveryCandidates = async (recoveryDays: number): Promise<number[]> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT u.id
       FROM users u
      WHERE u.trust_level = 'warned' AND u.status = 'active'
        AND (
          SELECT MAX(e.created_at) FROM user_trust_events e
           WHERE e.user_id = u.id AND e.to_level = 'warned'
        ) <= DATE_SUB(NOW(), INTERVAL ? DAY)
        AND NOT EXISTS (
          SELECT 1 FROM order_disputes d
           WHERE (d.buyer_id = u.id OR d.seller_id = u.id)
             AND d.status != 'cancelled'
             AND d.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
        )`,
    [recoveryDays, recoveryDays]
  );
  return rows.map((r) => Number(r.id));
};

/** 履行超期候选：裁决义务 pending 且已过履行期限（claimed 待确认的不自动判超期，防死锁） */
export const findOverdueFulfillments = async (): Promise<
  Array<{ id: number; order_id: number; liable_user_id: number; buyer_id: number; seller_id: number }>
> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, order_id, liable_user_id, buyer_id, seller_id
       FROM order_disputes
      WHERE fulfillment_status = 'pending'
        AND fulfillment_deadline IS NOT NULL
        AND fulfillment_deadline <= NOW()
      LIMIT 50`
  );
  return rows as any;
};

export const markFulfillmentOverdue = async (disputeId: number): Promise<boolean> => {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE order_disputes SET fulfillment_status = 'overdue'
      WHERE id = ? AND fulfillment_status = 'pending'`,
    [disputeId]
  );
  return result.affectedRows > 0;
};

/** 单次超期过久（再过一个履行周期仍未履行）的 warned 用户 → restricted 升级候选 */
export const findEscalationCandidates = async (fulfillmentDays: number): Promise<
  Array<{ dispute_id: number; liable_user_id: number }>
> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT d.id AS dispute_id, d.liable_user_id
       FROM order_disputes d
       JOIN users u ON u.id = d.liable_user_id
      WHERE d.fulfillment_status = 'overdue'
        AND u.trust_level = 'warned'
        AND d.fulfillment_deadline <= DATE_SUB(NOW(), INTERVAL ? DAY)
      LIMIT 50`,
    [fulfillmentDays]
  );
  return rows as any;
};