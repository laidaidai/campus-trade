<template>
  <ErrorPage type="not-found" :message="message" />
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import ErrorPage from '@/components/ErrorPage.vue'

const route = useRoute()
const message = computed(() => `未找到「${route.fullPath}」，链接可能已失效或输入有误。`)
</script>
