import { Request, Response } from 'express';
import { UserModel, User } from '../models/userModel';
import bcrypt from 'bcryptjs';
import { generateToken } from '../middleware/auth';
import { verifyCode } from '../utils/verificationCode';
import { verifyEmailRealness } from '../utils/emailVerifier';
import { verifyPhoneAccuracy, normalizePhone } from '../utils/phoneVerifier';
import {
  normalizeEmailForDedup,
  extractClientIp,
  sanitizeDeviceFingerprint,
  checkRegistrationAntiAbuse,
  getSecuritySettings,
} from '../utils/antiAbuse';
import { ensurePhoneComplianceForUser } from '../services/phoneComplianceService';
import { assertCanLogin, evaluateRestrictions, formatRestrictionTime, getRestrictionStateForUser } from '../services/userRestrictionService';
import { sendDirectSystemMessage } from '../services/systemNotificationService';
import * as ReviewModel from '../models/reviewModel';
import * as TrustModel from '../models/trustModel';
import * as UploadModel from '../models/uploadModel';
import { MSG } from '../utils/messages';

/**
 * 注册强制要求验证邮箱真实性（MX 域名校验 + 真实邮箱 6 位验证码核验）。
 * 不允许静默跳过，避免虚假邮箱批量注册。
 */
export const isEmailVerificationRequired = (): boolean => true;

export class UserController {
  static async register(req: Request, res: Response): Promise<void> {
    try {
      const {
        username: rawUsername,
        email: rawEmail,
        phone: rawPhone,
        password,
        code,
        deviceFingerprint: rawFingerprint,
      } = req.body;
      const username = typeof rawUsername === 'string' ? rawUsername.trim() : '';
      const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
      const normalizedEmail = normalizeEmailForDedup(email);
      const clientIp = extractClientIp(req);
      const deviceFingerprint = sanitizeDeviceFingerprint(
        rawFingerprint || req.headers['x-device-fingerprint']
      );

      // 验证必填字段（注册无需填写手机号，改在注册后前往个人中心绑定）
      if (!username || !email || !password) {
        res.status(400).json({ error: '请填写完整的注册信息（用户名、真实邮箱与密码）' });
        return;
      }

      // 验证用户名格式
      if (username.length < 3 || username.length > 20) {
        res.status(400).json({ error: '用户名长度必须在3-20个字符之间' });
        return;
      }

      if (!/^[a-zA-Z0-9_\u4e00-\u9fa5]+$/.test(username)) {
        res.status(400).json({ error: '用户名只能包含字母、数字、下划线和中文' });
        return;
      }

      // 注册接口不强制手机号；若调用方可选传入则仍做准确性与唯一性校验
      let phone: string | null = null;
      if (typeof rawPhone === 'string' && rawPhone.trim()) {
        const phoneCheck = verifyPhoneAccuracy(rawPhone);
        if (!phoneCheck.valid || !phoneCheck.normalized) {
          res.status(400).json({ error: phoneCheck.message || '请填写真实有效的 11 位手机号' });
          return;
        }
        phone = phoneCheck.normalized;
      }

      // 校验邮箱真实性（格式 + 拒绝临时/测试域 + 域名 MX 记录核验）
      const emailCheck = await verifyEmailRealness(email);
      if (!emailCheck.valid) {
        res.status(400).json({ error: emailCheck.message || '请填写真实可用的邮箱地址' });
        return;
      }

      // 验证密码强度
      if (password.length < 6) {
        res.status(400).json({ error: '密码长度至少为6位' });
        return;
      }

      if (password.length > 50) {
        res.status(400).json({ error: '密码长度不能超过50位' });
        return;
      }

      // 强制要求填写 6 位数字邮箱验证码（先做基础非空/格式判断，再查重与核销）
      const cleanCode = typeof code === 'string' || typeof code === 'number' ? String(code).trim() : '';
      if (!/^\d{6}$/.test(cleanCode)) {
        res.status(400).json({ error: '请先获取并填写邮箱收到的 6 位验证码' });
        return;
      }

      // 一人一号 & 防批量注册频控（设备指纹 7d / 同 IP 24h）
      const abuseCheck = await checkRegistrationAntiAbuse(clientIp, deviceFingerprint);
      if (!abuseCheck.ok) {
        res.status(429).json({ error: abuseCheck.message || '注册过于频繁，请勿批量注册' });
        return;
      }

      // 并行检查用户名、邮箱、归一化邮箱、（可选）手机号唯一性，同时加密密码
      const [existingUsername, existingEmail, existingNormEmail, existingPhone, hashedPassword] =
        await Promise.all([
          UserModel.findByUsername(username),
          UserModel.findByEmail(email),
          UserModel.findByNormalizedEmail(normalizedEmail),
          phone ? UserModel.findByPhone(phone) : Promise.resolve(null),
          bcrypt.hash(password, 10),
        ]);

      if (existingUsername) {
        res.status(400).json({ error: '用户名已被使用，请换一个' });
        return;
      }

      if (existingEmail || existingNormEmail) {
        res.status(400).json({ error: '该邮箱（或其别名邮箱）已被注册，平台实行一人一号制' });
        return;
      }

      if (existingPhone) {
        res.status(400).json({ error: '该手机号已绑定其他账号，平台实行一人一号制' });
        return;
      }

      // 强制核验一次性邮箱验证码（放在重复校验之后，避免白白消耗一次验证码）
      const codeValid = await verifyCode(email, cleanCode, 'register');
      if (!codeValid) {
        res.status(400).json({ error: '邮箱验证码错误或已过期，请重新获取' });
        return;
      }

      // 新用户随机分配一张预设头像（preset-1~8），用户可在个人中心自行更换
      const avatar = `/uploads/avatars/preset-${Math.floor(Math.random() * 8) + 1}.jpg`;
      const userId = await UserModel.create({
        username,
        email,
        phone,
        password: hashedPassword,
        avatar,
        register_ip: clientIp,
        device_fingerprint: deviceFingerprint,
        normalized_email: normalizedEmail,
      });

      const security = await getSecuritySettings();
      const graceDays = security.phoneGraceDays || 7;
      let phoneDeadline: Date | null = null;

      if (!phone) {
        // 未绑定手机号：立即启动 7 天宽限倒计时并推送系统提醒消息
        const compliance = await ensurePhoneComplianceForUser(userId);
        phoneDeadline = compliance.phoneDeadline ?? null;
      } else {
        // 已带手机号注册时发送普通欢迎消息
        void sendDirectSystemMessage({
          userId,
          category: 'general',
          severity: 'info',
          title: '欢迎加入校园交易！',
          content: `你好 ${username}，欢迎来到校园二手交易平台！你的邮箱与手机号已核验绑定，平台实行「一人一号」诚信交易机制。祝你在校园里淘到心仪好物，交易顺利。`,
          actionUrl: '/',
          actionLabel: '去逛逛好物',
          senderName: '校园交易系统',
        }).catch(() => {});
      }

      // 生成 JWT token
      const token = generateToken(userId);

      res.status(201).json({
        message: MSG.REGISTER_SUCCESS,
        user: {
          id: userId,
          username,
          email,
          phone,
          role: 'user',
          avatar,
          phone_deadline: phoneDeadline,
          must_change_password: false,
        },
        phoneGraceDays: graceDays,
        token
      });
    } catch (error: any) {
      console.error('Registration error:', error);
      
      // 根据错误类型提供具体的错误信息
      let errorMessage: string = MSG.INTERNAL_ERROR;
      let statusCode = 500;
      
      if (error.code === 'ER_DUP_ENTRY') {
        // MySQL 重复键错误
        if (error.message.includes('username')) {
          errorMessage = '用户名已被使用，请换一个';
          statusCode = 400;
        } else if (error.message.includes('email')) {
          errorMessage = '该邮箱已被注册';
          statusCode = 400;
        } else {
          errorMessage = '数据重复，请检查输入信息';
          statusCode = 400;
        }
      } else if (error.code === 'ER_NO_REFERENCED_ROW_2') {
        errorMessage = '数据库引用错误';
      } else if (error.code === 'ER_BAD_FIELD_ERROR') {
        errorMessage = '数据库字段错误';
      } else if (error.code === 'ER_ACCESS_DENIED_ERROR') {
        errorMessage = '数据库访问被拒绝，请检查数据库配置';
      } else if (error.code === 'ECONNREFUSED') {
        errorMessage = '无法连接到数据库，请检查数据库服务状态';
      } else if (error.code === 'ETIMEDOUT') {
        errorMessage = '数据库连接超时';
      } else if (error.code === 'PROTOCOL_CONNECTION_LOST') {
        errorMessage = '数据库连接丢失';
      } else if (error.code === 'ER_CON_COUNT_ERROR') {
        errorMessage = '数据库连接数过多';
      } else if (error.code === 'ER_TOO_MANY_USER_CONNECTIONS') {
        errorMessage = '数据库用户连接数超限';
      } else if (error.code === 'ER_DBACCESS_DENIED_ERROR') {
        errorMessage = '数据库访问权限不足';
      } else if (error.code === 'ER_BAD_DB_ERROR') {
        errorMessage = '数据库不存在';
      } else if (error.code === 'ER_ACCESS_DENIED_ERROR') {
        errorMessage = '数据库用户名或密码错误';
      } else if (error.code === 'ER_HOST_NOT_PRIVILEGED') {
        errorMessage = '数据库主机访问权限不足';
      } else if (error.code === 'ER_CANNOT_CONNECT') {
        errorMessage = '无法连接到数据库服务器';
      } else if (error.code === 'ER_HANDSHAKE_ERROR') {
        errorMessage = '数据库握手失败';
      } else if (error.code === 'ER_UNKNOWN_ERROR') {
        errorMessage = '未知数据库错误';
      } else if (error.code) {
        // 其他数据库错误不暴露细节，避免泄露敏感信息
        errorMessage = '服务器错误，请稍后重试';
        statusCode = 500;
      } else {
        errorMessage = '服务器错误，请稍后重试';
      }
      
      console.error('具体错误信息:', {
        code: error.code,
        errno: error.errno,
        sqlState: error.sqlState,
        message: error.message,
        sql: error.sql
      });
      
      res.status(statusCode).json({ 
        error: errorMessage,
        details: process.env.NODE_ENV === 'development' ? {
          code: error.code,
          errno: error.errno,
          sqlState: error.sqlState,
          message: error.message
        } : undefined
      });
    }
  }

  static async login(req: Request, res: Response): Promise<void> {
    try {
      const { loginId, password } = req.body;

      // 验证必填字段
      if (!loginId || !password) {
        res.status(400).json({ error: MSG.LOGIN_ID_REQUIRED });
        return;
      }

      // 验证输入格式
      if (!loginId.trim()) {
        res.status(400).json({ error: '请输入用户名或邮箱' });
        return;
      }

      if (password.length < 6) {
        res.status(400).json({ error: '密码长度至少为6位' });
        return;
      }

      // 查找用户 (支持邮箱、用户名或手机号登录)
      const trimmedLoginId = loginId.trim();
      let user = await UserModel.findByEmail(trimmedLoginId.toLowerCase());
      if (!user) {
        user = await UserModel.findByUsername(trimmedLoginId);
      }
      if (!user) {
        const cleanPhone = normalizePhone(trimmedLoginId);
        if (/^1\d{10}$/.test(cleanPhone)) {
          user = await UserModel.findByPhone(cleanPhone);
        }
      }

      // 统一提示，避免暴露用户是否存在
      if (!user) {
        res.status(401).json({ error: '用户名/邮箱/手机号或密码错误' });
        return;
      }

      // 验证密码
      const isValidPassword = await bcrypt.compare(password, user.password);
      if (!isValidPassword) {
        res.status(401).json({ error: '用户名/邮箱/手机号或密码错误' });
        return;
      }

      // 封禁或已注销账号在密码验证通过后再拦截：不泄露账号状态给猜密码的人
      const loginBlocked = await assertCanLogin(user.id!);
      if (loginBlocked) {
        res.status(401).json({
          error: `${loginBlocked}，详情已发送至您的注册邮箱，可在登录页「联系管理员」提交申诉`,
        });
        return;
      }
      if (user.status === 'deactivated') {
        res.status(401).json({
          error:
            user.deactivated_reason ||
            '该账号已注销，详情已发送至您的注册邮箱，如有疑问请联系管理员协助恢复',
        });
        return;
      }

      // 登录时实时核验未绑定手机号的宽限状态（若刚到期则当场注销并拒绝登录，未到期则触发系统消息提醒）
      const compliance = await ensurePhoneComplianceForUser(user.id!);
      if (compliance.status === 'deactivated') {
        const cfg = await getSecuritySettings();
        res.status(401).json({
          error: `您的账号已超过 ${cfg.phoneGraceDays || 7} 天未绑定手机号，系统已自动注销并发送邮件通知，请联系管理员协助恢复`,
        });
        return;
      }

      const freshUser = (await UserModel.findById(user.id!)) || user;

      // 生成 JWT token
      const token = generateToken(user.id!);

      res.json({
        message: MSG.LOGIN_SUCCESS,
        user: { 
          id: freshUser.id, 
          username: freshUser.username, 
          email: freshUser.email,
          avatar: freshUser.avatar,
          phone: freshUser.phone,
          role: freshUser.role,
          phone_deadline: freshUser.phone_deadline || null,
          must_change_password: Boolean(freshUser.must_change_password),
        },
        token
      });
    } catch (error: any) {
      console.error('Login error:', error);
      res.status(500).json({ error: MSG.INTERNAL_ERROR });
    }
  }

  static async getProfile(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      const user = await UserModel.findById(userId);
      
      if (!user) {
        res.status(404).json({ error: MSG.USER_NOT_FOUND });
        return;
      }

      // 不返回密码
      const { password, ...userWithoutPassword } = user;
      res.json({ user: userWithoutPassword });
    } catch (error: any) {
      console.error('Get profile error:', error);
      res.status(500).json({ error: MSG.INTERNAL_ERROR });
    }
  }

  /** GET /api/users/me/restrictions — 当前生效的封号/禁言/发布限制，用于前台横幅与按钮禁用 */
  static async getMyRestrictions(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      const state = await getRestrictionStateForUser(userId);
      if (!state) {
        res.status(404).json({ error: MSG.USER_NOT_FOUND });
        return;
      }
      res.json({
        success: true,
        restrictions: {
          banned: {
            active: state.ban.active,
            until: state.ban.until ? formatRestrictionTime(state.ban.until) : null,
            reason: state.ban.reason,
          },
          muted: {
            active: state.mute.active,
            until: state.mute.until ? formatRestrictionTime(state.mute.until) : null,
            reason: state.mute.reason,
          },
          publishBanned: {
            active: state.publish.active,
            until: state.publish.until ? formatRestrictionTime(state.publish.until) : null,
            reason: state.publish.reason,
          },
        },
      });
    } catch (error) {
      console.error('Get restrictions error:', error);
      res.status(500).json({ error: '读取账号限制失败' });
    }
  }

  static async updateProfile(req: Request, res: Response): Promise<void> {
    try {
      const userId = (req as any).user?.userId;
      const { username, email, phone, avatar, code } = req.body;
      const currentUser = await UserModel.findById(userId);

      if (!currentUser) {
        res.status(404).json({ error: MSG.USER_NOT_FOUND });
        return;
      }

      const updates: any = {};

      if (username !== undefined) {
        const name = String(username).trim();
        if (name.length < 3 || name.length > 20) {
          res.status(400).json({ error: '用户名长度必须在3-20个字符之间' });
          return;
        }
        if (!/^[a-zA-Z0-9_\u4e00-\u9fa5]+$/.test(name)) {
          res.status(400).json({ error: '用户名只能包含字母、数字、下划线和中文' });
          return;
        }
        updates.username = name;
      }

      if (email !== undefined) {
        const nextEmail = String(email).trim().toLowerCase();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(nextEmail) || nextEmail.length > 254) {
          res.status(400).json({ error: '邮箱格式不正确' });
          return;
        }

        // 邮箱变更必须重新验证新邮箱，不能借资料更新绕过验证码
        if (nextEmail !== String(currentUser.email || '').toLowerCase() && isEmailVerificationRequired()) {
          if (!code) {
            res.status(400).json({ error: '修改邮箱需要先获取新邮箱验证码' });
            return;
          }
          const valid = await verifyCode(nextEmail, String(code), 'register');
          if (!valid) {
            res.status(400).json({ error: '邮箱验证码错误或已过期' });
            return;
          }
        }
        updates.email = nextEmail;
      }

      if (phone !== undefined) {
        const rawPhone = phone === null ? '' : String(phone).trim();
        if (!rawPhone) {
          if (currentUser.phone) {
            res.status(400).json({ error: '已绑定的手机号不可清空，如需更换请直接填写新手机号' });
            return;
          }
        } else {
          const phoneCheck = verifyPhoneAccuracy(rawPhone);
          if (!phoneCheck.valid || !phoneCheck.normalized) {
            res.status(400).json({ error: phoneCheck.message || '手机号格式不正确' });
            return;
          }
          const existingPhoneOwner = await UserModel.findByPhone(phoneCheck.normalized);
          if (existingPhoneOwner && existingPhoneOwner.id !== userId) {
            res.status(400).json({ error: '该手机号已绑定其他账号，平台实行一人一号制' });
            return;
          }
          updates.phone = phoneCheck.normalized;
        }
      }

      if (avatar !== undefined) {
        if (avatar === null || avatar === '') {
          updates.avatar = null;
        } else {
          const avatarPath = String(avatar).trim();
          const match = avatarPath.match(/^\/uploads\/avatars\/([A-Za-z0-9._-]+)$/);
          if (!match) {
            res.status(400).json({ error: '头像地址不合法' });
            return;
          }
          const filename = match[1];
          // 系统预设头像只用于注册/后台重置，个人资料不允许主动切换
          if (filename.startsWith('preset-')) {
            res.status(403).json({ error: '不能切换系统预设头像，请上传你自己的图片' });
            return;
          }
          const ownerId = await UploadModel.getUploadOwner(filename, 'avatars');
          if (ownerId === null || ownerId !== Number(userId)) {
            res.status(403).json({ error: '只能使用你自己上传的头像图片' });
            return;
          }
          updates.avatar = avatarPath;
        }
      }

      // 检查用户名和邮箱是否已被其他用户使用
      if (updates.username) {
        const existingUser = await UserModel.findByUsername(updates.username);
        if (existingUser && existingUser.id !== userId) {
          res.status(400).json({ error: '用户名已被使用，请换一个' });
          return;
        }
      }

      if (updates.email) {
        const existingUser = await UserModel.findByEmail(updates.email);
        if (existingUser && existingUser.id !== userId) {
          res.status(400).json({ error: '邮箱已被使用，请换一个' });
          return;
        }
      }

      const wasMissingPhone = !currentUser.phone;
      let updated: boolean;
      try {
        updated = await UserModel.updateProfile(userId, updates);
      } catch (error: any) {
        if (error?.code === 'ER_DUP_ENTRY') {
          const message = String(error?.message || '');
          res.status(400).json({
            error: message.includes('username') ? '用户名已被使用，请换一个' : '邮箱已被使用，请换一个'
          });
          return;
        }
        throw error;
      }

      if (!updated) {
        res.status(400).json({ error: MSG.NO_CHANGES });
        return;
      }

      if (wasMissingPhone && updates.phone) {
        void sendDirectSystemMessage({
          userId,
          category: 'phone_reminder',
          severity: 'info',
          title: '手机号绑定成功，商品展示与账号权限已全面开启',
          content: `您已成功绑定手机号 ${String(updates.phone).replace(/(\d{3})\d{4}(\d{4})/, '$1****$2')}，账号自动注销倒计时已取消；您已发布或后续发布的闲置商品现已正常对外展示，感谢您的配合。`,
          actionUrl: '/profile?menu=products',
          actionLabel: '查看我的发布',
          relatedType: 'user',
          relatedId: userId,
          senderName: '校园交易安全中心',
        }).catch(() => {});
      }

      const user = await UserModel.findById(userId);
      if (!user) {
        res.status(404).json({ error: MSG.USER_NOT_FOUND });
        return;
      }
      const { password, ...userWithoutPassword } = user;

      res.json({
        message: MSG.PROFILE_UPDATED,
        user: userWithoutPassword
      });
    } catch (error: any) {
      console.error('Update profile error:', error);
      res.status(500).json({ error: MSG.INTERNAL_ERROR });
    }
  }

  static async getAllUsers(req: Request, res: Response): Promise<void> {
    try {
      const users = await UserModel.findAll();
      res.json({ users });
    } catch (error: any) {
      console.error('Get users error:', error);
      res.status(500).json({ error: MSG.INTERNAL_ERROR });
    }
  }

  static async getUserById(req: Request, res: Response): Promise<void> {
    try {
      const userId = Number(req.params.id);
      
      if (!Number.isInteger(userId) || userId <= 0) {
        res.status(400).json({ 
          success: false, 
          error: MSG.INVALID_USER_ID 
        });
        return;
      }

      const user = await UserModel.findById(userId);
      
      if (!user) {
        res.status(404).json({ 
          success: false, 
          error: MSG.USER_NOT_FOUND 
        });
        return;
      }

      // 公开接口只返回安全字段，不暴露邮箱和手机号
      const { password, email, phone, ...publicInfo } = user;
      const [rating, trustInfo] = await Promise.all([
        ReviewModel.getUserRating(userId),
        TrustModel.getPublicTrustInfo(userId),
      ]);

      res.json({
        success: true,
        data: {
          ...publicInfo,
          ...rating,
          // 信用公示（隐私最小化）：仅等级、近180天已裁决纠纷数与申诉状态
          trust: {
            ...trustInfo,
            trust_level_label: TrustModel.TRUST_LEVEL_LABELS[trustInfo.trust_level],
          },
        }
      });
    } catch (error: any) {
      console.error('Get user by ID error:', error);
      res.status(500).json({ 
        success: false, 
        error: MSG.INTERNAL_ERROR 
      });
    }
  }

  /**
   * 某个用户收到的评价列表（公开）
   * GET /api/users/:id/reviews?limit=&offset=
   */
  static async getUserReviews(req: Request, res: Response): Promise<void> {
    try {
      const userId = Number(req.params.id);
      if (!Number.isInteger(userId) || userId <= 0) {
        res.status(400).json({ success: false, error: '无效的用户ID' });
        return;
      }

      const limit = Number(req.query.limit) || 20;
      const offset = Number(req.query.offset) || 0;
      const requesterId = Number((req as any).user?.userId);
      const [reviews, rating, pendingCount] = await Promise.all([
        ReviewModel.getUserReviews(userId, limit, offset),
        ReviewModel.getUserRating(userId),
        requesterId === userId ? ReviewModel.getPendingReviewCount(userId) : Promise.resolve(0)
      ]);

      res.json({
        success: true,
        data: reviews,
        rating,
        total: rating.rating_count,
        ...(requesterId === userId ? { pending_count: pendingCount } : {})
      });
    } catch (error: any) {
      console.error('Get user reviews error:', error);
      res.status(500).json({ success: false, error: '获取评价列表失败' });
    }
  }

  static async changePassword(req: Request, res: Response): Promise<void> {    try {
      const userId = (req as any).user?.userId;
      const { current_password, new_password } = req.body as { current_password?: string; new_password?: string };

      if (!current_password || !new_password) {
        res.status(400).json({ error: MSG.CURRENT_PASSWORD_REQUIRED });
        return;
      }
      if (new_password.length < 6) {
        res.status(400).json({ error: MSG.NEW_PASSWORD_TOO_SHORT });
        return;
      }

      const user = await UserModel.findById(userId);
      if (!user) {
        res.status(404).json({ error: MSG.USER_NOT_FOUND });
        return;
      }

      // 需要包含密码，使用单独查询
      const fullUser = await UserModel.findByUsername(user.username);
      if (!fullUser) {
        res.status(404).json({ error: MSG.USER_NOT_FOUND });
        return;
      }

      const ok = await bcrypt.compare(current_password, fullUser.password);
      if (!ok) {
        res.status(400).json({ error: MSG.CURRENT_PASSWORD_WRONG });
        return;
      }

      const hashed = await bcrypt.hash(new_password, 12);
      const updated = await UserModel.updatePassword(userId, hashed);
      if (!updated) {
        res.status(500).json({ error: MSG.PASSWORD_UPDATE_FAILED });
        return;
      }
      res.json({ message: MSG.PASSWORD_UPDATED });
    } catch (error: any) {
      console.error('Update password error:', error);
      res.status(500).json({ error: MSG.INTERNAL_ERROR });
    }
  }
}