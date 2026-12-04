<template>
  <div class="email-code-input">
    <div class="input-wrapper">
      <input
        v-model="localCode"
        type="text"
        inputmode="numeric"
        autocomplete="one-time-code"
        autocapitalize="off"
        spellcheck="false"
        pattern="[0-9]*"
        :aria-label="ariaLabel"
        :placeholder="placeholder"
        :disabled="disabled"
        :maxlength="6"
        @input="handleInput"
        class="code-input"
      />
      <button
        type="button"
        class="send-code-btn"
        :class="{ disabled: !canSend }"
        :disabled="!canSend"
        @click="handleSend"
      >
        {{ buttonText }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  email: { type: String, required: true },
  type: { type: String, default: 'register' }, // 'register' | 'reset-password'
  ariaLabel: { type: String, default: '邮箱验证码' },
  placeholder: { type: String, default: '请输入验证码' },
  disabled: { type: Boolean, default: false },
  // 必须是返回 Promise 的函数：resolve = 发送成功（启动倒计时），reject = 失败（不倒计时）
  // 不能用 emit——emit 的返回值不是父组件的 Promise，父级抛错会被吞掉
  sendCode: { type: Function, required: true }
})

const emit = defineEmits(['update:modelValue'])

const localCode = ref(props.modelValue)
const countdown = ref(0)
const sending = ref(false)

const canSend = computed(() => {
  return props.email && countdown.value === 0 && !sending.value && !props.disabled
})

const buttonText = computed(() => {
  if (sending.value) return '发送中...'
  if (countdown.value > 0) return `${countdown.value}秒`
  return '获取验证码'
})

const handleInput = () => {
  emit('update:modelValue', localCode.value)
}

const handleSend = async () => {
  if (!canSend.value) return

  sending.value = true

  try {
    await props.sendCode(props.email, props.type)

    // 只有发送真正成功（Promise resolve）才启动倒计时
    countdown.value = 60
    const timer = setInterval(() => {
      countdown.value--
      if (countdown.value <= 0) {
        clearInterval(timer)
      }
    }, 1000)
  } catch (error) {
    // 发送失败：不启动倒计时，错误信息由父级负责展示
  } finally {
    sending.value = false
  }
}

watch(() => props.modelValue, (newVal) => {
  localCode.value = newVal
})
</script>

<style scoped>
.email-code-input {
  width: 100%;
}

.input-wrapper {
  display: flex;
  align-items: stretch;
  gap: 8px;
}

.code-input {
  flex: 1;
  min-width: 0;
  min-height: 46px;
  padding: 11px 13px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 3px;
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.08em;
  font-variant-numeric: tabular-nums;
  font-family: inherit;
  transition: border-color 0.26s var(--fish-ease),
              box-shadow 0.26s var(--fish-ease),
              background-color 0.26s var(--fish-ease);
}

.code-input::placeholder {
  color: var(--text-4);
  font-weight: 400;
  letter-spacing: 0;
}

.code-input:focus {
  outline: none;
  background: var(--card);
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--primary-3);
}

.code-input:disabled {
  background: var(--cream-2);
  color: var(--text-3);
  cursor: not-allowed;
}

.send-code-btn {
  flex-shrink: 0;
  min-width: 108px;
  min-height: 46px;
  padding: 9px 16px;
  background: var(--primary-2);
  border: 1px solid var(--primary-2);
  border-radius: 3px;
  color: var(--on-primary);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.2s var(--fish-ease), border-color 0.2s var(--fish-ease), transform 0.18s var(--fish-ease);
}

.send-code-btn:hover:not(.disabled) {
  background: var(--primary);
  border-color: var(--primary);
}

.send-code-btn:active:not(.disabled) {
  transform: translateY(1px);
}

.send-code-btn.disabled {
  background: var(--cream-2);
  border-color: var(--line);
  box-shadow: none;
  color: var(--text-4);
  cursor: not-allowed;
}

@media (max-width: 480px) {
  .input-wrapper { gap: 6px; }
  .code-input { min-height: 44px; padding: 10px 12px; font-size: 14px; }
  .send-code-btn { min-width: 92px; min-height: 44px; padding: 8px 10px; font-size: 11px; }
}
</style>
