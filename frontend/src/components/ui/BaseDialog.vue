<template>
  <Teleport to="body">
    <Transition name="bd">
      <div
        v-if="visible"
        class="bd-overlay"
        :data-admin-theme="adminThemeAttr"
        @click.self="onOverlay"
      >
        <div
          ref="panelRef"
          class="bd-panel"
          :class="[`bd-panel--${size}`]"
          role="dialog"
          aria-modal="true"
          :aria-label="title || undefined"
          tabindex="-1"
        >
          <span class="bd-grip" aria-hidden="true"></span>

          <header v-if="title || $slots.header" class="bd-head">
            <div class="bd-titles">
              <p v-if="kicker" class="bd-kicker">{{ kicker }}</p>
              <h2 v-if="title" class="bd-title">{{ title }}</h2>
              <p v-if="subtitle" class="bd-sub">{{ subtitle }}</p>
            </div>
            <slot name="header" />
            <button v-if="closable" type="button" class="bd-close" aria-label="关闭" @click="onEsc">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </header>

          <div class="bd-body">
            <slot />
          </div>

          <footer v-if="$slots.footer" class="bd-foot">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, computed, inject, watch, onBeforeUnmount, nextTick } from 'vue'

// 后台夜间模式下，弹窗被 teleport 到 body，拿不到 .admin-shell 的主题令牌；
// 这里把主题标记带到浮层根节点，由 admin-skin.css 补一套暗色变量。
const adminTheme = inject('adminTheme', null)
const adminThemeAttr = computed(() => {
  if (adminTheme?.value) return adminTheme.value
  return document.documentElement.dataset.adminTheme || undefined
})

const props = defineProps({
  visible: { type: Boolean, default: false },
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  kicker: { type: String, default: '' },
  size: { type: String, default: 'md' },
  closable: { type: Boolean, default: true },
  closeOnOverlay: { type: Boolean, default: true }
})

const emit = defineEmits(['close', 'update:visible'])

const panelRef = ref(null)
let locked = false
let prevOverflow = ''
let lastFocused = null

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const focusables = () => {
  if (!panelRef.value) return []
  return Array.from(panelRef.value.querySelectorAll(FOCUSABLE))
    .filter((el) => el.offsetParent !== null || el === document.activeElement)
}

const lockScroll = () => {
  if (locked) return
  prevOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  locked = true
}

const unlockScroll = () => {
  if (!locked) return
  document.body.style.overflow = prevOverflow
  locked = false
}

const close = () => {
  emit('update:visible', false)
  emit('close')
}

const onEsc = () => close()

const onOverlay = () => {
  if (props.closeOnOverlay) close()
}

const onKeydown = (event) => {
  if (!props.visible) return
  // 嵌套弹窗时只有最上层响应 Esc 与 Tab 圈禁，避免一次关闭两层；
  // 正在播放离场动画的浮层仍在 DOM 里，必须排除，否则父弹窗第一次 Esc 会被它挡住。
  const overlays = Array.from(document.querySelectorAll('.bd-overlay'))
    .filter((el) => !el.classList.contains('bd-leave-active'))
  if (panelRef.value?.closest('.bd-overlay') !== overlays[overlays.length - 1]) return
  if (event.key === 'Escape') {
    event.stopPropagation()
    close()
    return
  }
  if (event.key !== 'Tab') return
  const nodes = focusables()
  if (!nodes.length) {
    event.preventDefault()
    panelRef.value?.focus({ preventScroll: true })
    return
  }
  const first = nodes[0]
  const last = nodes[nodes.length - 1]
  const active = document.activeElement
  if (event.shiftKey && (active === first || !panelRef.value?.contains(active))) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (active === last || !panelRef.value?.contains(active))) {
    event.preventDefault()
    first.focus()
  }
}

const restoreFocus = () => {
  if (lastFocused && typeof lastFocused.focus === 'function' && lastFocused.isConnected) {
    lastFocused.focus({ preventScroll: true })
  }
  lastFocused = null
  // 关闭嵌套弹窗后，若焦点落在已关闭的浮层上（元素已移除），把焦点收回仍在打开的最上层弹窗
  requestAnimationFrame(() => {
    const openOverlays = Array.from(document.querySelectorAll('.bd-overlay'))
      .filter((el) => !el.classList.contains('bd-leave-active'))
    const top = openOverlays[openOverlays.length - 1]
    if (top) {
      if (!top.contains(document.activeElement)) {
        top.querySelector('.bd-panel')?.focus({ preventScroll: true })
      }
      return
    }
    // 下层可能是后台详情弹窗（AdminDrawer），同样不能把焦点丢回 body
    const drawer = document.querySelector('.admin-modal-root .admin-modal')
    if (drawer && !drawer.contains(document.activeElement)) {
      const target = drawer.querySelector('.modal-close') || drawer.querySelector(FOCUSABLE)
      target?.focus({ preventScroll: true })
    }
  })
}

watch(() => props.visible, async (open) => {
  if (open) {
    lastFocused = document.activeElement
    lockScroll()
    window.addEventListener('keydown', onKeydown)
    await nextTick()
    panelRef.value?.focus({ preventScroll: true })
  } else {
    unlockScroll()
    window.removeEventListener('keydown', onKeydown)
    restoreFocus()
  }
}, { immediate: true })

onBeforeUnmount(() => {
  const wasOpen = locked
  unlockScroll()
  window.removeEventListener('keydown', onKeydown)
  // utils/dialog.js 会在确认后立刻卸载整个 app，watcher 来不及跑，焦点必须在这里归还
  if (wasOpen || props.visible) restoreFocus()
})
</script>

<style scoped>
.bd-overlay {
  position: fixed;
  inset: 0;
  /* 高于后台详情弹窗（.admin-modal-root 1400），抽屉里再开确认框不会被压在下层 */
  z-index: 1500;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28px;
  background: rgb(18 18 18 / 46%);
  backdrop-filter: blur(10px) saturate(118%);
  -webkit-backdrop-filter: blur(10px) saturate(118%);
}

.bd-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: calc(100dvh - 56px);
  background: var(--card);
  border-radius: 26px;
  box-shadow:
    0 40px 90px -30px rgb(0 0 0 / 38%),
    0 12px 30px -12px rgb(0 0 0 / 16%),
    0 1px 0 rgb(255 255 255 / 70%) inset;
  outline: none;
  overflow: hidden;
}

.bd-panel--sm { max-width: 440px; }
.bd-panel--md { max-width: 600px; }
.bd-panel--lg { max-width: 800px; }

.bd-grip { display: none; }

.bd-head {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 26px 28px 18px;
}

.bd-titles { flex: 1; min-width: 0; }

.bd-kicker {
  margin: 0 0 7px;
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.bd-title {
  margin: 0;
  color: var(--ink);
  font-family: var(--font-display);
  font-size: 23px;
  font-weight: 750;
  line-height: 1.22;
  letter-spacing: -0.022em;
  text-wrap: balance;
}

.bd-sub { margin: 6px 0 0; color: var(--text-3); font-size: 13px; line-height: 1.6; }

.bd-close {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  margin: -4px -4px 0 0;
  padding: 0;
  background: var(--cream-1);
  border: 0;
  border-radius: var(--radius-full);
  color: var(--text-2);
  cursor: pointer;
  transition: background-color 0.2s var(--fish-ease), color 0.2s var(--fish-ease), transform 0.24s var(--ease-out-expo);
}

.bd-close svg { width: 15px; height: 15px; }
.bd-close:hover { background: var(--ink); color: var(--card); transform: rotate(90deg); }

.bd-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 28px 28px;
  scrollbar-width: thin;
  scrollbar-color: var(--cream-4) transparent;
}

.bd-body::-webkit-scrollbar { width: 8px; }
.bd-body::-webkit-scrollbar-thumb {
  background: var(--cream-4);
  border: 2px solid var(--card);
  border-radius: var(--radius-full);
}
.bd-body::-webkit-scrollbar-track { background: transparent; }

.bd-foot {
  display: flex;
  gap: 10px;
  padding: 18px 28px calc(20px + env(safe-area-inset-bottom, 0px));
  background: var(--cream-1);
}

.bd-foot :slotted(button) { flex: 1; }

/* 入场：轻微上浮 + 缩放，退场更快 */
.bd-enter-active { transition: opacity 0.24s var(--fish-ease); }
.bd-leave-active { transition: opacity 0.16s var(--fish-ease); }
.bd-enter-active .bd-panel { transition: transform 0.42s var(--ease-out-expo), opacity 0.26s var(--fish-ease); }
.bd-leave-active .bd-panel { transition: transform 0.18s var(--fish-ease), opacity 0.16s var(--fish-ease); }
.bd-enter-from, .bd-leave-to { opacity: 0; }
.bd-enter-from .bd-panel { transform: translateY(20px) scale(0.965); opacity: 0; }
.bd-leave-to .bd-panel { transform: translateY(10px) scale(0.985); opacity: 0; }

@media (max-width: 640px) {
  .bd-overlay { align-items: flex-end; padding: 0; }

  .bd-panel {
    max-width: none;
    max-height: 90dvh;
    border-radius: 24px 24px 0 0;
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }

  /* 有 footer 时安全区由 footer 统一承担，避免叠加两次 */
  .bd-panel:has(.bd-foot) { padding-bottom: 0; }

  .bd-grip {
    display: block;
    width: 42px;
    height: 4px;
    margin: 10px auto 0;
    background: var(--cream-4);
    border-radius: var(--radius-full);
  }

  .bd-head { padding: 14px 22px 14px; }
  .bd-title { font-size: 20px; }
  .bd-body { padding: 0 22px 22px; }
  .bd-foot { padding: 14px 22px calc(16px + env(safe-area-inset-bottom, 0px)); }

  .bd-enter-from .bd-panel, .bd-leave-to .bd-panel { transform: translateY(100%); opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .bd-enter-active, .bd-leave-active,
  .bd-enter-active .bd-panel, .bd-leave-active .bd-panel { transition: none; }
}
</style>
