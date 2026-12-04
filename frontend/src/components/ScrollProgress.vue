<template>
  <!-- 顶部阅读进度线：整页滚动比例，墨线从左侧生长（滚动驱动，不占用布局） -->
  <div class="scroll-progress" aria-hidden="true">
    <span ref="barRef" class="scroll-progress-bar"></span>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'

const barRef = ref(null)
let raf = 0
let target = 0
let current = 0
let resizeObserver = null

const prefersReduced = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const paint = () => {
  if (barRef.value) barRef.value.style.transform = `scaleX(${current.toFixed(4)})`
}

const tick = () => {
  current += (target - current) * 0.22
  if (Math.abs(target - current) < 0.0015) {
    current = target
    paint()
    raf = 0
    return
  }
  paint()
  raf = requestAnimationFrame(tick)
}

const measure = () => {
  const scrollable = document.documentElement.scrollHeight - window.innerHeight
  target = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0
  if (prefersReduced()) {
    // 降级：不做补间，直接跟随（属于位置指示，不构成动效）
    current = target
    paint()
    return
  }
  if (!raf) raf = requestAnimationFrame(tick)
}

onMounted(() => {
  measure()
  window.addEventListener('scroll', measure, { passive: true })
  window.addEventListener('resize', measure)
  // 商品加载、图片撑开后页面高度会变，重新量一次
  if ('ResizeObserver' in window) {
    resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(document.body)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', measure)
  window.removeEventListener('resize', measure)
  resizeObserver?.disconnect()
  if (raf) cancelAnimationFrame(raf)
})
</script>

<style scoped>
.scroll-progress {
  position: fixed;
  inset: 0 0 auto 0;
  z-index: 3000;
  height: 2px;
  pointer-events: none;
  background: transparent;
}

.scroll-progress-bar {
  display: block;
  width: 100%;
  height: 100%;
  transform: scaleX(0);
  transform-origin: 0 50%;
  background: linear-gradient(90deg, var(--primary-2), var(--primary));
  border-radius: 0 2px 2px 0;
  will-change: transform;
}
</style>
