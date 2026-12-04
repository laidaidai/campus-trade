import { RowDataPacket } from 'mysql2/promise';
import pool from '../config/database';
import * as SystemNotificationModel from '../models/systemNotificationModel';
import {
  broadcastSystemNotification,
  emitSystemNotificationToUser,
} from '../config/socket';
import {
  sendAccountNotificationEmail,
  NotificationEmailHighlight,
} from '../utils/emailService';

export {
  NotificationCategory,
  NotificationScope,
  NotificationSeverity,
  ALLOWED_NOTIFICATION_CATEGORIES,
  CreateSystemNotificationInput,
} from '../models/systemNotificationModel';

export interface EmailDeliverySummary {
  attempted: boolean;
  sent: boolean;
  reason?: 'cannot_login_fallback' | 'forced';
  to?: string;
  error?: string;
}

export interface SendDirectSystemMessageInput
  extends Omit<SystemNotificationModel.CreateSystemNotificationInput, 'scope'> {
  userId: number;
  /** 强制同步发送邮件（如密码重置、解封恢复、24h 注销紧急预警、管理员手动勾选发邮件） */
  forceEmail?: boolean;
  /** 目标用户处于无法登录状态（banned / deactivated）时是否自动改由邮箱投递，默认 true */
  emailOnUnreachable?: boolean;
  /** 是否等待邮件发送完成并返回结果（管理后台操作设为 true 以便展示投递反馈） */
  awaitEmail?: boolean;
  /** 可选自定义邮件标题（默认使用 title） */
  emailSubject?: string;
  /** 可选自定义邮件正文（默认使用 content） */
  emailContent?: string;
  /** 邮件顶部状态标签 */
  emailReasonTag?: string;
  /** 邮件高亮凭据卡片（例如管理员重置后的新初始密码） */
  emailHighlightBox?: NotificationEmailHighlight;
  /** 邮件内操作按钮路径（无法登录用户默认不附带需登录页面按钮） */
  emailActionUrl?: string | null;
  emailActionLabel?: string | null;
}

export interface DirectSystemMessageResult extends SystemNotificationModel.SystemNotificationRow {
  emailDelivery?: EmailDeliverySummary;
}

const maskEmailAddress = (email: string): string => {
  const [name, domain] = String(email).split('@');
  if (!name || !domain) return email;
  const visible = name.length <= 2 ? name[0] : name.slice(0, 2);
  return `${visible}***@${domain}`;
};

const UNREACHABLE_STATUSES = new Set(['banned', 'deactivated']);

/**
 * 统一发送定向系统消息：
 * 1. 写入站内系统消息表 + Socket 实时推送给在线用户；
 * 2. 若目标用户当前无法登录系统（已封禁 / 已注销）或调用方指定 forceEmail，
 *    自动同步通过邮件发送至其注册邮箱，确保重要通知与凭据不丢失。
 */
export const sendDirectSystemMessage = async (
  input: SendDirectSystemMessageInput
): Promise<DirectSystemMessageResult> => {
  const {
    forceEmail = false,
    emailOnUnreachable = true,
    awaitEmail = false,
    emailSubject,
    emailContent,
    emailReasonTag,
    emailHighlightBox,
    emailActionUrl,
    emailActionLabel,
    ...dbInput
  } = input;

  const row = await SystemNotificationModel.createSystemNotification({
    ...dbInput,
    scope: 'direct',
    userId: input.userId,
  });

  // 查询用户当前状态与邮箱，决定是否走在线推送或邮件兜底
  const [userRows] = await pool.query<RowDataPacket[]>(
    'SELECT email, status FROM users WHERE id = ? LIMIT 1',
    [input.userId]
  );
  const targetUser = userRows[0];
  const userStatus = String(targetUser?.status || 'active');
  const userEmail = targetUser?.email ? String(targetUser.email).trim() : '';
  const cannotLogin = UNREACHABLE_STATUSES.has(userStatus);

  // 仅当用户当前仍可登录时推送站内 Socket
  if (!cannotLogin) {
    void emitSystemNotificationToUser(input.userId, row);
  }

  const shouldSendEmail = Boolean(forceEmail) || (emailOnUnreachable && cannotLogin);
  if (!shouldSendEmail) {
    return { ...row, emailDelivery: { attempted: false, sent: false } };
  }

  const triggerReason: 'cannot_login_fallback' | 'forced' = cannotLogin
    ? 'cannot_login_fallback'
    : 'forced';

  const resolvedReasonTag =
    emailReasonTag ||
    (cannotLogin
      ? userStatus === 'banned'
        ? '账号已封禁无法登录 · 邮件直达通知'
        : '账号已注销无法登录 · 邮件直达通知'
      : '重要账号安全通知');

  // 无法登录的用户默认不展示需要登录态才能打开的站内跳转按钮，避免点击后报错
  const resolvedActionUrl =
    emailActionUrl !== undefined ? emailActionUrl : cannotLogin ? null : row.action_url;
  const resolvedActionLabel =
    emailActionLabel !== undefined ? emailActionLabel : cannotLogin ? null : row.action_label;

  const sendPromise = (async (): Promise<EmailDeliverySummary> => {
    if (!userEmail) {
      return {
        attempted: true,
        sent: false,
        reason: triggerReason,
        error: '该用户未绑定有效邮箱地址',
      };
    }
    const mailRes = await sendAccountNotificationEmail({
      to: userEmail,
      subject: emailSubject || row.title,
      title: row.title,
      content: emailContent || row.content,
      severity: row.severity,
      senderName: row.sender_name,
      reasonTag: resolvedReasonTag,
      highlightBox: emailHighlightBox,
      actionUrl: resolvedActionUrl,
      actionLabel: resolvedActionLabel,
    });
    return {
      attempted: true,
      sent: mailRes.ok,
      reason: triggerReason,
      to: maskEmailAddress(userEmail),
      error: mailRes.ok ? undefined : mailRes.message || '邮件发送失败',
    };
  })();

  if (awaitEmail) {
    const emailDelivery = await sendPromise;
    return { ...row, emailDelivery };
  }

  void sendPromise.catch((err) => {
    console.error(`[SystemNotification] 异步邮件投递异常 (user #${input.userId}):`, err);
  });
  return {
    ...row,
    emailDelivery: {
      attempted: true,
      sent: false,
      reason: triggerReason,
      to: userEmail ? maskEmailAddress(userEmail) : undefined,
    },
  };
};

/**
 * 统一发布全站系统公告：写入数据库 + 实时广播给所有在线用户
 */
export const publishBroadcastAnnouncement = async (
  input: Omit<SystemNotificationModel.CreateSystemNotificationInput, 'scope' | 'userId'>
) => {
  const row = await SystemNotificationModel.createSystemNotification({
    ...input,
    scope: 'broadcast',
    userId: null,
    category: input.category || 'announcement',
  });
  void broadcastSystemNotification(row);
  return row;
};
