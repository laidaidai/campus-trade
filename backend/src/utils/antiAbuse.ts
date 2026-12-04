import { Request } from 'express';
import { RowDataPacket } from 'mysql2/promise';
import pool from '../config/database';

/**
 * 一人一号 & 防批量注册与平台安全参数工具
 * 维度：
 * 1. 邮箱归一化（去大小写、去 +alias 子地址别名、Gmail 去点号），防同一邮箱衍生无限马甲；
 * 2. 真实客户端 IP 提取 + 24h 同 IP 注册限额；
 * 3. 设备指纹 + 7d 同设备仅允许注册 1 个账号；
 * 4. 平台安全配置持久化（统一重置默认密码、防刷阈值、手机号绑定宽限天数）。
 */

export interface SecuritySettings {
  defaultResetPassword: string;
  maxAccountsPerIp24h: number;
  maxAccountsPerDevice7d: number;
  phoneGraceDays: number;
  disputeAppealDays: number;
  disputeFulfillmentDays: number;
  trustRestrictedLosses: number;
  trustDishonestLosses: number;
  trustRecoveryDays: number;
  handoverConfirmHours: number;
}

const DEFAULT_SETTINGS: SecuritySettings = {
  defaultResetPassword: process.env.DEFAULT_RESET_PASSWORD || 'Campus@123456',
  maxAccountsPerIp24h: Number(process.env.MAX_ACCOUNTS_PER_IP_24H || 3),
  maxAccountsPerDevice7d: Number(process.env.MAX_ACCOUNTS_PER_DEVICE_7D || 1),
  phoneGraceDays: Number(process.env.PHONE_GRACE_DAYS || 7),
  disputeAppealDays: Number(process.env.DISPUTE_APPEAL_DAYS || 7),
  disputeFulfillmentDays: Number(process.env.DISPUTE_FULFILLMENT_DAYS || 7),
  trustRestrictedLosses: Number(process.env.TRUST_RESTRICTED_LOSSES || 2),
  trustDishonestLosses: Number(process.env.TRUST_DISHONEST_LOSSES || 3),
  trustRecoveryDays: Number(process.env.TRUST_RECOVERY_DAYS || 90),
  handoverConfirmHours: Number(process.env.HANDOVER_CONFIRM_HOURS || 72),
};

const PLUS_ALIAS_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'me.com',
  'qq.com',
  'foxmail.com',
  '163.com',
  '126.com',
  'proton.me',
  'protonmail.com',
]);

/** 归一化邮箱用于唯一性判重，防止 +alias 和 Gmail 加点绕过一人一号 */
export const normalizeEmailForDedup = (rawEmail: string): string => {
  const clean = String(rawEmail || '').trim().toLowerCase();
  const atIdx = clean.lastIndexOf('@');
  if (atIdx <= 0) return clean;
  let local = clean.slice(0, atIdx);
  let domain = clean.slice(atIdx + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';

  if (PLUS_ALIAS_DOMAINS.has(domain)) {
    const plusIdx = local.indexOf('+');
    if (plusIdx > 0) local = local.slice(0, plusIdx);
  }
  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }
  return `${local}@${domain}`;
};

/** 提取真实客户端 IP（剥离 IPv4-mapped IPv6 前缀） */
export const extractClientIp = (req: Request): string => {
  const xff = req.headers['x-forwarded-for'];
  const raw =
    (Array.isArray(xff) ? xff[0] : typeof xff === 'string' ? xff.split(',')[0] : '') ||
    req.ip ||
    req.socket?.remoteAddress ||
    'unknown';
  return String(raw).trim().replace(/^::ffff:/, '').slice(0, 64);
};

/** 清洗客户端上报的设备指纹 */
export const sanitizeDeviceFingerprint = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleaned.length < 8 || cleaned.length > 128) return null;
  return cleaned;
};

/** 读取平台安全与防刷配置（带兜底默认值） */
export const getSecuritySettings = async (): Promise<SecuritySettings> => {
  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT setting_key, setting_value FROM system_settings
       WHERE setting_key IN ('default_reset_password', 'max_accounts_per_ip_24h', 'max_accounts_per_device_7d', 'phone_grace_days', 'dispute_appeal_days', 'dispute_fulfillment_days', 'trust_restricted_losses', 'trust_dishonest_losses', 'trust_recovery_days', 'handover_confirm_hours')`
    );
    const map = new Map<string, string>();
    for (const r of rows) {
      map.set(String(r.setting_key), String(r.setting_value ?? ''));
    }
    const pwd = map.get('default_reset_password')?.trim() || DEFAULT_SETTINGS.defaultResetPassword;
    const ipMax = Number(map.get('max_accounts_per_ip_24h') ?? DEFAULT_SETTINGS.maxAccountsPerIp24h);
    const devMax = Number(map.get('max_accounts_per_device_7d') ?? DEFAULT_SETTINGS.maxAccountsPerDevice7d);
    const grace = Number(map.get('phone_grace_days') ?? DEFAULT_SETTINGS.phoneGraceDays);
    const appeal = Number(map.get('dispute_appeal_days') ?? DEFAULT_SETTINGS.disputeAppealDays);
    const fulfill = Number(map.get('dispute_fulfillment_days') ?? DEFAULT_SETTINGS.disputeFulfillmentDays);
    const restrictedLosses = Number(map.get('trust_restricted_losses') ?? DEFAULT_SETTINGS.trustRestrictedLosses);
    const dishonestLosses = Number(map.get('trust_dishonest_losses') ?? DEFAULT_SETTINGS.trustDishonestLosses);
    const recovery = Number(map.get('trust_recovery_days') ?? DEFAULT_SETTINGS.trustRecoveryDays);
    const handover = Number(map.get('handover_confirm_hours') ?? DEFAULT_SETTINGS.handoverConfirmHours);
    const intIn = (v: number, min: number, max: number, fallback: number) =>
      Number.isInteger(v) && v >= min && v <= max ? v : fallback;

    return {
      defaultResetPassword: pwd.length >= 6 ? pwd : DEFAULT_SETTINGS.defaultResetPassword,
      maxAccountsPerIp24h: intIn(ipMax, 1, 50, DEFAULT_SETTINGS.maxAccountsPerIp24h),
      maxAccountsPerDevice7d: intIn(devMax, 1, 20, DEFAULT_SETTINGS.maxAccountsPerDevice7d),
      phoneGraceDays: intIn(grace, 1, 30, DEFAULT_SETTINGS.phoneGraceDays),
      disputeAppealDays: intIn(appeal, 1, 30, DEFAULT_SETTINGS.disputeAppealDays),
      disputeFulfillmentDays: intIn(fulfill, 1, 30, DEFAULT_SETTINGS.disputeFulfillmentDays),
      trustRestrictedLosses: intIn(restrictedLosses, 1, 10, DEFAULT_SETTINGS.trustRestrictedLosses),
      trustDishonestLosses: intIn(dishonestLosses, 2, 10, DEFAULT_SETTINGS.trustDishonestLosses),
      trustRecoveryDays: intIn(recovery, 7, 365, DEFAULT_SETTINGS.trustRecoveryDays),
      handoverConfirmHours: intIn(handover, 12, 336, DEFAULT_SETTINGS.handoverConfirmHours),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
};

/** 保存平台安全与防刷配置 */
export const saveSecuritySettings = async (
  partial: Partial<SecuritySettings>,
  updatedBy?: number | null
): Promise<SecuritySettings> => {
  const current = await getSecuritySettings();
  const next: SecuritySettings = {
    defaultResetPassword:
      typeof partial.defaultResetPassword === 'string' && partial.defaultResetPassword.trim().length >= 6
        ? partial.defaultResetPassword.trim()
        : current.defaultResetPassword,
    maxAccountsPerIp24h:
      partial.maxAccountsPerIp24h !== undefined && Number.isInteger(Number(partial.maxAccountsPerIp24h))
        ? Math.min(50, Math.max(1, Number(partial.maxAccountsPerIp24h)))
        : current.maxAccountsPerIp24h,
    maxAccountsPerDevice7d:
      partial.maxAccountsPerDevice7d !== undefined && Number.isInteger(Number(partial.maxAccountsPerDevice7d))
        ? Math.min(20, Math.max(1, Number(partial.maxAccountsPerDevice7d)))
        : current.maxAccountsPerDevice7d,
    phoneGraceDays:
      partial.phoneGraceDays !== undefined && Number.isInteger(Number(partial.phoneGraceDays))
        ? Math.min(30, Math.max(1, Number(partial.phoneGraceDays)))
        : current.phoneGraceDays,
    disputeAppealDays:
      partial.disputeAppealDays !== undefined && Number.isInteger(Number(partial.disputeAppealDays))
        ? Math.min(30, Math.max(1, Number(partial.disputeAppealDays)))
        : current.disputeAppealDays,
    disputeFulfillmentDays:
      partial.disputeFulfillmentDays !== undefined && Number.isInteger(Number(partial.disputeFulfillmentDays))
        ? Math.min(30, Math.max(1, Number(partial.disputeFulfillmentDays)))
        : current.disputeFulfillmentDays,
    trustRestrictedLosses:
      partial.trustRestrictedLosses !== undefined && Number.isInteger(Number(partial.trustRestrictedLosses))
        ? Math.min(10, Math.max(1, Number(partial.trustRestrictedLosses)))
        : current.trustRestrictedLosses,
    trustDishonestLosses:
      partial.trustDishonestLosses !== undefined && Number.isInteger(Number(partial.trustDishonestLosses))
        ? Math.min(10, Math.max(2, Number(partial.trustDishonestLosses)))
        : current.trustDishonestLosses,
    trustRecoveryDays:
      partial.trustRecoveryDays !== undefined && Number.isInteger(Number(partial.trustRecoveryDays))
        ? Math.min(365, Math.max(7, Number(partial.trustRecoveryDays)))
        : current.trustRecoveryDays,
    handoverConfirmHours:
      partial.handoverConfirmHours !== undefined && Number.isInteger(Number(partial.handoverConfirmHours))
        ? Math.min(336, Math.max(12, Number(partial.handoverConfirmHours)))
        : current.handoverConfirmHours,
  };

  const pairs: [string, string][] = [
    ['default_reset_password', next.defaultResetPassword],
    ['max_accounts_per_ip_24h', String(next.maxAccountsPerIp24h)],
    ['max_accounts_per_device_7d', String(next.maxAccountsPerDevice7d)],
    ['phone_grace_days', String(next.phoneGraceDays)],
    ['dispute_appeal_days', String(next.disputeAppealDays)],
    ['dispute_fulfillment_days', String(next.disputeFulfillmentDays)],
    ['trust_restricted_losses', String(next.trustRestrictedLosses)],
    ['trust_dishonest_losses', String(next.trustDishonestLosses)],
    ['trust_recovery_days', String(next.trustRecoveryDays)],
    ['handover_confirm_hours', String(next.handoverConfirmHours)],
  ];

  for (const [k, v] of pairs) {
    await pool.query(
      `INSERT INTO system_settings (setting_key, setting_value, updated_by)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
      [k, v, updatedBy ?? null]
    );
  }
  return next;
};

/** 校验同 IP / 同设备指纹是否超出防批量注册配额 */
export const checkRegistrationAntiAbuse = async (
  ip: string,
  deviceFingerprint: string | null
): Promise<{ ok: boolean; message?: string }> => {
  const cfg = await getSecuritySettings();

  if (deviceFingerprint) {
    const [devRows] = await pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS cnt FROM users
        WHERE device_fingerprint = ?
          AND status != 'deactivated'
          AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)`,
      [deviceFingerprint]
    );
    const devCount = Number(devRows[0]?.cnt || 0);
    if (devCount >= cfg.maxAccountsPerDevice7d) {
      return {
        ok: false,
        message: '当前设备近期已注册过账号，平台实行「一人一号」规则，请勿重复注册',
      };
    }
  }

  if (ip && ip !== 'unknown') {
    const [ipRows] = await pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS cnt FROM users
        WHERE register_ip = ?
          AND status != 'deactivated'
          AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
      [ip]
    );
    const ipCount = Number(ipRows[0]?.cnt || 0);
    if (ipCount >= cfg.maxAccountsPerIp24h) {
      return {
        ok: false,
        message: '当前网络 24 小时内注册次数已达上限，为防止批量注册，请明日再试或联系管理员',
      };
    }
  }

  return { ok: true };
};
