<template>
  <section class="clothesline" aria-labelledby="clothesline-title">
    <header class="line-head">
      <h2 id="clothesline-title" class="line-title">最近上架</h2>
    </header>

    <div
      ref="scroller"
      class="line-track"
      :class="{ dragging: dragging }"
      @pointerdown="onDown"
      @wheel.passive="onWheel"
    >
      <ul class="hang-list">
        <svg class="rope" viewBox="0 0 1000 24" preserveAspectRatio="none" aria-hidden="true">
        <path d="M-6 6 C 140 22, 260 22, 400 10 S 680 22, 800 12 S 940 4, 1006 10" />
        </svg>

        <li
          v-for="(item, index) in products"
          :key="item.id"
          class="hang"
          :style="{ '--sway-dur': `${4.4 + (index % 4) * 0.7}s`, '--sway-delay': `${(index % 5) * -0.9}s`, '--sway-amt': `${0.8 + (index % 3) * 0.35}deg` }"
        >
          <span class="pin" aria-hidden="true"><i></i></span>
          <router-link :to="`/product/${item.id}`" class="hang-card" draggable="false">
            <span class="hang-photo">
              <img v-if="item.image" :src="item.image" :alt="item.title" draggable="false" loading="lazy" />
              <span v-else class="hang-photo-empty" aria-hidden="true"></span>
            </span>
            <span class="hang-body">
              <span class="hang-title">{{ item.title }}</span>
              <span class="hang-foot">
                <span class="hang-price">¥{{ formatPrice(item.price) }}</span>
                <span v-if="item.publishTime" class="hang-time">{{ item.publishTime }}</span>
              </span>
            </span>
          </router-link>
        </li>
      </ul>
    </div>
  </section>
</template>

<script setup>
import { ref } from 'vue'

const props = defineProps({
  products: { type: Array, default: () => [] }
})

const scroller = ref(null)
const dragging = ref(false)

const formatPrice = (price) => {
  const n = Number(price)
  if (!Number.isFinite(n)) return price
  return n % 1 === 0 ? n.toLocaleString('zh-CN') : n.toFixed(2)
}

let startX = 0
let startLeft = 0
let moved = false

const onDown = (event) => {
  if (event.button !== undefined && event.button !== 0) return
  if (event.target.closest('a')) {
    // 链接上按下也允许拖动，但拖动距离过大时阻止点击
    moved = false
  }
  const el = scroller.value
  if (!el) return
  startX = event.clientX
  startLeft = el.scrollLeft
  dragging.value = true
  el.setPointerCapture?.(event.pointerId)

  const onMove = (e) => {
    const dx = e.clientX - startX
    if (Math.abs(dx) > 6) moved = true
    el.scrollLeft = startLeft - dx
  }

  const onUp = (e) => {
    dragging.value = false
    el.releasePointerCapture?.(event.pointerId)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    if (moved && e.target.closest('a')) {
      const kill = (ev) => {
        ev.preventDefault()
        ev.stopPropagation()
      }
      el.addEventListener('click', kill, { capture: true, once: true })
      window.setTimeout(() => el.removeEventListener('click', kill, true), 60)
    }
  }

  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}

const onWheel = (event) => {
  const el = scroller.value
  if (!el) return
  if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
    el.scrollLeft += event.deltaY
  }
}
</script>

<style scoped>
.clothesline {
  padding: 8px 0 4px;
}

.line-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 0 2px 14px;
}

.line-title {
  margin: 0;
  color: var(--ink);
  font-family: var(--font-display);
  font-size: 19px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.line-track {
  position: relative;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 26px 6px 30px;
  cursor: grab;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  touch-action: pan-y;
}

.line-track::-webkit-scrollbar { display: none; }
.line-track.dragging { cursor: grabbing; }

.rope {
  position: absolute;
  left: 0;
  top: -10px;
  width: 100%;
  height: 26px;
  pointer-events: none;
}

.rope path {
  fill: none;
  stroke: var(--text-4);
  stroke-width: 1.6;
  opacity: 0.5;
  vector-effect: non-scaling-stroke;
  stroke-linecap: round;
}

.hang-list {
  position: relative;
  display: flex;
  gap: 20px;
  width: max-content;
  margin: 0;
  padding: 0 4px;
  list-style: none;
}

.hang {
  position: relative;
  width: 188px;
  flex: 0 0 auto;
  padding-top: 10px;
  transform-origin: 50% -8px;
  animation: hangSway var(--sway-dur, 5s) ease-in-out var(--sway-delay, 0s) infinite alternate;
}

.hang:hover { animation-play-state: paused; }

@keyframes hangSway {
  from { transform: rotate(calc(-1 * var(--sway-amt, 1deg))); }
  to { transform: rotate(var(--sway-amt, 1deg)); }
}

.pin {
  position: absolute;
  left: 50%;
  top: -6px;
  z-index: 2;
  width: 12px;
  height: 30px;
  transform: translateX(-50%);
  background: linear-gradient(180deg, var(--cream-3), var(--cream-4));
  border: 1px solid var(--line-strong);
  border-radius: 3px 3px 2px 2px;
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
}

.pin i {
  position: absolute;
  left: 50%;
  top: 4px;
  width: 4px;
  height: 14px;
  transform: translateX(-50%);
  background: var(--card);
  border-radius: 2px;
}

.hang-card {
  display: flex;
  flex-direction: column;
  background: var(--card);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-soft);
  overflow: hidden;
  text-decoration: none;
  transition: box-shadow 0.3s var(--fish-ease), translate 0.3s var(--ease-out-expo);
}

.hang-card:hover { box-shadow: var(--shadow-md); translate: 0 -3px; }

.hang-photo {
  position: relative;
  display: block;
  aspect-ratio: 4 / 3;
  background: var(--cream-1);
  overflow: hidden;
}

.hang-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.hang-body { display: flex; flex-direction: column; gap: 5px; padding: 9px 11px 11px; }

.hang-title {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.42;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.hang-foot { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }

.hang-price {
  color: var(--primary-2);
  font-family: var(--font-mono);
  font-size: 14px;
  font-weight: 700;
}

.hang-time { color: var(--text-4); font-size: 11px; }

@media (max-width: 767px) {
  .hang { width: 158px; }
  .hang-list { gap: 14px; }
  .line-track { padding: 22px 2px 22px; }
}

@media (prefers-reduced-motion: reduce) {
  .hang { animation: none; }
  .hang-card:hover { translate: none; }
}
</style>
