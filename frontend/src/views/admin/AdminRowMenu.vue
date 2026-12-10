<template>
  <div class="row-menu" ref="rootEl">
    <AdminButton
      ref="btnEl"
      type="button"
      class="row-menu-btn"
      :aria-expanded="open"
      aria-haspopup="menu"
      aria-label="更多操作"
      @click.stop="toggle"
    >
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="5" cy="12" r="2" />
        <circle cx="12" cy="12" r="2" />
        <circle cx="19" cy="12" r="2" />
      </svg>
    </AdminButton>
    <div
      v-if="open"
      ref="popEl"
      class="row-menu-pop"
      :class="{ up }"
      :style="shiftX ? { right: -shiftX + 'px' } : null"
      role="menu"
      @click="close"
    >
      <slot />
    </div>
  </div>
</template>

<script setup>
import { ref, nextTick, onMounted, onBeforeUnmount } from 'vue'
import AdminButton from '@/components/admin/AdminButton.vue'

const open = ref(false)
const up = ref(false)
const shiftX = ref(0)
const rootEl = ref(null)
const btnEl = ref(null)
const popEl = ref(null)
let openedAt = 0
// 表格容器 overflow-x:auto 会同时裁切纵向内容，菜单打开期间临时放开
const clipEl = ref(null)

const place = () => {
  const btn = btnEl.value
  const pop = popEl.value
  if (!btn || !pop) return
  const rect = btn.getBoundingClientRect()
  const height = pop.offsetHeight + 12
  const below = window.innerHeight - rect.bottom
  up.value = height > below && rect.top > below

  // 菜单右对齐触发器；触发器贴屏幕左/右边缘时整体平移回视口内
  const width = pop.offsetWidth
  const pad = 8
  const left = rect.right - width
  if (left < pad) shiftX.value = pad - left
  else if (rect.right > window.innerWidth - pad) shiftX.value = window.innerWidth - pad - rect.right
  else shiftX.value = 0
}

const openMenu = async () => {
  open.value = true
  // 记录打开时刻：同一次点击冒泡到 document 的外部关闭监听时不再把它当成「点外面」
  openedAt = performance.now()
  clipEl.value = rootEl.value?.closest('.table-wrap') || null
  clipEl.value?.classList.add('row-menu-open')
  await nextTick()
  place()
  window.addEventListener('scroll', close, true)
  window.addEventListener('resize', close)
}

const close = () => {
  if (!open.value) return
  open.value = false
  up.value = false
  shiftX.value = 0
  clipEl.value?.classList.remove('row-menu-open')
  clipEl.value = null
  window.removeEventListener('scroll', close, true)
  window.removeEventListener('resize', close)
}
const toggle = () => (open.value ? close() : openMenu())

const onDocClick = (e) => {
  if (!open.value) return
  // 触发打开的那一次点击自身（事件时间戳早于打开时刻）不算「点外面」，
  // 避免 open 与 outside-close 在同一事件里互相抵消
  if (e.timeStamp && e.timeStamp <= openedAt) return
  if (rootEl.value && !rootEl.value.contains(e.target)) close()
}
const onKeydown = (e) => {
  if (e.key !== 'Escape' || !open.value) return
  const hadFocus = popEl.value?.contains(document.activeElement)
  close()
  if (hadFocus) btnEl.value?.focus()
}

onMounted(() => {
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKeydown)
  close()
})
</script>
