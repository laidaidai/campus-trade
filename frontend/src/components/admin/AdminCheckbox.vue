<template>
  <input ref="el" v-bind="$attrs" type="checkbox" :checked="Boolean(modelValue)" @change="onChange" />
</template>

<script setup>
/**
 * 后台勾选框：type=checkbox 由组件固定，模板里只写 v-model，
 * 各页面用 CSS 把它画成薄荷勾选块，这里不引入额外 DOM 层级。
 */
import { ref } from 'vue'

defineOptions({ inheritAttrs: true })

defineProps({ modelValue: { type: Boolean, default: false } })

const emit = defineEmits(['update:modelValue'])
const el = ref(null)

const onChange = (event) => emit('update:modelValue', event.target.checked)

defineExpose({
  el,
  focus: () => el.value?.focus()
})
</script>
