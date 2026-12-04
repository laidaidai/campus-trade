import { Request, Response } from 'express';
import { UserModel } from '../models/userModel';
import bcrypt from 'bcryptjs';
import {
  sendVerificationEmail,
  sendAccountNotificationEmail,
  isSmtpConfigured,
} from '../utils/emailService';
import { verifyEmailRealness } from '../utils/emailVerifier';
import { normalizeEmailForDedup } from '../utils/antiAbuse';
import { MSG } from '../utils/messages';
import {
  generateCode,
  saveCode,
  deleteCode,
  verifyCode,
  getRemainingCooldown
} from '../utils/verificationCode';

export class AuthController {
  /**
   * 发送验证码
   * POST /api/auth/send-code
   */
  static async sendVerificationCode(req: Request, res: Response): Promise<void> {
    try {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const type = req.body?.type;

      // 验证必填字段
      if (!rawEmail || !type) {
        res.status(400).json({ error: '请输入邮箱和验证类型' });
        return;
      }

      // 验证类型
      if (type !== 'register' && type !== 'reset-password') {
        res.status(400).json({ error: '无效的验证类型' });
        return;
      }

      // 注册前先校验邮箱真实性（格式 + 拦截临时/测试域 + DNS MX 记录核验）
      if (type === 'register') {
        const realness = await verifyEmailRealness(rawEmail);
        if (!realness.valid) {
          res.status(400).json({ error: realness.message || '请填写真实可用的邮箱地址' });
          return;
        }
      } else {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(rawEmail)) {
          res.status(400).json({ error: '邮箱格式不正确' });
          return;
        }
      }

      if (!isSmtpConfigured()) {
        res.status(503).json({ error: '邮件服务暂未配置，暂时无法发送验证码，请联系管理员' });
        return;
      }

      // 检查发送冷却时间
      const cooldown = await getRemainingCooldown(rawEmail, type);
      if (cooldown > 0) {
        res.status(429).json({
          error: `发送过于频繁，请 ${cooldown} 秒后再试`,
          cooldown
        });
        return;
      }

      // 如果是注册，检查邮箱及归一化邮箱（防 +alias / 加点马甲）是否已存在
      if (type === 'register') {
        const normalizedEmail = normalizeEmailForDedup(rawEmail);
        const [existingUser, existingNorm] = await Promise.all([
          UserModel.findByEmail(rawEmail),
          UserModel.findByNormalizedEmail(normalizedEmail),
        ]);
        if (existingUser || existingNorm) {
          res.status(400).json({ error: '该邮箱（或其别名邮箱）已被注册，平台实行一人一号制，请直接登录' });
          return;
        }
      }

      // 如果是找回密码，检查邮箱是否存在
      if (type === 'reset-password') {
        const user = await UserModel.findByEmail(rawEmail);
        if (!user) {
          res.status(404).json({ error: '该邮箱未注册，请先注册账号' });
          return;
        }
      }

      // 生成并暂存验证码
      const code = generateCode();
      const saved = await saveCode(rawEmail, code, type);
      if (!saved) {
        res.status(429).json({ error: '发送过于频繁，请稍后再试' });
        return;
      }

      // 真实投递验证邮件；投递失败立即撤销记录，避免用户被白白锁住 60 秒冷却
      const sendResult = await sendVerificationEmail(rawEmail, code, type);
      if (!sendResult.ok) {
        await deleteCode(rawEmail, type).catch(() => {});
        const status = sendResult.invalidRecipient ? 400 : 500;
        res.status(status).json({
          error: sendResult.message || '邮件发送失败，请检查邮箱地址是否正确',
          message: sendResult.message || '邮件发送失败，请检查邮箱地址是否正确'
        });
        return;
      }

      res.json({
        message: '验证码已发送至您的邮箱，请注意查收',
        email: rawEmail,
        expiresIn: 300 // 5分钟
      });
    } catch (error: any) {
      console.error('Send code error:', error);
      res.status(500).json({
        error: '服务器错误，请稍后重试',
        message: '服务器错误，请稍后重试'
      });
    }
  }

  /**
   * 验证验证码 (可选的独立验证接口)
   * POST /api/auth/verify-code
   */
  static async verifyVerificationCode(req: Request, res: Response): Promise<void> {
    try {
      const { email, code, type } = req.body;

      if (!email || !code || !type) {
        res.status(400).json({ error: MSG.VERIFY_PARAMS_REQUIRED });
        return;
      }

      const isValid = await verifyCode(email, code, type);

      if (!isValid) {
        res.status(400).json({ error: MSG.CODE_INVALID });
        return;
      }

      res.json({ message: MSG.VERIFY_SUCCESS });
    } catch (error) {
      console.error('Verify code error:', error);
      res.status(500).json({ error: MSG.INTERNAL_ERROR });
    }
  }

  /**
   * 重置密码
   * POST /api/auth/reset-password
   */
  static async resetPassword(req: Request, res: Response): Promise<void> {
    try {
      const { email, code, newPassword } = req.body;

      // 验证必填字段
      if (!email || !code || !newPassword) {
        res.status(400).json({ error: MSG.RESET_PARAMS_REQUIRED });
        return;
      }

      // 验证密码长度
      if (newPassword.length < 6) {
        res.status(400).json({ error: MSG.PASSWORD_TOO_SHORT });
        return;
      }

      // 验证验证码
      const isValid = await verifyCode(email, code, 'reset-password');
      if (!isValid) {
        res.status(400).json({ error: MSG.CODE_INVALID });
        return;
      }

      // 查找用户
      const user = await UserModel.findByEmail(email);
      if (!user) {
        res.status(404).json({ error: MSG.USER_NOT_FOUND });
        return;
      }

      // 加密新密码
      const hashedPassword = await bcrypt.hash(newPassword, 12);

      // 更新密码并清除强制改密标记
      await UserModel.updatePassword(user.id!, hashedPassword, false);

      // 异步发送密码已重置的安全回执邮件（若非本人操作可及时察觉）
      void sendAccountNotificationEmail({
        to: user.email,
        subject: '【校园交易】您的账号密码已通过邮箱验证重置',
        title: '账号密码已成功重置',
        content: [
          `您好，${user.username}：`,
          '您的校园交易账号已通过邮箱验证码完成密码重置，现在可以使用新密码登录。',
          '如果本次操作并非您本人发起，您的邮箱可能存在安全风险，请立即修改邮箱密码并联系校园管理员协助冻结账号。',
        ].join('\n'),
        severity: 'warning',
        senderName: '校园交易安全中心',
        reasonTag: '账号密码变更安全回执',
        actionUrl: '/auth',
        actionLabel: '前往登录校园交易',
      }).catch(() => {});

      res.json({ message: MSG.RESET_SUCCESS });
    } catch (error) {
      console.error('Reset password error:', error);
      res.status(500).json({ error: MSG.INTERNAL_ERROR });
    }
  }
}
