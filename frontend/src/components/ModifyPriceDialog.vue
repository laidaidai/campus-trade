<template>
  <BaseDialog
    :visible="visible"
    title="修改订单价格"
    kicker="议价"
    size="sm"
    subtitle="买家确认新价格后，订单才会更新"
    @close="handleClose"
  >
    <div class="mp">
      <div class="mp-compare">
        <div class="mp-now">
          <span>当前价格</span>
          <strong>¥{{ orderData?.original_price || 0 }}</strong>
        </div>
        <svg class="mp-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 12h14"></path><path d="m13 6 6 6-6 6"></path>
        </svg>
        <div class="mp-next">
          <span>修改为</span>
          <strong>¥{{ newPrice || '—' }}</strong>
        </div>
      </div>

      <label class="mp-field" for="modify-order-price">
        <span class="mp-label">新价格</span>
        <div class="mp-input">
          <span aria-hidden="true">¥</span>
          <input
            id="modify-order-price"
            v-model="newPrice"
            type="number"
            inputmode="decimal"
            placeholder="0.00"
            min="0"
            step="0.01"
          />
        </div>
      </label>

      <p class="mp-hint">价格会以一条议价消息发送给对方，对方接受后生效。</p>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="handleClose">取消</button>
      <button
        type="button"
        class="btn btn-primary"
        :disabled="!isValidPrice || submitting"
        @click="handleSubmit"
      >
        {{ submitting ? '发送中…' : '发送新价格' }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import BaseDialog from '@/components/ui/BaseDialog.vue'

const props = defineProps({
  visible: {
    type: Boolean,
    default: false
  },
  orderData: {
    type: Object,
    default: () => ({})
  }
})

const emit = defineEmits(['close', 'submit'])

const newPrice = ref('')
const submitting = ref(false)

// 验证价格
const isValidPrice = computed(() => {
  const price = parseFloat(newPrice.value)
  return !isNaN(price) && price > 0
})

// 提交
const handleSubmit = () => {
  if (!isValidPrice.value) {
    return
  }

  submitting.value = true
  
  emit('submit', {
    new_price: parseFloat(newPrice.value)
  })

  // 重置会在关闭时处理
}

// 关闭
const handleClose = () => {
  emit('close')
  setTimeout(() => {
    newPrice.value = ''
    submitting.value = false
  }, 300)
}

// 监听visible变化
watch(() => props.visible, (newVal) => {
  if (newVal && props.orderData) {
    // 默认使用当前价格
    newPrice.value = props.orderData.final_price || props.orderData.original_price || ''
  }
})
</script>

<style scoped>
.mp {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding-top: 2px;
}

.mp-compare {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 28px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  padding: 16px 18px;
  background: var(--cream-1);
  border-radius: 18px;
}

.mp-now,
.mp-next {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.mp-now span,
.mp-next span {
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.mp-now strong,
.mp-next strong {
  color: var(--text-2);
  font-family: var(--font-mono);
  font-size: 22px;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.mp-next strong { color: var(--primary); }

.mp-arrow {
  width: 18px;
  height: 18px;
  color: var(--cream-4);
}

.mp-field { display: flex; flex-direction: column; gap: 8px; }

.mp-label {
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
}

.mp-input {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 62px;
  padding: 0 18px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-lg);
  transition: border-color 0.22s var(--fish-ease), box-shadow 0.22s var(--fish-ease);
}

.mp-input:focus-within {
  border-color: var(--ink);
  box-shadow: 0 0 0 3px var(--cream-2);
}

.mp-input > span {
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 24px;
  font-weight: 600;
}

.mp-input input {
  flex: 1;
  width: 100%;
  height: 100%;
  padding: 0;
  background: transparent;
  border: 0;
  outline: none;
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 30px;
  font-weight: 700;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.mp-input input::placeholder {
  color: var(--cream-4);
  font-size: 26px;
  font-weight: 500;
}

.mp-input input::-webkit-outer-spin-button,
.mp-input input::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.mp-hint {
  margin: -4px 0 0;
  color: var(--text-4);
  font-size: 11.5px;
  line-height: 1.6;
}

@media (max-width: 640px) {
  .mp-compare { padding: 14px 16px; }
  .mp-now strong, .mp-next strong { font-size: 20px; }
  .mp-input { height: 58px; }
  .mp-input input { font-size: 27px; }
}
</style>
