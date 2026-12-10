<template>
  <div ref="barEl" class="admin-table-bar">
    <div class="atb-title">
      <b>{{ label }}</b>
      <span v-if="total !== null && total !== undefined" class="atb-count">共 {{ total }} 条</span>
    </div>
    <div class="atb-actions">
      <slot name="actions" />
      <AdminButton type="button" class="atb-btn" :class="{ spinning: refreshing }" title="刷新列表" aria-label="刷新列表" @click="refresh">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" />
        </svg>
      </AdminButton>
      <AdminButton type="button" class="atb-btn" :title="fullscreen ? '退出全屏表格' : '全屏查看表格'" :aria-label="fullscreen ? '退出全屏表格' : '全屏查看表格'" @click="toggleFullscreen">
        <svg v-if="!fullscreen" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" />
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 8V5a2 2 0 0 1 2-2h3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M21 16v3a2 2 0 0 1-2 2h-3" />
        </svg>
      </AdminButton>
    </div>
  </div>
</template>

<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'
import AdminButton from '@/components/admin/AdminButton.vue'

defineProps({
  label: { type: String, default: '数据列表' },
  total: { type: [Number, String], default: null }
})

const barEl = ref(null)
const refreshing = ref(false)
const fullscreen = ref(false)

const refresh = () => {
  if (refreshing.value) return
  refreshing.value = true
  window.dispatchEvent(new CustomEvent('admin:refresh'))
  window.setTimeout(() => { refreshing.value = false }, 650)
}

const syncFullscreen = () => {
  fullscreen.value = document.fullscreenElement === barEl.value?.closest('.table-wrap')
}

const toggleFullscreen = async () => {
  const wrap = barEl.value?.closest('.table-wrap')
  if (!wrap) return
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await wrap.requestFullscreen()
  } catch { /* ignore */ }
}

onMounted(() => {
  delete document.documentElement.dataset.adminDensity
  document.addEventListener('fullscreenchange', syncFullscreen)
})

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', syncFullscreen)
})
</script>

<style scoped>
.admin-table-bar {
  position: sticky;
  top: 0;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 52px;
  padding: 0 16px;
  background: var(--ad-surface, #fff);
  border-bottom: 1px solid var(--ad-line-soft, #eef1f4);
}

.atb-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.atb-title b {
  color: var(--ad-ink, #323251);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}

.atb-count {
  color: var(--ad-ink-3, #7987a1);
  font-size: 12px;
  white-space: nowrap;
}

.atb-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.atb-btn {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ad-ink-3, #7987a1);
  cursor: pointer;
  transition: background-color .16s ease, color .16s ease;
}

.atb-btn:hover {
  background: var(--ad-hover, #f5f7fa);
  color: var(--ad-accent-ink, #446ff0);
}

.atb-btn.active {
  background: var(--ad-accent-soft, #edf2ff);
  color: var(--ad-accent-ink, #446ff0);
}

.atb-btn svg {
  width: 16px;
  height: 16px;
}

.atb-btn.spinning svg {
  animation: atb-spin .65s linear infinite;
}

@keyframes atb-spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 640px) {
  .admin-table-bar {
    min-height: 48px;
    padding: 0 12px;
  }

  .atb-title b {
    font-size: 12px;
  }
}
</style>
