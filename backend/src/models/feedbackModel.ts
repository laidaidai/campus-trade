import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import pool from '../config/database';

export type FeedbackCategory = 'account' | 'trade' | 'report' | 'suggestion' | 'other';
export type FeedbackStatus = 'pending' | 'replied' | 'closed';
export type FeedbackPriority = 'normal' | 'high';
export type FeedbackSender = 'user' | 'admin' | 'system';

export interface FeedbackTicketRow {
  id: number;
  user_id: number | null;
  username: string;
  contact_email: string;
  category: FeedbackCategory;
  subject: string;
  content: string;
  status: FeedbackStatus;
  priority: FeedbackPriority;
  access_token: string | null;
  last_user_message_at: Date;
  last_admin_reply_at: Date | null;
  admin_unread: number;
  reminded_at: Date | null;
  created_at: Date;
  updated_at: Date;
  closed_at: Date | null;
}

export interface FeedbackMessageRow {
  id: number;
  ticket_id: number;
  sender_type: FeedbackSender;
  sender_id: number | null;
  sender_name: string;
  content: string;
  created_at: Date;
}

export const createTicket = async (input: {
  userId: number | null;
  username: string;
  contactEmail: string;
  category: FeedbackCategory;
  subject: string;
  content: string;
  accessToken?: string | null;
}): Promise<FeedbackTicketRow> => {
  const [res] = await pool.query<ResultSetHeader>(
    `INSERT INTO feedback_tickets
      (user_id, username, contact_email, category, subject, content, access_token, last_user_message_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
    [
      input.userId,
      input.username,
      input.contactEmail,
      input.category,
      input.subject,
      input.content,
      input.accessToken || null,
    ]
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM feedback_tickets WHERE id = ? LIMIT 1',
    [res.insertId]
  );
  return rows[0] as FeedbackTicketRow;
};

export const addMessage = async (input: {
  ticketId: number;
  senderType: FeedbackSender;
  senderId?: number | null;
  senderName: string;
  content: string;
}): Promise<FeedbackMessageRow> => {
  const [res] = await pool.query<ResultSetHeader>(
    `INSERT INTO feedback_messages (ticket_id, sender_type, sender_id, sender_name, content)
     VALUES (?, ?, ?, ?, ?)`,
    [input.ticketId, input.senderType, input.senderId ?? null, input.senderName.slice(0, 50), input.content]
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM feedback_messages WHERE id = ? LIMIT 1',
    [res.insertId]
  );
  return rows[0] as FeedbackMessageRow;
};

export const findTicket = async (id: number): Promise<FeedbackTicketRow | null> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM feedback_tickets WHERE id = ? LIMIT 1',
    [id]
  );
  return (rows[0] as FeedbackTicketRow) || null;
};

export const getMessages = async (ticketId: number): Promise<FeedbackMessageRow[]> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM feedback_messages WHERE ticket_id = ? ORDER BY created_at ASC, id ASC',
    [ticketId]
  );
  return rows as FeedbackMessageRow[];
};

export const listMine = async (userId: number): Promise<FeedbackTicketRow[]> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT t.*,
            (SELECT COUNT(*) FROM feedback_messages m
              WHERE m.ticket_id = t.id AND m.sender_type = 'admin'
                AND m.created_at > COALESCE(t.last_user_read_at, t.created_at)) AS unread_replies
       FROM feedback_tickets t
      WHERE t.user_id = ?
      ORDER BY t.updated_at DESC, t.id DESC
      LIMIT 30`,
    [userId]
  );
  return rows as FeedbackTicketRow[];
};

export const markUserRead = async (ticketId: number): Promise<void> => {
  await pool.query('UPDATE feedback_tickets SET last_user_read_at = NOW() WHERE id = ?', [ticketId]);
};

export const markUserFollowUp = async (ticketId: number): Promise<void> => {
  await pool.query(
    `UPDATE feedback_tickets
        SET status = 'pending', last_user_message_at = NOW(), admin_unread = 1, reminded_at = NULL
      WHERE id = ?`,
    [ticketId]
  );
};

export const markAdminReply = async (ticketId: number): Promise<void> => {
  await pool.query(
    `UPDATE feedback_tickets
        SET status = 'replied', last_admin_reply_at = NOW(), admin_unread = 0
      WHERE id = ?`,
    [ticketId]
  );
};

export const markAdminRead = async (ticketId: number): Promise<void> => {
  await pool.query('UPDATE feedback_tickets SET admin_unread = 0 WHERE id = ?', [ticketId]);
};

export const closeTicket = async (ticketId: number): Promise<void> => {
  await pool.query(
    `UPDATE feedback_tickets SET status = 'closed', closed_at = NOW(), admin_unread = 0
      WHERE id = ?`,
    [ticketId]
  );
};

export const setPriority = async (ticketId: number, priority: FeedbackPriority): Promise<void> => {
  await pool.query('UPDATE feedback_tickets SET priority = ? WHERE id = ?', [priority, ticketId]);
};

export const countOpenByUser = async (userId: number): Promise<number> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt FROM feedback_tickets WHERE user_id = ? AND status != 'closed'`,
    [userId]
  );
  return Number(rows[0]?.cnt || 0);
};

export const countRecentGuestByEmail = async (email: string): Promise<number> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt FROM feedback_tickets
      WHERE user_id IS NULL AND contact_email = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
    [email]
  );
  return Number(rows[0]?.cnt || 0);
};

export const listAdmin = async (params: {
  status: string;
  category: string;
  priority: string;
  keyword: string;
  overdueOnly: boolean;
  pageSize: number;
  offset: number;
}) => {
  const where: string[] = [];
  const values: unknown[] = [];
  if (params.status && params.status !== 'all') {
    where.push('t.status = ?');
    values.push(params.status);
  }
  if (params.category && params.category !== 'all') {
    where.push('t.category = ?');
    values.push(params.category);
  }
  if (params.priority && params.priority !== 'all') {
    where.push('t.priority = ?');
    values.push(params.priority);
  }
  if (params.keyword) {
    where.push('(t.subject LIKE ? OR t.username LIKE ? OR t.contact_email LIKE ? OR t.content LIKE ?)');
    const like = `%${params.keyword}%`;
    values.push(like, like, like, like);
  }
  if (params.overdueOnly) {
    where.push("t.status = 'pending' AND t.last_user_message_at <= DATE_SUB(NOW(), INTERVAL 60 MINUTE)");
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT t.*, u.avatar AS user_avatar, u.status AS user_status,
            TIMESTAMPDIFF(MINUTE, t.last_user_message_at, NOW()) AS wait_minutes,
            (SELECT COUNT(*) FROM feedback_messages m WHERE m.ticket_id = t.id) AS message_count
       FROM feedback_tickets t
       LEFT JOIN users u ON u.id = t.user_id
       ${whereSql}
       ORDER BY (t.status = 'pending') DESC, t.priority = 'high' DESC, t.last_user_message_at ASC
       LIMIT ? OFFSET ?`,
    [...values, params.pageSize, params.offset]
  );
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM feedback_tickets t ${whereSql}`,
    values
  );
  return { items: rows, total: Number(countRows[0]?.total || 0) };
};

export const getAdminStats = async () => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       SUM(status = 'pending') AS pending,
       SUM(status = 'pending' AND last_user_message_at <= DATE_SUB(NOW(), INTERVAL 60 MINUTE)) AS overdue,
       SUM(status = 'replied') AS replied,
       SUM(status = 'closed') AS closed
     FROM feedback_tickets`
  );
  return {
    pending: Number(rows[0]?.pending || 0),
    overdue: Number(rows[0]?.overdue || 0),
    replied: Number(rows[0]?.replied || 0),
    closed: Number(rows[0]?.closed || 0),
  };
};
