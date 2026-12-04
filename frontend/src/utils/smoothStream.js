/**
 * 60fps 自适应流式吐字队列（Smooth Stream Buffer）
 *
 * 解决上游 LLM / 中转站一次吐出 20–40 字大块导致界面“整段蹦出”的体感问题：
 * - 后端仍保持零缓冲真流式转发，前端把到达的 delta 推入队列，按 rAF 逐帧平滑吐出；
 * - 队列越长步长越大，追赶实时流不卡顿、流结束后自动收尾；
 * - 支持 prefers-reduced-motion 降级（直接整块写入）与外部立即中止。
 */
export function createSmoothStreamer({ onChunk, onDone } = {}) {
  let queue = []
  let rafId = 0
  let ended = false
  let stopped = false

  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const step = () => {
    rafId = 0
    if (stopped) return

    if (queue.length > 0) {
      // 自适应步长：短队列细腻逐字，大块到达时平滑提速避免积压
      const len = queue.length
      const take = len > 80 ? Math.ceil(len / 16) : len > 30 ? 3 : len > 10 ? 2 : 1
      const piece = queue.splice(0, take).join('')
      onChunk?.(piece)
    }

    if (queue.length > 0) {
      rafId = requestAnimationFrame(step)
    } else if (ended) {
      onDone?.()
    }
  }

  return {
    push(text) {
      if (stopped || !text) return
      if (reduced) {
        onChunk?.(text)
        return
      }
      queue.push(...Array.from(text))
      if (!rafId) {
        rafId = requestAnimationFrame(step)
      }
    },
    finish() {
      if (stopped) return
      ended = true
      if (reduced || (queue.length === 0 && !rafId)) {
        onDone?.()
      }
    },
    /** 立即清空剩余队列并停止（用于用户点击停止生成或触发内容替换） */
    stop() {
      stopped = true
      queue = []
      if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
    },
    /** 返回一个 Promise，在所有队列字符吐完或被中止后 resolve */
    waitDone() {
      if (stopped || reduced || (ended && queue.length === 0 && !rafId)) {
        return Promise.resolve()
      }
      return new Promise((resolve) => {
        const prevDone = onDone
        onDone = () => {
          prevDone?.()
          resolve()
        }
      })
    },
  }
}
