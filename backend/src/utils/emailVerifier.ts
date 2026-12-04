import dns from 'dns';

export interface EmailRealnessResult {
  valid: boolean;
  message?: string;
}

const STRICT_EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

// 保留域、测试域与常见一次性临时邮箱域
const BLOCKED_DOMAINS = new Set([
  'localhost',
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'test.org',
  'test.net',
  'invalid.com',
  'mailinator.com',
  'guerrillamail.com',
  'guerrillamail.net',
  'guerrillamail.org',
  'sharklasers.com',
  '10minutemail.com',
  '10minutemail.net',
  'tempmail.com',
  'temp-mail.org',
  'tempmailo.com',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'trashmail.com',
  'dispostable.com',
  'getnada.com',
  'nada.email',
  'mohmal.com',
  'maildrop.cc',
  'throwawaymail.com',
  'fakeinbox.com',
  'mintemail.com',
  'mailnesia.com',
  'bccto.me',
  'chacuo.net',
  '027168.com',
  'linshiyouxiang.net',
]);

const BLOCKED_TLDS = new Set(['local', 'localhost', 'invalid', 'test', 'example', 'lan', 'internal']);

const isBlockedDomain = (domain: string): boolean => {
  if (BLOCKED_DOMAINS.has(domain)) return true;
  const parts = domain.split('.');
  const tld = parts[parts.length - 1] || '';
  if (BLOCKED_TLDS.has(tld) || !/^[a-z]{2,24}$/.test(tld)) return true;
  // 拦截黑名单域名的子域（例如 xxx.mailinator.com）
  for (let i = 1; i < parts.length - 1; i += 1) {
    if (BLOCKED_DOMAINS.has(parts.slice(i).join('.'))) return true;
  }
  return false;
};

const resolveMxWithTimeout = async (
  domain: string,
  timeoutMs = 4000
): Promise<dns.MxRecord[]> => {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      dns.promises.resolveMx(domain),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('DNS MX lookup timeout') as NodeJS.ErrnoException;
          err.code = 'ETIMEOUT';
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

/**
 * 基础格式 + 临时/测试域校验（同步）
 */
export const validateEmailSyntax = (rawEmail: string): EmailRealnessResult => {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email || email.length > 254) {
    return { valid: false, message: '请输入有效的邮箱地址' };
  }
  const atIndex = email.indexOf('@');
  if (atIndex <= 0 || atIndex !== email.lastIndexOf('@')) {
    return { valid: false, message: '邮箱格式不正确' };
  }
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);

  if (
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..') ||
    domain.includes('..') ||
    !STRICT_EMAIL_REGEX.test(email)
  ) {
    return { valid: false, message: '邮箱格式不正确，请核对后重试' };
  }

  if (isBlockedDomain(domain)) {
    return { valid: false, message: '请使用真实的个人或校园邮箱，不支持临时或测试邮箱' };
  }

  return { valid: true };
};

/**
 * 验证邮箱真实性：
 * 1. 严格格式校验 + 拦截保留/测试/常见一次性临时邮箱域
 * 2. 实时查询域名 DNS MX 记录，确认该域名存在真实的邮件接收服务器
 */
export const verifyEmailRealness = async (rawEmail: string): Promise<EmailRealnessResult> => {
  const syntax = validateEmailSyntax(rawEmail);
  if (!syntax.valid) return syntax;

  const domain = rawEmail.trim().toLowerCase().split('@')[1];

  try {
    const records = await resolveMxWithTimeout(domain);
    // RFC 7505：Null MX (priority 0, exchange ".") 表示该域名明确不接收邮件
    const usable = records.filter(
      (r) => typeof r.exchange === 'string' && r.exchange.trim() !== '' && r.exchange.trim() !== '.'
    );
    if (usable.length === 0) {
      return {
        valid: false,
        message: '该邮箱域名无法接收邮件，请填写真实可用的邮箱地址',
      };
    }
    return { valid: true };
  } catch (error: any) {
    const code = String(error?.code || '');
    // 明确不存在域名或无 MX 记录 -> 直接拒绝
    if (
      code === 'ENOTFOUND' ||
      code === 'ENODATA' ||
      code === 'NXDOMAIN' ||
      code === 'NOTFOUND' ||
      code === 'NODATA'
    ) {
      return {
        valid: false,
        message: '该邮箱域名不存在或无法接收邮件，请检查邮箱地址是否正确',
      };
    }
    // 网络抖动 / DNS 临时超时不误杀真实邮箱，交给下一步真实 SMTP 发信与验证码校验兜底
    console.warn(`[EmailVerifier] DNS MX 查询异常 (${domain}, ${code || error?.message})，交由 SMTP 发信校验`);
    return { valid: true };
  }
};
