<template>
  <div
    ref="wallRef"
    class="nw-wall"
    :style="{ height: `${wallHeight}px` }"
    role="list"
    :aria-label="ariaLabel"
  >
    <div
      v-for="(item, index) in visibleItems"
      :key="item[keyField]"
      role="listitem"
      :class="['nw-note', `tone-${index % 3}`, { dealt: index < dealtCount, dragging: dragId === item[keyField], 'is-static': !draggable }]"
      :style="noteStyle(item, index)"
      @pointerdown="startDrag($event, item, index)"
    >
      <slot :item="item" :index="index" :dragging="dragId === item[keyField]" />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'

const emit = defineEmits(['visible-count'])

const props = defineProps({
  items: { type: Array, default: () => [] },
  keyField: { type: String, default: 'id' },
  storageKey: { type: String, default: '' },
  cardW: { type: Number, default: 238 },
  cardH: { type: Number, default: 178 },
  gap: { type: Number, default: 14 },
  minHeight: { type: Number, default: 320 },
  dealDelay: { type: Number, default: 150 },
  draggable: { type: Boolean, default: true },
  // 只铺满整行：末行凑不满时整行不展示，避免孤零零一张卡
  fullRowsOnly: { type: Boolean, default: false },
  ariaLabel: { type: String, default: '留言墙' }
})

const wallRef = ref(null)
const wallHeight = ref(props.minHeight)
const dealtCount = ref(0)
const dragId = ref(null)
const positions = ref({})

const colCount = ref(3)
let dealTimer = 0
let zTop = 100
let abortDeal = false

// 手机上是单列静态列表（见文末样式）：不旋转、不拖动、不裁行
const isPhone = ref(typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches)
const phoneQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)') : null
const syncPhone = (e) => { isPhone.value = e.matches }
if (phoneQuery) phoneQuery.addEventListener('change', syncPhone)

const visibleItems = computed(() => {
  // 手机单列铺开，末行不整的情况也要全展示，否则最后几条评价会被"只铺满整行"裁掉
  if (!props.fullRowsOnly || isPhone.value) return props.items
  const cols = colCount.value || 1
  const total = props.items.length
  // 不足一行时仍然展示第一行，避免评价少时整段空白
  if (total <= cols) return props.items
  return props.items.slice(0, Math.floor(total / cols) * cols)
})

// 让父级知道当前实际铺出的卡片数，用于判断是否需要「查看全部」
watch(
  () => visibleItems.value.length,
  (count) => emit('visible-count', count),
  { immediate: true }
)

const noteStyle = (item, index) => {
  const p = positions.value[item[props.keyField]]
  if (!p) return { opacity: 0 }
  return {
    width: `${props.cardW}px`,
    height: `${props.cardH}px`,
    transform: `translate3d(${p.x}px, ${p.y}px, 0) rotate(${p.r}deg)`,
    zIndex: p.z
  }
}

const buildLayout = () => {
  const el = wallRef.value
  if (!el) return
  const boxW = el.clientWidth
  const usable = Math.max(props.cardW, boxW)
  colCount.value = Math.max(1, Math.floor((usable + props.gap) / (props.cardW + props.gap)))
  const items = visibleItems.value
  const rows = Math.ceil(items.length / colCount.value)
  const rowGap = props.cardH + props.gap + 6
  const stageWidth = colCount.value * props.cardW + (colCount.value - 1) * props.gap
  const offsetX = Math.max(0, (boxW - stageWidth) / 2)
  wallHeight.value = Math.max(props.minHeight, rows * rowGap + 4)

  const next = {}
  items.forEach((item, i) => {
    const col = i % colCount.value
    const row = Math.floor(i / colCount.value)
    const jitterX = ((i * 37) % 11) - 5
    const jitterY = ((i * 53) % 9) - 4
    const rot = (((i * 29) % 7) - 3) * 0.55
    next[item[props.keyField]] = {
      x: offsetX + col * (props.cardW + props.gap) + jitterX,
      y: row * rowGap + jitterY,
      r: rot,
      z: i + 1
    }
  })
  positions.value = next
}

const persist = () => {
  if (!props.storageKey) return
  try {
    localStorage.setItem(props.storageKey, JSON.stringify(positions.value))
  } catch (e) {
    /* 存储不可用时忽略：只影响下次打开的摆放 */
  }
}

const restore = () => {
  if (!props.storageKey) return false
  try {
    const raw = localStorage.getItem(props.storageKey)
    if (!raw) return false
    const saved = JSON.parse(raw)
    const items = visibleItems.value
    const valid = items.length > 0 && items.every((item) => saved[item[props.keyField]])
    if (!valid) return false
    positions.value = saved
    const used = items.map((item) => saved[item[props.keyField]])
    zTop = Math.max(100, ...used.map((p) => Number(p.z) || 0))
    wallHeight.value = Math.max(
      props.minHeight,
      ...used.map((p) => Number(p.y) + props.cardH + 12)
    )
    return true
  } catch (e) {
    return false
  }
}

const deal = () => {
  window.clearInterval(dealTimer)
  abortDeal = false
  dealtCount.value = 0
  const step = () => {
    if (abortDeal || dealtCount.value >= visibleItems.value.length) {
      window.clearInterval(dealTimer)
      return
    }
    dealtCount.value += 1
  }
  step()
  dealTimer = window.setInterval(step, props.dealDelay)
}

const relayout = () => {
  abortDeal = true
  window.clearInterval(dealTimer)
  dealtCount.value = 0
  dragId.value = null
  buildLayout()
  persist()
  nextTick(() => {
    abortDeal = false
    deal()
  })
}

const startDrag = (event, item, index) => {
  if (!props.draggable || isPhone.value) return
  if (event.button !== undefined && event.button !== 0) return
  const key = item[props.keyField]
  if (!positions.value[key]) return
  if (index >= dealtCount.value) return

  const el = event.currentTarget
  const startX = event.clientX
  const startY = event.clientY
  const origin = { ...positions.value[key] }
  let moved = false

  dragId.value = key
  zTop += 1
  positions.value[key] = { ...origin, z: zTop }
  try { el.setPointerCapture?.(event.pointerId) } catch (e) { /* 合成事件无有效 pointerId */ }

  const onMove = (e) => {
    const dx = e.clientX - startX
    const dy = e.clientY - startY
    if (Math.abs(dx) + Math.abs(dy) > 6) moved = true
    const box = wallRef.value?.getBoundingClientRect()
    const maxX = box ? box.width - props.cardW - 4 : 9999
    const maxY = box ? wallHeight.value - props.cardH - 4 : 9999
    const nx = Math.min(Math.max(origin.x + dx, 4), Math.max(4, maxX))
    const ny = Math.min(Math.max(origin.y + dy, 4), Math.max(4, maxY))
    positions.value[key] = { ...positions.value[key], x: nx, y: ny }
  }

  const onUp = () => {
    try { el.releasePointerCapture?.(event.pointerId) } catch (e) { /* 同上 */ }
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    if (moved) persist()
    dragId.value = null
  }

  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}

// 展示数量变化（新增/删除、列数变化导致裁掉末行）时重排，新卡片直接落定，不重播入场
watch(
  () => visibleItems.value.length,
  async (next, prev) => {
    if (!next || next === prev) return
    await nextTick()
    buildLayout()
    dealtCount.value = next
  }
)

const resizeObserver = typeof ResizeObserver !== 'undefined'
  ? new ResizeObserver(() => {
      if (!visibleItems.value.length) return
      buildLayout()
      dealtCount.value = visibleItems.value.length
    })
  : null

onMounted(async () => {
  if (!props.items.length) return
  await nextTick()
  const restored = restore()
  if (!restored) buildLayout()
  emit('visible-count', visibleItems.value.length)
  if (wallRef.value && resizeObserver) resizeObserver.observe(wallRef.value)

  if (restored || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    dealtCount.value = visibleItems.value.length
    return
  }
  deal()
})

onBeforeUnmount(() => {
  abortDeal = true
  window.clearInterval(dealTimer)
  resizeObserver?.disconnect()
  phoneQuery?.removeEventListener('change', syncPhone)
})

defineExpose({ relayout })
</script>

<style scoped>
.nw-wall {
  position: relative;
  width: 100%;
  overflow: hidden;
  border-radius: var(--radius-xl);
  background:
    radial-gradient(circle at 14% 6%, var(--cream-1) 0%, transparent 42%),
    radial-gradient(circle at 88% 88%, var(--primary-3) 0%, transparent 46%);
}

.nw-note {
  position: absolute;
  left: 0;
  top: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 15px 15px 13px;
  background: var(--card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  cursor: grab;
  opacity: 0;
  transform-origin: 50% 60%;
  transition: opacity 0.16s linear, box-shadow 0.2s var(--fish-ease), scale 0.18s var(--ease-out-back);
  user-select: none;
  touch-action: none;
  will-change: transform;
}

.nw-note.is-static { cursor: default; touch-action: auto; }

.nw-note.tone-1 { background: var(--cream-1); }
.nw-note.tone-2 { background: color-mix(in srgb, var(--primary-3) 34%, var(--card)); }

.nw-note.dealt { opacity: 1; }
.nw-note.dealt:hover { box-shadow: var(--shadow-lg); scale: 1.015; }
.nw-note.dragging {
  cursor: grabbing;
  box-shadow: var(--shadow-lg);
  scale: 1.03;
  transition: box-shadow 0.2s var(--fish-ease), scale 0.18s var(--ease-out-back);
}

/* 每张卡片的纸面质感：顶部一枚小胶带 */
.nw-note::before {
  content: '';
  position: absolute;
  left: 50%;
  top: -7px;
  width: 54px;
  height: 16px;
  background: color-mix(in srgb, var(--primary-3) 70%, var(--card));
  border-radius: 2px;
  transform: translateX(-50%) rotate(-1.2deg);
  pointer-events: none;
}

/* 卡片内容禁选，但内部链接/按钮仍可点击 */
.nw-note ::selection { background: transparent; }

@media (prefers-reduced-motion: reduce) {
  .nw-note { transition: none; }
  .nw-note.dealt:hover { scale: 1; }
}

@media (hover: none) {
  .nw-note.dealt:hover { scale: 1; }
}

/* 手机：纸条摊平成单列卡片。旋转与拖拽在窄屏上既裁边又吃掉页面滚动 */
@media (max-width: 767px) {
  .nw-wall {
    height: auto !important;
    min-height: 0 !important;
    display: flex;
    flex-direction: column;
    gap: 10px;
    overflow: visible;
    background: transparent;
  }

  .nw-note {
    position: static !important;
    width: 100% !important;
    height: auto !important;
    min-height: 0 !important;
    transform: none !important;
    opacity: 1 !important;
    z-index: auto !important;
    touch-action: auto;
    cursor: default;
    box-shadow: var(--shadow);
  }

  .nw-note::before { display: none; }
}
</style>
