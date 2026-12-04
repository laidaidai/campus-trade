import { Request, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import * as FeedbackModel from '../models/feedbackModel';
import * as AdminModel from '../models/adminModel';
import { createFeedback, replyFeedback, closeFeedback } from '../services/feedbackService';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CATEGORIES: FeedbackModel.FeedbackCategory[] = ['account', 'trade', 'report', 'suggestion', 'other'];
const parseId = (raw: unknown): number | null => {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};
const me = (req: Request) => (req as AuthenticatedRequest).user?.userId as number | undefined;

const canAccess = (
  ticket: FeedbackModel.FeedbackTicketRow,
  req: Request
): boolean => {
  const userId = me(req);
  if (ticket.user_id && userId && ticket.user_id === userId) return true;
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  return !!ticket.access_token && token === ticket.access_token;
};

const adminNameOf = async (adminId: number): Promise<string> => {
  const brief = await AdminModel.findUserBrief(adminId);
  return brief ? String(brief.username) : String(adminId);
};

/** 用户侧：创建反馈工单（登录用户与访客共用） */
export const createTicket = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = me(req) || null;
    const body = req.body || {};
    const category = String(body.category || 'other') as FeedbackModel.FeedbackCategory;
    const subject = String(body.subject || '').trim();
    const content = String(body.content || '').trim();
    const guestUsername = String(body.username || '').trim();
    const guestEmail = String(body.email || '').trim().toLowerCase();

    if (!CATEGORIES.includes(category)) {
      res.status(400).json({ error: '请选择反馈类型' });
      return;
    }
    if (subject.length < 4 || subject.length > 120) {
      res.status(400).json({ error: '反馈主题需为 4-120 个字' });
      return;
    }
    if (content.length < 10 || content.length > 2000) {
      res.status(400).json({ error: '详细说明需为 10-2000 个字' });
      return;
    }

    if (!userId) {
      if (guestUsername.length < 2 || guestUsername.length > 20) {
        res.status(400).json({ error: '请填写 2-20 个字的用户名' });
        return;
      }
      if (!EMAIL_RE.test(guestEmail) || guestEmail.length > 150) {
        res.status(400).json({ error: '请填写有效的联系邮箱，用于接收回复' });
        return;
      }
      if (await FeedbackModel.countRecentGuestByEmail(guestEmail) >= 1) {
        res.status(429).json({ error: '该邮箱 24 小时内已提交过反馈，请查看邮件中的链接继续沟通' });
        return;
      }
    } else {
      if (await FeedbackModel.countOpenByUser(userId) >= 3) {
        res.status(429).json({ error: '您最多同时保留 3 个进行中的反馈，请先查看已有工单的回复' });
        return;
      }
    }

    const { ticket, emailDelivery } = await createFeedback({
      userId,
      username: guestUsername,
      email: guestEmail,
      category,
      subject,
      content,
    });

    res.status(201).json({
      success: true,
      message: '反馈已提交，管理员会尽快回复',
      ticket: {
        id: ticket.id,
        subject: ticket.subject,
        category: ticket.category,
        status: ticket.status,
        access_token: ticket.access_token,
      },
      accessToken: ticket.access_token,
      emailDelivery,
    });
  } catch (error) {
    console.error('[Feedback] 创建工单失败:', error);
    res.status(500).json({ error: '提交反馈失败，请稍后再试' });
  }
};

/** 用户侧：我的工单列表 */
export const listMyTickets = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = me(req);
    if (!userId) { res.status(401).json({ error: '请先登录' }); return; }
    const items = await FeedbackModel.listMine(userId);
    res.json({ success: true, items });
  } catch (error) {
    console.error('[Feedback] 我的工单失败:', error);
    res.status(500).json({ error: '读取反馈列表失败' });
  }
};

/** 用户侧：工单详情（本人或访客 token） */
export const getTicket = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseId(req.params.id);
    if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
    const ticket = await FeedbackModel.findTicket(id);
    if (!ticket) { res.status(404).json({ error: '工单不存在' }); return; }
    if (!canAccess(ticket, req)) {
      res.status(403).json({ error: '无权查看该工单，请使用提交时邮件中的专属链接' });
      return;
    }
    const messages = await FeedbackModel.getMessages(id);
    await FeedbackModel.markUserRead(id);
    res.json({ success: true, ticket, messages });
  } catch (error) {
    console.error('[Feedback] 工单详情失败:', error);
    res.status(500).json({ error: '读取工单失败' });
  }
};

/** 用户侧：继续补充说明 */
export const addUserMessage = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseId(req.params.id);
    const content = String(req.body?.content || '').trim();
    if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
    if (content.length < 2 || content.length > 2000) {
      res.status(400).json({ error: '补充说明需为 2-2000 个字' });
      return;
    }
    const ticket = await FeedbackModel.findTicket(id);
    if (!ticket) { res.status(404).json({ error: '工单不存在' }); return; }
    if (!canAccess(ticket, req)) {
      res.status(403).json({ error: '无权操作该工单' });
      return;
    }

    await FeedbackModel.addMessage({
      ticketId: id,
      senderType: 'user',
      senderId: ticket.user_id || null,
      senderName: ticket.username,
      content,
    });
    await FeedbackModel.markUserFollowUp(id);
    res.json({ success: true, message: '已补充说明，管理员会继续跟进' });
  } catch (error) {
    console.error('[Feedback] 补充说明失败:', error);
    res.status(500).json({ error: '补充说明失败' });
  }
};

/* ===== 管理端 ===== */

export const adminList = async (req: Request, res: Response): Promise<void> => {
  try {
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 20));
    const page = Math.max(1, Number(req.query.page) || 1);
    const { items, total } = await FeedbackModel.listAdmin({
      status: typeof req.query.status === 'string' ? req.query.status : 'all',
      category: typeof req.query.category === 'string' ? req.query.category : 'all',
      priority: typeof req.query.priority === 'string' ? req.query.priority : 'all',
      keyword: typeof req.query.keyword === 'string' ? req.query.keyword.trim() : '',
      overdueOnly: req.query.overdue === '1' || req.query.overdue === 'true',
      pageSize,
      offset: (page - 1) * pageSize,
    });
    res.json({ success: true, items, total, page, pageSize });
  } catch (error) {
    console.error('[Feedback] 管理列表失败:', error);
    res.status(500).json({ error: '读取反馈列表失败' });
  }
};

export const adminStats = async (_req: Request, res: Response): Promise<void> => {
  try {
    res.json({ success: true, stats: await FeedbackModel.getAdminStats() });
  } catch (error) {
    console.error('[Feedback] 统计失败:', error);
    res.status(500).json({ error: '读取反馈统计失败' });
  }
};

export const adminDetail = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseId(req.params.id);
    if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
    const ticket = await FeedbackModel.findTicket(id);
    if (!ticket) { res.status(404).json({ error: '工单不存在' }); return; }
    const messages = await FeedbackModel.getMessages(id);
    await FeedbackModel.markAdminRead(id);
    const user = ticket.user_id ? await AdminModel.findUserBrief(ticket.user_id) : null;
    res.json({ success: true, ticket, messages, user });
  } catch (error) {
    console.error('[Feedback] 管理详情失败:', error);
    res.status(500).json({ error: '读取工单详情失败' });
  }
};

export const adminReply = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseId(req.params.id);
    const content = String(req.body?.content || '').trim();
    if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
    if (content.length < 2 || content.length > 2000) {
      res.status(400).json({ error: '回复内容需为 2-2000 个字' });
      return;
    }
    const ticket = await FeedbackModel.findTicket(id);
    if (!ticket) { res.status(404).json({ error: '工单不存在' }); return; }

    const adminId = me(req)!;
    const adminName = await adminNameOf(adminId);
    const { emailDelivery } = await replyFeedback({ ticket, adminId, adminName, content });
    await AdminModel.logAdminAction(
      adminId,
      adminName,
      'reply_feedback',
      'feedback',
      id,
      `回复反馈工单 #${id}「${ticket.subject}」：${content.slice(0, 120)}${content.length > 120 ? '…' : ''}`
    );
    res.json({ success: true, message: '回复已发送', emailDelivery });
  } catch (error) {
    console.error('[Feedback] 回复失败:', error);
    res.status(500).json({ error: '回复工单失败' });
  }
};

export const adminClose = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseId(req.params.id);
    const note = String(req.body?.note || '').trim().slice(0, 500);
    if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
    const ticket = await FeedbackModel.findTicket(id);
    if (!ticket) { res.status(404).json({ error: '工单不存在' }); return; }
    if (ticket.status === 'closed') {
      res.status(409).json({ error: '该工单已关闭' });
      return;
    }
    const adminId = me(req)!;
    const adminName = await adminNameOf(adminId);
    const { emailDelivery } = await closeFeedback({ ticket, adminId, adminName, note });
    if (note) {
      await FeedbackModel.addMessage({
        ticketId: id,
        senderType: 'system',
        senderId: adminId,
        senderName: `管理员 ${adminName}`,
        content: `工单已关闭：${note}`,
      });
    }
    await AdminModel.logAdminAction(
      adminId,
      adminName,
      'close_feedback',
      'feedback',
      id,
      `关闭反馈工单 #${id}「${ticket.subject}」${note ? `（说明：${note}）` : ''}`
    );
    res.json({ success: true, message: '工单已关闭', emailDelivery });
  } catch (error) {
    console.error('[Feedback] 关闭失败:', error);
    res.status(500).json({ error: '关闭工单失败' });
  }
};

export const adminSetPriority = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseId(req.params.id);
    const priority = String(req.body?.priority || '');
    if (!id || !['normal', 'high'].includes(priority)) {
      res.status(400).json({ error: '参数不合法' });
      return;
    }
    await FeedbackModel.setPriority(id, priority as FeedbackModel.FeedbackPriority);
    res.json({ success: true, message: '优先级已更新' });
  } catch (error) {
    console.error('[Feedback] 优先级更新失败:', error);
    res.status(500).json({ error: '更新优先级失败' });
  }
};
