import crypto from 'crypto';
import * as FeedbackModel from '../models/feedbackModel';
import { UserModel } from '../models/userModel';
import { sendDirectSystemMessage } from './systemNotificationService';
import { sendAccountNotificationEmail } from '../utils/emailService';

const CATEGORY_LABELS: Record<FeedbackModel.FeedbackCategory, string> = {
  account: '账号问题',
  trade: '交易纠纷',
  report: '内容举报',
  suggestion: '功能建议',
  other: '其他',
};

export const feedbackCategoryLabel = (category: string): string =>
  CATEGORY_LABELS[category as FeedbackModel.FeedbackCategory] || '其他';

const feedbackLink = (ticket: FeedbackModel.FeedbackTicketRow): string =>
  `/feedback?ticket=${ticket.id}${ticket.access_token ? `&token=${ticket.access_token}` : ''}`;

/** 创建工单：登录用户自动带账号邮箱；访客必须提供用户名与邮箱，并返回一次性 token */
export const createFeedback = async (input: {
  userId?: number | null;
  username?: string;
  email?: string;
  category: FeedbackModel.FeedbackCategory;
  subject: string;
  content: string;
}): Promise<{ ticket: FeedbackModel.FeedbackTicketRow; emailDelivery?: unknown }> => {
  let userId = input.userId || null;
  let username = String(input.username || '').trim();
  let email = String(input.email || '').trim().toLowerCase();

  if (userId) {
    const user = await UserModel.findById(userId);
    if (!user) throw new Error('账号不存在');
    username = user.username;
    email = String(user.email || '').trim().toLowerCase();
  }

  const token = userId ? null : crypto.randomBytes(24).toString('hex');
  const ticket = await FeedbackModel.createTicket({
    userId,
    username,
    contactEmail: email,
    category: input.category,
    subject: input.subject,
    content: input.content,
    accessToken: token,
  });

  await FeedbackModel.addMessage({
    ticketId: ticket.id,
    senderType: 'user',
    senderId: userId,
    senderName: username,
    content: input.content,
  });

  // 建单确认邮件：访客靠邮件里的 token 回来查看回复
  let emailDelivery: unknown;
  if (email) {
    emailDelivery = await sendAccountNotificationEmail({
      to: email,
      subject: `已收到您的反馈：${ticket.subject}`,
      title: '您的反馈已提交成功',
      severity: 'info',
      reasonTag: `工单 #${ticket.id} · ${feedbackCategoryLabel(ticket.category)}`,
      content: [
        `您好，${username || '同学'}：`,
        `平台已收到您的反馈「${ticket.subject}」，管理员会尽快处理，通常 1 个工作日内回复。`,
        userId
          ? '回复会同步发送到站内消息中心，您也可以随时在「意见反馈」查看进度。'
          : '请妥善保存本邮件中的专属链接，凭链接可查看管理员回复并继续补充说明。',
      ].join('\n'),
      actionUrl: feedbackLink(ticket),
      actionLabel: '查看反馈进度',
    });
  }

  return { ticket, emailDelivery };
};

/** 管理员回复工单：写入线程、站内通知 + 邮件、状态置为已回复 */
export const replyFeedback = async (input: {
  ticket: FeedbackModel.FeedbackTicketRow;
  adminId: number;
  adminName: string;
  content: string;
}): Promise<{ message: FeedbackModel.FeedbackMessageRow; emailDelivery?: unknown }> => {
  const { ticket } = input;
  const message = await FeedbackModel.addMessage({
    ticketId: ticket.id,
    senderType: 'admin',
    senderId: input.adminId,
    senderName: `管理员 ${input.adminName}`,
    content: input.content,
  });
  await FeedbackModel.markAdminReply(ticket.id);

  let emailDelivery: unknown;
  if (ticket.user_id) {
    const notif = await sendDirectSystemMessage({
      userId: ticket.user_id,
      category: 'general',
      severity: 'info',
      title: `您的反馈已收到回复：${ticket.subject}`,
      content: [
        `您好，${ticket.username}：`,
        `管理员已回复您的反馈「${ticket.subject}」：`,
        input.content,
        '如仍有疑问，可在「意见反馈」中继续补充说明。',
      ].join('\n'),
      actionUrl: feedbackLink(ticket),
      actionLabel: '查看完整回复',
      relatedType: 'feedback',
      relatedId: ticket.id,
      senderId: input.adminId,
      senderName: `管理员 ${input.adminName}`,
      forceEmail: true,
      awaitEmail: true,
      emailReasonTag: `工单 #${ticket.id} 已回复`,
      emailSubject: `您的反馈已收到回复：${ticket.subject}`,
      emailContent: [
        `您好，${ticket.username}：`,
        `管理员已回复您的反馈「${ticket.subject}」：`,
        input.content,
        '如仍有疑问，可在「意见反馈」中继续补充说明。',
      ].join('\n'),
      emailActionUrl: feedbackLink(ticket),
      emailActionLabel: '查看完整回复',
    });
    emailDelivery = notif.emailDelivery;
  } else {
    emailDelivery = await sendAccountNotificationEmail({
      to: ticket.contact_email,
      subject: `您的反馈已收到回复：${ticket.subject}`,
      title: '管理员已回复您的反馈',
      severity: 'info',
      reasonTag: `工单 #${ticket.id} 已回复`,
      content: [
        `您好，${ticket.username}：`,
        `管理员已回复您的反馈「${ticket.subject}」：`,
        input.content,
        '凭本邮件中的专属链接可继续查看并补充说明。',
      ].join('\n'),
      actionUrl: feedbackLink(ticket),
      actionLabel: '查看完整回复',
    });
  }

  return { message, emailDelivery };
};

/** 关闭工单并通知提交人 */
export const closeFeedback = async (input: {
  ticket: FeedbackModel.FeedbackTicketRow;
  adminId: number;
  adminName: string;
  note?: string | null;
}): Promise<{ emailDelivery?: unknown }> => {
  const { ticket } = input;
  await FeedbackModel.closeTicket(ticket.id);
  const note = String(input.note || '').trim();

  let emailDelivery: unknown;
  if (ticket.user_id) {
    const notif = await sendDirectSystemMessage({
      userId: ticket.user_id,
      category: 'general',
      severity: 'info',
      title: `您的反馈已关闭：${ticket.subject}`,
      content: [
        `您好，${ticket.username}：`,
        `您的反馈「${ticket.subject}」（工单 #${ticket.id}）已由管理员关闭。`,
        note ? `关闭说明：${note}` : '',
        '如问题仍未解决，可重新提交反馈。',
      ].filter(Boolean).join('\n'),
      actionUrl: feedbackLink(ticket),
      actionLabel: '查看工单',
      relatedType: 'feedback',
      relatedId: ticket.id,
      senderId: input.adminId,
      senderName: `管理员 ${input.adminName}`,
      forceEmail: true,
      emailReasonTag: `工单 #${ticket.id} 已关闭`,
    });
    emailDelivery = notif.emailDelivery;
  } else if (ticket.contact_email) {
    emailDelivery = await sendAccountNotificationEmail({
      to: ticket.contact_email,
      subject: `您的反馈已关闭：${ticket.subject}`,
      title: '您的反馈工单已关闭',
      severity: 'info',
      reasonTag: `工单 #${ticket.id} 已关闭`,
      content: [
        `您好，${ticket.username}：`,
        `您的反馈「${ticket.subject}」（工单 #${ticket.id}）已由管理员关闭。`,
        note ? `关闭说明：${note}` : '',
        '如问题仍未解决，可重新提交反馈。',
      ].filter(Boolean).join('\n'),
      actionUrl: feedbackLink(ticket),
      actionLabel: '查看工单',
    });
  }

  return { emailDelivery };
};
