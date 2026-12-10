import { Router } from 'express';
import { authenticateToken, requireAdmin, requireSuperAdmin } from '../middleware/auth';
import { AdminController } from '../controllers/adminController';
import * as FeedbackController from '../controllers/feedbackController';

// 管理后台：全部路由要求登录 + 管理员（admin / super_admin）；角色授予与撤销仅超级管理员可调用
const router = Router();

router.use(authenticateToken, requireAdmin);

router.get('/stats', AdminController.getStats);

router.get('/users', AdminController.listUsers);
// 用户增删改：仅超级管理员可执行（创建/编辑/删除）
router.post('/users', requireSuperAdmin, AdminController.createUser);
router.put('/users/:id', requireSuperAdmin, AdminController.updateUser);
router.delete('/users/:id', requireSuperAdmin, AdminController.removeUser);
router.get('/users/:id', AdminController.getUserDetail);
// 用户处置（封号/禁言/禁止发布）仅超级管理员可执行
router.patch('/users/:id/status', requireSuperAdmin, AdminController.setUserStatus);
router.put('/users/:id/restrictions', requireSuperAdmin, AdminController.setUserRestriction);
router.delete('/users/:id/restrictions/:type', requireSuperAdmin, AdminController.clearUserRestriction);
router.patch('/users/:id/role', requireSuperAdmin, AdminController.setUserRole);
router.post('/users/:id/reset-password', AdminController.resetUserPassword);
router.post('/users/:id/reset-avatar', AdminController.resetUserAvatar);
router.post('/users/:id/notify', AdminController.notifyUser);

router.get('/products', AdminController.listProducts);
router.get('/products/:id', AdminController.getProductDetail);
router.patch('/products/:id/status', AdminController.setProductStatus);
router.patch('/products/:id/hidden', AdminController.setProductHidden);

router.get('/orders', AdminController.listOrders);
router.get('/orders/:id', AdminController.getOrderDetail);
router.get('/orders/:id/note', AdminController.getOrderNote);
router.put('/orders/:id/note', AdminController.saveOrderNote);

router.get('/disputes', AdminController.listDisputes);
router.get('/disputes/:id', AdminController.getDisputeDetail);
router.put('/disputes/:id', AdminController.updateDispute);
// 裁决履行核实（确认触发信用回升 / 驳回履行声明）
router.put('/disputes/:id/fulfillment', AdminController.handleDisputeFulfillment);
// 用户信用分级：面板 / 手动调整 / 申诉队列与复核
router.get('/users/:id/trust', AdminController.getUserTrust);
router.put('/users/:id/trust', AdminController.setUserTrust);
router.get('/trust/appeals', AdminController.listTrustAppeals);
router.put('/trust/appeals/:id', AdminController.reviewTrustAppeal);

router.get('/categories', AdminController.listCategories);
router.post('/categories', AdminController.createCategory);
router.patch('/categories/:id', AdminController.updateCategory);
router.delete('/categories/:id', AdminController.deleteCategory);

router.get('/reviews', AdminController.listReviews);
router.get('/reviews/summary', AdminController.reviewSummary);
router.delete('/reviews/:id', AdminController.deleteReview);
router.post('/reviews/:id/warn', AdminController.warnReview);

router.get('/notifications', AdminController.listNotifications);
router.post('/notifications', AdminController.createNotification);
router.delete('/notifications/:id', AdminController.deleteNotification);
router.get('/notifications/phone-risk', AdminController.getPhoneRiskSummary);
router.post('/notifications/sweep-phone', AdminController.sweepPhoneCompliance);

router.get('/settings/security', AdminController.getSecuritySettings);
router.put('/settings/security', AdminController.saveSecuritySettings);
router.get('/settings/features', AdminController.getFeatureSettings);
router.put('/settings/features', requireSuperAdmin, AdminController.saveFeatureSettings);
router.get('/settings/reminders', AdminController.getReminderSettings);
router.put('/settings/reminders', requireSuperAdmin, AdminController.saveReminderSettings);
router.post('/settings/reminders/run', requireSuperAdmin, AdminController.runReminderSweep);

router.get('/conversations', AdminController.listConversations);
router.get('/conversations/:id/messages', AdminController.getConversationMessages);

// 用户反馈工单：所有管理员可查看与回复
router.get('/feedback/stats', FeedbackController.adminStats);
router.get('/feedback', FeedbackController.adminList);
router.get('/feedback/:id', FeedbackController.adminDetail);
router.post('/feedback/:id/reply', FeedbackController.adminReply);
router.post('/feedback/:id/close', FeedbackController.adminClose);
router.patch('/feedback/:id/priority', FeedbackController.adminSetPriority);

router.get('/files', AdminController.listFiles);
router.delete('/files/:id', AdminController.deleteFile);

router.get('/logs', AdminController.listLogs);
router.get('/logs/:id', AdminController.getLogDetail);
router.post('/logs/:id/revert', requireSuperAdmin, AdminController.revertLog);

router.get('/ai/settings', AdminController.getAiSettings);
router.put('/ai/settings', AdminController.saveAiSettings);
router.post('/ai/test', AdminController.testAiConnection);

router.get('/export/:type', AdminController.exportCsv);

export default router;
