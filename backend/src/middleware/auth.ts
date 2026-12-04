import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { UserModel } from '../models/userModel';
import { MSG } from '../utils/messages';

// 验证JWT密钥环境变量
if (!process.env.JWT_SECRET) {
  throw new Error('缺少必需的环境变量: JWT_SECRET\n请在 .env 文件中配置 JWT_SECRET');
}

const JWT_SECRET = process.env.JWT_SECRET;

import { ensurePhoneComplianceForUser } from '../services/phoneComplianceService';
import { clearExpiredRestrictions, evaluateRestrictions, formatRestrictionTime } from '../services/userRestrictionService';

const userStillExists = async (userId: number): Promise<{ ok: boolean; reason?: string; message?: string }> => {
  const user = await UserModel.findById(userId);
  if (!user) return { ok: false };
  // 封禁到期先清理，再按剩余限制判断
  const restrictions = evaluateRestrictions(user);
  if (restrictions.expired.length) {
    await clearExpiredRestrictions(user);
  }
  if (restrictions.ban.active) {
    return {
      ok: false,
      reason: 'banned',
      message: `账号已被封禁至 ${formatRestrictionTime(restrictions.ban.until)}${
        restrictions.ban.reason ? `（原因：${restrictions.ban.reason}）` : ''
      }，如有疑问请联系管理员`,
    };
  }
  if (user.status === 'deactivated') {
    return {
      ok: false,
      reason: 'deactivated',
      message: user.deactivated_reason || '账号已注销，如有疑问请联系管理员',
    };
  }
  // 活跃普通用户未绑定手机号且已过宽限截止时间时即时触发注销
  if (user.role === 'user' && !user.phone && user.phone_deadline && new Date(user.phone_deadline).getTime() <= Date.now()) {
    const check = await ensurePhoneComplianceForUser(userId);
    if (check.status === 'deactivated') {
      return {
        ok: false,
        reason: 'deactivated',
        message: '您的账号已超过宽限期未绑定手机号，系统已自动注销，请联系管理员处理',
      };
    }
  }
  return { ok: true };
};

export interface AuthenticatedRequest extends Request {
  user?: { userId: number };
}

export const generateToken = (userId: number): string => {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: '24h' });
};

export const authenticateToken = (req: Request, res: Response, next: NextFunction): void => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    res.status(401).json({ error: MSG.TOKEN_REQUIRED });
    return;
  }

  jwt.verify(token, JWT_SECRET, (err: any, decoded: any) => {
    if (err) {
      // token 无效或过期必须用 401（前端依赖 401 清登录态跳登录页）；
      // 403 保留给业务层"已登录但无权限"的场景，不能混用
      res.status(401).json({ error: MSG.TOKEN_INVALID });
      return;
    }

    const userId = Number(decoded?.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(401).json({ error: MSG.TOKEN_REQUIRED });
      return;
    }

    void (async () => {
      try {
        const exists = await userStillExists(userId);
        if (!exists.ok) {
          res.status(401).json({
            error:
              exists.reason === 'banned'
                ? exists.message || '账号已被封禁，如有疑问请联系管理员'
                : exists.reason === 'deactivated'
                  ? exists.message || '账号已注销，如有疑问请联系管理员'
                  : '账号不存在或已注销，请重新登录'
          });
          return;
        }
        (req as AuthenticatedRequest).user = { userId };
        next();
      } catch (error) {
        console.error('校验登录用户失败:', error);
        res.status(500).json({ error: '认证服务暂时不可用' });
      }
    })();
  });
};

/**
 * 可选认证中间件：公开接口用（如商品详情页识别访问者是否为卖家本人或管理员）。
 * 有合法有效 token 时注入 req.user；无 token 或 token 无效时静默放行，不拦截游客访问。
 */
export const optionalAuthenticateToken = (req: Request, _res: Response, next: NextFunction): void => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    next();
    return;
  }

  jwt.verify(token, JWT_SECRET, (err: any, decoded: any) => {
    if (err) {
      next();
      return;
    }
    const userId = Number(decoded?.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      next();
      return;
    }
    (req as AuthenticatedRequest).user = { userId };
    next();
  });
};

/**
 * 管理员守卫：必须挂在 authenticateToken 之后。
 * 角色判定只认数据库 users.role，不信任请求携带的任何字段。
 * 普通管理员与超级管理员都可进入后台；角色授予/撤销由 requireSuperAdmin 单独收口。
 */
export const requireAdmin = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user?.userId;
    const user = await UserModel.findById(userId as number);
    if (!user || !['admin', 'super_admin'].includes(String((user as any).role))) {
      res.status(403).json({ error: '需要管理员权限' });
      return;
    }
    next();
  } catch (error) {
    console.error('校验管理员身份失败:', error);
    res.status(500).json({ error: '认证服务暂时不可用' });
  }
};

/**
 * 超级管理员守卫：只允许 users.role='super_admin'。
 * 用于管理员身份的授予与撤销，普通管理员仍保留后台其余权限。
 */
export const requireSuperAdmin = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user?.userId;
    const user = await UserModel.findById(userId as number);
    if (!user || (user as any).role !== 'super_admin') {
      res.status(403).json({ error: '仅超级管理员可以执行此操作' });
      return;
    }
    next();
  } catch (error) {
    console.error('校验超级管理员身份失败:', error);
    res.status(500).json({ error: '认证服务暂时不可用' });
  }
};