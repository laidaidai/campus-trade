import { getImageUrl } from '../config'

/**
 * 预设头像清单：8 张手绘风头像，存于后端 /uploads/avatars/。
 * 注册时由后端随机分配一张；用户可在个人中心「更换头像」里自选或上传本地图片。
 */
export const PRESET_AVATARS = Array.from(
  { length: 8 },
  (_, i) => `/uploads/avatars/preset-${i + 1}.jpg`
)

function hashSeed(value) {
  let hash = 0
  const text = String(value || '同学')
  for (let i = 0; i < text.length; i += 1) {
    hash = text.charCodeAt(i) + ((hash << 5) - hash)
    hash |= 0
  }
  return Math.abs(hash)
}

/**
 * 兜底按用户名稳定映射一张预设头像（仅在历史记录/缺省头像字段为空时使用）。
 */
export function getPresetAvatar(seed) {
  return PRESET_AVATARS[hashSeed(seed) % PRESET_AVATARS.length]
}

/**
 * 解析用户头像地址：优先使用已保存的头像（自定义上传或预设头像），
 * 若为空则回退到预设头像库中的对应头像。
 */
export function resolveAvatar(avatar, name) {
  if (avatar) {
    const url = getImageUrl(avatar)
    if (url) return url
  }
  return getImageUrl(getPresetAvatar(name))
}
