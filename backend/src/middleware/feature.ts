import { NextFunction, Request, Response } from 'express';
import { FeatureKey, isFeatureEnabled } from '../utils/featureFlags';

const LABELS: Record<FeatureKey, string> = {
  registration: '账号注册',
  publish: '商品发布',
  trade: '下单交易',
  chat: '站内私信',
  review: '交易评价',
  feedback: '用户反馈',
  ai: 'AI 助手',
};

/**
 * 平台功能开关闸门：挂在写接口上，前端隐藏入口只是体验，后端才是最终限制。
 */
export const requireFeature = (key: FeatureKey) => {
  return async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (await isFeatureEnabled(key)) {
        next();
        return;
      }
      res.status(403).json({
        success: false,
        code: 'FEATURE_DISABLED',
        error: `「${LABELS[key]}」功能已暂时关闭，请稍后再试或联系管理员`,
        message: `「${LABELS[key]}」功能已暂时关闭`,
      });
    } catch (error) {
      console.error('[FeatureGate] 校验失败:', error);
      next(error);
    }
  };
};
