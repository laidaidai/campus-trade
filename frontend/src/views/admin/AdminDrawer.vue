<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="admin-modal-root"
      :data-admin-theme="theme"
    >
      <div class="admin-modal-backdrop" @click.self="$emit('close')">
        <div
          ref="modalRef"
          class="admin-modal"
          :class="`admin-modal--${size}`"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
        >
          <header class="modal-head">
            <div class="modal-head-left">
              <h2>{{ title }}</h2>
              <slot name="header-badge" />
            </div>
            <div class="modal-head-right">
              <slot name="header-extra" />
              <AdminButton ref="closeBtnRef" type="button" class="modal-close" aria-label="关闭" @click="$emit('close')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </AdminButton>
            </div>
          </header>

          <div class="modal-body">
            <slot />
          </div>

          <footer v-if="$slots.footer" class="modal-foot">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
/* 管理后台通用居中详情弹窗（原侧边抽屉升级，保留组件名兼容各页调用） */
import { inject, ref, watch, nextTick, onBeforeUnmount } from 'vue'
import AdminButton from '@/components/admin/AdminButton.vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '详情' },
  size: { type: String, default: 'md' } // sm (460px) | md (620px) | lg (740px)
})
const emit = defineEmits(['close'])

const theme = inject('adminTheme', ref('light'))

const modalRef = ref(null)
const closeBtnRef = ref(null)
let lastFocused = null

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const onKeydown = (e) => {
  if (!props.open) return
  // 抽屉之上还开着确认弹窗（BaseDialog / showConfirm）时，键盘事件交给最上层处理，
  // 否则一次 Esc 会把抽屉和确认框一起关掉。
  if (document.querySelector('.bd-overlay:not(.bd-leave-active)')) return
  if (e.key === 'Escape') {
    emit('close')
    return
  }
  // 焦点圈禁：Tab 循环限制在弹窗内
  if (e.key === 'Tab' && modalRef.value) {
    const nodes = Array.from(modalRef.value.querySelectorAll(FOCUSABLE))
      .filter((el) => el.offsetParent !== null || el === document.activeElement)
    if (!nodes.length) return
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    const active = document.activeElement
    if (e.shiftKey && (active === first || !modalRef.value.contains(active))) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && (active === last || !modalRef.value.contains(active))) {
      e.preventDefault()
      first.focus()
    }
  }
}

let prevOverflow = ''
const syncBodyLock = (locked) => {
  if (typeof document === 'undefined') return
  if (locked) {
    prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeydown)
    // 打开时记录触发元素并把焦点移入弹窗
    lastFocused = document.activeElement
    nextTick(() => closeBtnRef.value?.focus())
  } else {
    document.body.style.overflow = prevOverflow
    window.removeEventListener('keydown', onKeydown)
    // 关闭后归还焦点到触发按钮
    if (lastFocused && typeof lastFocused.focus === 'function' && lastFocused.isConnected) {
      lastFocused.focus()
    }
    lastFocused = null
  }
}

watch(
  () => props.open,
  (val) => syncBodyLock(val),
  { immediate: true }
)

onBeforeUnmount(() => {
  if (props.open) syncBodyLock(false)
})
</script>
