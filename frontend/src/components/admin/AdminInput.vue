<template>
  <input ref="el" v-bind="bindings" :type="type" @input="onInput" />
</template>

<script setup>
/**
 * 后台输入框：v-model 走 modelValue/update:modelValue，
 * 其余属性（class、placeholder、min、max、disabled…）原样透传到原生 input，
 * 这样既统一了模板写法，也不破坏既有的 CSS 选择器与键盘行为。
 */
import { computed, ref, useAttrs } from 'vue'

defineOptions({ inheritAttrs: true })

const props = defineProps({
  modelValue: { type: [String, Number], default: undefined },
  type: { type: String, default: 'text' },
  // v-model.number / v-model.trim 的修饰符要由组件自己兑现，否则数字会退化成字符串
  modelModifiers: { type: Object, default: () => ({}) }
})

const emit = defineEmits(['update:modelValue'])
const attrs = useAttrs()
const el = ref(null)

const bindings = computed(() => {
  const base = { ...attrs }
  if (props.modelValue !== undefined) base.value = props.modelValue
  return base
})

const onInput = (event) => {
  if (props.modelValue === undefined) return
  let next = event.target.value
  if (props.modelModifiers?.trim) next = next.trim()
  if (props.modelModifiers?.number) {
    const num = parseFloat(next)
    next = Number.isNaN(num) ? next : num
  }
  emit('update:modelValue', next)
}

defineExpose({
  el,
  focus: () => el.value?.focus(),
  select: () => el.value?.select()
})
</script>
