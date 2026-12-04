/**
 * v-reveal —— 滚动入场指令（IntersectionObserver）
 *
 * 用途：元素进入视口时做一次入场，离开不回收（只播一次），
 *      避免长列表反复触发导致分心，也避免电商扫读被打断。
 *
 * 用法：
 *   <div v-reveal>…</div>                          区块：轻微上浮淡入
 *   <div v-reveal="120">…</div>                     延迟 120ms
 *   <div v-reveal="{ delay: 80 }">…</div>
 *   <div v-reveal="{ variant: 'card', delay: 70 }"> 卡片：上浮 + 轻微缩放，视觉更明确
 *
 * 卡片列表可以把列序写进 delay 做错峰：
 *   v-reveal="{ variant: 'card', delay: (index % 4) * 70 }"
 *
 * prefers-reduced-motion 下直接置为终态，不观察。
 */

const observers = new WeakMap()

export const reveal = {
  mounted(el, binding) {
    const value = binding.value
    let delay = 0
    let variant = 'block'

    if (typeof value === 'number') {
      delay = value
    } else if (value && typeof value === 'object') {
      delay = Number(value.delay) || 0
      variant = value.variant === 'card' ? 'card' : 'block'
    }

    el.classList.add('reveal')
    if (variant === 'card') el.classList.add('reveal-card')
    if (delay) el.style.setProperty('--reveal-delay', `${delay}ms`)

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.classList.add('is-revealed')
      return
    }

    if (!('IntersectionObserver' in window)) {
      el.classList.add('is-revealed')
      return
    }

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          el.classList.add('is-revealed')
          io.disconnect()
          observers.delete(el)
          break
        }
      },
      // 底部内缩 8%：元素刚露头时不要立刻触发，滚到视野里再进场
      { root: null, rootMargin: '0px 0px -8% 0px', threshold: 0.06 }
    )

    io.observe(el)
    observers.set(el, io)
  },
  unmounted(el) {
    observers.get(el)?.disconnect()
    observers.delete(el)
  }
}
