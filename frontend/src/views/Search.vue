<template>
  <div class="search-page">
    <main class="search-main">
      <!-- 搜索区 -->
      <header class="search-hero">
        <div class="hero-top">
          <div class="hero-copy">
            <p class="hero-kicker">校园闲置</p>
            <h1 class="hero-title">搜索</h1>
          </div>

          <button
            v-if="aiChatEnabled"
            type="button"
            class="ai-entry"
            @click="openAiAssistant()"
          >
            <span class="ai-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9L12 3Z"/>
              </svg>
            </span>
            <span class="ai-label">小易 AI 助理</span>
            <span class="ai-arrow" aria-hidden="true">↗</span>
          </button>
        </div>

        <form class="search-form" role="search" @submit.prevent="submitSearch">
          <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7.5"></circle>
            <path d="m20.5 20.5-4.2-4.2"></path>
          </svg>
          <input
            ref="inputRef"
            v-model="keyword"
            type="search"
            class="search-input"
            placeholder="搜商品、描述或分类"
            aria-label="搜索商品"
            autocomplete="off"
            enterkeyhint="search"
            autocapitalize="off"
            spellcheck="false"
          />
          <button v-if="keyword" type="button" class="clear-btn" aria-label="清空搜索" @click="clearSearch">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
          <button type="submit" class="search-submit">搜索</button>
        </form>

        <div class="cat-row" role="group" aria-label="按分类浏览">
          <button
            v-for="cat in categoryChips"
            :key="cat"
            type="button"
            :class="['cat-chip', { active: categoryFilter === cat }]"
            @click="searchCategory(cat)"
          >
            {{ cat }}
          </button>
        </div>
      </header>

      <!-- 最近上架：晾衣绳 -->
      <ClotheslineRail
        v-if="!hasFilters && recentProducts.length"
        :products="recentProducts"
        class="recent-line"
      />

      <!-- 结果 -->
      <section v-if="hasFilters" class="results" aria-live="polite">
        <div class="results-head">
          <div class="results-copy">
            <h2 class="results-title">{{ resultHeading }}</h2>
            <p v-if="!loading && !error" class="results-count">
              <strong>{{ results.length }}</strong> 件在售{{ hasMore ? '+' : '' }}
            </p>
            <p v-else-if="loading" class="results-count">正在找…</p>
          </div>
          <button
            v-if="aiChatEnabled"
            type="button"
            class="ask-ai"
            @click="openAiAssistant(`帮我找找「${resultHeading}」相关的校园闲置`)"
          >
            找不到？问小易
          </button>
        </div>

        <div v-if="loading && results.length === 0" class="products-grid" aria-hidden="true">
          <div v-for="i in 8" :key="i" class="skeleton-card">
            <div class="skeleton-image"></div>
            <div class="skeleton-copy">
              <span class="skeleton-line wide"></span>
              <span class="skeleton-line short"></span>
            </div>
          </div>
        </div>

        <div v-else-if="error" class="state-card">
          <p class="state-title">搜索没有成功</p>
          <p class="state-desc">{{ error }}</p>
          <button class="btn btn-ink" @click="fetchResults(true)">再试一次</button>
        </div>

        <template v-else>
          <div v-if="results.length" class="products-grid">
            <XHSProductCard
              v-for="(item, index) in results"
              :key="item.id"
              :product="item"
              :style="{ '--card-i': Math.min(index, 9) }"
            />
          </div>

          <div v-if="hasMore && results.length" class="load-more">
            <button class="btn btn-outline" :disabled="loading" @click="fetchResults(false)">
              {{ loading ? '加载中…' : '加载更多' }}
            </button>
          </div>

          <div v-if="!results.length" class="state-card">
            <span class="state-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <circle cx="11" cy="11" r="7"></circle>
                <path d="m20 20-4.2-4.2"></path>
              </svg>
            </span>
            <p class="state-title">没有找到「{{ resultHeading }}」</p>
            <p class="state-desc">换个更短的关键词，或者从上面的分类里挑一个。</p>
            <button type="button" class="btn btn-outline" @click="clearSearch">清空搜索</button>
          </div>
        </template>
      </section>
    </main>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import XHSProductCard from '@/components/XHSProductCard.vue'
import ClotheslineRail from '@/components/ClotheslineRail.vue'
import { getProducts } from '@/api/product'
import { getCategories } from '@/api/category'
import { getAiStatus } from '@/api/ai'
import { getImageUrl } from '@/config'
import { resolveAvatar } from '@/utils/avatar'

const route = useRoute()
const router = useRouter()
const searchQuery = computed(() => String(route.query.q || '').trim())
const categoryFilter = computed(() => String(route.query.category || '').trim())
const hasFilters = computed(() => Boolean(searchQuery.value || categoryFilter.value))
const resultHeading = computed(() => {
  const parts = []
  if (categoryFilter.value) parts.push(categoryFilter.value)
  if (searchQuery.value) parts.push(`“${searchQuery.value}”`)
  return parts.join(' · ')
})
const keyword = ref(searchQuery.value)
const aiChatEnabled = ref(false)
const inputRef = ref(null)

const openAiAssistant = (prompt = '') => {
  window.dispatchEvent(new CustomEvent('open-ai-assistant', { detail: prompt ? { prompt } : undefined }))
}

// 分类入口跟随后台类目表：停用的类目自动消失，不再写死一份可能过期的名字
const quickCategories = ref([])
const categoryChips = computed(() => {
  const names = quickCategories.value
  const active = categoryFilter.value
  // 旧链接带着已停用类目进来时，仍然给出这一枚用于取消筛选
  return active && !names.includes(active) ? [active, ...names] : names
})
const fetchQuickCategories = async () => {
  try {
    const res = await getCategories()
    const list = res?.data || res || []
    quickCategories.value = list.map((c) => c.name).filter(Boolean).slice(0, 10)
  } catch (e) {
    console.error('获取分类失败:', e)
  }
}


const results = ref([])
const loading = ref(false)
const error = ref('')
const hasMore = ref(false)
const recentProducts = ref([])
let offset = 0
const limit = 24
let requestId = 0

const formatTime = (dateString) => {
  if (!dateString) return ''
  const date = new Date(dateString)
  const diff = Date.now() - date.getTime()
  const minutes = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)
  if (minutes < 60) return `${Math.max(minutes, 1)}分钟前`
  if (hours < 24) return `${hours}小时前`
  if (days < 30) return `${days}天前`
  return date.toLocaleDateString()
}

const formatProduct = (product) => ({
  id: product.id,
  title: product.title,
  price: product.price,
  originalPrice: null,
  image: product.images && product.images.length > 0 ? getImageUrl(product.images[0]) : '',
  favoriteCount: product.favorite_count ?? product.favoriteCount ?? 0,
  sellerAvatar: resolveAvatar(product.seller_avatar, product.seller_name || '用户'),
  sellerName: product.seller_name || '匿名用户',
  publishTime: formatTime(product.created_at),
  created_at: product.created_at,
  status: product.status
})

const fetchRecent = async () => {
  try {
    const response = await getProducts({ status: 'available', limit: 10, offset: 0 })
    if (response?.success) {
      recentProducts.value = (response.data || []).map(formatProduct)
    }
  } catch (err) {
    console.warn('最近上架加载失败:', err)
  }
}

const fetchResults = async (reset = false) => {
  if (!hasFilters.value) {
    results.value = []
    hasMore.value = false
    error.value = ''
    return
  }

  if (loading.value && !reset) return
  const currentRequest = ++requestId
  loading.value = true
  error.value = ''

  if (reset) {
    offset = 0
    results.value = []
  }

  try {
    const response = await getProducts({
      ...(categoryFilter.value ? { category: categoryFilter.value } : {}),
      ...(searchQuery.value ? { search: searchQuery.value } : {}),
      status: 'available',
      limit,
      offset
    })

    if (currentRequest !== requestId) return

    if (!response?.success) {
      error.value = response?.message || '服务暂时不可用'
      return
    }

    const formatted = (response.data || []).map(formatProduct)
    results.value = reset ? formatted : [...results.value, ...formatted]
    hasMore.value = Boolean(response.pagination?.hasMore)
    offset += formatted.length
  } catch (err) {
    if (currentRequest === requestId) {
      console.error('搜索失败:', err)
      error.value = err.response?.data?.message || '搜索失败，请稍后重试'
    }
  } finally {
    if (currentRequest === requestId) loading.value = false
  }
}

watch([searchQuery, categoryFilter], ([query]) => {
  keyword.value = query
  fetchResults(true)
  if (!hasFilters.value && recentProducts.value.length === 0) fetchRecent()
})

const searchCategory = (category) => {
  const nextQuery = { ...route.query }
  if (categoryFilter.value === category) {
    delete nextQuery.category
  } else {
    nextQuery.category = category
    // 兼容旧链接：q 恰好等于分类名时视为分类，不再当作关键词
    if (nextQuery.q === category) delete nextQuery.q
  }
  router.replace({ path: '/search', query: nextQuery })
}

const submitSearch = () => {
  const query = keyword.value.trim()
  const nextQuery = categoryFilter.value ? { category: categoryFilter.value } : {}
  if (!query) {
    if (!categoryFilter.value) {
      router.replace('/search')
      results.value = []
    } else {
      router.replace({ path: '/search', query: nextQuery })
    }
    return
  }
  if (query === searchQuery.value) {
    fetchResults(true)
    return
  }
  router.replace({ path: '/search', query: { ...nextQuery, q: query } })
}

const clearSearch = () => {
  keyword.value = ''
  // 清空关键词时保留当前分类，方便继续在分类里逛
  if (categoryFilter.value) {
    router.replace({ path: '/search', query: { category: categoryFilter.value } })
  } else {
    router.replace('/search')
    results.value = []
    hasMore.value = false
  }
  nextTick(() => inputRef.value?.focus())
}

onMounted(async () => {
  await fetchQuickCategories()
  // 旧链接 /search?q=分类名：迁移为 category，避免被当成关键词与分类串味
  if (!categoryFilter.value && quickCategories.value.includes(searchQuery.value)) {
    await router.replace({ path: '/search', query: { category: searchQuery.value } })
  }
  if (hasFilters.value) fetchResults(true)
  else fetchRecent()

  try {
    const res = await getAiStatus()
    const data = res?.data || {}
    aiChatEnabled.value = data.chatEnabled !== undefined ? !!data.chatEnabled : !!data.enabled
  } catch {
    aiChatEnabled.value = false
  }
})
</script>

<style scoped>
.search-page { background: var(--bg); }

.search-main {
  width: 100%;
  padding: 30px var(--shell-pad) 88px;
}

/* 顶部搜索区 */
.search-hero { padding-bottom: 26px; }

.hero-top {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}

.hero-kicker {
  margin: 0 0 6px;
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.hero-title {
  margin: 0;
  color: var(--ink);
  font-family: var(--font-display);
  font-size: clamp(28px, 2.4vw, 36px);
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: -0.03em;
}

.ai-entry {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 16px 0 12px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-full);
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.24s var(--fish-ease), box-shadow 0.24s var(--fish-ease);
}

.ai-entry:hover { border-color: var(--ink); box-shadow: var(--shadow-sm); }
.ai-mark { display: grid; place-items: center; width: 22px; height: 22px; background: var(--primary-3); border-radius: var(--radius-full); color: var(--primary-2); }
.ai-mark svg { width: 14px; height: 14px; }
.ai-arrow { color: var(--text-4); font-size: 12px; }

/* 搜索框 */
.search-form {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  max-width: 760px;
  height: 58px;
  padding: 0 8px 0 20px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-soft);
  transition: border-color 0.24s var(--fish-ease), box-shadow 0.24s var(--fish-ease);
}

.search-form:focus-within {
  border-color: var(--ink);
  box-shadow: 0 0 0 4px var(--cream-1), var(--shadow-soft);
}

.search-icon { flex: 0 0 auto; width: 19px; height: 19px; color: var(--text-3); }

.search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  background: transparent;
  border: 0;
  color: var(--ink);
  font-size: 15px;
  outline: none;
}

.search-input::placeholder { color: var(--text-4); }
.search-input::-webkit-search-cancel-button { display: none; }

.clear-btn {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  background: var(--cream-2);
  border: 0;
  border-radius: var(--radius-full);
  color: var(--text-2);
  cursor: pointer;
}

.clear-btn svg { width: 13px; height: 13px; }

.search-submit {
  flex: 0 0 auto;
  height: 44px;
  padding: 0 24px;
  background: var(--ink);
  border: 0;
  border-radius: var(--radius-full);
  color: var(--card);
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.22s var(--fish-ease), transform 0.22s var(--fish-ease);
}

.search-submit:hover { background: var(--primary); transform: translateY(-1px); }

/* 分类胶囊 */
.cat-row {
  display: flex;
  gap: 8px;
  margin-top: 16px;
  padding-bottom: 2px;
  overflow-x: auto;
  scrollbar-width: none;
}

.cat-row::-webkit-scrollbar { display: none; }

.cat-chip {
  flex: 0 0 auto;
  min-height: 34px;
  padding: 0 15px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.2s var(--fish-ease), background-color 0.2s var(--fish-ease), color 0.2s var(--fish-ease);
}

.cat-chip:hover { border-color: var(--line-strong); color: var(--ink); }
.cat-chip.active { background: var(--ink); border-color: var(--ink); color: var(--card); }

/* 结果 */
.results { padding-top: 10px; }

.results-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 2px 18px;
  border-bottom: 1px solid var(--line);
  margin-bottom: 22px;
}

.results-title {
  margin: 0;
  color: var(--ink);
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
  word-break: break-word;
}

.results-count { margin: 5px 0 0; color: var(--text-3); font-size: 12.5px; }
.results-count strong { color: var(--ink); font-family: var(--font-mono); font-size: 13px; }

.ask-ai {
  flex: 0 0 auto;
  min-height: 34px;
  padding: 0 14px;
  background: var(--primary-3);
  border: 0;
  border-radius: var(--radius-full);
  color: var(--primary-2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.ask-ai:hover { background: var(--primary-2); color: var(--on-primary); }

.products-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 26px 20px;
}

.load-more { display: flex; justify-content: center; padding: 40px 0 8px; }

/* 状态卡 */
.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 64px 20px 56px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-xl);
  text-align: center;
}

.state-mark {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  margin-bottom: 4px;
  background: var(--cream-1);
  border-radius: var(--radius-full);
  color: var(--primary);
}

.state-mark svg { width: 21px; height: 21px; }
.state-title { margin: 0; color: var(--ink); font-size: 17px; font-weight: 700; }
.state-desc { margin: 0 0 8px; color: var(--text-3); font-size: 13px; }

/* 骨架 */
.skeleton-card { border-radius: var(--radius-lg); overflow: hidden; }
.skeleton-image { aspect-ratio: 4 / 3; background: var(--cream-1); border-radius: var(--radius-lg); }
.skeleton-copy { display: flex; flex-direction: column; gap: 8px; padding: 12px 2px; }
.skeleton-line { height: 10px; background: var(--cream-2); border-radius: var(--radius-full); }
.skeleton-line.wide { width: 76%; }
.skeleton-line.short { width: 40%; }

@media (max-width: 767px) {
  .search-main { padding: 22px var(--shell-pad) 72px; }
  .hero-top { align-items: flex-start; margin-bottom: 16px; }
  .hero-title { font-size: 27px; }
  .ai-label { display: none; }
  .ai-entry { padding: 0 11px; gap: 0; }
  .search-form { height: 52px; padding: 0 6px 0 16px; }
  .search-input { font-size: 14px; }
  .search-submit { height: 40px; padding: 0 18px; }
  .products-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px 12px; }
  .results-head { flex-wrap: wrap; align-items: flex-start; }
  .ask-ai { order: 3; }
}
</style>
