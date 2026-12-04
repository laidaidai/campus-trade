<template>
  <div class="xhs-card" ref="cardRootRef" @click="goToDetail">
    <!-- 商品图片 -->
    <div class="card-image" ref="cardImageRef">
      <OptimizedImage
        :src="product.image"
        :alt="product.title"
        :lazy="false"
        :quality="80"
        :max-width="300"
        aspect-ratio="1/1"
        @load="handleImageLoad"
        @error="handleImageError"
      />
      <!-- 已售出水印 -->
      <div v-if="product.status === 'sold'" class="sold-overlay">
        <div class="sold-watermark">已售出</div>
      </div>
      <!-- 刚刚上新徽章 -->
      <span v-if="freshness" class="fresh-badge">{{ freshness }}</span>
      
      <!-- 删除图标 (在收藏页面显示，无论是否售出) -->
      <button
        v-if="showDeleteIcon"
        type="button"
        class="delete-icon"
        :class="{ 'force-show': forceShowDelete }"
        aria-label="从收藏移除"
        @click.stop="handleDelete"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="3 6 5 6 21 6"></polyline>
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          <line x1="10" y1="11" x2="10" y2="17"></line>
          <line x1="14" y1="11" x2="14" y2="17"></line>
        </svg>
      </button>
    </div>

    <!-- 商品信息：标题 → 弱化的卖家/收藏行 → 底部强调价格 -->
    <div class="card-content">
      <h3 class="card-title">{{ product.title }}</h3>

      <div class="card-meta">
        <div class="seller-info">
          <img :src="resolveAvatar(product.sellerAvatar, product.sellerName)" :alt="product.sellerName" class="avatar" />
          <span class="seller-name">{{ product.sellerName }}</span>
        </div>

        <span class="meta-inline" title="想要人数">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
          </svg>
          {{ product.favoriteCount ?? product.favorite_count ?? 0 }}
        </span>
      </div>

      <div class="price-row">
        <span class="price-now">¥{{ formatPrice(displayPrice) }}</span>
        <span v-if="strikePrice" class="price-original">¥{{ formatPrice(strikePrice) }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { resolveAvatar } from '@/utils/avatar'
import { formatPrice } from '@/utils/price'
import OptimizedImage from './OptimizedImage.vue'
import { registerParallax, unregisterParallax } from '@/utils/scrollParallax'

const props = defineProps({
  product: {
    type: Object,
    required: true
  },
  showDeleteIcon: {
    type: Boolean,
    default: false
  },
  forceShowDelete: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['delete'])

// 「刚刚上新」徽章：48 小时内上架的商品显示相对时间，制造新鲜感与紧迫感
const freshness = computed(() => {
  const raw = props.product.created_at || props.product.createdAt
  if (!raw) return ''
  const t = new Date(raw).getTime()
  if (Number.isNaN(t)) return ''
  const hours = (Date.now() - t) / 3600000
  if (hours < 1) return '刚刚上架'
  if (hours < 24) return `${Math.floor(hours)} 小时前上架`
  if (hours < 48) return '昨天上架'
  return ''
})

const router = useRouter()

// 已售出且有成交价：主价格显示成交价，原标价划线，避免与订单价口径不一致
const soldPrice = computed(() => Number(props.product.soldPrice) || 0)
const displayPrice = computed(() =>
  props.product.status === 'sold' && soldPrice.value > 0 ? soldPrice.value : props.product.price
)
const strikePrice = computed(() => {
  if (props.product.status === 'sold' && soldPrice.value > 0) {
    return soldPrice.value !== Number(props.product.price) ? props.product.price : null
  }
  return props.product.originalPrice
})

function handleImageLoad() {
  // 图片加载成功处理
}

function handleImageError() {
  // 图片加载失败处理
}

function goToDetail() {
  router.push(`/product/${props.product.id}`)
}

function handleDelete() {
  emit('delete', props.product.id)
}

/* 滚动驱动的卡片入场：首屏之外的卡片先把入场动画按住（paused 保持 from 状态=隐藏），
   滚到视口下方 200px 内再放开播放——避免「用户还没看到就播完了」。
   首屏内与 reduced-motion 直接播放，不干预。 */
const cardRootRef = ref(null)
let revealObserver = null

/* 图片滚动视差：注册到共享 rAF（成功后撑大容器留位移余量） */
onMounted(() => {
  const box = cardImageRef.value
  const image = box?.querySelector('.optimized-image-container')
  if (box && image && registerParallax(cardRootRef.value, image, 12)) {
    box.classList.add('card-image--parallax')
  }
})

/* 同排第几张：用 offsetTop 判断是否同一行，决定列错峰（0/55/110ms） */
function getColumnIndex(el) {
  const parent = el.parentElement
  if (!parent) return 0
  const top = el.offsetTop
  let col = 0
  for (const sibling of parent.children) {
    if (sibling === el) break
    if (Math.abs(sibling.offsetTop - top) < 4) col++
  }
  return Math.min(col, 3)
}

onMounted(() => {
  const el = cardRootRef.value
  if (!el) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  if (!('IntersectionObserver' in window)) return
  // 已在首屏附近：不按住，正常入场
  if (el.getBoundingClientRect().top < window.innerHeight + 200) return
  el.classList.add('card-held')
  revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        // 放开时清掉 --card-i 带来的错峰延迟：此刻卡片已在眼前，再等 45×n 毫秒就是「空白带」。
        // 只按「同排第几张」补一点列错峰（0/55/110ms），一排卡片同时出现时才有层次。
        const col = getColumnIndex(el)
        const base = col * 55
        el.style.animationDelay = `${base}ms`
        // 图片层不再单独做幕布（用户要求去掉「向下拉伸」观感），只让文案晚 90ms 浮上来
        el.querySelectorAll('.card-content').forEach((node) => {
          node.style.animationDelay = `${base + 90}ms`
        })
        el.classList.remove('card-held')
        revealObserver?.disconnect()
        revealObserver = null
        break
      }
    },
    { root: null, rootMargin: '200px 0px', threshold: 0 }
  )
  revealObserver.observe(el)
})
onBeforeUnmount(() => {
  revealObserver?.disconnect()
  unregisterParallax(cardRootRef.value)
})

/* 图片层 3D 倾斜：只让图片受指针角度，卡片文字保持水平（不干扰比价）。
   仅 hover:fine + 非 reduced-motion；倾斜上限约 3°（handfeel §5） */
const cardImageRef = ref(null)
let tiltCleanup = null
onMounted(() => {
  const el = cardImageRef.value
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!el || !fine || reduced) return
  const MAX_RX = 3.2
  const MAX_RY = 2.6
  const onMove = (e) => {
    const r = el.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    el.style.transition = 'transform 0.12s linear'
    el.style.transform = `perspective(900px) rotateX(${((0.5 - py) * MAX_RX * 2).toFixed(2)}deg) rotateY(${((px - 0.5) * MAX_RY * 2).toFixed(2)}deg)`
  }
  const onLeave = () => {
    el.style.transition = 'transform 0.5s var(--ease-out-expo)'
    el.style.transform = 'perspective(900px) rotateX(0deg) rotateY(0deg)'
  }
  el.addEventListener('mousemove', onMove)
  el.addEventListener('mouseleave', onLeave)
  tiltCleanup = () => {
    el.removeEventListener('mousemove', onMove)
    el.removeEventListener('mouseleave', onLeave)
  }
})
onBeforeUnmount(() => tiltCleanup?.())
</script>

<style scoped>
.xhs-card {
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-soft);
  cursor: pointer;
  transition: box-shadow 0.24s var(--fish-ease), transform 0.24s var(--fish-ease);
  /* 交错入场：延迟由父级 v-for 通过 --card-i 注入，封顶防止下方卡片等待过久。
     fill 用 backwards：延迟期间保持隐藏，结束后交还控制权给 hover 等过渡 */
  animation: cardIn 0.7s var(--ease-out-expo) backwards;
  animation-delay: calc(var(--card-i, 0) * var(--stagger-card));
}

/* 卡片出场：略深的位移 + 从 .972 放大落定，比原来的 14px 更看得出「滚出来」 */
@keyframes cardIn {
  from { opacity: 0; transform: translateY(30px) scale(0.965); }
  55% { opacity: 1; }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.xhs-card:hover {
  box-shadow: var(--shadow-md);
  transform: translateY(-3px);
}

/* 屏幕外：按住入场动画不放（暂停在 from 帧），滚到附近由 IntersectionObserver 放开 */
.xhs-card.card-held {
  animation-play-state: paused;
}

.xhs-card.card-held .card-content {
  animation-play-state: paused;
}

.xhs-card:active {
  transform: translateY(0);
}

.card-image {
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  background: var(--cream-2);
  border-radius: var(--radius-lg);
  will-change: transform;
}

.card-image :deep(img) {
  transition: transform 0.4s var(--fish-ease);
}

/* 滚动驱动：卡片图片在自身框内上下缓慢漂移（纵向视差，范围 ±12px）。
   JS 在 utils/scrollParallax.js 里用共享 rAF 计算，写入 translate；
   只有注册成功（非 reduced-motion）时才挂 .card-image--parallax 撑大容器，避免露边。 */
.card-image.card-image--parallax :deep(.optimized-image-container) {
  position: absolute;
  inset: -5% 0 auto 0;
  height: 110%;
  border-radius: 0;
  will-change: translate;
}

.xhs-card:hover .card-image :deep(img) {
  transform: scale(1.04);
}

.fresh-badge {
  position: absolute;
  left: 12px;
  bottom: 12px;
  z-index: 2;
  padding: 5px 12px;
  background: var(--card);
  color: var(--primary-2);
  border-radius: var(--radius-full);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.3;
  box-shadow: var(--shadow-soft);
  pointer-events: none;
  white-space: nowrap;
}

.sold-overlay {
  position: absolute;
  top: 12px;
  left: 12px;
  display: flex;
  pointer-events: none;
  z-index: 2;
}

.sold-watermark {
  padding: 5px 12px;
  color: var(--card);
  background: var(--ink);
  border-radius: var(--radius-full);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  user-select: none;
}

.delete-icon {
  position: absolute;
  top: 7px;
  right: 7px;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  cursor: pointer;
  z-index: 3;
}

.delete-icon::before {
  content: '';
  position: absolute;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--card);
  box-shadow: var(--shadow-soft);
  transition: background-color 0.18s var(--fish-ease);
}

.delete-icon.force-show { opacity: 1 !important; }

.delete-icon svg {
  position: relative;
  z-index: 1;
  width: 16px;
  height: 16px;
  color: var(--ink);
}

.delete-icon:hover::before {
  background: var(--danger-bg);
}

.delete-icon:hover svg {
  color: var(--danger);
}

.card-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 5px;
  /* 左右 14px：文字区与卡片圆角边缘保持呼吸感，标题/卖家/价格不得贴边 */
  /* flex:1 占满被网格拉伸后的剩余高度，配合 price-row 的 margin-top:auto 让价格锚到卡片真实底边 */
  padding: 12px 14px 12px;
  /* 文案比图片晚 90ms 浮上来，形成「卡片+图 → 字」的两段节奏 */
  animation: cardContentIn 0.6s var(--ease-out-expo) backwards;
  animation-delay: calc(var(--card-i, 0) * var(--stagger-card) + 90ms);
}

@keyframes cardContentIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}

.card-title {
  margin: 0;
  min-height: 42px;
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 15px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: -0.18px;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}

/* 卖家 + 收藏：一行弱化灰字，只作辅助信息 */
.card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.seller-info {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.avatar {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  object-fit: cover;
  border-radius: 50%;
}

.seller-name {
  max-width: 84px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-4);
  font-size: 11px;
  font-weight: 500;
}

.meta-inline {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  color: var(--text-4);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.meta-inline svg {
  width: 13px;
  height: 13px;
  color: var(--text-4);
}

/* 价格：锚定卡片底部，红色加粗，跨卡片行对齐 */
.price-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-top: auto;
  padding-top: 6px;
}

.price-now {
  color: var(--primary-2);
  font-family: var(--font-mono);
  font-size: 17px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.price-original {
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 12px;
  text-decoration: line-through;
}

@media (max-width: 767px) {
  .card-content { gap: 5px; padding: 10px 12px 8px; }
  .card-title { min-height: 38px; font-size: 14px; }
  .price-now { font-size: 15px; }
  .seller-name { max-width: 64px; font-size: 11px; }
  .delete-icon { width: 44px; height: 44px; top: 3px; right: 3px; opacity: 1; }
  .delete-icon::before { width: 32px; height: 32px; }
  .delete-icon svg { width: 14px; height: 14px; }
  .sold-watermark { font-size: 11px; }
}

@media (hover: none), (pointer: coarse) {
  .xhs-card:hover {
    transform: none;
    box-shadow: var(--shadow-soft);
  }
  .xhs-card:hover .card-image :deep(img) { transform: none; }
}
</style>
