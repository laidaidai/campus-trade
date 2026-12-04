// 环境配置
export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api'
// 图片基础URL，用于访问上传的文件
// 与生产/局域网场景统一走相对路径，交给 Vite 代理或 Nginx 处理。
// 旧逻辑在非 localhost 时把 BASE_URL 置空、开发环境又写死 localhost:3000，
// 导致局域网设备（手机/平板）访问时图片全部指向本机回环地址而 404。
const isProd = import.meta.env.PROD
export const BASE_URL = import.meta.env.VITE_BASE_URL || (isProd ? '' : '')

/**
 * 统一图片占位图（内联 SVG，不依赖服务端文件，永远不会 404）。
 * 所有图片（前台 / 后台、商品图 / 头像）加载失效时统一显示这张「暂无图片」占位，
 * 样式中性克制，不显示破图图标或错误态。
 */
const IMAGE_PLACEHOLDER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
  <rect width="600" height="600" fill="#f4f1ec"/>
  <g fill="none" stroke="#c9bfb2" stroke-width="12" stroke-linecap="round" stroke-linejoin="round">
    <rect x="205" y="200" width="190" height="190" rx="16"/>
    <circle cx="258" cy="255" r="20"/>
    <path d="M225 362 L292 295 L335 338 L372 305 L390 362"/>
  </g>
  <text x="300" y="452" text-anchor="middle" font-family="system-ui,-apple-system,'PingFang SC',sans-serif" font-size="34" fill="#a89b8b">暂无图片</text>
</svg>`
export const IMAGE_PLACEHOLDER = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(IMAGE_PLACEHOLDER_SVG)}`

/**
 * 获取完整的图片URL
 * @param {string} url - 图片路径（可能是相对路径或完整URL）
 * @param {Object} options - 优化选项
 * @param {number} options.quality - 图片质量 (1-100)
 * @param {number} options.width - 图片宽度
 * @param {number} options.height - 图片高度
 * @param {boolean} options.webp - 是否使用WebP格式
 * @returns {string} 完整的图片URL
 */
export const getImageUrl = (url, options = {}) => {
  if (!url) return ''
  
  // 已经是完整 URL 时：若指向本机回环地址、而当前页面并非从该地址打开，
  // 说明是旧数据里写死的 http://localhost:3000/uploads/...，
  // 换手机/局域网设备访问必然 404，这里统一还原成相对路径再走代理。
  if (url.startsWith('http://') || url.startsWith('https://')) {
    const loopback = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?/i
    const pageHost = typeof window !== 'undefined' ? window.location.hostname : ''
    if (loopback.test(url) && pageHost && !/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(pageHost)) {
      return url.replace(loopback, '') || '/'
    }
    return url
  }

  // 本地生成头像、blob 预览不应再拼接服务端地址
  if (url.startsWith('data:') || url.startsWith('blob:')) {
    return url
  }
  
  // 统一使用相对路径：开发走 Vite 代理，生产走 Nginx / 后端静态托管。
  // 这样局域网设备通过 http://<主机IP>:5199 访问时不会指向访问者自己的回环地址。
  // 统一使用相对路径：开发走 Vite 代理，生产走 Nginx / 后端静态托管。
  // 这样局域网设备通过 http://<主机IP>:5199 访问时不会指向访问者自己的回环地址。
  if (url.startsWith('/')) {
    return url
  }
  return `/${url}`
}

/**
 * 获取优化的图片URL（带默认优化参数）
 * @param {string} url - 图片路径
 * @param {number} quality - 图片质量
 * @param {number} maxWidth - 最大宽度
 * @returns {string} 优化的图片URL
 */
export const getOptimizedImageUrl = (url, quality = 80, maxWidth = 800) => {
  return getImageUrl(url, {
    quality,
    width: maxWidth,
    webp: true
  })
}

/**
 * 把图片地址还原成「服务端相对路径」（/uploads/xxx）。
 *
 * 编辑商品时如果直接把 getImageUrl 出来的绝对地址回填进表单，
 * 保存就会把 http://localhost:3000/uploads/... 写进数据库，
 * 换域名/上生产后整批图片失效。所以回填前统一剥掉本机前缀。
 */
export const toRelativeUploadUrl = (url) => {
  if (!url || typeof url !== 'string') return url || ''
  if (url.startsWith('data:') || url.startsWith('blob:')) return url
  // 去掉 http(s)://host 前缀，只留路径部分
  const trimmed = url.replace(/^https?:\/\/[^/]+/i, '')
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`
}

/**
 * 获取API完整URL
 * @param {string} path - API路径
 * @returns {string} 完整的API URL
 */
export const getApiUrl = (path) => {
  if (path.startsWith('/')) {
    return `${API_BASE_URL}${path}`
  }
  return `${API_BASE_URL}/${path}`
}
