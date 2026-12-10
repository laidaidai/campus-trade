<template>
  <div class="page">
    <main class="main-content" :class="{ 'is-loading': loading }">
      <!-- 顶栏：返回 + 目录索引 -->
      <div class="topline">
        <button class="back-btn" aria-label="返回上一页" @click="goBack">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M19 12H5M12 19l-7-7 7-7"/>
          </svg>
          <span>返回</span>
        </button>
        <span v-if="product" class="topline-index">
          {{ getCategoryText(product.category) }}
          <i aria-hidden="true">/</i>
          NO.{{ String(product.id).padStart(3, '0') }}
        </span>
      </div>

      <!-- 骨架：照着真实版式铺，加载完不跳版 -->
      <div v-if="loading" class="sk-detail" aria-busy="true" aria-label="正在加载商品">
        <div class="sk-photo"></div>
        <div class="sk-label">
          <div class="sk-line sk-line--xs"></div>
          <div class="sk-line sk-line--title"></div>
          <div class="sk-line sk-line--price"></div>
          <div class="sk-line"></div>
          <div class="sk-line sk-line--short"></div>
          <div class="sk-chip-row">
            <div class="sk-chip"></div>
            <div class="sk-chip"></div>
            <div class="sk-chip"></div>
          </div>
          <div class="sk-line sk-line--seller"></div>
          <div class="sk-line sk-line--cta"></div>
        </div>
      </div>

      <!-- 错误 -->
      <div v-else-if="error" class="error-box">
        <div class="error-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
            <line x1="12" y1="9" x2="12" y2="13"></line>
            <line x1="12" y1="17" x2="12.01" y2="17"></line>
          </svg>
        </div>
        <p>{{ error }}</p>
        <button class="btn-back" @click="goBack">返回首页</button>
      </div>

      <!-- 正文 -->
      <article v-else-if="product" class="detail">
        <div class="detail-grid">
          <!-- 图册：大图 + 底部胶片条（不再挤在左缘竖排） -->
          <section class="gallery" aria-label="商品图片">
            <div class="photo-frame" :class="{ 'is-sold': product.status !== 'available' }">
              <div
                class="main-image"
                ref="mainImageRef"
                :class="{ 'is-dragging': drag.active, 'is-stepping': animating }"
                @pointerdown="onDragStart"
                @pointermove="onDragMove"
                @pointerup="onDragEnd"
                @pointercancel="onDragEnd"
                @dragstart.prevent
              >
                <!-- #06 视差深度栈：后层压暗、只走 0.6 行程，换图在相框内完成 -->
                <div v-if="backSrc" class="mi-layer mi-layer--back" :style="{ transform: backTransform }">
                  <img :key="backSrc" :src="backSrc" alt="" draggable="false" @error="handleImageFallback" />
                </div>
                <div class="mi-layer mi-layer--front" :style="{ transform: frontTransform }">
                  <img :key="currentImage" :src="currentImage" :alt="product.title" draggable="false" @error="handleImageFallback" />
                </div>

                <span class="frame-count">
                  <b>{{ String(currentImageIndex + 1).padStart(2, '0') }}</b>
                  <i>/ {{ String(product.images.length).padStart(2, '0') }}</i>
                </span>

                <div class="image-nav">
                  <button
                    v-if="product.images.length > 1"
                    class="nav-btn prev"
                    aria-label="上一张"
                    :disabled="currentImageIndex === 0"
                    @pointerdown.stop
                    @click="prevImage"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M15 18l-6-6 6-6"/>
                    </svg>
                  </button>
                  <button
                    v-if="product.images.length > 1"
                    class="nav-btn next"
                    aria-label="下一张"
                    :disabled="currentImageIndex === product.images.length - 1"
                    @pointerdown.stop
                    @click="nextImage"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M9 18l6-6-6-6"/>
                    </svg>
                  </button>
                </div>

                <!-- 状态章：只在非在售时盖，正常商品不打扰 -->
                <span
                  v-if="product.status !== 'available'"
                  class="stamp"
                  :class="`stamp--${product.status}`"
                >{{ getStatusText(product.status) }}</span>
              </div>
            </div>

            <div v-if="product.images.length > 1" class="filmstrip" aria-label="全部图片">
              <button
                v-for="(image, index) in product.images"
                :key="index"
                class="film-thumb"
                :class="{ active: currentImageIndex === index }"
                :style="{ '--t-i': index }"
                :aria-label="`查看第 ${index + 1} 张图片`"
                :aria-current="currentImageIndex === index ? 'true' : undefined"
                @click="goToImage(index)"
              >
                <img :key="image" :src="getImageUrl(image)" alt="" loading="lazy" @error="handleImageFallback" />
                <span class="film-no">{{ String(index + 1).padStart(2, '0') }}</span>
              </button>
            </div>
          </section>

          <!-- 展签：价格 / 标题 / 描述 / 规格 / 卖家 / 操作，一条从上往下的读序 -->
          <aside class="label" aria-label="商品信息">
            <h1 class="product-title" style="--i: 1">{{ product.title }}</h1>

            <div class="price-row" style="--i: 2">
              <span class="price">
                <i aria-hidden="true">¥</i>{{ formatPrice(priceDisplay) }}
              </span>
              <span class="price-side">
                <span class="views"><b>{{ viewCountDisplay }}</b> 次浏览</span>
                <span v-if="favoriteCount > 0" class="wants"><b>{{ favoriteCount }}</b> 人想要</span>
              </span>
            </div>

            <ul class="spec-row" style="--i: 3">
              <li class="spec">
                <span class="spec-icon"><IslandIcon :name="categoryIconOf(product.category)" :size="18" /></span>
                <span>分类</span>
                <b>{{ getCategoryText(product.category) }}</b>
              </li>
              <li class="spec">
                <span class="spec-icon"><IslandIcon :name="conditionIconOf(product.condition)" :size="18" /></span>
                <span>成色</span>
                <b>{{ getConditionText(product.condition) }}</b>
              </li>
              <li class="spec" :class="`spec--${product.status}`">
                <span class="spec-icon"><IslandIcon :name="statusIconOf(product.status)" :size="18" /></span>
                <span>状态</span>
                <b>{{ getStatusText(product.status) }}</b>
              </li>
            </ul>

            <!-- 纠纷公示：只展示状态与裁决摘要，不含纠纷内容与对方身份 -->
            <div
              v-if="disputeNoticeText"
              class="dispute-banner"
              :class="`dispute-banner--${product.dispute_notice.state}`"
              style="--i: 3"
              role="status"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>
              </svg>
              <p>{{ disputeNoticeText }}</p>
            </div>

            <div class="description" style="--i: 4">
              <p
                class="description-text"
                :class="{ collapsed: isDescriptionCollapsed && product.description.length > 140 }"
                v-html="formattedDescription"
              ></p>
              <button
                v-if="product.description.length > 140"
                class="desc-toggle"
                :aria-expanded="!isDescriptionCollapsed"
                @click="isDescriptionCollapsed = !isDescriptionCollapsed"
              >
                {{ isDescriptionCollapsed ? '展开全部' : '收起' }}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polyline :points="isDescriptionCollapsed ? '6 9 12 15 18 9' : '18 15 12 9 6 15'"></polyline>
                </svg>
              </button>
            </div>

            <!-- 卖家：整行可点进主页，信任信息放在操作之前 -->
            <button class="seller-line" style="--i: 5" @click="goToUserPage">
              <img :src="sellerAvatar" :alt="product.seller_name || '卖家'" class="seller-avatar" />
              <span class="seller-copy">
                <b>{{ product.seller_name || '匿名用户' }}
                  <i v-if="sellerTrustBadge" :class="['trust-chip', `trust-chip--${product.seller_trust.trust_level}`]">{{ sellerTrustBadge }}</i>
                </b>
                <span>
                  {{ sellerFreshness }}
                  <template v-if="product.seller_review_count">
                    · <i class="seller-score">{{ Number(product.seller_rating || 0).toFixed(1) }}</i> 分
                  </template>
                  <template v-if="product.seller_trust && product.seller_trust.adjudicated_disputes_180d > 0">
                    · 近180天 {{ product.seller_trust.adjudicated_disputes_180d }} 起已裁决纠纷
                  </template>
                </span>
              </span>
              <span class="seller-go">
                主页
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M9 18l6-6-6-6"/>
                </svg>
              </span>
            </button>

            <!-- 操作 -->
            <div v-if="isOwnProduct && product.status === 'available'" class="action-row" style="--i: 6">
              <button class="cta" @click="markAsSold">
                <span>标记为已售出</span>
              </button>
            </div>
            <div v-else-if="isOwnProduct" class="action-row" style="--i: 6">
              <button class="cta" disabled>
                <span>{{ getStatusText(product.status) }}</span>
              </button>
            </div>
            <div v-else class="action-row" style="--i: 6">
              <button
                class="cta"
                :disabled="product.status !== 'available' || !tradeEnabled"
                @click="contactSeller(true)"
              >
                <svg v-if="product.status === 'available' && tradeEnabled" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                  <path d="M3 6h18" />
                  <path d="M16 10a4 4 0 0 1-8 0" />
                </svg>
                <span>{{ !tradeEnabled ? '交易暂未开放' : product.status === 'available' ? '立即购买' : getStatusText(product.status) }}</span>
                <i v-if="product.status === 'available' && tradeEnabled" class="cta-arrow" aria-hidden="true">→</i>
              </button>
              <button
                v-if="product.status === 'available' && chatEnabled"
                type="button"
                class="cta-chat"
                @click="contactSeller(false)"
              >
                聊一聊
              </button>
              <button
                class="cta-fav"
                :class="{ active: isFavorited, pop: favPop }"
                :aria-pressed="isFavorited"
                :aria-label="isFavorited ? `取消收藏：${product.title}` : `收藏：${product.title}`"
                @click="toggleFavorite"
              >
                <svg viewBox="0 0 24 24" :fill="isFavorited ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                </svg>
                <span>{{ isFavorited ? '已收藏' : '收藏' }}</span>
              </button>
            </div>
          </aside>
        </div>

        <!-- 卖家其他在售：把详情页从死胡同变成可继续逛的动线 -->
        <section v-if="relatedProducts.length" class="seller-more" v-reveal>
          <header class="section-head">
            <h2>卖家还有</h2>
            <button class="section-link" @click="goToUserPage">
              全部 {{ product.seller_name || '' }} 的闲置
              <span aria-hidden="true">→</span>
            </button>
          </header>
          <div class="mini-rail">
            <button
              v-for="(item, index) in relatedProducts"
              :key="item.id"
              class="mini-card"
              :style="{ '--i': index }"
              @click="router.push(`/product/${item.id}`)"
            >
              <span class="mini-media">
                <img :src="getImageUrl(item.images?.[0]) || IMAGE_PLACEHOLDER" :alt="item.title" loading="lazy" @error="handleImageFallback" />
              </span>
              <span class="mini-title">{{ item.title }}</span>
              <span class="mini-price">¥{{ formatPrice(item.price) }}</span>
            </button>
          </div>
        </section>

        <!-- 卖家评价 -->
        <section v-if="sellerReviews.length" class="reviews" v-reveal>
          <header class="section-head">
            <h2>买家评价</h2>
            <div class="reviews-meta">
              <span v-if="product.seller_review_count" class="score-block">
                <b>{{ Number(product.seller_rating || 0).toFixed(1) }}</b>
                <span class="stars" aria-hidden="true">
                  <i v-for="n in 5" :key="n" :class="['star', { on: n <= Math.round(Number(product.seller_rating) || 0) }]">★</i>
                </span>
                <span class="score-total">{{ product.seller_review_count }} 条</span>
              </span>
              <button
                v-if="sellerReviews.length > 4 && (reviewsExpanded || visibleReviewCount < sellerReviews.length)"
                type="button"
                class="reviews-all"
                @click="reviewsExpanded = !reviewsExpanded"
              >
                {{ reviewsExpanded ? '收起' : `查看全部 ${sellerReviews.length} 条` }}
              </button>
            </div>
          </header>

          <NoteWall
            :items="sellerReviews"
            :card-w="wallCardW"
            :card-h="168"
            :min-height="200"
            :draggable="wallDraggable"
            :full-rows-only="!reviewsExpanded"
            aria-label="买家评价留言墙"
            @visible-count="visibleReviewCount = $event"
          >
            <template #default="{ item: review }">
              <div class="review-top">
                <img
                  class="review-avatar"
                  :src="resolveAvatar(review.reviewer_avatar, review.reviewer_name)"
                  :alt="review.reviewer_name || '买家'"
                  draggable="false"
                />
                <span class="review-who">
                  <b>{{ review.reviewer_name || '匿名买家' }}</b>
                  <span class="review-date">{{ formatReviewDate(review.created_at) }}</span>
                </span>
                <span class="review-stars" :aria-label="`${review.rating} 星`">
                  <i v-for="n in 5" :key="n" :class="['star', { on: n <= review.rating }]">★</i>
                </span>
              </div>
              <p v-if="review.content" class="review-text">{{ review.content }}</p>
              <button
                v-if="review.product_title"
                class="review-product"
                @pointerdown.stop
                @click="router.push(`/product/${review.product_id}`)"
              >
                {{ review.product_title }}
              </button>
            </template>
          </NoteWall>

        </section>
      </article>
    </main>

    <!-- 移动端购买条：贴在底部导航之上，价格与主操作同屏 -->
    <div v-if="product" class="buybar">
      <template v-if="isOwnProduct">
        <button
          v-if="product.status === 'available'"
          class="buybar-main"
          @click="markAsSold"
        >
          标记已售出
        </button>
        <span v-else class="buybar-state">{{ getStatusText(product.status) }}</span>
      </template>
      <template v-else>
        <button
          class="buybar-fav"
          :class="{ active: isFavorited, pop: favPop }"
          :aria-pressed="isFavorited"
          :aria-label="isFavorited ? `取消收藏：${product.title}` : `收藏：${product.title}`"
          @click="toggleFavorite"
        >
          <svg viewBox="0 0 24 24" :fill="isFavorited ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
          </svg>
        </button>
        <button
          v-if="product.status === 'available' && chatEnabled"
          type="button"
          class="buybar-chat"
          aria-label="聊一聊，联系卖家"
          @click="contactSeller(false)"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8Z" />
          </svg>
        </button>
        <span class="buybar-price">¥{{ formatPrice(product.price) }}</span>
        <button
          class="buybar-main"
          :disabled="product.status !== 'available' || !tradeEnabled"
          @click="contactSeller(true)"
        >
          {{ !tradeEnabled ? '交易暂未开放' : product.status === 'available' ? '立即购买' : getStatusText(product.status) }}
        </button>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { useFeatureStore } from '@/stores/feature'
import { getProductById, getProducts, updateProductStatus, recordProductView } from '@/api/product'
import { addFavorite, removeFavorite, checkFavorite, getFavoriteCount } from '@/api/favorite'
import { getOrCreateConversation } from '@/api/message'
import { addViewHistory } from '@/api/viewHistory'
import { getUserReviews } from '@/api/user'
import NoteWall from '@/components/ui/NoteWall.vue'
import IslandIcon from '@/components/island/IslandIcon.vue'
import { categoryIconOf, conditionIconOf, statusIconOf } from '@/config/productTags'
import { getImageUrl, IMAGE_PLACEHOLDER } from '@/config'
import { resolveAvatar } from '@/utils/avatar'
import { formatPrice } from '@/utils/price'
import { getConditionText as conditionText } from '@/utils/condition'
import toast from '@/utils/toast'
import { showConfirm } from '@/utils/dialog'

const route = useRoute()
const router = useRouter()
const featureStore = useFeatureStore()
const tradeEnabled = computed(() => featureStore.isEnabled('trade'))
const chatEnabled = computed(() => featureStore.isEnabled('chat'))
const userStore = useUserStore()

const productId = route.params.id
const product = ref(null)
const loading = ref(true)
const error = ref('')

const currentImageIndex = ref(0)
const isFavorited = ref(false)
const favoriteCount = ref(0)
const isDescriptionCollapsed = ref(true)

// 纠纷公示文案：仅状态与裁决摘要（后端已做隐私最小化，不下发纠纷内容）
const disputeNoticeText = computed(() => {
  const notice = product.value?.dispute_notice
  if (!notice) return ''
  if (notice.state === 'active') {
    return '该商品存在处理中的交易纠纷，已暂停交易。平台将依据双方凭证作出裁决，结案后自动恢复。'
  }
  if (notice.state === 'appeal') {
    return `该商品的交易纠纷已裁决${notice.resolution_label ? `（${notice.resolution_label}）` : ''}，目前处于申诉期，期满无异议将自动结案。`
  }
  if (notice.state === 'concluded') {
    const date = notice.concluded_at ? formatDate(notice.concluded_at) : ''
    return `该商品近期一笔交易纠纷已结案${notice.resolution_label ? `（${notice.resolution_label}）` : ''}${date ? `，结案时间 ${date}` : ''}。此提示保留 30 天。`
  }
  return ''
})

// 卖家信用徽标：仅非正常等级展示（隐私最小化，不含纠纷内容）
const sellerTrustBadge = computed(() => {
  const t = product.value?.seller_trust
  if (!t || t.trust_level === 'normal') return ''
  const labels = { warned: '信用提醒', restricted: '交易受限', dishonest: '失信公示' }
  return labels[t.trust_level] || ''
})

// 卖家评价（评价墙）：详情页直接展示买家留下的评价正文
const sellerReviews = ref([])
const reviewsExpanded = ref(false)
const visibleReviewCount = ref(0)
const isNarrow = window.matchMedia('(max-width: 767px)').matches
const wallDraggable = !isNarrow
const wallCardW = isNarrow ? 300 : 246


const formatReviewDate = (raw) => {
  if (!raw) return ''
  const diff = Date.now() - new Date(raw).getTime()
  const days = Math.floor(diff / 86400000)
  if (days <= 0) return '今天'
  if (days === 1) return '昨天'
  if (days < 30) return `${days} 天前`
  return formatDate(raw)
}

const fetchSellerReviews = async (sellerId) => {
  if (!sellerId) return
  try {
    const res = await getUserReviews(sellerId, { limit: 20 })
    const list = res?.data || res?.reviews || []
    sellerReviews.value = Array.isArray(list) ? list : []
  } catch (error) {
    // 评价拉取失败不影响商品主信息
    console.warn('获取卖家评价失败:', error)
    sellerReviews.value = []
  }
}

// 格式化描述 - 支持简单的 Markdown
const formattedDescription = computed(() => {
  if (!product.value) return ''
  let text = product.value.description
  
  // 转义 HTML 标签
  text = text.replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
  
  // Markdown 格式化
  // 标题
  text = text.replace(/^### (.*$)/gim, '<h4>$1</h4>')
  text = text.replace(/^## (.*$)/gim, '<h3>$1</h3>')
  text = text.replace(/^# (.*$)/gim, '<h2>$1</h2>')
  
  // 粗体
  text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
  
  // 斜体
  text = text.replace(/\*(.*?)\*/g, '<em>$1</em>')
  
  // 换行
  text = text.replace(/\n/g, '<br>')
  
  // 列表
  text = text.replace(/^\- (.*$)/gim, '<li>$1</li>')
  text = text.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>')
  
  return text
})

// 当前显示的图片（空图也回退占位图，避免破图撑塌相框）
const currentImage = computed(() => {
  if (!product.value || !product.value.images.length) return IMAGE_PLACEHOLDER
  return getImageUrl(product.value.images[currentImageIndex.value]) || IMAGE_PLACEHOLDER
})

// 商品图 404 / 失效时统一回退占位图；:key 变化会重建 img，所以不会残留兜底标记
const handleImageFallback = (event) => {
  const img = event?.target
  if (!img || img.dataset.placeholderApplied === '1') return
  img.dataset.placeholderApplied = '1'
  img.src = IMAGE_PLACEHOLDER
}

/* ---------- #06 PARALLAX DEPTH STACK：图册切换 ----------
   配方 #06「视差深度栈」：纵深来自遮挡与速率差，不是靠加阴影堆出来的。
   这里把两张「纸」叠在同一个相框里：前层走满一屏，后层只走 0.6 屏并被压暗。
   速率不同 → 眼睛读到的是两张纸在各自的距离上滑过，而不是一张图被换掉。
   全程在版面内完成，不再弹独立的看图弹层。 */
// 后层行程 = 前层的 0.6 倍：同一个 520ms 里走得更少，眼睛读到的是「更远的一层」。
// 后层的静止位也压在 0.6 屏外——它被前层盖住，翻页时露出的那一小块永远紧贴前层边缘，
// 因此不会出现「前层滑走了、后层还没到」的白缝。
const BACK_RATIO = 0.6
const SWITCH_MS = 520
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const switchMs = () => (reducedMotion.matches ? 0 : SWITCH_MS)

const mainImageRef = ref(null)
const frontX = ref(0)           // 前层位移（px，只在拖动/过渡中存在）
const backX = ref(0)            // 后层位移
const animating = ref(false)    // 过渡中：此时才挂 transition
const stepDir = ref(0)          // 最近一次移动方向：+1 下一张 / -1 上一张
const pendingTarget = ref(-1)   // 过渡中要落在第几张
const drag = reactive({ active: false, startX: 0, lastX: 0, lastT: 0, dx: 0, dir: 0, vel: 0 })

const imageCount = computed(() => product.value?.images?.length || 0)
const galleryWidth = () => mainImageRef.value?.clientWidth || 1

// 后层放哪一张：拖动中看拖动方向，静止时看最近一次方向（到头则反向）
const moveDir = computed(() => {
  if (drag.active && drag.dir) return drag.dir
  if (stepDir.value) return stepDir.value
  return currentImageIndex.value < imageCount.value - 1 ? 1 : -1
})

const backIndex = computed(() => {
  if (pendingTarget.value >= 0) return pendingTarget.value
  const t = currentImageIndex.value + moveDir.value
  return t >= 0 && t < imageCount.value ? t : -1
})

const backSrc = computed(() =>
  backIndex.value >= 0 ? getImageUrl(product.value.images[backIndex.value]) : ''
)

// 静止时后层停在 0.6 屏外（被前层整个盖住，看不见）；用百分比，容器尺寸变了也不用重量
const frontTransform = computed(() => `translate3d(${frontX.value}px, 0, 0)`)

const backTransform = computed(() => {
  if (drag.active || animating.value || pendingTarget.value >= 0) {
    return `translate3d(${backX.value}px, 0, 0)`
  }
  return `translate3d(${moveDir.value * BACK_RATIO * 100}%, 0, 0)`
})

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// 双帧：先让 transition 落到元素上，再改 transform，否则同一帧里不会补间
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

// 没翻页：前层弹回 0，后层退回边沿
const settleBack = async (dir = moveDir.value) => {
  animating.value = true
  frontX.value = 0
  backX.value = dir * BACK_RATIO * galleryWidth()
  await sleepMs(switchMs())
  animating.value = false
}

// 翻页：dir 决定方向，target 是落点（跨图跳转时两者不同）
const commitSwitch = async (dir, target = currentImageIndex.value + dir) => {
  if (animating.value) return
  if (target < 0 || target >= imageCount.value) return settleBack(dir)

  // 减少动态：不做位移，直接换图
  if (reducedMotion.matches) {
    currentImageIndex.value = target
    stepDir.value = dir
    frontX.value = 0
    backX.value = dir * BACK_RATIO * galleryWidth()
    return
  }

  const w = galleryWidth()
  const base = dir * BACK_RATIO * w
  pendingTarget.value = target

  // 方向反了（上一次把后层留在了另一侧）：先把它瞬时挪到该出现的那一侧。
  // 这会儿它整块都在框外，挪过去看不见，所以硬跳不会闪。
  if (Math.sign(backX.value) !== Math.sign(base)) {
    animating.value = false
    backX.value = base
    await nextTick()
    await nextFrame()
  }

  animating.value = true
  await nextFrame()
  backX.value = 0                 // 后层从边沿归位（只走 0.6 屏）
  frontX.value = -dir * w         // 前层滑出满一屏
  await sleepMs(SWITCH_MS)
  currentImageIndex.value = target
  stepDir.value = dir
  pendingTarget.value = -1
  animating.value = false         // 先关过渡再复位，避免「倒着弹回去」
  frontX.value = 0
  backX.value = dir * BACK_RATIO * w
}

// 跳到第 index 张（缩略图）：相邻滑过去，跨图直接落位
const goToImage = (index) => {
  if (animating.value || index === currentImageIndex.value) return
  commitSwitch(index > currentImageIndex.value ? 1 : -1, index)
}

// —— 拖动：前层 1:1 跟手，后层 0.6，松手按距离/速度决定翻不翻 ——
const onDragStart = (e) => {
  if (imageCount.value < 2 || animating.value) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  drag.active = true
  drag.startX = e.clientX
  drag.lastX = e.clientX
  drag.lastT = performance.now()
  drag.dx = 0
  drag.dir = 0
  drag.vel = 0
  backX.value = moveDir.value * BACK_RATIO * galleryWidth()
  mainImageRef.value?.setPointerCapture?.(e.pointerId)
}

const onDragMove = (e) => {
  if (!drag.active) return
  const raw = e.clientX - drag.startX
  if (!drag.dir && Math.abs(raw) > 6) drag.dir = raw < 0 ? 1 : -1
  const canGo =
    (raw < 0 && currentImageIndex.value < imageCount.value - 1) ||
    (raw > 0 && currentImageIndex.value > 0)
  // 到头了给阻尼：能拉出去一点，但拉不开
  drag.dx = canGo ? raw : raw * 0.26
  const now = performance.now()
  const dt = Math.max(now - drag.lastT, 1)
  drag.vel = (e.clientX - drag.lastX) / dt
  drag.lastX = e.clientX
  drag.lastT = now
  frontX.value = drag.dx
  backX.value = moveDir.value * BACK_RATIO * galleryWidth() + drag.dx * BACK_RATIO
}

const onDragEnd = () => {
  if (!drag.active) return
  const dir = drag.dir || moveDir.value
  const w = galleryWidth()
  const far = Math.abs(drag.dx) > w * 0.2
  // 甩动：要够快、够远，而且必须是「刚甩完就松手」——
  // 拖了一半停下来再松手，残留的速度值不该把这次拖动判成甩动
  const stillHeld = performance.now() - drag.lastT > 140
  const flick = !stillHeld && Math.abs(drag.vel) > 0.45 && Math.abs(drag.dx) > w * 0.12
  const canGo =
    (dir > 0 && currentImageIndex.value < imageCount.value - 1) ||
    (dir < 0 && currentImageIndex.value > 0)
  drag.active = false
  if (canGo && (far || flick)) {
    // 目标图已经躺在后层了，直接续上过渡，不用重新摆一次
    commitSwitch(dir)
  } else {
    settleBack(dir)
  }
}

// 是否是自己的商品
const isOwnProduct = computed(() => {
  const currentUserId = Number(userStore.userInfo?.id)
  const sellerId = Number(product.value?.seller_id)
  return userStore.isLoggedIn && Number.isInteger(currentUserId) && sellerId === currentUserId
})

// 卖家头像 (添加默认头像)
const sellerAvatar = computed(() => {
  if (!product.value) return ''
  return resolveAvatar(product.value.seller_avatar, product.value.seller_name)
})

// 卖家行相对时间（闲鱼式「X 天前来过」，我们用发布时间表达）
const sellerFreshness = computed(() => {
  const raw = product.value?.created_at
  if (!raw) return '同校卖家'
  const diff = Date.now() - new Date(raw).getTime()
  const hours = Math.floor(diff / 3600000)
  if (hours < 1) return '刚刚发布'
  if (hours < 24) return `${hours} 小时前发布`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} 天前发布`
  return formatDate(raw) + ' 发布'
})

// 获取商品详情
const fetchProduct = async () => {
  try {
    loading.value = true
    error.value = ''
    
    const response = await getProductById(productId)
    product.value = response.data
    runViewCounter(Number(response.data?.view_count) || 0)
    runPriceCounter(response.data?.price)

    // 卖家评价墙与卖家其他在售（独立接口，失败不影响主信息）
    fetchSellerReviews(response.data?.seller_id)
    fetchRelated(response.data?.seller_id, response.data?.id)
    
    // 获取收藏状态
    if (userStore.isLoggedIn) {
      const favoriteResponse = await checkFavorite(productId)
      isFavorited.value = favoriteResponse.isFavorited
    }
    
    // 获取收藏数
    const countResponse = await getFavoriteCount(productId)
    favoriteCount.value = countResponse.count
    
    // 添加浏览历史 (仅登录用户且不是自己的商品)
    if (userStore.isLoggedIn && product.value.seller_id !== userStore.userInfo?.id) {
      try {
        await addViewHistory(productId)
      } catch (historyError) {
        // 浏览历史失败不影响页面显示
        console.warn('记录浏览历史失败:', historyError)
      }
    }
  } catch (err) {
    console.error('获取商品详情失败:', err)
    error.value = err.response?.data?.error || '商品不存在或已被删除'
  } finally {
    loading.value = false
  }
}

// 收藏按钮按压反馈：图标弹一下再回落（spring-bouncy 手感的 CSS 近似）
const favPop = ref(false)
const triggerFavPop = () => {
  favPop.value = false
  requestAnimationFrame(() => {
    favPop.value = true
    setTimeout(() => { favPop.value = false }, 420)
  })
}

// 价格与浏览量直接渲染真实值：计数动画依赖 rAF，后台标签/省电模式掉帧时会长期停在 0，
// 让核心交易信息看起来像丢失。视觉淡入交给 CSS，不用动画承载数据正确性。
const viewCountDisplay = ref(0)
const runViewCounter = (target) => {
  viewCountDisplay.value = Number(target) || 0
}

const priceDisplay = ref(0)
const runPriceCounter = (target) => {
  priceDisplay.value = Number(target) || 0
}

// 卖家其他在售：把详情页接回可继续逛的动线
const relatedProducts = ref([])
const fetchRelated = async (sellerId, currentId) => {
  if (!sellerId) return
  try {
    const res = await getProducts({ user_id: sellerId, status: 'available', limit: 8 })
    const list = res?.data || res?.products || []
    relatedProducts.value = (Array.isArray(list) ? list : [])
      .filter((item) => Number(item.id) !== Number(currentId))
      .slice(0, 5)
  } catch (err) {
    console.warn('获取卖家其他在售失败:', err)
    relatedProducts.value = []
  }
}

// 切换收藏
const toggleFavorite = async () => {
  if (!userStore.isLoggedIn) {
    router.push({ path: '/auth', query: { redirect: route.fullPath } })
    return
  }

  try {
    if (isFavorited.value) {
      await removeFavorite(productId)
      isFavorited.value = false
      favoriteCount.value--
    } else {
      await addFavorite(productId)
      isFavorited.value = true
      favoriteCount.value++
    }
    triggerFavPop()
  } catch (err) {
    console.error('收藏操作失败:', err)
    toast.error(err.response?.data?.error || '操作失败,请稍后重试')
  }
}

// 联系卖家
const contactSeller = async (buyNow = false) => {
  if (buyNow && !tradeEnabled.value) {
    toast.warning('平台暂时关闭了交易，请稍后再试')
    return
  }
  if (!buyNow && !chatEnabled.value) {
    toast.warning('平台暂时关闭了站内私信，请稍后再试')
    return
  }
  if (!userStore.isLoggedIn) {
    router.push({ path: '/auth', query: { redirect: route.fullPath } })
    return
  }

  // 自己发布的商品不允许再创建买家会话
  if (isOwnProduct.value) {
    toast.error('这是你自己发布的商品，不能联系自己')
    return
  }

  try {
    // 创建或获取会话
    const res = await getOrCreateConversation(productId, product.value.seller_id)
    // request.js 已经返回了 response.data,所以直接访问 conversation
    const conversationId = res.conversation.id

    // 跳转到聊天页面
    router.push({
      name: 'Messages',
      query: {
        conversationId: conversationId,
        ...(buyNow ? { buy: '1' } : {})
      }
    })
  } catch (error) {
    console.error('Failed to create conversation:', error)
    toast.error(error.response?.data?.error || '无法联系卖家,请稍后再试')
  }
}

// 标记为已售出
const markAsSold = async () => {
  const confirmed = await showConfirm({
    title: '标记为已售出',
    message: '确定要将商品标记为已售出吗？',
    type: 'warning',
    confirmText: '标记',
    cancelText: '取消'
  })
  
  if (!confirmed) {
    return
  }

  try {
    await updateProductStatus(productId, 'sold')
    product.value.status = 'sold'
    toast.success('商品已标记为已售出')
  } catch (err) {
    console.error('更新状态失败:', err)
    toast.error(err.response?.data?.error || '操作失败,请稍后重试')
  }
}

// 图片导航（箭头 / 键盘走同一条深度栈过渡）
const prevImage = () => commitSwitch(-1)
const nextImage = () => commitSwitch(1)

// 返回
const goBack = () => {
  router.back()
}

// 跳转到用户主页
const goToUserPage = () => {
  if (product.value?.seller_id) {
    router.push(`/user/${product.value.seller_id}`)
  } else {
    toast.error('无法获取卖家信息')
  }
}

// 辅助函数
const getCategoryText = (category) => {
  const categoryMap = {
    'electronics': '电子产品',
    'books': '图书教材',
    'clothes': '服装鞋帽',
    'daily': '生活用品',
    'sports': '运动器材',
    'beauty': '美妆护肤',
    'digital': '数码配件',
    'stationery': '文具用品',
    'food': '食品饮料',
    'other': '其他'
  }
  return categoryMap[category] || category
}

const getConditionText = (condition) => conditionText(condition)

const getStatusText = (status) => {
  const statusMap = {
    'available': '在售',
    'sold': '已售出',
    'reserved': '已预订',
    'frozen': '纠纷处理中',
    'removed': '已下架'
  }
  return statusMap[status] || status
}

const formatDate = (dateString) => {
  const date = new Date(dateString)
  return date.toLocaleDateString('zh-CN')
}

// 预载全部图片：翻页那一刻不该出现空白
watch(
  () => product.value?.images,
  (imgs) => {
    ;(imgs || []).forEach((src) => {
      const img = new Image()
      img.src = getImageUrl(src)
    })
  },
  { immediate: true }
)

onMounted(() => {
  fetchProduct()
  // 浏览计数：每次进入详情页上报一次（与详情读取分离，避免刷新详情造成虚增），
  // 返回自增后的最新值即时回显；失败静默，不影响浏览
  recordProductView(productId)
    .then((res) => {
      const vc = res?.data?.view_count
      if (vc != null && product.value) product.value.view_count = vc
    })
    .catch(() => {})
})
</script>

<style scoped>
.page {
  background: var(--bg);
  padding-bottom: 24px;
}

.main-content {
  width: 100%;
  max-width: none;
  margin: 0;
  padding: 16px var(--shell-pad) 88px;
}

/* ---------- 顶栏 ---------- */
.topline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 40px;
  margin-bottom: 10px;
}

.back-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 38px;
  padding: 6px 14px 6px 8px;
  background: transparent;
  border: 0;
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color var(--transition-base) var(--fish-ease), color var(--transition-base) var(--fish-ease);
}

.back-btn svg { width: 17px; height: 17px; }

.back-btn:hover { background: var(--cream-1); color: var(--ink); }

.topline-index {
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  font-variant-numeric: tabular-nums;
}

.topline-index i {
  color: var(--line-strong);
  font-style: normal;
  padding: 0 5px;
}

/* ---------- 加载骨架 ---------- */
.sk-detail {
  display: grid;
  grid-template-columns: minmax(0, 0.96fr) minmax(0, 1.04fr);
  gap: 32px;
  align-items: start;
  margin-top: 12px;
}

.sk-photo {
  aspect-ratio: 1 / 1;
  background: var(--cream-1);
  border-radius: var(--radius-xl);
  animation: skPulse 1.5s ease-in-out infinite;
}

.sk-label { display: flex; flex-direction: column; gap: 14px; padding-top: 18px; }

.sk-line {
  height: 14px;
  border-radius: var(--radius-full);
  background: var(--cream-1);
  animation: skPulse 1.5s ease-in-out infinite;
}

.sk-line--xs { width: 78px; height: 9px; }
.sk-line--title { width: 88%; height: 30px; }
.sk-line--price { width: 46%; height: 44px; margin: 6px 0 4px; }
.sk-line--short { width: 62%; }
.sk-line--seller { height: 62px; border-radius: var(--radius-lg); margin-top: 6px; }
.sk-line--cta { height: 52px; border-radius: var(--radius-full); margin-top: 4px; }

.sk-chip-row { display: flex; gap: 8px; }

.sk-chip {
  width: 96px;
  height: 30px;
  border-radius: var(--radius-full);
  background: var(--cream-1);
  animation: skPulse 1.5s ease-in-out infinite;
}

@keyframes skPulse {
  0%, 100% { opacity: 0.5; }
  50% { opacity: 0.95; }
}

/* ---------- 错误 ---------- */
.error-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  min-height: 400px;
  margin-top: 16px;
  padding: 56px 24px;
  background: var(--card);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow);
  color: var(--text-2);
  font-size: 14px;
}

.error-icon {
  width: 80px;
  height: 80px;
  display: grid;
  place-items: center;
  background: var(--danger-bg);
  border-radius: var(--radius-full);
  color: var(--danger);
}

.error-icon svg { width: 32px; height: 32px; }

.btn-back {
  min-height: 44px;
  padding: 10px 26px;
  background: var(--primary-2);
  border: 0;
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-primary);
  color: var(--on-primary);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color var(--transition-base) var(--fish-ease), box-shadow var(--transition-base) var(--fish-ease),
    transform var(--transition-base) var(--fish-ease);
}

.btn-back:hover {
  background: color-mix(in srgb, var(--primary-2) 86%, black);
  box-shadow: var(--shadow-primary-hover);
  transform: translateY(-1px);
}

.btn-back:active { transform: translateY(1px); box-shadow: var(--shadow-soft); }

/* ---------- 主版式 ---------- */
.detail { margin-top: 8px; }

.detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.96fr) minmax(0, 1.04fr);
  gap: 32px;
  align-items: start;
}

.gallery { min-width: 0; }

/* ---------- 图册 ---------- */
.gallery { min-width: 0; }

.photo-frame {
  position: relative;
  background: var(--cream-1);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow);
  /* #3 clip-path 揭幕：从右往左拉开 */
  animation: frameCurtain 0.78s var(--ease-out-expo) backwards;
}

@keyframes frameCurtain {
  from { clip-path: inset(0 0 0 100%); }
  to { clip-path: inset(0 0 0 0); }
}

.main-image {
  position: relative;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  border-radius: var(--radius-xl);
  background: var(--cream-1);
  cursor: grab;
  touch-action: pan-y;
  perspective: 1200px;
}

.main-image.is-dragging { cursor: grabbing; }

.photo-frame.is-sold .mi-layer img { filter: grayscale(0.22) brightness(0.96); }

/* #06 视差深度栈 */
.mi-layer {
  position: absolute;
  inset: 0;
  will-change: transform;
}

.mi-layer img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  user-select: none;
  -webkit-user-drag: none;
}

.mi-layer--front { z-index: 2; }

.mi-layer--front img {
  transition: transform 0.45s var(--fish-ease);
  animation: cameraPull 0.9s var(--ease-out-expo) backwards;
}

@keyframes cameraPull {
  from { transform: scale(1.06); }
  to { transform: scale(1); }
}

.main-image:hover .mi-layer--front img { transform: scale(1.015); }

.mi-layer--back {
  z-index: 1;
  filter: brightness(0.84) saturate(0.96);
}

.main-image.is-stepping .mi-layer {
  transition: transform 0.52s var(--ease-out-expo), filter 0.52s var(--ease-out-expo);
}

.main-image.is-stepping .mi-layer--back { filter: brightness(1) saturate(1); }

.main-image.is-dragging .mi-layer { transition: none; }

/* 图片序号 */
.frame-count {
  position: absolute;
  left: 12px;
  bottom: 12px;
  z-index: 3;
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  min-height: 26px;
  padding: 4px 10px;
  background: var(--glass-bg);
  -webkit-backdrop-filter: blur(var(--blur-amount));
  backdrop-filter: blur(var(--blur-amount));
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-sm);
  pointer-events: none;
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.frame-count b { color: var(--ink); font-size: 11.5px; font-weight: 600; }
.frame-count i { color: color-mix(in srgb, var(--ink) 74%, var(--text-3)); font-size: 11px; font-style: normal; }

.image-nav {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
  pointer-events: none;
}

.nav-btn {
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-soft);
  color: var(--ink);
  cursor: pointer;
  pointer-events: auto;
  transition: background-color var(--transition-base) var(--fish-ease), transform var(--transition-base) var(--fish-ease),
    opacity var(--transition-base) var(--fish-ease);
}

.nav-btn svg { width: 17px; height: 17px; }

.nav-btn:hover:not(:disabled) { background: var(--cream-1); transform: scale(1.04); }

.nav-btn:disabled { opacity: 0; pointer-events: none; }

/* 状态章：非在售才盖 */
.stamp {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 4;
  padding: 6px 12px 5px;
  background: color-mix(in srgb, var(--card) 90%, transparent);
  border: 1.5px solid currentColor;
  border-radius: var(--radius-sm);
  color: var(--primary-2);
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-indent: 0.16em;
  transform: rotate(-8deg);
  pointer-events: none;
  animation: stampDown 0.5s var(--ease-out-back) 0.5s backwards;
}

.stamp--reserved { color: var(--warn-text); }
.stamp--frozen { color: var(--danger); }

@keyframes stampDown {
  from { opacity: 0; transform: scale(1.9) rotate(-26deg); }
  to { opacity: 1; transform: scale(1) rotate(-8deg); }
}

/* 胶片条 */
.filmstrip {
  display: flex;
  gap: 10px;
  margin-top: 14px;
  padding: 2px 2px 6px;
  overflow-x: auto;
  scrollbar-width: none;
  scroll-snap-type: x proximity;
}

.filmstrip::-webkit-scrollbar { display: none; }

.film-thumb {
  position: relative;
  flex: 0 0 82px;
  width: 82px;
  height: 82px;
  padding: 0;
  overflow: hidden;
  background: var(--cream-1);
  border: 2px solid transparent;
  border-radius: var(--radius-lg);
  cursor: pointer;
  scroll-snap-align: start;
  transition: border-color var(--transition-base) var(--fish-ease), transform var(--transition-base) var(--fish-ease),
    opacity var(--transition-base) var(--fish-ease);
  animation: filmIn 0.42s var(--ease-out-expo) backwards;
  animation-delay: calc(var(--t-i, 0) * 55ms + 260ms);
}

@keyframes filmIn {
  from { opacity: 0; transform: translateY(12px) scale(0.94); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.film-thumb img { width: 100%; height: 100%; object-fit: cover; }

.film-no {
  position: absolute;
  right: 5px;
  bottom: 5px;
  padding: 1px 5px;
  background: var(--glass-bg);
  border-radius: 4px;
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.03em;
}

.film-thumb:hover { border-color: var(--line-strong); }

.film-thumb.active {
  border-color: var(--ink);
  transform: translateY(-1px);
}

.film-thumb.active .film-no { background: var(--ink); color: var(--card); }

/* ---------- 信息展签 ---------- */
.label {
  min-width: 0;
  padding: 28px 28px 26px;
  background: var(--card);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow);
}

/* #16 stagger：展签内容逐行落位 */
.label > * {
  animation: labelRise 0.5s var(--ease-out-expo) backwards;
  animation-delay: calc(var(--i, 0) * 55ms + 90ms);
}

@keyframes labelRise {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: translateY(0); }
}

.product-title {
  margin: 10px 0 4px;
  color: var(--ink);
  font-size: 30px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.02em;
  text-wrap: balance;
}

.price-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin: 14px 0 18px;
}

.price {
  display: inline-flex;
  align-items: flex-start;
  gap: 3px;
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 50px;
  font-weight: 600;
  line-height: 0.98;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
}

.price i {
  margin-top: 7px;
  font-size: 19px;
  font-style: normal;
  font-weight: 500;
  letter-spacing: 0;
}

.price-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 5px;
  padding-bottom: 3px;
  color: var(--text-3);
  font-size: 11.5px;
  white-space: nowrap;
}

.price-side b {
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.price-side .wants,
.price-side .wants b { color: var(--primary-2); }

/* 规格标签 */
.spec-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.spec {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px 5px 9px;
  background: var(--cream-1);
  border-radius: var(--radius-full);
  font-size: 12px;
}

.spec span { color: var(--text-3); }
.spec-icon { display: inline-flex; flex: none; width: 18px; height: 18px; }
.spec-icon :deep(svg) { width: 100%; height: 100%; }
/* 曜石主题下图标描边是深色，垫一层奶油底板才看得清 */
html[data-theme='obsidian'] .spec-icon { padding: 1.5px; border-radius: 6px; background: #f8f0dc; }
.spec b {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--ink);
  font-weight: 600;
}

.spec--available b { color: var(--success); }
.spec--sold b { color: var(--danger); }
.spec--reserved b { color: var(--warn-text); }
.spec--frozen b { color: var(--danger); }

/* 纠纷公示横幅 */
.dispute-banner {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin: 12px 0 2px;
  padding: 11px 13px;
  border: 1.5px solid color-mix(in srgb, var(--danger) 45%, var(--line));
  border-radius: var(--radius-sm);
  background: var(--danger-bg);
  color: var(--danger);
}

.dispute-banner svg { width: 17px; height: 17px; flex: none; margin-top: 1px; }

.dispute-banner p { margin: 0; font-size: 12.5px; line-height: 1.65; color: inherit; }

.dispute-banner--appeal,
.dispute-banner--concluded {
  border-color: color-mix(in srgb, var(--warn-text) 45%, var(--line));
  background: color-mix(in srgb, var(--warn-text) 9%, var(--card));
  color: var(--warn-text);
}


/* 描述 */
.description { margin-top: 20px; }

.description-text {
  margin: 0;
  color: var(--text-2);
  font-size: 14.5px;
  line-height: 1.8;
  overflow-wrap: anywhere;
}

.description-text.collapsed {
  max-height: 8.6em;
  overflow: hidden;
}

.description-text :deep(h2),
.description-text :deep(h3),
.description-text :deep(h4) {
  margin: 0.8em 0 0.35em;
  color: var(--ink);
  font-weight: 700;
  line-height: 1.4;
}

.description-text :deep(h2) { font-size: 18px; }
.description-text :deep(h3) { font-size: 16px; }
.description-text :deep(h4) { font-size: 15px; }
.description-text :deep(strong) { color: var(--ink); font-weight: 600; }
.description-text :deep(em) { color: var(--text-3); }
.description-text :deep(ul) { margin: 0.4em 0; padding-left: 1.2em; }
.description-text :deep(li) { margin: 0.2em 0; }

.desc-toggle {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  min-height: 32px;
  margin-top: 4px;
  padding: 0;
  background: none;
  border: 0;
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.desc-toggle svg { width: 14px; height: 14px; }
.desc-toggle:hover { color: var(--primary-2); }

/* 卖家 */
.seller-line {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  margin-top: 20px;
  padding: 12px 14px;
  background: var(--cream-1);
  border: 0;
  border-radius: var(--radius-lg);
  text-align: left;
  cursor: pointer;
  transition: background-color var(--transition-base) var(--fish-ease);
}

.seller-line:hover { background: var(--cream-2); }

.seller-avatar {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  object-fit: cover;
  border-radius: var(--radius-full);
  background: var(--cream-2);
}

.seller-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}

.seller-copy b {
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.seller-copy > span {
  color: var(--text-3);
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.seller-score { color: var(--ink); font-style: normal; font-weight: 600; }

.trust-chip {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-style: normal;
  font-weight: 600;
  vertical-align: 1px;
}
.trust-chip--warned { background: #fdf3e0; color: #9a6b1f; border: 1px solid #ecd9ae; }
.trust-chip--restricted { background: #fdeee3; color: #b05a1f; border: 1px solid #f0cfb2; }
.trust-chip--dishonest { background: #fbe7e7; color: #b03434; border: 1px solid #eec2c2; }

.seller-go {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  flex-shrink: 0;
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
}

.seller-go svg { width: 14px; height: 14px; }

/* 操作 */
.action-row {
  display: flex;
  gap: 10px;
  margin-top: 20px;
}

.cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  flex: 1;
  min-height: 52px;
  padding: 0 22px;
  background: var(--primary-2);
  border: 0;
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-primary);
  color: var(--on-primary);
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color var(--transition-base) var(--fish-ease), transform var(--transition-base) var(--fish-ease),
    box-shadow var(--transition-base) var(--fish-ease);
}

.cta svg { width: 19px; height: 19px; }

.cta-arrow {
  font-style: normal;
  font-size: 17px;
  transition: transform var(--transition-base) var(--fish-ease);
}

.cta:hover:not(:disabled) {
  background: color-mix(in srgb, var(--primary-2) 86%, black);
  transform: translateY(-1px);
  box-shadow: var(--shadow-primary-hover);
}

.cta:hover:not(:disabled) .cta-arrow { transform: translateX(3px); }

.cta:active:not(:disabled) { transform: translateY(1px); box-shadow: var(--shadow-soft); }

.cta:disabled {
  background: var(--cream-2);
  box-shadow: none;
  color: var(--text-3);
  cursor: default;
}

.cta-chat {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 96px;
  min-height: 52px;
  padding: 0 18px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-full);
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color var(--transition-base) var(--fish-ease), border-color var(--transition-base) var(--fish-ease);
}

.cta-chat:hover { background: var(--cream-1); border-color: var(--ink); }

.cta-fav {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  flex: 0 0 122px;
  min-height: 52px;
  padding: 0 16px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-full);
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color var(--transition-base) var(--fish-ease), border-color var(--transition-base) var(--fish-ease),
    transform var(--transition-base) var(--fish-ease);
}

.cta-fav svg { width: 18px; height: 18px; }

.cta-fav:hover { background: var(--cream-1); border-color: var(--ink); }
.cta-fav:active { transform: translateY(1px); }

.cta-fav.active { background: var(--primary-3); border-color: var(--primary-3); color: var(--primary-2); }

.cta-fav.pop svg { animation: favPop 0.42s var(--ease-out-back); }

@keyframes favPop {
  0% { transform: scale(1) rotate(0deg); }
  40% { transform: scale(1.35) rotate(-12deg); }
  70% { transform: scale(0.94) rotate(4deg); }
  100% { transform: scale(1) rotate(0deg); }
}

/* ---------- 区块通用 ---------- */
.section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.section-head h2 {
  margin: 0;
  color: var(--ink);
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.section-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 32px;
  padding: 0;
  background: none;
  border: 0;
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.section-link span { transition: transform var(--transition-base) var(--fish-ease); }
.section-link:hover { color: var(--primary-2); }
.section-link:hover span { transform: translateX(3px); }

/* ---------- 卖家其他在售 ---------- */
.seller-more {
  margin-top: 44px;
}

.mini-rail {
  display: flex;
  gap: 14px;
  overflow-x: auto;
  padding: 2px 2px 10px;
  scrollbar-width: none;
  scroll-snap-type: x proximity;
}

.mini-rail::-webkit-scrollbar { display: none; }

.mini-card {
  flex: 0 0 196px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 8px 12px;
  background: var(--card);
  border: 0;
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-soft);
  text-align: left;
  cursor: pointer;
  scroll-snap-align: start;
  transition: transform var(--transition-base) var(--fish-ease), box-shadow var(--transition-base) var(--fish-ease);
  animation: cardIn 0.46s var(--ease-out-expo) backwards;
  animation-delay: calc(var(--i, 0) * 60ms + 60ms);
}

@keyframes cardIn {
  from { opacity: 0; transform: translateY(16px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.mini-card:hover {
  transform: translateY(-3px);
  box-shadow: var(--shadow-lg);
}

.mini-media {
  display: block;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  background: var(--cream-1);
  border-radius: var(--radius-sm);
}

.mini-media img { width: 100%; height: 100%; object-fit: cover; }

.mini-title {
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.5;
  padding: 0 3px;
}

.mini-price {
  padding: 0 3px;
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

/* ---------- 评价 ---------- */
.reviews { margin-top: 44px; }

.reviews-meta {
  display: inline-flex;
  align-items: baseline;
  gap: 14px;
}

.reviews-all {
  padding: 0;
  background: none;
  border: 0;
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 11.5px;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.reviews-all:hover { color: var(--ink); }

.score-block {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
}

.score-block > b {
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.03em;
}

.stars { display: inline-flex; gap: 1px; }
.star { color: var(--cream-4); font-size: 12px; font-style: normal; }
.star.on { color: var(--rating-star); }
.score-total { color: var(--text-3); font-size: 11.5px; }

.review-top {
  display: flex;
  align-items: center;
  gap: 9px;
}

.review-avatar {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  object-fit: cover;
  border-radius: var(--radius-full);
  background: var(--cream-2);
}

.review-who {
  display: flex;
  flex-direction: column;
  gap: 1px;
  flex: 1;
  min-width: 0;
}

.review-who b {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.review-date { color: var(--text-4); font-size: 11px; }

.review-stars { display: inline-flex; gap: 1px; flex-shrink: 0; }

.review-text {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  margin: 0;
  overflow: hidden;
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.65;
}

.review-product {
  align-self: flex-start;
  margin-top: auto;
  max-width: 100%;
  min-height: 26px;
  padding: 3px 10px;
  overflow: hidden;
  background: var(--card);
  border: 0;
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-size: 11.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--transition-base) var(--fish-ease);
}

.review-product:hover { background: var(--cream-2); color: var(--ink); }

/* ---------- 移动购买条 ---------- */
.buybar { display: none; }

/* ---------- 平板 ---------- */
@media (max-width: 1080px) {
  .main-content { padding: 12px 24px 72px; }
  .detail-grid { gap: 22px; }
  .label { padding: 22px; }
  .product-title { font-size: 25px; }
  .price { font-size: 42px; }
  .cta-fav { flex-basis: 108px; }

  /* 平板信息列只有 360 上下，三个按钮挤一行会把「立即购买」压成竖排：
     主操作独占一行，聊一聊与收藏平分第二行 */
  .action-row { flex-wrap: wrap; row-gap: 8px; }
  .action-row .cta { flex: 1 1 100%; min-height: 50px; white-space: nowrap; }
  .action-row :is(.cta-chat, .cta-fav) { flex: 1 1 0; min-width: 0; min-height: 46px; }
}

/* ---------- 手机 ---------- */
@media (max-width: 767px) {
  .main-content {
    padding: 8px 14px calc(112px + env(safe-area-inset-bottom, 0px));
  }

  .topline { margin-bottom: 2px; }
  .topline-index { font-size: 11px; }

  .sk-detail { grid-template-columns: 1fr; gap: 14px; }
  .sk-photo { aspect-ratio: 4 / 3; }

  .error-box { min-height: 300px; }

  .detail-grid { grid-template-columns: 1fr; gap: 0; align-items: start; }


  .main-image { aspect-ratio: 4 / 3; }

  .stamp { top: 12px; right: 12px; font-size: 12.5px; padding: 5px 10px; }

  .frame-count { left: 10px; bottom: 10px; min-height: 24px; }
  .frame-count b { font-size: 11px; }

  .nav-btn { width: 36px; height: 36px; }

  .filmstrip { margin-top: 10px; gap: 8px; }
  .film-thumb { flex-basis: 66px; width: 66px; height: 66px; border-radius: var(--radius-sm); }

  .label {
    margin-top: 14px;
    padding: 20px 18px 18px;
  }

  .product-title { font-size: 23px; margin: 8px 0 2px; }

  .price-row { margin: 12px 0 16px; align-items: center; }
  .price { font-size: 40px; }
  .price i { font-size: 16px; margin-top: 5px; }

  .spec { padding: 6px 11px; }

  .description { margin-top: 16px; }
  .description-text { font-size: 14px; }

  .seller-line { margin-top: 18px; }

  .action-row { display: none; }

  .seller-more,
  .reviews { margin-top: 34px; }

  .section-head h2 { font-size: 21px; }

  .mini-card { flex-basis: 162px; }

  .buybar {
    position: fixed;
    left: 12px;
    right: 12px;
    bottom: calc(env(safe-area-inset-bottom, 0px) + 10px);
    z-index: 900;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px;
    background: var(--card);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-lg);
    animation: buybarRise 0.42s var(--ease-out-expo) 0.2s backwards;
  }

  @keyframes buybarRise {
    from { opacity: 0; transform: translateY(16px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .buybar-fav {
    width: 46px;
    height: 46px;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    background: var(--cream-1);
    border: 0;
    border-radius: var(--radius-full);
    color: var(--ink);
    cursor: pointer;
  }

  .buybar-fav svg { width: 21px; height: 21px; }
  .buybar-fav.active { background: var(--primary-3); color: var(--primary-2); }
  .buybar-fav.pop svg { animation: favPop 0.42s var(--ease-out-back); }

  /* 聊一聊在手机上原本只存在于被隐藏的 .action-row 里，这里补回买入栏 */
  .buybar-chat {
    width: 46px;
    height: 46px;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    background: var(--primary-3);
    border: 0;
    border-radius: var(--radius-full);
    color: var(--primary-2);
    cursor: pointer;
  }

  .buybar-chat svg { width: 21px; height: 21px; }

  .buybar-price {
    flex: 1;
    min-width: 0;
    padding-left: 4px;
    color: var(--ink);
    font-family: var(--font-mono);
    /* 多了一个聊一聊入口后价格列变窄，四位以上价格要能自己缩一点 */
    font-size: clamp(16px, 4.8vw, 20px);
    font-weight: 600;
    letter-spacing: -0.03em;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
  }

  .buybar-main {
    flex: 0 0 auto;
    min-width: 130px;
    min-height: 46px;
    padding: 0 24px;
    background: var(--primary-2);
    border: 0;
    border-radius: var(--radius-full);
    box-shadow: var(--shadow-primary);
    color: var(--on-primary);
    font-size: 14.5px;
    font-weight: 600;
    cursor: pointer;
  }

  .buybar-main:disabled {
    background: var(--cream-2);
    color: var(--text-3);
    box-shadow: none;
  }

  .buybar-state {
    flex: 1;
    color: var(--text-3);
    font-size: 14px;
    font-weight: 600;
    text-align: center;
  }
}

/* 动效降级 */
@media (prefers-reduced-motion: reduce) {
  .photo-frame,
  .label > *,
  .film-thumb,
  .mini-card,
  .stamp,
  .mi-layer--front img,
  .buybar {
    animation: none !important;
  }
  .photo-frame { clip-path: none; }
}
</style>
