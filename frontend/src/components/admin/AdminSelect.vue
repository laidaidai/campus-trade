<template>
  <select ref="el" v-bind="$attrs" :value="modelValue" @change="onChange">
    <slot />
  </select>
</template>

<script setup>
/**
 * 后台下拉：包住原生 select（移动端仍有系统选择器），
 * 只统一 v-model 写法，class 与事件透传，皮肤样式继续吃 .filter-select 等类。
 */
import { ref } from 'vue'

defineOptions({ inheritAttrs: true })

const props = defineProps({
  modelValue: { type: [String, Number], default: '' },
  modelModifiers: { type: Object, default: () => ({}) }
})

const emit = defineEmits(['update:modelValue'])
const el = ref(null)

const onChange = (event) => {
  const raw = event.target.value
  if (!props.modelModifiers?.number) {
    emit('update:modelValue', raw)
    return
  }
  const num = parseFloat(raw)
  emit('update:modelValue', Number.isNaN(num) ? raw : num)
}

defineExpose({
  el,
  focus: () => el.value?.focus()
})
</script>
