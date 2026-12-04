import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import pool from '../config/database';
import { isSmtpConfigured, sendAccountNotificationEmail } from '../utils/emailService';

const KEYS = {
  minutes: 'reply_reminder_minutes',
  feedbackEnabled: 'feedback_reminder_enabled',
  chatEnabled: 'chat_reminder_enabled',
  alertEmails: 'feedback_alert_emails',
  lastRunAt: 'reply_reminder_last_run',
  lastResult: 'reply_reminder_last_result',
};

const CATEGORY_LABELS: Record<string, string> = {
  account: '账号问题',
  trade: '交易纠纷',
  report: '内容举报',
  suggestion: '功能建议',
  other: '其他',
};

export interface ReplyReminderSettings {
  minutes: number;
  feedbackEnabled: boolean;
  chatEnabled: boolean;
  alertEmails: string;
  lastRunAt: string | null;
  lastResult: string | null;
  smtpConfigured: boolean;
}

const readSettings = async (): Promise<Record<string, string>> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN (?, ?, ?, ?, ?, ?)',
    [KEYS.minutes, KEYS.feedbackEnabled, KEYS.chatEnabled, KEYS.alertEmails, KEYS.lastRunAt, KEYS.lastResult]
  );
  const map: Record<string, string> = {};
  for (const row of rows) map[String(row.setting_key)] = String(row.setting_value ?? '');
  return map;
};

export const getReplyReminderSettings = async (): Promise<ReplyReminderSettings> => {
  const map = await readSettings();
  const minutes = Number(map[KEYS.minutes] || 60);
  return {
    minutes: Number.isFinite(minutes) ? Math.min(1440, Math.max(15, minutes)) : 60,
    feedbackEnabled: (map[KEYS.feedbackEnabled] ?? '1') === '1',
    chatEnabled: (map[KEYS.chatEnabled] ?? '1') === '1',
    alertEmails: map[KEYS.alertEmails] || '',
    lastRunAt: map[KEYS.lastRunAt] || null,
    lastResult: map[KEYS.lastResult] || null,
    smtpConfigured: isSmtpConfigured(),
  };
};

const setSetting = async (key: string, value: string, updatedBy: number | null): Promise<void> => {
  await pool.query(
    `INSERT INTO system_settings (setting_key, setting_value, updated_by)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
    [key, value, updatedBy]
  );
};

const normalizeEmails = (raw: unknown): string => {
  const list = String(raw || '')
    .split(/[,，;；\s]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  const invalid = list.filter((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  if (invalid.length) throw new Error(`邮箱格式不正确：${invalid.slice(0, 3).join('、')}`);
  return Array.from(new Set(list)).slice(0, 10).join(',');
};

export const saveReplyReminderSettings = async (
  input: Record<string, unknown>,
  updatedBy: number | null
): Promise<ReplyReminderSettings> => {
  const current = await getReplyReminderSettings();
  const minutesRaw = input.minutes !== undefined ? Number(input.minutes) : current.minutes;
  if (!Number.isFinite(minutesRaw) || minutesRaw < 15 || minutesRaw > 1440) {
    const error: any = new Error('提醒阈值需在 15-1440 分钟之间');
    error.statusCode = 400;
    throw error;
  }
  let alertEmails = current.alertEmails;
  try {
    alertEmails = normalizeEmails(input.alertEmails !== undefined ? input.alertEmails : current.alertEmails);
  } catch (error: any) {
    error.statusCode = 400;
    throw error;
  }

  await setSetting(KEYS.minutes, String(Math.round(minutesRaw)), updatedBy);
  await setSetting(KEYS.feedbackEnabled, input.feedbackEnabled === undefined ? (current.feedbackEnabled ? '1' : '0') : (input.feedbackEnabled ? '1' : '0'), updatedBy);
  await setSetting(KEYS.chatEnabled, input.chatEnabled === undefined ? (current.chatEnabled ? '1' : '0') : (input.chatEnabled ? '1' : '0'), updatedBy);
  await setSetting(KEYS.alertEmails, alertEmails, updatedBy);
  return getReplyReminderSettings();
};

const resolveAlertRecipients = async (configured: string): Promise<string[]> => {
  const manual = String(configured || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (manual.length) return manual;

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT email FROM users
      WHERE role IN ('admin','super_admin') AND status = 'active'
        AND email IS NOT NULL AND TRIM(email) != ''
      LIMIT 20`
  );
  return rows.map((row) => String(row.email)).filter(Boolean);
};

const markReminder = async (source: 'feedback' | 'chat', refId: number, recipientKey: string): Promise<boolean> => {
  const [res] = await pool.query<ResultSetHeader>(
    `INSERT IGNORE INTO reply_reminders (source, ref_id, recipient_key) VALUES (?, ?, ?)`,
    [source, refId, recipientKey]
  );
  return Number(res.affectedRows || 0) > 0;
};

const recipientRecentlyReminded = async (recipientKey: string): Promise<boolean> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt FROM reply_reminders
      WHERE recipient_key = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 6 HOUR)`,
    [recipientKey]
  );
  return Number(rows[0]?.cnt || 0) > 0;
};

/** 反馈工单：只提醒管理员，多张工单合并为一封摘要 */
const sweepFeedback = async (minutes: number, recipients: string[]) => {
  const [tickets] = await pool.query<RowDataPacket[]>(
    `SELECT id, username, subject, category, priority, last_user_message_at,
            TIMESTAMPDIFF(MINUTE, last_user_message_at, NOW()) AS wait_minutes
       FROM feedback_tickets
      WHERE status = 'pending'
        AND last_user_message_at <= DATE_SUB(NOW(), INTERVAL ${minutes} MINUTE)
        AND (reminded_at IS NULL OR reminded_at < last_user_message_at)
      ORDER BY last_user_message_at ASC
      LIMIT 50`
  );
  if (!tickets.length || !recipients.length) return { tickets: 0, emails: 0 };

  const groups = new Map<string, RowDataPacket[]>();
  for (const recipient of recipients) {
    if (await recipientRecentlyReminded(recipient)) continue;
    const picked: RowDataPacket[] = [];
    for (const ticket of tickets) {
      const inserted = await markReminder('feedback', Number(ticket.id), recipient);
      if (inserted) picked.push(ticket);
    }
    if (picked.length) groups.set(recipient, picked);
  }

  let emails = 0;
  for (const [recipient, picked] of groups) {
    const oldest = Math.max(...picked.map((t) => Number(t.wait_minutes || 0)));
    const lines = picked.slice(0, 8).map((ticket) => {
      const id = Number(ticket.id);
      const category = CATEGORY_LABELS[String(ticket.category)] || '其他';
      const priority = String(ticket.priority) === 'high' ? '【高优先级】' : '';
      return `#${id} ${priority}[${category}] ${String(ticket.subject)}（${String(ticket.username)}，已等待 ${Number(ticket.wait_minutes)} 分钟）`;
    });
    if (picked.length > 8) lines.push(`……另有 ${picked.length - 8} 条，请前往后台查看`);
    const result = await sendAccountNotificationEmail({
      to: recipient,
      subject: `【待回复】${picked.length} 条用户反馈已超过 ${minutes} 分钟未回复`,
      title: '有用户反馈正在等待回复',
      severity: oldest >= minutes * 2 ? 'warning' : 'info',
      reasonTag: '未回复提醒 · 反馈工单',
      content: [
        '以下反馈工单超过设定时间仍未收到管理员回复：',
        ...lines,
        '请尽快进入后台「用户反馈」查看并回复，避免用户等待过久。',
      ].join('\n'),
      actionUrl: '/admin/feedback?status=pending',
      actionLabel: '前往处理反馈',
    });
    if (result.ok) emails += 1;
    // 邮件失败时保留 reminded_at，避免每 10 分钟重复轰炸；管理员可在设置页手动重跑
    for (const ticket of picked) {
      await pool.query('UPDATE feedback_tickets SET reminded_at = NOW() WHERE id = ?', [ticket.id]);
    }
  }
  return { tickets: groups.size ? Array.from(groups.values()).reduce((sum, list) => sum + list.length, 0) : 0, emails };
};

/** 站内私信：最后一条消息超过阈值且对方未回复，提醒收件人 */
const sweepChat = async (minutes: number) => {
  const [messages] = await pool.query<RowDataPacket[]>(
    `SELECT m.id, m.conversation_id, m.sender_id, m.receiver_id, m.content, m.created_at,
            TIMESTAMPDIFF(MINUTE, m.created_at, NOW()) AS wait_minutes,
            ru.username AS receiver_name, ru.email AS receiver_email,
            su.username AS sender_name,
            p.title AS product_title
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       JOIN users ru ON ru.id = m.receiver_id
       JOIN users su ON su.id = m.sender_id
       LEFT JOIN products p ON p.id = c.product_id
      WHERE m.created_at <= DATE_SUB(NOW(), INTERVAL ${minutes} MINUTE)
        AND m.type <> 'order'
        AND ru.status = 'active'
        AND ru.email IS NOT NULL AND TRIM(ru.email) != ''
        AND m.id = (SELECT MAX(m2.id) FROM messages m2 WHERE m2.conversation_id = m.conversation_id)
        AND NOT EXISTS (
          SELECT 1 FROM messages r
           WHERE r.conversation_id = m.conversation_id
             AND r.sender_id = m.receiver_id
             AND r.created_at > m.created_at
        )
      ORDER BY m.created_at ASC
      LIMIT 100`,
    [minutes]
  );
  if (!messages.length) return { messages: 0, emails: 0 };

  const groups = new Map<string, RowDataPacket[]>();
  for (const message of messages) {
    const email = String(message.receiver_email).toLowerCase();
    if (await recipientRecentlyReminded(email)) continue;
    const inserted = await markReminder('chat', Number(message.id), email);
    if (!inserted) continue;
    const list = groups.get(email) || [];
    list.push(message);
    groups.set(email, list);
  }

  let emails = 0;
  for (const [email, list] of groups) {
    const lines = list.slice(0, 5).map((message) =>
      `「${String(message.product_title || '商品会话')}」${String(message.sender_name)}：${String(message.content).slice(0, 60)}（已等待 ${Number(message.wait_minutes)} 分钟）`
    );
    if (list.length > 5) lines.push(`……另有 ${list.length - 5} 条会话，请前往消息中心查看`);
    const result = await sendAccountNotificationEmail({
      to: email,
      subject: `【未回复提醒】${list.length} 条站内消息已超过 ${minutes} 分钟未回复`,
      title: '有站内消息等待您回复',
      severity: 'info',
      reasonTag: '未回复提醒 · 站内私信',
      content: [
        `您好，${String(list[0].receiver_name)}：`,
        '以下消息已发送给您并等待回复：',
        ...lines,
        '及时回复有助于顺利完成交易；如已线下沟通，可忽略本提醒。',
      ].join('\n'),
      actionUrl: `/messages?conversation=${Number(list[0].conversation_id)}`,
      actionLabel: '前往消息中心回复',
    });
    if (result.ok) emails += 1;
  }
  return { messages: Array.from(groups.values()).reduce((sum, list) => sum + list.length, 0), emails };
};

export interface ReplyReminderResult {
  feedbackTickets: number;
  chatMessages: number;
  emails: number;
  smtpConfigured: boolean;
  at: string;
}

/** 执行一次巡检；manual 仅用于后台按钮，不改变节流规则 */
export const runReplyReminderSweep = async (_options?: { manual?: boolean }): Promise<ReplyReminderResult> => {
  const settings = await getReplyReminderSettings();
  const now = new Date();
  const at = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  const result: ReplyReminderResult = {
    feedbackTickets: 0,
    chatMessages: 0,
    emails: 0,
    smtpConfigured: settings.smtpConfigured,
    at,
  };

  if (!settings.smtpConfigured) {
    await setSetting(KEYS.lastRunAt, at, null);
    await setSetting(KEYS.lastResult, 'SMTP 未配置，跳过提醒', null);
    return result;
  }

  if (settings.feedbackEnabled) {
    const recipients = await resolveAlertRecipients(settings.alertEmails);
    const feedback = await sweepFeedback(settings.minutes, recipients);
    result.feedbackTickets = feedback.tickets;
    result.emails += feedback.emails;
  }
  if (settings.chatEnabled) {
    const chat = await sweepChat(settings.minutes);
    result.chatMessages = chat.messages;
    result.emails += chat.emails;
  }

  const summary = `反馈 ${result.feedbackTickets} 条 / 私信 ${result.chatMessages} 条 / 邮件 ${result.emails} 封`;
  await setSetting(KEYS.lastRunAt, at, null);
  await setSetting(KEYS.lastResult, summary, null);
  if (result.emails > 0) console.log(`⏰ 未回复提醒已发送：${summary}`);
  return result;
};

let reminderTimer: NodeJS.Timeout | null = null;

export const startReplyReminderScheduler = (): void => {
  if (reminderTimer) return;
  const run = () => {
    runReplyReminderSweep().catch((error) => console.error('[ReplyReminder] 巡检失败:', error));
  };
  setTimeout(run, 60 * 1000);
  reminderTimer = setInterval(run, 10 * 60 * 1000);
  console.log('⏰ 未回复邮件提醒巡检已启动（每 10 分钟）');
};
