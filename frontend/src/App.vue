<template>
  <div class="app-container">
    <a href="#main-content" class="skip-link">跳到主要内容</a>
    <!-- 顶部导航（桌面与移动共用；管理后台使用独立全屏壳层） -->
    <TopHeader v-if="!isAuthPage && !isAdminPage" />

    <!-- 主内容区 -->
    <div id="main-content" :class="['main-wrapper', { 'full-width': isAuthPage || isAdminPage, 'mobile': isMobile && !isAdminPage }]">
      <router-view v-slot="{ Component, route }">
        <!-- 显式 duration 兜底：out-in 依赖 transitionend，若事件丢失（合成层冻结/元素被隐藏）
             会停在旧视图而 URL 已变；给定时长上限保证组件一定切换 -->
        <transition :name="transitionName" mode="out-in" :duration="{ enter: 280, leave: 220 }">
          <component :is="Component" :key="getRootRouteKey(route)" />
        </transition>
      </router-view>
    </div>

    <!-- 移动端底部主导航（详情页由购买栏替代；管理后台有自己的吸底操作轨） -->
    <Sidebar v-if="isMobile && !isAuthPage && !isDetailPage && !isAdminPage && !isPublishPage" :is-mobile="true" />
  </div>

  <!-- AI 悬浮助手（管理后台隐藏，功能关闭时同步隐藏） -->
  <AiAssistant v-if="!isAdminPage && featureStore.isEnabled('ai')" />

  <!-- 全局头像选择器：任何页面的「更换头像」入口都能唤起 -->
  <AvatarPicker />

  <!-- 顶部滚动进度线（整页阅读进度） -->
  <ScrollProgress v-if="!isAuthPage && !isAdminPage" />

  <!-- 回到顶部：滚动超过一屏后出现 -->
  <transition name="to-top">
    <button
      v-if="showToTop && !isAuthPage && !isAdminPage"
      type="button"
      class="back-to-top"
      aria-label="回到顶部"
      @click="scrollToTop"
    >
      <!-- 环 = 当前页滚动位置；箭头在圆心 -->
      <svg class="ring" viewBox="0 0 44 44" aria-hidden="true">
        <circle class="ring-track" cx="22" cy="22" r="20" />
        <circle ref="ringRef" class="ring-fill" cx="22" cy="22" r="20" transform="rotate(-90 22 22)" />
      </svg>
      <svg class="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <line x1="12" y1="19" x2="12" y2="6"></line>
        <polyline points="6 12 12 6 18 12"></polyline>
      </svg>
    </button>
  </transition>

</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import Sidebar from '@/components/Sidebar.vue'
import TopHeader from '@/components/TopHeader.vue'
import AiAssistant from '@/components/AiAssistant.vue'
import AvatarPicker from '@/components/AvatarPicker.vue'
import ScrollProgress from '@/components/ScrollProgress.vue'
import { startTokenMonitor, checkAndClearExpiredToken } from '@/utils/token'
import { useFeatureStore } from '@/stores/feature'

const featureStore = useFeatureStore()

const router = useRouter()
const route = useRoute()
const transitionName = ref('slide-left')
const isMobile = ref(false)

// 判断是否是认证页面(不显示侧边栏)
const isAuthPage = computed(() => route.path === '/auth' || route.path === '/reset-password')

// 商品详情页：移动端由固定购买栏替代 Dock
const isDetailPage = computed(() => route.name === 'ProductDetail' || /^\/product\/\d+/.test(route.path))
const isAdminPage = computed(() => route.path.startsWith('/admin'))
const isPublishPage = computed(() => /^\/publish(\/\d+)?$/.test(route.path))

// 后台深色属于 /admin 壳层（index.html 首帧已按它垫底）：一离开就摘掉，
// 否则登录跳转或回到前台会继承那块深色底
watch(
  () => route.path,
  (path) => {
    if (!path.startsWith('/admin')) delete document.documentElement.dataset.adminTheme
  }
)

// 嵌套布局路由（如 /admin/*）按顶层父路径复用壳层，避免切换子栏目时整页销毁重绘
const getRootRouteKey = (r) => (r.matched.length > 1 ? r.matched[0].path : r.path)

// 检测是否为手机布局
const checkMobile = () => {
  // 手机边界：小于 768px；768px 起按平板/桌面自适应
  isMobile.value = window.innerWidth < 768
}

let tokenMonitor = null

/* ---------- 回到顶部：超过一屏才出现，外圈同时显示整页滚动进度 ---------- */
const showToTop = ref(false)
const ringRef = ref(null)
const RING_LEN = 2 * Math.PI * 20 // r=20（与 SVG 同尺寸）
const onScrollTopBtn = () => {
  const y = window.scrollY
  showToTop.value = y > window.innerHeight * 0.9
  const scrollable = document.documentElement.scrollHeight - window.innerHeight
  const p = scrollable > 0 ? Math.min(1, Math.max(0, y / scrollable)) : 0
  if (ringRef.value) {
    ringRef.value.style.strokeDasharray = `${RING_LEN}`
    ringRef.value.style.strokeDashoffset = `${(RING_LEN * (1 - p)).toFixed(2)}`
  }
}
const scrollToTop = () => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
}

onMounted(() => {
  checkMobile()
  window.addEventListener('resize', checkMobile)
  featureStore.load()

  onScrollTopBtn()
  window.addEventListener('scroll', onScrollTopBtn, { passive: true })
  
  // 检查并清除过期的令牌
  checkAndClearExpiredToken()
  
  // 启动令牌监控
  tokenMonitor = startTokenMonitor(() => {
    // 令牌过期时的回调
    console.log('令牌已过期，正在跳转到登录页...')
    router.push({ path: '/auth', query: { redirect: route.fullPath } })
  }, 5) // 每5分钟检查一次
})

onUnmounted(() => {
  window.removeEventListener('resize', checkMobile)
  window.removeEventListener('scroll', onScrollTopBtn)
  
  // 清除令牌监控
  if (tokenMonitor) {
    clearInterval(tokenMonitor)
  }
})

// 监听路由变化，判断前进还是后退
let isBack = false
watch(() => route.path, () => {
  // 换页时把「回到顶部」收起，避免残留
  showToTop.value = false
})
router.beforeEach((to, from) => {
  // 判断是否为后退操作
  const toDepth = to.meta.depth || 0
  const fromDepth = from.meta.depth || 0
  
  // 所有页面切换使用平滑的淡入淡出
  if (toDepth < fromDepth || isBack) {
    transitionName.value = 'fade'
    isBack = false
  } else {
    transitionName.value = 'fade'
  }
})

// 监听浏览器后退按钮
window.addEventListener('popstate', () => {
  isBack = true
})
</script>

<style>
.skip-link {
  position: fixed;
  top: 10px;
  left: 12px;
  z-index: 9999;
  padding: 10px 16px;
  background: var(--ink);
  border-radius: 999px;
  color: var(--card);
  font-size: 12px;
  font-weight: 700;
  transform: translateY(-160%);
  transition: transform 0.18s var(--fish-ease);
}

.skip-link:focus-visible {
  transform: translateY(0);
  outline-color: var(--card);
}

/* 全局应用壳：顶部导航 + 居中内容列 */
html, body, #app {
  height: 100%;
  margin: 0;
  padding: 0;
}

/* 页面切换：轻盈上浮，不弹跳 */
.fade-enter-active {
  transition: opacity 0.24s var(--fish-ease), transform 0.24s var(--fish-ease);
}
.fade-leave-active {
  transition: opacity 0.16s var(--fish-ease), transform 0.16s var(--fish-ease);
}
.fade-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.fade-enter-to,
.fade-leave-from {
  opacity: 1;
  transform: translateY(0);
}
.fade-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.app-container {
  min-height: 100vh;
  background: var(--bg);
}

/* 回到顶部：纸卡圆钮，与全站纸墨语言一致 */
.back-to-top {
  position: fixed;
  right: 28px;
  bottom: calc(32px + env(safe-area-inset-bottom, 0px));
  z-index: 9997;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 999px;
  box-shadow: var(--shadow-md);
  color: var(--ink);
  cursor: pointer;
  transition: transform 0.24s var(--fish-ease), box-shadow 0.24s var(--fish-ease), background-color 0.2s var(--fish-ease);
}

.back-to-top svg {
  width: 18px;
  height: 18px;
}

.back-to-top .ring {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  fill: none;
  transform: rotate(0deg);
}

.back-to-top .ring-track {
  stroke: var(--line);
  stroke-width: 2;
}

.back-to-top .ring-fill {
  stroke: var(--primary);
  stroke-width: 2;
  stroke-linecap: round;
  transition: stroke-dashoffset 0.12s linear;
}

.back-to-top:hover {
  background: var(--cream-1);
  box-shadow: var(--shadow-lg);
  transform: translateY(-3px);
}

.back-to-top:active {
  transform: translateY(0);
  box-shadow: var(--shadow-sm);
}

.to-top-enter-active,
.to-top-leave-active {
  transition: opacity 0.22s var(--fish-ease), transform 0.22s var(--fish-ease);
}

.to-top-enter-from,
.to-top-leave-to {
  opacity: 0;
  transform: translateY(10px) scale(0.9);
}

@media (max-width: 767px) {
  .back-to-top {
    right: 14px;
    bottom: calc(var(--mobile-nav-space, 76px) + 12px);
    width: 40px;
    height: 40px;
  }
}

.main-wrapper {
  width: 100%;
  min-height: 100vh;
  padding-top: calc(80px + env(safe-area-inset-top, 0px));
  position: relative;
  overflow-x: clip;
  background: var(--bg);
}

.main-wrapper.full-width {
  padding-top: 0;
}

.main-wrapper.mobile {
  padding-top: calc(60px + env(safe-area-inset-top, 0px));
  padding-bottom: var(--mobile-nav-space);
}

@media (max-width: 767px) {
  .main-wrapper {
    padding-top: calc(60px + env(safe-area-inset-top, 0px));
    padding-bottom: var(--mobile-nav-space);
  }
  .main-wrapper.full-width {
    padding-top: 0;
    padding-bottom: 0;
  }
}
</style>
