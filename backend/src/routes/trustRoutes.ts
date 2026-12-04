import express from 'express';
import * as TrustController from '../controllers/trustController';
import { authenticateToken } from '../middleware/auth';
import { writeLimiter } from '../middleware/rateLimit';

const router = express.Router();

router.use(authenticateToken);

// 本人信用记录
router.get('/me', TrustController.getMyTrust);

// 信用申诉（restricted/dishonest，一次机会）
router.post('/appeal', writeLimiter, TrustController.submitAppeal);

export default router;