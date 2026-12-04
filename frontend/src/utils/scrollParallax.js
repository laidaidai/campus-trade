/**
 * 卡片图片滚动视差（共享单帧循环）
 *
 * 为什么不用 CSS `animation-timeline: view()`：
 * 商品卡与图片容器都有 `overflow: hidden`（为了圆角和裁切），
 * 它们会被当成最近的「滚动容器」，view() 时间线因此永远停在同一个进度上——
 * 这也是各卡 translate 全都为 0 的原因。所以这里用一次 rAF 手动算每个卡片的视口位置。
 *
 * 设计：
 * - 全局只有一条 scroll 监听 + 一条 rAF，卡片只注册/注销，不各自监听（避免 N 个监听器）。
 * - 只更新视口附近（外扩 120px）的卡片，其余跳过，避免长列表白算。
 * - 用 `translate` 长属性写入，与 hover 的 `transform: scale()` 互不覆盖。
 * - prefers-reduced-motion 下完全不注册。
 */

const items = new Set()
let rafId = 0
let listening = false
let mq = null

const tick = () => {
  rafId = 0
  const vh = window.innerHeight
  for (const item of items) {
    const { card, image, range } = item
    const rect = card.getBoundingClientRect()
    if (rect.bottom < -120 || rect.top > vh + 120) continue
    // -1 = 在视口下方刚露头；0 = 居中；1 = 已滚到视口上方
    const p = Math.max(
      -1,
      Math.min(1, (rect.top + rect.height / 2 - vh / 2) / (vh / 2 + rect.height / 2))
    )
    image.style.translate = `0 ${(-p * range).toFixed(2)}px`
  }
}

const requestTick = () => {
  if (!rafId) rafId = requestAnimationFrame(tick)
}

const startListening = () => {
  if (listening) return
  mq = window.matchMedia('(prefers-reduced-motion: reduce)')
  window.addEventListener('scroll', requestTick, { passive: true })
  window.addEventListener('resize', requestTick)
  listening = true
}

const stopListening = () => {
  window.removeEventListener('scroll', requestTick)
  window.removeEventListener('resize', requestTick)
  if (rafId) cancelAnimationFrame(rafId)
  rafId = 0
  listening = false
}

/**
 * @param {HTMLElement} card  卡片根节点（用于测量在视口中的位置）
 * @param {HTMLElement} image 图片节点（写入 translate）
 * @param {number} range      位移幅度 px，默认 12（上下各 12px）
 */
export const registerParallax = (card, image, range = 12) => {
  if (!card || !image) return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  items.add({ card, image, range })
  startListening()
  requestTick()
  return true
}

export const unregisterParallax = (card) => {
  for (const item of items) {
    if (item.card === card) {
      items.delete(item)
      break
    }
  }
  if (items.size === 0) stopListening()
}
