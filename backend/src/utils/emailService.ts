import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

// 验证必需的环境变量
const requiredEmailEnvVars = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS'];

const getMissingEmailEnvVars = (): string[] =>
  requiredEmailEnvVars.filter((varName) => !process.env[varName]);

const initialMissing = getMissingEmailEnvVars();
if (initialMissing.length > 0) {
  console.warn(`⚠️  警告: 缺少邮件服务环境变量: ${initialMissing.join(', ')}`);
  console.warn('   邮件功能将无法使用，请在 .env 文件中配置 SMTP 相关变量');
}

export const isSmtpConfigured = (): boolean => getMissingEmailEnvVars().length === 0;

// 邮件配置
const buildEmailConfig = () => {
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  return {
    host: process.env.SMTP_HOST!,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER!,
      pass: process.env.SMTP_PASS!,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
  };
};

// 创建邮件传输对象
let transporter: Transporter | null = null;

/**
 * 获取邮件传输器
 */
export const getMailTransporter = (): Transporter => {
  if (!transporter) {
    transporter = nodemailer.createTransport(buildEmailConfig());
  }
  return transporter;
};

export interface SendEmailResult {
  ok: boolean;
  /** 未配置 SMTP 或收件人无有效邮箱时跳过 */
  skipped?: boolean;
  /** 收件箱本身不可达/被拒收（客户端应修正邮箱，返回 400） */
  invalidRecipient?: boolean;
  message?: string;
}

export interface NotificationEmailHighlight {
  label: string;
  value: string;
  hint?: string;
}

export interface SendAccountNotificationEmailInput {
  to: string;
  subject: string;
  title: string;
  content: string;
  severity?: 'info' | 'warning' | 'danger';
  senderName?: string;
  reasonTag?: string;
  highlightBox?: NotificationEmailHighlight;
  actionUrl?: string | null;
  actionLabel?: string | null;
}

const escapeHtml = (input: string): string =>
  String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const resolveActionHref = (actionUrl?: string | null): string | null => {
  if (!actionUrl) return null;
  const trimmed = String(actionUrl).trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (!trimmed.startsWith('/')) return null;
  const base = (process.env.FRONTEND_URL || 'http://localhost:5199').replace(/\/+$/, '');
  return `${base}${trimmed}`;
};

const formatNowZh = (): string => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const classifyEmailError = (error: any): SendEmailResult => {
  const rawMsg = String(error?.message || error || '');
  const respCode = Number(error?.responseCode || 0);
  console.error('❌ 邮件发送失败:', rawMsg);

  const isRecipientError =
    respCode === 550 ||
    respCode === 551 ||
    respCode === 553 ||
    /550|553|no such user|user not found|mailbox not found|mailbox unavailable|recipient address rejected|invalid address|bad address/i.test(
      rawMsg
    );

  if (isRecipientError) {
    return {
      ok: false,
      invalidRecipient: true,
      message: '该邮箱地址不存在或无法收信，请检查后重试',
    };
  }

  if (error?.code === 'ETIMEDOUT' || error?.code === 'ESOCKET') {
    console.error('   错误类型: 连接超时，请检查 SMTP 服务器配置');
  } else if (error?.code === 'EAUTH' || respCode === 535) {
    console.error('   错误类型: SMTP 认证失败，请检查 SMTP_USER 和 SMTP_PASS 授权码');
  }

  return {
    ok: false,
    message: '邮件发送失败，请稍后重试',
  };
};

/**
 * 发送系统/账号安全通知邮件（用于无法登录系统兜底、重置密码下发、解封通知、注销预警等）
 */
export const sendAccountNotificationEmail = async (
  input: SendAccountNotificationEmailInput
): Promise<SendEmailResult> => {
  const to = String(input.to || '').trim();
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return { ok: false, skipped: true, invalidRecipient: true, message: '用户未配置有效邮箱地址' };
  }

  if (!isSmtpConfigured()) {
    const missing = getMissingEmailEnvVars();
    console.warn('⚠️ SMTP 未配置，跳过通知邮件发送，缺少环境变量:', missing.join(', '));
    return { ok: false, skipped: true, message: '邮件服务暂未配置' };
  }

  try {
    const mailer = getMailTransporter();
    const sender = process.env.SMTP_USER!;
    const severity = input.severity || 'info';
    const palette =
      severity === 'danger'
        ? { badgeBg: '#fff1f0', badgeColor: '#cf1322', border: '#ffccc7', boxBg: '#fff5f5', valueColor: '#cf1322', btnBg: '#cf1322' }
        : severity === 'warning'
          ? { badgeBg: '#fff7e6', badgeColor: '#d46b08', border: '#ffd591', boxBg: '#fffbe6', valueColor: '#ad4e00', btnBg: '#d46b08' }
          : { badgeBg: '#fff5f7', badgeColor: '#e00b41', border: '#ffd4df', boxBg: '#fff5f7', valueColor: '#e00b41', btnBg: '#e00b41' };

    const safeTitle = escapeHtml(input.title);
    const safeSender = escapeHtml(input.senderName || '校园交易安全中心');
    const safeReasonTag = input.reasonTag ? escapeHtml(input.reasonTag) : '';
    const paragraphsHtml = String(input.content || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => `<p class="body-line">${escapeHtml(line)}</p>`)
      .join('');

    const highlightHtml = input.highlightBox
      ? `
        <div class="highlight-box" style="background:${palette.boxBg};border:1px solid ${palette.border};">
          <div class="highlight-label">${escapeHtml(input.highlightBox.label)}</div>
          <div class="highlight-value" style="color:${palette.valueColor};">${escapeHtml(input.highlightBox.value)}</div>
          ${input.highlightBox.hint ? `<div class="highlight-hint">${escapeHtml(input.highlightBox.hint)}</div>` : ''}
        </div>
      `
      : '';

    const resolvedHref = resolveActionHref(input.actionUrl);
    const actionHtml = resolvedHref
      ? `
        <div class="action-wrap">
          <a class="action-btn" href="${escapeHtml(resolvedHref)}" style="background:${palette.btnBg};">
            ${escapeHtml(input.actionLabel || '前往校园交易查看')}
          </a>
        </div>
      `
      : '';

    const subject = input.subject.startsWith('【')
      ? input.subject
      : `【Campus Trade】${input.subject}`;

    const mailOptions = {
      from: `"校园交易平台" <${sender}>`,
      to,
      subject,
      html: `
        <!DOCTYPE html>
        <html lang="zh-CN">
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif; background: #f7f7f7; margin: 0; padding: 24px 16px; color: #222222; }
            .container { max-width: 580px; margin: 0 auto; background: #ffffff; border: 1px solid #ebebeb; border-radius: 16px; overflow: hidden; box-shadow: 0 6px 24px rgba(34,34,34,0.06); }
            .header { background: #ffffff; border-bottom: 1px solid #f0f0f0; padding: 26px 32px 20px; }
            .brand { color: #e00b41; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; margin: 0 0 10px; }
            .reason-tag { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; margin-bottom: 10px; }
            .header h1 { margin: 0; font-size: 20px; font-weight: 700; color: #222222; line-height: 1.4; }
            .content { padding: 26px 32px 30px; }
            .body-line { margin: 0 0 12px; font-size: 14px; line-height: 1.75; color: #444444; }
            .highlight-box { border-radius: 12px; padding: 18px 20px; text-align: center; margin: 20px 0; }
            .highlight-label { font-size: 12px; color: #666666; margin-bottom: 8px; }
            .highlight-value { font-size: 24px; font-weight: 700; letter-spacing: 2px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; word-break: break-all; }
            .highlight-hint { font-size: 12px; color: #717171; margin-top: 10px; line-height: 1.6; }
            .action-wrap { margin: 24px 0 8px; text-align: center; }
            .action-btn { display: inline-block; padding: 11px 26px; border-radius: 999px; color: #ffffff !important; text-decoration: none; font-size: 14px; font-weight: 600; }
            .meta { margin-top: 22px; padding-top: 14px; border-top: 1px dashed #ececec; font-size: 12px; color: #888888; line-height: 1.7; }
            .footer { background: #fafafa; border-top: 1px solid #f0f0f0; padding: 16px 32px; text-align: center; color: #999999; font-size: 12px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <p class="brand">CAMPUS TRADE · 校园交易</p>
              ${safeReasonTag ? `<span class="reason-tag" style="background:${palette.badgeBg};color:${palette.badgeColor};">${safeReasonTag}</span>` : ''}
              <h1>${safeTitle}</h1>
            </div>
            <div class="content">
              ${paragraphsHtml}
              ${highlightHtml}
              ${actionHtml}
              <div class="meta">
                <div>发送方：${safeSender}</div>
                <div>发送时间：${formatNowZh()}</div>
                <div>提示：为了保障您的账号与资金安全，请妥善保管账号凭据，勿向他人泄露密码或验证码。</div>
              </div>
            </div>
            <div class="footer">
              系统自动发送，请勿直接回复 · © 2026 校园交易平台
            </div>
          </div>
        </body>
        </html>
      `,
    };

    const sendMailPromise = mailer.sendMail(mailOptions);
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('邮件发送超时(15秒)')), 15000);
    });

    const info = await Promise.race([sendMailPromise, timeoutPromise]);

    if (Array.isArray(info.rejected) && info.rejected.length > 0) {
      console.error('❌ 通知邮件被收件服务器拒收:', info.rejected, info.response);
      return {
        ok: false,
        invalidRecipient: true,
        message: '该邮箱地址不存在或拒收邮件',
      };
    }

    console.log(`✅ 通知邮件发送成功 -> ${to} (${subject})`, info.messageId);
    return { ok: true };
  } catch (error: any) {
    return classifyEmailError(error);
  }
};

/**
 * 发送验证码邮件
 * @param to 收件人邮箱
 * @param code 验证码
 * @param type 邮件类型: register | reset-password
 */
export const sendVerificationEmail = async (
  to: string,
  code: string,
  type: 'register' | 'reset-password' = 'register'
): Promise<SendEmailResult> => {
  try {
    if (!isSmtpConfigured()) {
      const missing = getMissingEmailEnvVars();
      console.error('❌ SMTP未配置，无法发送邮件。缺少环境变量:', missing.join(', '));
      return { ok: false, message: '邮件服务暂未配置，请联系管理员' };
    }

    const mailer = getMailTransporter();
    const sender = process.env.SMTP_USER!;

    const typeTexts = {
      register: {
        subject: '【校园交易平台】注册邮箱验证码',
        title: '验证你的邮箱，完成账号注册',
        desc: '你正在注册校园交易平台账号，请将下方 6 位验证码填回注册页完成邮箱真实性验证：',
      },
      'reset-password': {
        subject: '【校园交易平台】找回密码验证码',
        title: '找回密码安全验证',
        desc: '你正在重置校园交易平台账号密码，你的 6 位验证码是：',
      },
    };

    const text = typeTexts[type];

    const mailOptions = {
      from: `"校园交易平台" <${sender}>`,
      to,
      subject: text.subject,
      html: `
        <!DOCTYPE html>
        <html lang="zh-CN">
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif; background: #f7f7f7; margin: 0; padding: 24px 16px; color: #222222; }
            .container { max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #ebebeb; border-radius: 16px; overflow: hidden; box-shadow: 0 6px 24px rgba(34,34,34,0.06); }
            .header { background: #ffffff; border-bottom: 1px solid #f0f0f0; padding: 26px 32px 20px; }
            .brand { color: #e00b41; font-size: 13px; font-weight: 700; letter-spacing: 0.08em; margin: 0 0 8px; }
            .header h1 { margin: 0; font-size: 20px; font-weight: 700; color: #222222; }
            .content { padding: 28px 32px 32px; }
            .desc { margin: 0 0 22px; font-size: 14px; line-height: 1.7; color: #555555; }
            .code-box { background: #fff5f7; border: 1px solid #ffd4df; border-radius: 12px; padding: 20px; text-align: center; margin: 0 0 22px; }
            .code { font-size: 34px; font-weight: 700; color: #e00b41; letter-spacing: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
            .tips { color: #717171; font-size: 13px; line-height: 1.75; margin: 0; }
            .tips p { margin: 4px 0; }
            .footer { background: #fafafa; border-top: 1px solid #f0f0f0; padding: 16px 32px; text-align: center; color: #999999; font-size: 12px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <p class="brand">CAMPUS TRADE · 校园交易</p>
              <h1>${text.title}</h1>
            </div>
            <div class="content">
              <p class="desc">${text.desc}</p>
              <div class="code-box">
                <div class="code">${code}</div>
              </div>
              <div class="tips">
                <p>验证码 <strong>5 分钟内</strong>有效，且仅限本次使用。</p>
                <p>为了账号安全，请勿将验证码透露给他人；若非本人操作，请忽略此邮件。</p>
              </div>
            </div>
            <div class="footer">
              系统自动发送，请勿直接回复 · © 2026 校园交易平台
            </div>
          </div>
        </body>
        </html>
      `,
    };

    const sendMailPromise = mailer.sendMail(mailOptions);
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('邮件发送超时(15秒)')), 15000);
    });

    const info = await Promise.race([sendMailPromise, timeoutPromise]);

    // 检查收件人是否被 SMTP 服务器直接拒收
    if (Array.isArray(info.rejected) && info.rejected.length > 0) {
      console.error('❌ 邮件被收件服务器拒收:', info.rejected, info.response);
      return {
        ok: false,
        invalidRecipient: true,
        message: '该邮箱地址不存在或拒收邮件，请核对后重试',
      };
    }

    console.log('✅ 邮件发送成功:', info.messageId);
    return { ok: true };
  } catch (error: any) {
    const rawMsg = String(error?.message || error || '');
    const respCode = Number(error?.responseCode || 0);
    console.error('❌ 邮件发送失败:', rawMsg);

    const isRecipientError =
      respCode === 550 ||
      respCode === 551 ||
      respCode === 553 ||
      /550|553|no such user|user not found|mailbox not found|mailbox unavailable|recipient address rejected|invalid address|bad address/i.test(
        rawMsg
      );

    if (isRecipientError) {
      return {
        ok: false,
        invalidRecipient: true,
        message: '该邮箱地址不存在或无法收信，请检查后重试',
      };
    }

    if (error?.code === 'ETIMEDOUT' || error?.code === 'ESOCKET') {
      console.error('   错误类型: 连接超时，请检查 SMTP 服务器配置');
    } else if (error?.code === 'EAUTH' || respCode === 535) {
      console.error('   错误类型: SMTP 认证失败，请检查 SMTP_USER 和 SMTP_PASS 授权码');
    }

    return {
      ok: false,
      message: '验证码邮件发送失败，请检查邮箱地址是否正确或稍后重试',
    };
  }
};

/**
 * 验证邮箱配置是否正确
 */
export const verifyEmailConfig = async (): Promise<boolean> => {
  try {
    const mailer = getMailTransporter();
    await mailer.verify();
    console.log('✅ 邮件服务配置正确');
    return true;
  } catch (error) {
    console.error('❌ 邮件服务配置错误:', error);
    return false;
  }
};
