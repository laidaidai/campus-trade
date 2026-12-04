/**
 * 手机号准确性校验（与后端 phoneVerifier.ts 同源） + 轻量设备指纹（一人一号防批量注册）
 */

const CN_MOBILE_REGEX =
  /^1(?:3[0-9]|4[579]|5[0-35-9]|6[2567]|7[0-8]|8[0-9]|9[0-35-9])\d{8}$/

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
])

export function normalizeCnPhone(raw) {
  let digits = String(raw || '').trim().replace(/[\s\-().]/g, '')
  if (digits.startsWith('+86')) digits = digits.slice(3)
  else if (digits.startsWith('0086')) digits = digits.slice(4)
  else if (digits.length === 13 && digits.startsWith('861')) digits = digits.slice(2)
  return digits
}

function hasLongSequentialRun(tail, threshold = 6) {
  let inc = 1
  let dec = 1
  for (let i = 1; i < tail.length; i += 1) {
    const diff = tail.charCodeAt(i) - tail.charCodeAt(i - 1)
    if (diff === 1) {
      inc += 1
      dec = 1
    } else if (diff === -1) {
      dec += 1
      inc = 1
    } else {
      inc = 1
      dec = 1
    }
    if (inc >= threshold || dec >= threshold) return true
  }
  return false
}

export function validateCnPhone(raw) {
  const phone = normalizeCnPhone(raw)
  if (!phone) return { valid: false, message: '请填写手机号' }
  if (!/^\d{11}$/.test(phone)) {
    return { valid: false, message: '手机号必须为 11 位中国大陆手机号码' }
  }
  if (!CN_MOBILE_REGEX.test(phone)) {
    return { valid: false, message: '手机号号段无效，请填写真实可用的中国大陆手机号' }
  }
  if (FAKE_PHONE_BLACKLIST.has(phone)) {
    return { valid: false, message: '请填写真实个人手机号，不支持测试号或占位号码' }
  }
  const tail = phone.slice(3)
  if (/(\d)\1{5,}/.test(tail)) {
    return { valid: false, message: '该手机号疑似虚假连号，请填写真实个人手机号' }
  }
  if (new Set(tail.split('')).size <= 2) {
    return { valid: false, message: '该手机号格式异常（重复度过高），请填写真实个人手机号' }
  }
  if (hasLongSequentialRun(tail, 6)) {
    return { valid: false, message: '该手机号疑似规律测试号，请填写真实个人手机号' }
  }
  return { valid: true, normalized: phone }
}

const FP_STORAGE_KEY = 'campus_trade_device_fp_v1'

function simpleHash(str) {
  let h1 = 0xdeadbeef ^ str.length
  let h2 = 0x41c6ce57 ^ str.length
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/** 生成并持久化当前浏览器的轻量设备指纹（用于防批量注册） */
export function getDeviceFingerprint() {
  try {
    const cached = localStorage.getItem(FP_STORAGE_KEY)
    if (cached && cached.length >= 12) return cached
  } catch {
    // 隐私模式降级为特征计算
  }

  const parts = [
    navigator.userAgent || '',
    navigator.language || '',
    String(navigator.hardwareConcurrency || ''),
    `${window.screen?.width || 0}x${window.screen?.height || 0}x${window.screen?.colorDepth || 0}`,
    Intl.DateTimeFormat?.().resolvedOptions?.().timeZone || '',
    Math.random().toString(36).slice(2, 10),
  ].join('|')

  const fp = `ct_${simpleHash(parts)}_${simpleHash(parts.split('').reverse().join(''))}`
  try {
    localStorage.setItem(FP_STORAGE_KEY, fp)
  } catch {
    // ignore
  }
  return fp
}
