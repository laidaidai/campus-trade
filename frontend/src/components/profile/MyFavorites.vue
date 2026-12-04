<template>
  <div class="my-favorites">
    <div v-if="loading" class="fav-state">
      <span class="fav-spinner" aria-hidden="true"></span>
      <p>正在整理你的收藏…</p>
    </div>

    <div v-else-if="!favorites.length" class="fav-state">
      <span class="fav-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
        </svg>
      </span>
      <p class="fav-title">还没有收藏</p>
      <p class="fav-sub">看到喜欢的商品点一下收藏，就会收进这里。</p>
      <router-link to="/" class="fav-cta">去逛逛</router-link>
    </div>

    <template v-else>
      <div class="fav-meta">
        <span class="fav-count">{{ favorites.length }} 件好物</span>
      </div>
      <div class="favorites-grid">
        <XHSProductCard
          v-for="(item, index) in favorites"
          :key="item.id"
          :product="item"
          :style="{ '--card-i': Math.min(index, 9) }"
          :show-delete-icon="true"
          :force-show-delete="true"
          @delete="remove(item.id)"
        />
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { getUserFavorites, removeFavorite } from '@/api/favorite'
import { getImageUrl } from '@/config'
import { resolveAvatar } from '@/utils/avatar'
import XHSProductCard from '@/components/XHSProductCard.vue'
import toast from '@/utils/toast'

const loading = ref(true)
const favorites = ref([])

const formatTime = (dateString) => {
  if (!dateString) return ''
  const diff = Date.now() - new Date(dateString).getTime()
  const minutes = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)
  if (minutes < 60) return `${Math.max(minutes, 1)} 分钟前`
  if (hours < 24) return `${hours} 小时前`
  if (days < 30) return `${days} 天前`
  return new Date(dateString).toLocaleDateString()
}

const fetchFavorites = async () => {
  try {
    loading.value = true
    const response = await getUserFavorites()
    const list = response.data || response.favorites || []
    favorites.value = list.map((item) => ({
      id: item.id,
      title: item.title,
      price: item.price,
      soldPrice: item.sold_price != null ? Number(item.sold_price) : null,
      image: item.images && item.images.length > 0 ? getImageUrl(item.images[0]) : '',
      location: '校园',
      views: item.view_count ?? item.views ?? 0,
      favoriteCount: item.favorite_count ?? item.favoriteCount ?? 0,
      sellerAvatar: resolveAvatar(item.seller_avatar, item.seller_name || '用户'),
      sellerName: item.seller_name || '匿名用户',
      publishTime: formatTime(item.created_at),
      created_at: item.created_at,
      status: item.status
    }))
  } catch (error) {
    console.error('获取收藏列表失败:', error)
    toast.error('获取收藏列表失败')
  } finally {
    loading.value = false
  }
}

const remove = async (productId) => {
  const snapshot = favorites.value
  favorites.value = favorites.value.filter((item) => item.id !== productId)
  try {
    await removeFavorite(productId)
    toast.success('已取消收藏')
  } catch (error) {
    favorites.value = snapshot
    toast.error('取消收藏失败')
  }
}

onMounted(fetchFavorites)
</script>

<style scoped>
.my-favorites { width: 100%; }

.fav-meta {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 2px 2px 14px;
}

.fav-count { color: var(--ink); font-family: var(--font-mono); font-size: 13px; font-weight: 600; }

.favorites-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 22px 16px;
}

.fav-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 56px 16px 48px;
  text-align: center;
}

.fav-icon {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  margin-bottom: 4px;
  background: var(--cream-1);
  border-radius: var(--radius-full);
  color: var(--primary);
}

.fav-icon svg { width: 22px; height: 22px; }
.fav-title { margin: 0; color: var(--ink); font-size: 16px; font-weight: 700; }
.fav-sub { margin: 0; color: var(--text-3); font-size: 13px; }

.fav-cta {
  margin-top: 8px;
  padding: 11px 24px;
  background: var(--primary);
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-primary);
  color: var(--on-primary);
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  transition: background-color 0.2s var(--fish-ease), transform 0.2s var(--fish-ease);
}

.fav-cta:hover { background: var(--primary-2); transform: translateY(-1px); }

.fav-spinner {
  width: 22px;
  height: 22px;
  border: 2px solid var(--cream-2);
  border-top-color: var(--primary);
  border-radius: var(--radius-full);
  animation: favSpin 0.8s linear infinite;
}

.fav-state p { margin: 0; color: var(--text-3); font-size: 13px; }

@keyframes favSpin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .fav-spinner { animation: none; } }
</style>
