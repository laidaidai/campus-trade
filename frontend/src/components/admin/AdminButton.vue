<template>
  <button ref="el" v-bind="$attrs" :type="type">
    <slot />
  </button>
</template>

<script setup>
/**
 * 后台按钮：保留原生 <button> 语义（键盘、表单提交、disabled），
 * 让模板里不再散落裸标签，样式仍由 admin 皮肤的 .btn-* 类决定。
 */
import { ref } from 'vue'

defineOptions({ inheritAttrs: true })

defineProps({ type: { type: String, default: 'button' } })

const el = ref(null)

defineExpose({
  el,
  focus: () => el.value?.focus()
})
</script>
