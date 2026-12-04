<template>
  <!--
    「今日上新」橱窗：静态三格，不做自动滚动。
    理由：自动滚动的速度难以同时满足浏览与点击，悬停暂停还会打断阅读；
    首屏只承担“今天有什么新货”的展示，完整列表交给下方「正在上架」。
    保留：点击进详情、图片悬停轻微推近、入场错峰。
  -->
  <div class="hero-rail" role="group" aria-label="今日上新">
    <!-- 空态：整站无商品时占位，避免留下 360px 空白框破坏首屏平衡 -->
    <div v-if="!items.length" class="rail-empty">
      <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="8" y="14" width="32" height="26" rx="4"/>
        <path d="M8 24h32M18 14V9h12v5"/>
        <circle cx="24" cy="32" r="3"/>
      </svg>
      <p>今天还没有新货</p>
      <span>发布第一件，就来这里</span>
    </div>
    <div v-else class="rail-track">
      <router-link
        v-for="(p, i) in items"
        :key="p.id"
        :to="`/product/${p.id}`"
        class="rail-card"
        :style="{ '--rail-i': i }"
        :aria-label="`查看商品：${p.title || '校园闲置'}`"
      >
        <img :src="resolveImg(p.image)" :alt="p.title || ''" draggable="false" />
        <span v-if="p.price != null" class="rail-price">¥{{ formatPrice(p.price) }}</span>
      </router-link>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { getImageUrl } from '@/config'
import { formatPrice } from '@/utils/price'

const props = defineProps({
  products: { type: Array, default: () => [] }
})

const items = computed(() => props.products.filter(p => p.id && p.image).slice(0, 3))

const resolveImg = (img) => getImageUrl(img)
</script>

<style scoped>
.hero-rail {
  position: relative;
  height: 360px;
  min-width: 0;
  overflow: hidden;
  border-radius: var(--radius-xl);
}

/* 空态占位：与rail同尺寸同圆角，用柔和底色 + 图标 + 一句引导 */
.rail-empty {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 6px;
  height: 100%;
  padding: 24px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-xl);
  background: linear-gradient(180deg, var(--card) 0%, var(--cream-1) 100%);
  color: var(--text-4);
  text-align: center;
}

.rail-empty svg { width: 40px; height: 40px; }

.rail-empty p {
  margin: 4px 0 0;
  color: var(--text-2);
  font-size: 14px;
  font-weight: 700;
}

.rail-empty span {
  color: var(--text-4);
  font-size: 12px;
}

.rail-track {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  height: 100%;
}

.rail-card {
  position: relative;
  height: 100%;
  display: block;
  min-width: 0;
  padding: 0;
  text-decoration: none;
  border: none;
  background: var(--cream-1);
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--shadow-soft);
  cursor: pointer;
  animation: railCardIn var(--motion-std) var(--ease-out-expo) backwards;
  animation-delay: calc(0.3s + var(--rail-i, 0) * 70ms);
  transition: box-shadow 0.35s var(--ease-out-expo);
}

.rail-card:hover {
  box-shadow: var(--shadow-md);
}

.rail-card:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

@keyframes railCardIn {
  from { opacity: 0; transform: translateY(14px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.rail-card img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  user-select: none;
  -webkit-user-drag: none;
  transition: transform 0.6s var(--ease-out-expo);
}

.rail-card:hover img {
  transform: scale(1.045);
}

.rail-price {
  position: absolute;
  left: 10px;
  bottom: 10px;
  padding: 4px 10px;
  background: var(--card);
  color: var(--primary-2);
  border-radius: var(--radius-full);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.2;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

@media (prefers-reduced-motion: reduce) {
  .rail-card { animation: none; }
  .rail-card img { transition: none; }
  .rail-card:hover img { transform: none; }
}
</style>
