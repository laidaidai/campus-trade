/**
 * 中国大陆手机号准确性校验工具
 * 规则：
 * 1. 清洗空白、连字符及 +86 / 0086 / 86 前缀；
 * 2. 校验工信部现行 11 位合法实号段（排除虚构号段如 10x / 11x / 12x / 142 / 154 等）；
 * 3. 拦截明显虚假、占位、测试号（全重复、极低熵重复模式、长顺子/倒顺子、常见占位号）。
 */

export interface PhoneVerifyResult {
  valid: boolean;
  normalized?: string;
  carrier?: string;
  message?: string;
}

// 工信部有效民用手机号段正则（覆盖移动/联通/电信/广电/虚商真实民用号段，排除物联网数据卡 140/141/144/146/148）
const CN_MOBILE_REGEX =
  /^1(?:3[0-9]|4[579]|5[0-35-9]|6[2567]|7[0-8]|8[0-9]|9[0-35-9])\d{8}$/;

// 常见测试/占位虚假号码黑名单
const FAKE_PHONE_BLACKLIST = new Set([
  '13800138000',
  '13800000000',
  '13900000000',
  '13000000000',
  '13100000000',
  '13200000000',
  '13300000000',
  '13500000000',
  '13600000000',
  '13700000000',
  '15000000000',
  '15800000000',
  '15900000000',
  '18000000000',
  '18800000000',
  '18900000000',
  '13012345678',
  '13112345678',
  '13212345678',
  '13312345678',
  '13512345678',
  '13612345678',
  '13712345678',
  '13812345678',
  '13912345678',
  '15012345678',
  '15812345678',
  '18612345678',
  '18812345678',
  '19912345678',
  '13888888888',
  '13999999999',
  '18888888888',
  '19999999999',
  '16666666666',
  '17777777777',
  '15555555555',
]);

/** 清洗手机号格式（去除空格、横杠、+86 前缀） */
export const normalizePhone = (raw: unknown): string => {
  if (raw === null || raw === undefined) return '';
  let digits = String(raw).trim().replace(/[\s\-().]/g, '');
  if (digits.startsWith('+86')) digits = digits.slice(3);
  else if (digits.startsWith('0086')) digits = digits.slice(4);
  else if (digits.length === 13 && digits.startsWith('861')) digits = digits.slice(2);
  return digits;
};

/** 识别号段所属运营商 */
const detectCarrier = (phone: string): string => {
  const p3 = phone.slice(0, 3);
  if (/^(13[4-9]|14[78]|15[0-27-9]|172|178|18[2-478]|195|197|198)$/.test(p3)) {
    return '中国移动';
  }
  if (/^(13[0-2]|145|146|15[56]|166|171|175|176|18[56]|196)$/.test(p3)) {
    return '中国联通';
  }
  if (/^(133|149|153|173|177|18[019]|190|191|193|199)$/.test(p3)) {
    return '中国电信';
  }
  if (p3 === '192') return '中国广电';
  return '其他合规号段';
};

/** 检测是否存在连续递增或递减数字（长度 >= threshold） */
const hasLongSequentialRun = (tail: string, threshold = 6): boolean => {
  let inc = 1;
  let dec = 1;
  for (let i = 1; i < tail.length; i += 1) {
    const diff = tail.charCodeAt(i) - tail.charCodeAt(i - 1);
    if (diff === 1) {
      inc += 1;
      dec = 1;
    } else if (diff === -1) {
      dec += 1;
      inc = 1;
    } else {
      inc = 1;
      dec = 1;
    }
    if (inc >= threshold || dec >= threshold) return true;
  }
  return false;
};

/** 校验手机号的格式准确性与真实号段特征 */
export const verifyPhoneAccuracy = (raw: unknown): PhoneVerifyResult => {
  const phone = normalizePhone(raw);

  if (!phone) {
    return { valid: false, message: '请填写手机号' };
  }

  if (!/^\d{11}$/.test(phone)) {
    return { valid: false, message: '手机号必须为 11 位中国大陆手机号码' };
  }

  if (!CN_MOBILE_REGEX.test(phone)) {
    return { valid: false, message: '手机号号段无效，请填写真实可用的中国大陆手机号' };
  }

  if (FAKE_PHONE_BLACKLIST.has(phone)) {
    return { valid: false, message: '请填写真实个人手机号，不支持测试号或占位号码' };
  }

  const tail = phone.slice(3); // 后 8 位

  // 同一数字连续出现 6 次及以上（如 13866666612）
  if (/(\d)\1{5,}/.test(tail)) {
    return { valid: false, message: '该手机号疑似虚假连号，请填写真实个人手机号' };
  }

  // 后 8 位不同数字少于 3 种（如 13812121212、13900001111）
  const uniqueDigits = new Set(tail.split(''));
  if (uniqueDigits.size <= 2) {
    return { valid: false, message: '该手机号格式异常（重复度过高），请填写真实个人手机号' };
  }

  // 后 8 位含 6 位及以上连续顺子或倒顺子（如 13823456789 / 13898765432）
  if (hasLongSequentialRun(tail, 6)) {
    return { valid: false, message: '该手机号疑似规律测试号，请填写真实个人手机号' };
  }

  return {
    valid: true,
    normalized: phone,
    carrier: detectCarrier(phone),
  };
};
