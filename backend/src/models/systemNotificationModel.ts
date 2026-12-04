import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import pool from '../config/database';

export type NotificationScope = 'broadcast' | 'direct';
export type NotificationSeverity = 'info' | 'warning' | 'danger';
export type NotificationCategory =
  | 'announcement'
  | 'phone_reminder'
  | 'account_security'
  | 'profile_issue'
  | 'review_issue'
  | 'product_issue'
  | 'order_dispute'
  | 'general';

export const ALLOWED_NOTIFICATION_CATEGORIES: NotificationCategory[] = [
  'announcement',
  'phone_reminder',
  'account_security',
  'profile_issue',
  'review_issue',
  'product_issue',
  'order_dispute',
  'general',
];

export interface CreateSystemNotificationInput {
  scope: NotificationScope;
  userId?: number | null;
  category?: NotificationCategory;
  severity?: NotificationSeverity;
  title: string;
  content: string;
  actionUrl?: string | null;
  actionLabel?: string | null;
  relatedType?: string | null;
  relatedId?: number | null;
  senderId?: number | null;
  senderName?: string;
  isPinned?: boolean;
}

export interface SystemNotificationRow {
  id: number;
  scope: NotificationScope;
  user_id: number | null;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  content: string;
  action_url: string | null;
  action_label: string | null;
  related_type: string | null;
  related_id: number | null;
  sender_id: number | null;
  sender_name: string;
  is_pinned: number;
  is_read: number;
  read_at: Date | null;
  created_at: Date;
}

/** 创建一条系统消息或全站公告 */
export const createSystemNotification = async (
  input: CreateSystemNotificationInput
): Promise<SystemNotificationRow> => {
  const scope: NotificationScope = input.scope === 'broadcast' ? 'broadcast' : 'direct';
  const userId = scope === 'broadcast' ? null : Number(input.userId);
  const category: NotificationCategory = ALLOWED_NOTIFICATION_CATEGORIES.includes(
    input.category as NotificationCategory
  )
    ? (input.category as NotificationCategory)
    : scope === 'broadcast'
      ? 'announcement'
      : 'general';
  const severity: NotificationSeverity = ['info', 'warning', 'danger'].includes(
    String(input.severity)
  )
    ? (input.severity as NotificationSeverity)
    : 'info';

  const [res] = await pool.query<ResultSetHeader>(
    `INSERT INTO system_notifications
      (scope, user_id, category, severity, title, content, action_url, action_label,
       related_type, related_id, sender_id, sender_name, is_pinned)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      scope,
      userId,
      category,
      severity,
      input.title.trim().slice(0, 120),
      input.content.trim(),
      input.actionUrl ? input.actionUrl.trim().slice(0, 255) : null,
      input.actionLabel ? input.actionLabel.trim().slice(0, 40) : null,
      input.relatedType || null,
      input.relatedId ?? null,
      input.senderId ?? null,
      (input.senderName || '校园交易系统').slice(0, 50),
      input.isPinned ? 1 : 0,
    ]
  );

  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM system_notifications WHERE id = ? LIMIT 1',
    [res.insertId]
  );
  return rows[0] as SystemNotificationRow;
};

/** 统计某用户的系统消息 + 平台公告未读总数（仅计入用户注册后发布的广播，避免老公告淹没新用户，置顶公告除外） */
export const getUserSystemUnreadCount = async (userId: number): Promise<number> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt
       FROM system_notifications n
       LEFT JOIN system_notification_reads r
         ON r.notification_id = n.id AND r.user_id = ?
      WHERE (n.scope = 'direct' AND n.user_id = ? AND n.is_read = 0)
         OR (n.scope = 'broadcast' AND r.notification_id IS NULL)`,
    [userId, userId]
  );
  return Number(rows[0]?.cnt || 0);
};

/** 获取当前用户的系统消息与全站公告列表 */
export const listUserSystemNotifications = async (
  userId: number,
  category = 'all',
  limit = 60,
  offset = 0
): Promise<{ items: SystemNotificationRow[]; total: number; unreadCount: number }> => {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 60));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const where: string[] = [
    `(n.scope = 'broadcast' OR (n.scope = 'direct' AND n.user_id = ?))`,
  ];
  const params: any[] = [userId];

  if (category && category !== 'all') {
    where.push('n.category = ?');
    params.push(category);
  }

  const whereSql = where.join(' AND ');

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM system_notifications n WHERE ${whereSql}`,
    params
  );

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
        n.id, n.scope, n.user_id, n.category, n.severity,
        n.title, n.content, n.action_url, n.action_label,
        n.related_type, n.related_id, n.sender_id, n.sender_name,
        n.is_pinned, n.created_at,
        CASE
          WHEN n.scope = 'direct' THEN n.is_read
          ELSE IF(r.notification_id IS NOT NULL, 1, 0)
        END AS is_read,
        CASE
          WHEN n.scope = 'direct' THEN n.read_at
          ELSE r.read_at
        END AS read_at
      FROM system_notifications n
      LEFT JOIN system_notification_reads r
        ON r.notification_id = n.id AND r.user_id = ?
     WHERE ${whereSql}
     ORDER BY n.is_pinned DESC, n.created_at DESC, n.id DESC
     LIMIT ? OFFSET ?`,
    [userId, ...params, safeLimit, safeOffset]
  );

  const unreadCount = await getUserSystemUnreadCount(userId);
  return {
    items: rows as SystemNotificationRow[],
    total: Number(countRows[0]?.total || 0),
    unreadCount,
  };
};

/** 标记单条系统消息或公告为已读 */
export const markSystemNotificationAsRead = async (
  notificationId: number,
  userId: number
): Promise<boolean> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT id, scope, user_id FROM system_notifications WHERE id = ? LIMIT 1',
    [notificationId]
  );
  if (rows.length === 0) return false;
  const row = rows[0];

  if (row.scope === 'direct') {
    if (Number(row.user_id) !== userId) return false;
    await pool.query(
      'UPDATE system_notifications SET is_read = 1, read_at = COALESCE(read_at, NOW()) WHERE id = ? AND user_id = ?',
      [notificationId, userId]
    );
    return true;
  }

  await pool.query(
    `INSERT IGNORE INTO system_notification_reads (notification_id, user_id) VALUES (?, ?)`,
    [notificationId, userId]
  );
  return true;
};

/** 一键标记该用户所有系统消息与公告为已读 */
export const markAllSystemNotificationsAsRead = async (userId: number): Promise<void> => {
  await pool.query(
    `UPDATE system_notifications
        SET is_read = 1, read_at = COALESCE(read_at, NOW())
      WHERE scope = 'direct' AND user_id = ? AND is_read = 0`,
    [userId]
  );
  await pool.query(
    `INSERT IGNORE INTO system_notification_reads (notification_id, user_id)
     SELECT n.id, ?
       FROM system_notifications n
       LEFT JOIN system_notification_reads r
         ON r.notification_id = n.id AND r.user_id = ?
      WHERE n.scope = 'broadcast' AND r.notification_id IS NULL`,
    [userId, userId]
  );
};

/** 管理后台：分页查看所有已发送的公告与定向系统消息（附带接收人信息与阅读统计） */
export const listAdminNotifications = async (
  scope = 'all',
  category = 'all',
  search = '',
  page = 1,
  pageSize = 20,
  offset = 0
): Promise<{ items: any[]; total: number }> => {
  const where: string[] = [];
  const params: any[] = [];

  if (scope === 'broadcast' || scope === 'direct') {
    where.push('n.scope = ?');
    params.push(scope);
  }
  if (category && category !== 'all') {
    where.push('n.category = ?');
    params.push(category);
  }
  if (search) {
    where.push('(n.title LIKE ? OR n.content LIKE ? OR u.username LIKE ? OR u.email LIKE ?)');
    const kw = `%${search}%`;
    params.push(kw, kw, kw, kw);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total
       FROM system_notifications n
       LEFT JOIN users u ON u.id = n.user_id
     ${whereSql}`,
    params
  );

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
        n.*,
        u.username AS target_username,
        u.email AS target_email,
        CASE
          WHEN n.scope = 'direct' THEN n.is_read
          ELSE (SELECT COUNT(*) FROM system_notification_reads r WHERE r.notification_id = n.id)
        END AS read_count
      FROM system_notifications n
      LEFT JOIN users u ON u.id = n.user_id
     ${whereSql}
     ORDER BY n.is_pinned DESC, n.created_at DESC, n.id DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );

  return {
    items: rows,
    total: Number(countRows[0]?.total || 0),
  };
};

/** 管理后台：撤回/删除一条公告或系统消息 */
export const deleteSystemNotification = async (id: number): Promise<boolean> => {
  const [res] = await pool.query<ResultSetHeader>(
    'DELETE FROM system_notifications WHERE id = ?',
    [id]
  );
  return res.affectedRows > 0;
};

/** 按 ID 读取完整通知，供撤销时校验与重建 */
export const findSystemNotificationById = async (id: number): Promise<SystemNotificationRow | null> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM system_notifications WHERE id = ? LIMIT 1',
    [id]
  );
  return (rows[0] as SystemNotificationRow) || null;
};
