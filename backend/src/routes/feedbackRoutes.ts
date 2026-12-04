import { Router } from 'express';
import { optionalAuthenticateToken, authenticateToken } from '../middleware/auth';
import { requireFeature } from '../middleware/feature';
import { feedbackLimiter } from '../middleware/rateLimit';
import * as FeedbackController from '../controllers/feedbackController';

const router = Router();

// 创建工单允许未登录访客（被封禁用户申诉入口），登录用户自动识别身份
router.post('/', optionalAuthenticateToken, requireFeature('feedback'), feedbackLimiter, FeedbackController.createTicket);

// 登录用户：我的工单
router.get('/mine', authenticateToken, FeedbackController.listMyTickets);

// 详情与补充说明：本人登录态或访客 token 均可
router.get('/:id', optionalAuthenticateToken, FeedbackController.getTicket);
router.post('/:id/messages', optionalAuthenticateToken, FeedbackController.addUserMessage);

export default router;
