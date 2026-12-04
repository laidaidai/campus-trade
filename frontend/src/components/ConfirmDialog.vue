<template>
  <BaseDialog :visible="visible" :title="title" size="sm" :close-on-overlay="closeOnClickOverlay" @close="handleCancel">
    <div class="confirm-body">
      <span class="confirm-icon" :class="`is-${type}`" aria-hidden="true">
        <svg v-if="type === 'warning'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
          <path d="M12 3 2.8 19.2A1.4 1.4 0 0 0 4 21.2h16a1.4 1.4 0 0 0 1.2-2L12 3Z"></path>
          <path d="M12 9v5"></path>
          <path d="M12 17.6v.1"></path>
        </svg>
        <svg v-else-if="type === 'danger'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
          <circle cx="12" cy="12" r="9"></circle>
          <path d="m15 9-6 6M9 9l6 6"></path>
        </svg>
        <svg v-else-if="type === 'success'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
          <polyline points="22 4 12 14.01 9 11.01"></polyline>
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
          <circle cx="12" cy="12" r="9"></circle>
          <path d="M12 11v5.5"></path>
          <path d="M12 7.6v.1"></path>
        </svg>
      </span>
      <p class="confirm-message">{{ message }}</p>
    </div>

    <template #footer>
      <button v-if="showCancel" type="button" class="btn btn-secondary" @click="handleCancel">
        {{ cancelText }}
      </button>
      <button type="button" class="btn" :class="confirmButtonClass" @click="handleConfirm">
        {{ confirmText }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup>
import { ref, computed } from 'vue'
import BaseDialog from '@/components/ui/BaseDialog.vue'

const props = defineProps({
  title: {
    type: String,
    default: '提示'
  },
  message: {
    type: String,
    required: true
  },
  type: {
    type: String,
    default: 'info', // info, warning, danger, success
    validator: (value) => ['info', 'warning', 'danger', 'success'].includes(value)
  },
  confirmText: {
    type: String,
    default: '确定'
  },
  cancelText: {
    type: String,
    default: '取消'
  },
  showCancel: {
    type: Boolean,
    default: true
  },
  closeOnClickOverlay: {
    type: Boolean,
    default: true
  }
})

const emit = defineEmits(['confirm', 'cancel', 'close'])

const visible = ref(false)

const iconType = computed(() => {
  return `icon-${props.type}`
})

const confirmButtonClass = computed(() => {
  return props.type === 'danger' ? 'btn-danger' : 'btn-primary'
})

const show = () => {
  visible.value = true
}

const hide = () => {
  visible.value = false
}

const handleConfirm = () => {
  emit('confirm')
  hide()
}

const handleCancel = () => {
  emit('cancel')
  hide()
}

const handleOverlayClick = () => {
  if (props.closeOnClickOverlay) {
    handleCancel()
  }
}


defineExpose({
  show,
  hide
})
</script>

<style scoped>
.confirm-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 6px 0 10px;
  text-align: center;
}

.confirm-icon {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  flex: 0 0 auto;
  border-radius: var(--radius-full);
  background: var(--cream-1);
  color: var(--text-2);
  box-shadow: 0 0 0 6px color-mix(in srgb, var(--cream-1) 60%, transparent);
}

.confirm-icon svg { width: 23px; height: 23px; }
.confirm-icon.is-warning { background: var(--warn-bg); color: var(--warn-text); box-shadow: 0 0 0 6px color-mix(in srgb, var(--warn-bg) 55%, transparent); }
.confirm-icon.is-danger { background: var(--danger-bg); color: var(--danger); box-shadow: 0 0 0 6px color-mix(in srgb, var(--danger-bg) 55%, transparent); }
.confirm-icon.is-success { background: var(--cream-1); color: var(--ink); }
.confirm-icon.is-info { background: var(--cream-1); color: var(--text-2); }

.confirm-message {
  max-width: 36ch;
  margin: 0;
  color: var(--text-2);
  font-size: 14px;
  line-height: 1.7;
  white-space: pre-line;
  word-break: break-word;
}
</style>
