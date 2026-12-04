<template>
  <div v-if="items.length" class="restriction-banner">
    <div class="banner-head">
      <span class="banner-icon" aria-hidden="true">!</span>
      <b>账号当前有限制</b>
      <router-link to="/feedback" class="banner-link">申诉 / 联系平台</router-link>
    </div>
    <ul>
      <li v-for="item in items" :key="item.key">
        <b>{{ item.label }}</b>
        <span>{{ item.until ? `至 ${item.until}` : '长期生效' }}</span>
        <em v-if="item.reason">原因：{{ item.reason }}</em>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { getMyRestrictions } from '@/api/user'

const items = ref([])

const build = (restrictions) => {
  const list = []
  if (restrictions?.banned?.active) list.push({ key: 'ban', label: '账号封禁', ...restrictions.banned })
  if (restrictions?.muted?.active) list.push({ key: 'mute', label: '禁言（仅限私信）', ...restrictions.muted })
  if (restrictions?.publishBanned?.active) list.push({ key: 'publish', label: '禁止发布商品', ...restrictions.publishBanned })
  items.value = list
}

const load = async () => {
  try {
    const res = await getMyRestrictions()
    build(res.restrictions)
  } catch (error) {
    console.error('读取账号限制失败:', error)
  }
}

onMounted(load)
defineExpose({ load })
</script>

<style scoped>
.restriction-banner { display: grid; gap: 8px; padding: 12px 14px; border: 1px solid #f0cfae; border-radius: 10px; background: #fff8ef; }
.banner-head { display: flex; align-items: center; gap: 8px; color: #8a4b0f; font-size: 13px; }
.banner-icon { display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; background: #f0cfae; font-weight: 800; }
.banner-link { margin-left: auto; color: #8a4b0f; font-size: 12px; text-decoration: underline; }
.restriction-banner ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; }
.restriction-banner li { display: flex; flex-wrap: wrap; gap: 8px; font-size: 12.5px; color: #8a4b0f; }
.restriction-banner em { font-style: normal; color: #a45b13; }
</style>
