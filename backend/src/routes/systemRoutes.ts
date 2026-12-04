import { Router, Request, Response } from 'express';
import { FEATURE_DEFS, getFeatureFlags } from '../utils/featureFlags';

const router = Router();

/** 公共功能开关：登录页与前台各页启动时读取，用于隐藏/禁用入口 */
router.get('/flags', async (_req: Request, res: Response): Promise<void> => {
  try {
    const flags = await getFeatureFlags();
    res.json({
      success: true,
      flags,
      definitions: FEATURE_DEFS,
    });
  } catch (error) {
    console.error('[System] 读取功能开关失败:', error);
    res.status(500).json({ success: false, error: '读取功能开关失败' });
  }
});

export default router;
