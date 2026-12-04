<template>
  <BaseDialog
    :visible="visible"
    :title="title"
    :size="size"
    :close-on-overlay="false"
    @close="handleCancel"
  >
    <div class="cf-body">
      <p class="cf-message">{{ message }}</p>

      <div v-for="field in fields" :key="field.name" class="cf-field">
        <div class="cf-label">
          <span>{{ field.label }}</span>
          <em v-if="field.required">必选</em>
        </div>

        <div
          v-if="field.type === 'chips'"
          class="cf-chips"
          role="radiogroup"
          :aria-label="field.label"
        >
          <button
            v-for="opt in field.options"
            :key="opt"
            type="button"
            role="radio"
            class="cf-chip"
            :class="{ active: values[field.name] === opt }"
            :aria-checked="values[field.name] === opt"
            @click="values[field.name] = opt"
          >
            {{ opt }}
          </button>
        </div>

        <template v-else>
          <textarea
            v-if="field.type === 'textarea'"
            v-model="values[field.name]"
            class="cf-textarea"
            :maxlength="field.maxlength || 200"
            :placeholder="field.placeholder || ''"
            :aria-label="field.label"
            rows="3"
          ></textarea>
          <input
            v-else
            v-model="values[field.name]"
            class="cf-input"
            type="text"
            :maxlength="field.maxlength || 120"
            :placeholder="field.placeholder || ''"
            :aria-label="field.label"
          />
          <span v-if="field.maxlength" class="cf-count">
            {{ (values[field.name] || '').length }}/{{ field.maxlength }}
          </span>
        </template>
      </div>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="handleCancel">{{ cancelText }}</button>
      <button
        type="button"
        class="btn"
        :class="type === 'danger' ? 'btn-danger' : 'btn-primary'"
        :disabled="!valid"
        @click="handleConfirm"
      >
        {{ confirmText }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import BaseDialog from '@/components/ui/BaseDialog.vue'

const props = defineProps({
  title: { type: String, default: '请确认' },
  message: { type: String, default: '' },
  type: { type: String, default: 'warning' },
  confirmText: { type: String, default: '确定' },
  cancelText: { type: String, default: '取消' },
  size: { type: String, default: 'sm' },
  fields: { type: Array, default: () => [] }
})

const emit = defineEmits(['confirm', 'cancel', 'close'])

const visible = ref(false)
const values = reactive({})

const valid = computed(() =>
  props.fields.every((f) => !f.required || String(values[f.name] || '').trim())
)

const initValues = () => {
  Object.keys(values).forEach((k) => delete values[k])
  props.fields.forEach((f) => {
    values[f.name] = f.defaultValue ?? ''
  })
}

const show = () => {
  initValues()
  visible.value = true
}

const hide = () => {
  visible.value = false
}

const handleConfirm = () => {
  if (!valid.value) return
  emit('confirm', { ...values })
  hide()
}

const handleCancel = () => {
  emit('cancel')
  hide()
}

defineExpose({ show, hide })
</script>

<style scoped>
.cf-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 2px 0 8px;
}

.cf-message {
  margin: 0;
  color: var(--text-2);
  font-size: 14px;
  line-height: 1.7;
  white-space: pre-line;
  word-break: break-word;
}

.cf-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cf-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 650;
  color: var(--text-1, var(--ink));
}

.cf-label em {
  font-style: normal;
  font-size: 11px;
  font-weight: 600;
  color: var(--accent-danger, #c62f3d);
}

.cf-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.cf-chip {
  height: 32px;
  padding: 0 13px;
  border: 1px solid var(--line-strong, #d8e5f4);
  border-radius: 999px;
  background: transparent;
  color: var(--text-2);
  font-size: 12.5px;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease, color 0.16s ease;
}

.cf-chip:hover {
  border-color: var(--ink, #1f2d3d);
  color: var(--text-1, var(--ink));
}

.cf-chip.active {
  background: var(--primary-soft, #eaf3ff);
  border-color: var(--primary, #2f80ed);
  color: var(--primary-strong, #1f5fbf);
  font-weight: 650;
}

.cf-textarea,
.cf-input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--line-strong, #d8e5f4);
  border-radius: 10px;
  background: var(--card, #fff);
  color: var(--ink, #1f2d3d);
  font-size: 13.5px;
  line-height: 1.6;
  font-family: inherit;
  outline: none;
  resize: vertical;
}

.cf-textarea:focus,
.cf-input:focus {
  border-color: var(--ink, #1f2d3d);
}

.cf-count {
  align-self: flex-end;
  margin-top: -4px;
  font-size: 11.5px;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
</style>
