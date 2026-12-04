import { Router } from 'express';
import { UserController } from '../controllers/userController';
import { authenticateToken, optionalAuthenticateToken } from '../middleware/auth';
import { requireFeature } from '../middleware/feature';
import { authLimiter } from '../middleware/rateLimit';

const router = Router();

// 公开路由
router.post('/register', requireFeature('registration'), authLimiter, UserController.register);
router.post('/login', authLimiter, UserController.login);

// 需要认证的路由（必须放在动态路由之前）
router.get('/profile', authenticateToken, UserController.getProfile);
router.get('/me/restrictions', authenticateToken, UserController.getMyRestrictions);
router.put('/profile', authenticateToken, UserController.updateProfile);
router.put('/profile/password', authenticateToken, UserController.changePassword);

// 公开路由：用户收到的评价列表（放在 /:id 之前，语义更清晰）
router.get('/:id/reviews', optionalAuthenticateToken, UserController.getUserReviews);

// 动态路由（必须放在最后，避免拦截其他路由）
router.get('/:id', UserController.getUserById); // 获取用户信息（公开）

export default router;