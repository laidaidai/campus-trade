<template>
  <span class="island-icon" :style="{ width: size + 'px', height: size + 'px' }" aria-hidden="true" v-html="markup" />
</template>

<script setup>
import { computed } from 'vue'
import ISLAND_ICONS from './island-icons'

const props = defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: 20 }
})

const markup = computed(() => ISLAND_ICONS[props.name] || '')
</script>

<style scoped>
.island-icon {
  display: inline-block;
  flex: none;
  line-height: 0;
  vertical-align: middle;
}

.island-icon :deep(svg) {
  width: 100%;
  height: 100%;
  display: block;
}
</style>
