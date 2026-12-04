import express from 'express';
import * as OrderController from '../controllers/orderController';
import * as DisputeController from '../controllers/disputeController';
import { authenticateToken } from '../middleware/auth';
import { requireFeature } from '../middleware/feature';
import { writeLimiter } from '../middleware/rateLimit';

const router = express.Router();

// 所有订单路由都需要认证
router.use(authenticateToken);

// 创建订单
router.post('/', requireFeature('trade'), writeLimiter, OrderController.createOrder);

// 获取我的订单列表（买家或卖家）
router.get('/my', OrderController.getMyOrders);

// 获取订单详情
router.get('/:id', OrderController.getOrderById);

// 更新订单状态
router.patch('/:id/status', OrderController.updateOrderStatus);

// 取消订单
router.patch('/:id/cancel', OrderController.cancelOrder);

// 买家确认线下交易风险提示
router.post('/:id/risk-ack', writeLimiter, OrderController.ackOrderRisk);

// 交易凭证：双方上传（每单最多6张，只增不删）
router.post('/:id/evidence', writeLimiter, OrderController.addOrderEvidence);

// 证据包导出（PDF：订单+时间线+聊天摘要+凭证+裁决书）
router.get('/:id/evidence-pack', OrderController.exportEvidencePack);

// 完成后评价对方
router.post('/:id/review', requireFeature('review'), writeLimiter, OrderController.createReview);

// 订单纠纷：用户发起平台介入、补充说明、撤销
router.post('/:id/disputes', writeLimiter, DisputeController.createDispute);
router.post('/:id/disputes/:disputeId/messages', writeLimiter, DisputeController.addDisputeMessage);
router.patch('/:id/disputes/:disputeId/cancel', writeLimiter, DisputeController.cancelDispute);

// 裁决履行：义务方标记已履行 / 对方确认履行（触发信用回升）
router.post('/:id/disputes/:disputeId/fulfillment/claim', writeLimiter, DisputeController.claimFulfillment);
router.post('/:id/disputes/:disputeId/fulfillment/confirm', writeLimiter, DisputeController.confirmFulfillment);

export default router;

