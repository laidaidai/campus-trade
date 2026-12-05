<template>
  <div class="my-reviews">
    <header v-if="reviews.length" class="rv-head">
      <div class="rv-score">
        <p class="rv-score-num">{{ ratingText }}</p>
        <p class="rv-score-sub">
          <span class="rv-stars-mini" aria-hidden="true">
            <i v-for="i in 5" :key="i" :class="['mini-star', { on: i <= Math.round(Number(rating.rating_avg) || 0) }]">★</i>
          </span>
          共 {{ rating.rating_count || reviews.length }} 条评价
        </p>
      </div>
      <div class="rv-tools">
        <div class="rv-switch" role="group" aria-label="评价展示方式">
          <button type="button" :class="['rv-switch-btn', { active: mode === 'wall' }]" @click="mode = 'wall'">留言墙</button>
          <button type="button" :class="['rv-switch-btn', { active: mode === 'list' }]" @click="mode = 'list'">列表</button>
        </div>
        <button v-if="mode === 'wall'" type="button" class="rv-tidy" @click="relayoutWall">重新铺开</button>
      </div>
    </header>

    <div v-if="!reviews.length && !loading" class="rv-empty">
      <span class="rv-empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
        </svg>
      </span>
      <p class="rv-empty-title">{{ pendingCount ? `已有 ${pendingCount} 条评价待公开` : '还没有收到评价' }}</p>
      <p class="rv-empty-sub">{{ pendingCount ? '订单完成满 3 天后会自动展示；双方互评后即可立即互相查看' : '完成交易并互评后即可互相查看；未互评的评价会在订单完成满 3 天后展示' }}</p>
    </div>

    <!-- 留言墙：一次性堆积涌现，落定后可拖动重排 -->
    <NoteWall
      v-else-if="mode === 'wall'"
      ref="wallRef"
      :items="reviews"
      :storage-key="storageKey"
      :card-w="238"
      :card-h="178"
      aria-label="评价留言墙"
    >
      <template #default="{ item }">
        <div class="note-top">
          <img :src="resolveAvatar(item.reviewer_avatar, item.reviewer_name)" alt="" class="note-avatar" draggable="false" />
          <div class="note-who">
            <span class="note-name">{{ item.reviewer_name || '同学' }}</span>
            <span class="note-date">{{ formatDate(item.created_at) }}</span>
          </div>
          <span class="note-stars" role="img" :aria-label="`${item.rating} 星`">
            <i v-for="i in 5" :key="i" :class="['star', { on: i <= item.rating }]" aria-hidden="true">★</i>
          </span>
        </div>
        <p class="note-content">{{ item.content || '对方打了好评，但没有留下文字。' }}</p>
        <router-link
          v-if="item.product_id"
          :to="`/product/${item.product_id}`"
          class="note-product"
          draggable="false"
          @pointerdown.stop
        >
          {{ item.product_title || '查看商品' }}
        </router-link>
      </template>
    </NoteWall>

    <!-- 列表：键盘与读屏友好，移动端默认此视图 -->
    <ul v-else class="rv-list">
      <li v-for="item in reviews" :key="item.id" class="rv-item">
        <img :src="resolveAvatar(item.reviewer_avatar, item.reviewer_name)" alt="" class="rv-avatar" />
        <div class="rv-body">
          <div class="rv-meta">
            <span class="rv-name">{{ item.reviewer_name || '同学' }}</span>
            <span class="rv-stars" role="img" :aria-label="`${item.rating} 星`">
              <i v-for="i in 5" :key="i" :class="['star', { on: i <= item.rating }]" aria-hidden="true">★</i>
            </span>
            <span class="rv-time">{{ formatDate(item.created_at) }}</span>
          </div>
          <p v-if="item.content" class="rv-content">{{ item.content }}</p>
          <router-link v-if="item.product_id" :to="`/product/${item.product_id}`" class="rv-product">
            来自商品：{{ item.product_title }}
          </router-link>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useUserStore } from '@/stores/user'
import { getUserReviews } from '@/api/user'
import { resolveAvatar } from '@/utils/avatar'
import NoteWall from '@/components/ui/NoteWall.vue'

const userStore = useUserStore()
const reviews = ref([])
const pendingCount = ref(0)
const rating = ref({ rating_avg: null, rating_count: 0 })
const loading = ref(true)

const mode = ref(window.matchMedia('(max-width: 767px)').matches ? 'list' : 'wall')
const wallRef = ref(null)

const ratingText = computed(() => (rating.value.rating_avg != null ? Number(rating.value.rating_avg).toFixed(1) : '-'))

const formatDate = (d) => {
  if (!d) return ''
  const date = new Date(d)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const storageKey = computed(() => `review-wall-v2:${userStore.userInfo?.id || 'me'}`)

const relayoutWall = () => wallRef.value?.relayout()

onMounted(async () => {
  const uid = userStore.userInfo?.id
  if (!uid) {
    loading.value = false
    return
  }
  try {
    const data = await getUserReviews(uid, { limit: 50 })
    reviews.value = data.data || []
    pendingCount.value = Number(data.pending_count || 0)
    rating.value = data.rating || { rating_avg: null, rating_count: 0 }
  } catch (error) {
    console.error('获取评价列表失败:', error)
  } finally {
    loading.value = false
  }

})

</script>

<style scoped>
.my-reviews { width: 100%; }

.rv-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  padding: 2px 2px 16px;
}

.rv-score-num {
  margin: 0;
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 32px;
  font-weight: 600;
  letter-spacing: -0.03em;
  line-height: 1;
}

.rv-score-sub {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 6px 0 0;
  color: var(--text-3);
  font-size: 12px;
}

.rv-stars-mini { display: inline-flex; gap: 1px; }
.mini-star { color: var(--cream-4); font-size: 11px; font-style: normal; }
.mini-star.on { color: var(--rating-star); }

.rv-tools { display: flex; align-items: center; gap: 10px; }

.rv-switch {
  display: inline-flex;
  padding: 3px;
  background: var(--cream-1);
  border-radius: var(--radius-full);
}

.rv-switch-btn {
  min-height: 28px;
  padding: 0 13px;
  background: transparent;
  border: 0;
  border-radius: var(--radius-full);
  color: var(--text-3);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.2s var(--fish-ease), color 0.2s var(--fish-ease);
}

.rv-switch-btn.active { background: var(--card); color: var(--ink); font-weight: 600; box-shadow: var(--shadow-sm); }

.rv-tidy {
  min-height: 32px;
  padding: 0 14px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.2s var(--fish-ease), color 0.2s var(--fish-ease);
}

.rv-tidy:hover { border-color: var(--ink); color: var(--ink); }

.note-top { display: flex; align-items: center; gap: 8px; }

.note-avatar {
  width: 28px;
  height: 28px;
  border-radius: var(--radius-full);
  object-fit: cover;
  background: var(--cream-1);
  pointer-events: none;
}

.note-who { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.note-name { color: var(--ink); font-size: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.note-date { color: var(--text-4); font-family: var(--font-mono); font-size: 10px; }

.note-stars { display: inline-flex; gap: 1px; margin-left: auto; }
.note-stars .star, .rv-stars .star { color: var(--cream-4); font-size: 11px; font-style: normal; }
.note-stars .star.on, .rv-stars .star.on { color: var(--rating-star); }

.note-content {
  margin: 0;
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.68;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.note-product {
  align-self: flex-start;
  max-width: 100%;
  margin-top: auto;
  padding: 3px 9px;
  background: color-mix(in srgb, var(--primary-3) 55%, var(--card));
  border-radius: var(--radius-full);
  color: var(--primary-2);
  font-size: 10.5px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.note-product:hover { text-decoration: underline; }

/* 列表 */
.rv-list { list-style: none; margin: 0; padding: 0; }

.rv-item {
  display: flex;
  gap: 12px;
  padding: 16px 2px;
}

.rv-item + .rv-item { border-top: 1px solid var(--line-2); }

.rv-avatar { width: 40px; height: 40px; border-radius: var(--radius-full); object-fit: cover; background: var(--cream-1); flex-shrink: 0; }

.rv-body { min-width: 0; flex: 1; }
.rv-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rv-name { color: var(--ink); font-size: 13px; font-weight: 600; }
.rv-time { margin-left: auto; color: var(--text-4); font-family: var(--font-mono); font-size: 10.5px; }
.rv-content { margin: 6px 0 0; color: var(--text-2); font-size: 13px; line-height: 1.7; }
.rv-product { display: inline-block; margin-top: 6px; color: var(--primary-2); font-size: 11.5px; text-decoration: none; }

/* 空态 */
.rv-empty { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 56px 16px 48px; text-align: center; }
.rv-empty-icon { display: grid; place-items: center; width: 48px; height: 48px; margin-bottom: 6px; background: var(--cream-1); border-radius: var(--radius-full); color: var(--primary); }
.rv-empty-icon svg { width: 22px; height: 22px; }
.rv-empty-title { margin: 0; color: var(--ink); font-size: 16px; font-weight: 700; }
.rv-empty-sub { margin: 0; color: var(--text-3); font-size: 13px; }

@media (max-width: 900px) {
  .rv-head { align-items: flex-start; flex-direction: column; }
  .rv-tools { width: 100%; justify-content: space-between; }
}

@media (max-width: 767px) {
  .rv-score-num { font-size: 26px; }
  /* 留言墙/列表的切换在手机上要留着，只是收窄并补足点击高度 */
  .rv-tools { gap: 8px; }
  .rv-switch { flex-shrink: 0; }
  .rv-switch-btn { min-height: 40px; padding: 0 11px; }
  .rv-tidy { min-height: 40px; }
}

@media (prefers-reduced-motion: reduce) {
  .note-product { transition: none; }
}
</style>
