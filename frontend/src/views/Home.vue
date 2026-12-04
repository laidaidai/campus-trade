<template>
  <div class="home-page">
    <header class="home-hero" ref="heroRef">
      <div class="hero-inner">
        <div class="hero-copy" ref="heroCopyRef">
          <!-- #1 Text Split Reveal：两行标题用 clip 遮罩逐行上滑（配方见 pattern-recipes #1） -->
          <h1 class="hero-title">
            <span class="ht-line"><span class="ht-inner">把闲置，</span></span>
            <span class="ht-line"><span class="ht-inner"><em>交给下一位同学</em></span></span>
          </h1>
          <p class="hero-desc">同校面交，当面验货，不收服务费。</p>
          <router-link to="/search" class="hero-search" aria-label="搜索校园闲置" ref="heroSearchRef">
            <svg class="hero-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7"></circle>
              <line x1="20" y1="20" x2="16.65" y2="16.65"></line>
            </svg>
            <span class="hero-search-text">搜索教材、数码、宿舍用品…</span>
            <span class="hero-search-btn">搜索</span>
          </router-link>
          <div class="hero-facts">
            <!-- 数量跟随当前分类实况，不再用 || 11 之类的兜底编造数字 -->
            <span class="stat-pill">
              <b class="stat-count" :data-target="products.length">{{ counterDisplay }}</b> 件<span class="stat-scope">{{ currentCategory === 'all' ? '在售' : '· ' + currentCategoryName }}</span>
            </span>
            <template v-if="aiChatEnabled">
              <i aria-hidden="true"></i>
              <button type="button" class="hero-ai-pill" @click="openAiAssistant">
                <span class="hero-ai-dot" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9L12 3Z"/>
                  </svg>
                </span>
                <span>小易 AI 助理</span>
                <span class="hero-ai-arrow" aria-hidden="true">↗</span>
              </button>
            </template>
          </div>
        </div>

        <div class="hero-showcase-wrap">
          <!-- 今日上新橱窗：静态三格，不做自动滚动，完整列表交给下方「正在上架」 -->
          <HeroRail :products="heroProducts" />
          <span v-if="heroProducts.length" class="showcase-tag">今日上新 / NEW ARRIVALS</span>
        </div>
      </div>
    </header>

    <!-- 分类条：active 高亮由弹性滑块承担（状态切换弹簧，手写 FLIP 测量，配方 #5 的导航变体） -->
    <div class="category-bar" :class="{ 'is-stuck': catStuck }" ref="categoryBarRef" role="navigation" aria-label="商品分类">
      <span class="cat-indicator" aria-hidden="true"></span>
      <button
        v-for="(category, index) in categories"
        :key="category.id"
        type="button"
        :ref="(el) => setPillRef(el, index)"
        :class="['category-pill', { active: currentCategory === category.id }]"
        :aria-pressed="currentCategory === category.id"
        @click="currentCategory = category.id"
      >
        <span class="cat-index">{{ String(index).padStart(2, '0') }}</span>
        <span>{{ category.name }}</span>
      </button>
    </div>

    <main class="feed-section" id="feed">
      <div class="feed-head" v-reveal>
        <div class="feed-heading">
          <h2 ref="feedHeadingRef">正在上架</h2>
          <span class="feed-count">/ {{ filteredProducts.length }} 件</span>
        </div>
      </div>

      <div v-if="loading && products.length === 0" class="products-grid skeleton-grid" aria-hidden="true">
        <div v-for="i in 8" :key="i" class="skeleton-card">
          <div class="skeleton-image"></div>
          <div class="skeleton-copy">
            <span class="skeleton-line wide"></span>
            <span class="skeleton-line short"></span>
          </div>
        </div>
      </div>

      <div v-else-if="loadError && products.length === 0" class="empty-state empty-catalog">
        <div class="empty-mark" aria-hidden="true">!</div>
        <div class="empty-copy">
          <p class="empty-title">没能加载商品</p>
          <p class="empty-desc">{{ loadError }}</p>
        </div>
        <button class="btn btn-ink" @click="fetchProducts(true)">重试</button>
      </div>

      <template v-else>
        <!-- 筛选切换过渡：旧卡淡出、新卡按 --card-i 错峰入场（反馈类，电商筛选场景） -->
        <TransitionGroup name="grid" tag="div" class="products-grid">
          <XHSProductCard
            v-for="(item, index) in filteredProducts"
            :key="item.id"
            :product="item"
            :style="{ '--card-i': Math.min(index, 9) }"
            :class="{ 'card-featured': index === 0 }"
          />
        </TransitionGroup>

        <div class="load-more" v-if="hasMore && filteredProducts.length > 0" v-reveal>
          <button class="load-more-btn" @click="loadMore">加载更多</button>
        </div>

        <transition name="fade-empty">
          <div v-if="filteredProducts.length === 0" class="empty-state empty-catalog" :key="'empty-' + currentCategory">
            <!-- 空态插画：礼盒 + 星标，用品牌暖色而非灰色，避免「报错感」 -->
            <div class="empty-art" aria-hidden="true">
              <svg viewBox="0 0 120 120" fill="none">
                <circle cx="60" cy="60" r="52" fill="var(--primary-3, #ffe4e9)" opacity="0.55"/>
                <path d="M34 46h52v34a6 6 0 0 1-6 6H40a6 6 0 0 1-6-6V46Z" fill="#fff" stroke="var(--primary-2, #e00b41)" stroke-width="3" stroke-linejoin="round"/>
                <path d="M34 46l8-14h36l8 14" fill="var(--primary-3, #ffe4e9)" stroke="var(--primary-2, #e00b41)" stroke-width="3" stroke-linejoin="round"/>
                <path d="M60 32v54" stroke="var(--primary-2, #e00b41)" stroke-width="3" stroke-linecap="round"/>
                <path d="M60 60c-8 0-13-4-13-9s5-9 13-9 13 4 13 9-5 9-13 9Z" fill="var(--primary-2, #e00b41)"/>
                <path d="M96 26l2.6 7.4L106 36l-7.4 2.6L96 46l-2.6-7.4L86 36l7.4-2.6L96 26Z" fill="var(--primary, #ff385c)"/>
                <path d="M22 68l1.8 5.2L29 75l-5.2 1.8L22 82l-1.8-5.2L15 75l5.2-1.8L22 68Z" fill="var(--primary, #ff385c)" opacity="0.7"/>
              </svg>
            </div>
            <div class="empty-copy">
              <p class="empty-title">{{ currentCategory !== 'all' ? '这个分类还没有在售的闲置' : '还没有在售的闲置' }}</p>
              <p class="empty-desc">{{ currentCategory !== 'all' ? '换个分类看看，或者你来发布第一件。' : '第一件商品发布后，会出现在这里。' }}</p>
            </div>
            <div class="empty-actions">
              <router-link to="/publish" class="btn btn-primary">{{ currentCategory !== 'all' ? '发布到该分类' : '发布第一件' }}</router-link>
              <button v-if="currentCategory !== 'all'" type="button" class="btn btn-outline" @click="currentCategory = 'all'">查看全部闲置</button>
              <router-link v-else to="/search" class="btn btn-outline">去搜点什么</router-link>
            </div>
            <!-- 三步引导：空态下用来说明「接下来会发生什么」，比单纯一句文案有用 -->
            <ol class="empty-steps" aria-label="发布流程">
              <li v-for="s in emptySteps" :key="s.no">
                <span class="step-no" aria-hidden="true">{{ s.no }}</span>
                <span class="step-text">
                  <b>{{ s.title }}</b>
                  <i>{{ s.desc }}</i>
                </span>
              </li>
            </ol>
          </div>
        </transition>
      </template>
    </main>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import XHSProductCard from '@/components/XHSProductCard.vue'
import HeroRail from '@/components/HeroRail.vue'
import { getCategories } from '@/api/category'
import { getProducts } from '@/api/product'
import { getAiStatus } from '@/api/ai'
import { getImageUrl } from '@/config'
import { resolveAvatar } from '@/utils/avatar'
import imagePreloader from '@/utils/imagePreloader'

defineOptions({
  name: 'Home'
})

// 数据库类别名到前端分类ID的映射
const categoryMap = {
  '电子产品': 'electronics',
  '图书教材': 'books',
  '服装鞋帽': 'clothes',
  '生活用品': 'daily',
  '运动器材': 'sports',
  '美妆护肤': 'beauty',
  '数码配件': 'digital',
  '文具用品': 'stationery',
  '食品饮料': 'food',
  '其他': 'other'
}

// 分类数据
const categories = ref([
  { id: 'all', name: '全部' }
])
const currentCategory = ref('all')
const hasMore = ref(true)
const loading = ref(false)
const products = ref([])
const showcaseProducts = ref([])
const heroProducts = computed(() => showcaseProducts.value.length ? showcaseProducts.value : products.value.slice(0, 3))
const offset = ref(0)
const limit = 20
const loadError = ref('')
const aiChatEnabled = ref(false)
// 首页每次进入生成一个随机种子：同一轮分页/切分类顺序稳定，刷新页面才换一批顺序
const shuffleSeed = Math.random().toString(36).slice(2, 10)

const openAiAssistant = () => {
  window.dispatchEvent(new CustomEvent('open-ai-assistant'))
}

// 空态三步引导（首页无商品 / 当前分类无商品时展示）
const currentCategoryName = computed(() => {
  const cat = categories.value.find(c => c.id === currentCategory.value)
  return cat ? cat.name : ''
})

const emptySteps = [
  { no: '01', title: '拍照发布', desc: '拍几张实物图，写清成色与价格' },
  { no: '02', title: '同学联系你', desc: '站内消息沟通，约定时间地点' },
  { no: '03', title: '当面交接地', desc: '同校面交验货，确认后再完成' }
]

// 获取类别列表
const fetchCategories = async () => {
  try {
    const response = await getCategories()
    if (response.success) {
      // 将数据库类别转换为前端格式(不再使用数据库的icon字段)
      const dbCategories = response.data.map(cat => ({
        id: categoryMap[cat.name] || 'other',
        name: cat.name,
        dbName: cat.name // 保存数据库中的原始名称
      }))
      categories.value = [
        { id: 'all', name: '全部' },
        ...dbCategories
      ]
    }
  } catch (error) {
    console.error('获取类别失败:', error)
    // 失败时使用默认分类
  }
}

// 请求序号：丢弃过期响应，避免快速切换分类时旧结果覆盖新结果
let requestSeq = 0

// 今日上新：单独取最新 3 件，不跟随下方随机流
const fetchShowcaseProducts = async () => {
  try {
    const response = await getProducts({ limit: 3, status: 'available' })
    if (response.success) {
      showcaseProducts.value = response.data
        .filter(product => product.images && product.images.length > 0)
        .map(product => ({
          id: product.id,
          title: product.title,
          price: product.price,
          image: getImageUrl(product.images[0])
        }))
    }
  } catch (error) {
    console.warn('获取今日上新失败:', error)
  }
}

// 获取商品列表
const fetchProducts = async (reset = false) => {
  // 只有"加载更多"需要防重复；切换分类必须发起新请求，不能被在途请求挡掉
  if (!reset && loading.value) return

  const seq = ++requestSeq
  loading.value = true
  loadError.value = ''
  if (reset) {
    offset.value = 0
    // 不清空旧商品：切换分类时保持列表原样，新数据到达后原子替换，避免空窗与虚影
  }

  const params = {
    limit,
    offset: offset.value,
    status: 'available',
    shuffle: 1,
    seed: shuffleSeed
  }

  // 如果不是"全部"分类,需要传递数据库中的类别名称
  if (currentCategory.value !== 'all') {
    const currentCat = categories.value.find(c => c.id === currentCategory.value)
    if (currentCat && currentCat.dbName) {
      params.category = currentCat.dbName
    }
  }

  try {
    const response = await getProducts(params)
    // 已有更新的请求发出，本次结果已过期，直接丢弃
    if (seq !== requestSeq) return

    if (response.success) {
      // 转换数据格式以适配前端 ProductCard 组件
      const formattedProducts = response.data.map(product => ({
        id: product.id,
        title: product.title,
        price: product.price,
        originalPrice: null, // 数据库没有原价字段
        image: product.images && product.images.length > 0
          ? getImageUrl(product.images[0])
          : 'https://picsum.photos/400/400?random=' + product.id,
        location: '校园', // 可以后续添加位置字段
        views: product.view_count ?? 0, // 浏览量（后端详情访问时自增）
        favoriteCount: product.favorite_count ?? product.favoriteCount ?? 0, // 收藏人数
        sellerAvatar: resolveAvatar(product.seller_avatar, product.seller_name || '用户'),
        sellerName: product.seller_name || '匿名用户',
        publishTime: formatTime(product.created_at),
        created_at: product.created_at,
        status: product.status,
        category: categoryMap[product.category] || 'other'
      }))

      // 先预加载图片再替换列表：切换分类时卡片直接显示已缓存图片，避免灰色占位块闪现
      const imageUrls = formattedProducts
        .filter(p => p.image && !p.image.includes('picsum.photos'))
        .map(p => p.image)

      if (imageUrls.length > 0) {
        try {
          await imagePreloader.preloadBatch(imageUrls, { timeout: 2000 })
        } catch {
          // 预加载失败是预期情况：卡片 <img> 自带占位图兜底，无需刷控制台
        }
        // 等待期间可能有更新的请求发出，丢弃本次过期结果
        if (seq !== requestSeq) return
      }

      if (reset) {
        products.value = formattedProducts
      } else {
        products.value = [...products.value, ...formattedProducts]
      }

      hasMore.value = response.pagination?.hasMore || false
      offset.value += limit
    } else {
      loadError.value = response.message || '商品列表暂时不可用。'
    }
  } catch (error) {
    if (seq !== requestSeq) return
    console.error('获取商品列表失败:', error)
    loadError.value = '网络有点慢，请稍后重试。'
  } finally {
    // 仅最新请求可以结束加载态，避免过期请求提前收起骨架屏
    if (seq === requestSeq) {
      loading.value = false
    }
  }
}

// 格式化时间
const formatTime = (dateString) => {
  const date = new Date(dateString)
  const now = new Date()
  const diff = now - date
  const minutes = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)
  
  if (minutes < 60) {
    return `${minutes}分钟前`
  } else if (hours < 24) {
    return `${hours}小时前`
  } else if (days < 30) {
    return `${days}天前`
  } else {
    return date.toLocaleDateString()
  }
}

// 临时模拟数据（作为后备数据）
const mockProducts = ref([
  {
    id: 1,
    title: 'iPhone 13 Pro Max 256G 深空灰 99新',
    price: 6999,
    originalPrice: 9999,
    image: 'https://picsum.photos/400/400?random=1',
    location: '北京·海淀',
    views: 128,
    sellerAvatar: resolveAvatar('', '张同学'),
    sellerName: '张同学',
    publishTime: '2小时前',
    status: '热卖',
    category: 'electronics'
  },
  {
    id: 2,
    title: '高等数学教材 第七版 同济大学',
    price: 25,
    originalPrice: 58,
    image: 'https://picsum.photos/400/400?random=2',
    location: '北京·朝阳',
    views: 86,
    sellerAvatar: resolveAvatar('', '李同学'),
    sellerName: '李同学',
    publishTime: '5小时前',
    category: 'books'
  },
  {
    id: 3,
    title: '全新羽毛球拍 YONEX 双拍套装',
    price: 299,
    originalPrice: 598,
    image: 'https://picsum.photos/400/400?random=3',
    location: '上海·徐汇',
    views: 234,
    sellerAvatar: resolveAvatar('', '王同学'),
    sellerName: '王同学',
    publishTime: '1天前',
    category: 'sports'
  },
  {
    id: 4,
    title: 'MacBook Pro 2021 M1 芯片 16GB 512GB',
    price: 12999,
    originalPrice: 15999,
    image: 'https://picsum.photos/400/400?random=4',
    location: '深圳·南山',
    views: 567,
    sellerAvatar: resolveAvatar('', '刘同学'),
    sellerName: '刘同学',
    publishTime: '3小时前',
    status: '热卖',
    category: 'electronics'
  },
  {
    id: 5,
    title: 'Nike Air Force 1 白色板鞋 US9码',
    price: 499,
    originalPrice: 799,
    image: 'https://picsum.photos/400/400?random=5',
    location: '杭州·西湖',
    views: 345,
    sellerAvatar: resolveAvatar('', '陈同学'),
    sellerName: '陈同学',
    publishTime: '6小时前',
    category: 'clothes'
  },
  {
    id: 6,
    title: '索尼降噪耳机 WH-1000XM4 黑色',
    price: 1699,
    originalPrice: 2499,
    image: 'https://picsum.photos/400/400?random=6',
    location: '成都·武侯',
    views: 432,
    sellerAvatar: resolveAvatar('', '赵同学'),
    sellerName: '赵同学',
    publishTime: '1天前',
    category: 'electronics'
  },
  {
    id: 7,
    title: '英语四级词汇书 新东方乱序版',
    price: 18,
    originalPrice: 38,
    image: 'https://picsum.photos/400/400?random=7',
    location: '武汉·洪山',
    views: 156,
    sellerAvatar: resolveAvatar('', '周同学'),
    sellerName: '周同学',
    publishTime: '2天前',
    category: 'books'
  },
  {
    id: 8,
    title: '瑜伽垫加厚10mm 防滑健身垫',
    price: 59,
    originalPrice: 129,
    image: 'https://picsum.photos/400/400?random=8',
    location: '西安·雁塔',
    views: 89,
    sellerAvatar: resolveAvatar('', '吴同学'),
    sellerName: '吴同学',
    publishTime: '12小时前',
    category: 'sports'
  },
  {
    id: 9,
    title: '小米充电宝 20000mAh 50W快充',
    price: 129,
    originalPrice: 199,
    image: 'https://picsum.photos/400/400?random=9',
    location: '南京·鼓楼',
    views: 278,
    sellerAvatar: resolveAvatar('', '郑同学'),
    sellerName: '郑同学',
    publishTime: '8小时前',
    category: 'electronics'
  },
  {
    id: 10,
    title: 'Uniqlo 基础款T恤 纯棉多色可选',
    price: 39,
    originalPrice: 79,
    image: 'https://picsum.photos/400/400?random=10',
    location: '重庆·渝中',
    views: 123,
    sellerAvatar: resolveAvatar('', '冯同学'),
    sellerName: '冯同学',
    publishTime: '1天前',
    category: 'clothes'
  },
])

// 过滤商品
const filteredProducts = computed(() => {
  return products.value
})

// #10 Counter Reveal：在售数量从 0 计到目标值
// 旧实现有脏数据：counterPlayed 只放行一次，切到空分类后数字停留在旧值，
// 出现「11 件在售」与列表「/ 0 件」自相矛盾。改为每次数量变化都重新结算，
// 0 直接显示 0，不再用 || 11 之类的兜底编造数字。
const counterDisplay = ref('0')
let counterRaf = 0
const runCounter = () => {
  cancelAnimationFrame(counterRaf)
  const target = Number(products.value.length) || 0
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced || target === 0) {
    counterDisplay.value = String(target)
    return
  }
  const start = performance.now()
  const DURATION = 1400
  const tick = (now) => {
    const t = Math.min(1, (now - start) / DURATION)
    const eased = 1 - Math.pow(1 - t, 3) // power2.out
    counterDisplay.value = String(Math.round(target * eased))
    if (t < 1) counterRaf = requestAnimationFrame(tick)
  }
  counterRaf = requestAnimationFrame(tick)
}
watch(() => products.value.length, runCounter, { immediate: true })
onBeforeUnmount(() => cancelAnimationFrame(counterRaf))

// 分类弹性滑块：测 active pill 的真实宽度与偏移，墨块用回弹曲线滑过去（反馈类：筛选状态）
const categoryBarRef = ref(null)
const categoryPills = []
const setPillRef = (el, index) => {
  if (el) categoryPills[index] = el
}
const moveCategoryIndicator = () => {
  const bar = categoryBarRef.value
  const indicator = bar?.querySelector('.cat-indicator')
  const activeIndex = categories.value.findIndex((c) => c.id === currentCategory.value)
  const pill = categoryPills[activeIndex]
  if (!bar || !indicator || !pill) return
  indicator.style.width = `${pill.offsetWidth}px`
  indicator.style.transform = `translateX(${pill.offsetLeft}px)`
  requestAnimationFrame(() => indicator.classList.add('ready'))
}
watch([currentCategory, categories], () => nextTick(moveCategoryIndicator))
onMounted(() => {
  nextTick(moveCategoryIndicator)
  window.addEventListener('resize', moveCategoryIndicator)
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    window.addEventListener('scroll', onScrollMotion, { passive: true })
  }
})

// 滚动驱动：#4 速度倾斜（feed 标题随滚动速度轻微倾斜后回正）
//          + hero 文案随滚动淡出上移 + 分类条吸顶后的「已吸附」阴影
const feedHeadingRef = ref(null)
const heroCopyRef = ref(null)
const heroRef = ref(null)
const catStuck = ref(false)
let scrollRaf = 0
let prevScrollY = 0
let currentSkew = 0
let lastScrollAt = 0
const scrollMotionTick = () => {
  const y = window.scrollY
  const velocity = y - prevScrollY
  prevScrollY = y
  // #4：速度 → 最大 1.3° 倾斜，指数回正
  const targetSkew = Math.max(-1.3, Math.min(1.3, velocity * 0.06))
  currentSkew += (targetSkew - currentSkew) * 0.18
  // 文案随之下沉收走：淡出 + 分层视差（--sp 驱动标题/描述/数据行以不同速率位移，形成纵深）
  const hero = heroRef.value
  const copy = heroCopyRef.value
  {
    const p = Math.min(y / 560, 1)
    if (hero) hero.style.setProperty('--sp', p.toFixed(3))
    if (copy) copy.style.opacity = (1 - p * 0.62).toFixed(3)
  }
  // 分类条吸附态：贴住顶栏底边后加深阴影，明确「已钉住」
  const bar = categoryBarRef.value
  if (bar) {
    const headerH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-height')) || 80
    const stuck = bar.getBoundingClientRect().top <= headerH + 2
    if (stuck !== catStuck.value) catStuck.value = stuck
  }
  const heading = feedHeadingRef.value
  const settled = Math.abs(currentSkew) < 0.02
  if (heading) heading.style.transform = settled ? '' : `skewY(${currentSkew.toFixed(2)}deg)`
  // 滚动停止且倾斜回正后才收工，避免慢速滚动时提前停帧
  const idle = performance.now() - lastScrollAt > 220
  scrollRaf = settled && idle ? 0 : requestAnimationFrame(scrollMotionTick)
}
const onScrollMotion = () => {
  lastScrollAt = performance.now()
  if (!scrollRaf) scrollRaf = requestAnimationFrame(scrollMotionTick)
}

// #2 Magnetic Hover：主 CTA 搜索条向光标轻微吸附，离开弹回（配方见 pattern-recipes #2）
const heroSearchRef = ref(null)
let magnetCleanup = null
const setupMagnet = () => {
  const el = heroSearchRef.value?.$el || heroSearchRef.value
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!el || !fine || reduced) return
  const STRENGTH = 0.14 // 大尺寸 CTA 用低吸附系数
  const onMove = (e) => {
    const r = el.getBoundingClientRect()
    const dx = (e.clientX - (r.left + r.width / 2)) * STRENGTH
    const dy = (e.clientY - (r.top + r.height / 2)) * STRENGTH
    el.style.transition = 'transform 0.1s linear'
    el.style.transform = `translate(${dx}px, ${dy}px)`
  }
  const onLeave = () => {
    el.style.transition = 'transform 0.5s var(--ease-out-expo)'
    el.style.transform = 'translate(0, 0)'
  }
  el.addEventListener('mousemove', onMove)
  el.addEventListener('mouseleave', onLeave)
  magnetCleanup = () => {
    el.removeEventListener('mousemove', onMove)
    el.removeEventListener('mouseleave', onLeave)
  }
}
onBeforeUnmount(() => {
  magnetCleanup?.()
  window.removeEventListener('resize', moveCategoryIndicator)
  window.removeEventListener('scroll', onScrollMotion)
  if (scrollRaf) cancelAnimationFrame(scrollRaf)
})

// 监听分类切换
watch(currentCategory, () => {
  fetchProducts(true)
})

// 加载更多
function loadMore() {
  fetchProducts(false)
}

// 页面加载时获取数据
onMounted(async () => {
  fetchCategories()
  fetchShowcaseProducts()
  fetchProducts(true)
  setupMagnet()
  // 商品已缓存时计数器不会经 watch 触发，兜底播一次
  if (products.value.length > 0) runCounter()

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
.home-page {
  width: 100%;
  max-width: none;
  margin: 0;
  padding: 0 var(--shell-pad) 88px;
}

/* ---------- Hero 入场编排：自上而下交错浮现（只播一次，不阻塞交互） ----------
   标题走 #1 逐行揭幕（ht-line/ht-inner），不参与统一 heroRise */
.hero-copy > * {
  animation: heroRise var(--motion-slow) var(--ease-out-expo) backwards;
}

.hero-title {
  animation: none;
}

.hero-desc { animation-delay: 0.12s; }
.hero-search { animation-delay: 0.2s; }
.hero-facts { animation-delay: 0.28s; }

/* ---------- 滚动分层视差：--sp（0→1，由 scroll tick 写入 hero 上）驱动
   三层以不同速率上移，越靠下位移越大 → 文案像纸片被风一层层掀走；
   标题同时轻微缩小，制造「后退」的深度感。降低动态时不写 --sp，全部为 0 */
.hero-title {
  transform: translate3d(0, calc(var(--sp, 0) * -14px), 0) scale(calc(1 - var(--sp, 0) * 0.022));
  transform-origin: left top;
}

.hero-desc {
  transform: translate3d(0, calc(var(--sp, 0) * -22px), 0);
}

.hero-facts {
  transform: translate3d(0, calc(var(--sp, 0) * -30px), 0);
}

@keyframes heroRise {
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: translateY(0); }
}

/* #1 Text Split Reveal：行遮罩上滑，第二行错 80ms（配方见 pattern-recipes #1） */
.ht-line {
  display: block;
  overflow: hidden;
}

.ht-inner {
  display: block;
  transform: translateY(108%);
  animation: htLineUp 0.7s var(--ease-in-out) forwards;
}

.ht-line:nth-child(2) .ht-inner {
  animation-delay: 0.08s;
}

@keyframes htLineUp {
  to { transform: translateY(0); }
}

/* ---------- Hero：左文案 + 右易手货架 ---------- */
.home-hero {
  padding: 36px 0 40px;
}

.hero-inner {
  display: grid;
  grid-template-columns: minmax(0, 1.02fr) minmax(0, 0.98fr);
  gap: 56px;
  align-items: center;
}

.hero-copy {
  min-width: 0;
}

.hero-title {
  margin: 0 0 14px;
  color: var(--ink);
  font-family: var(--font-display);
  font-size: clamp(38px, 4vw, 56px);
  font-weight: 700;
  line-height: 1.12;
  letter-spacing: -0.03em;
}

.hero-title em {
  color: var(--primary-2);
  font-style: normal;
}

.hero-desc {
  margin: 0 0 24px;
  color: var(--text-2);
  font-size: 16px;
  line-height: 1.6;
}

.hero-search {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  max-width: 540px;
  min-height: 60px;
  padding: 6px 6px 6px 20px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-sm);
  text-align: left;
  transition: box-shadow 0.2s var(--fish-ease), border-color 0.2s var(--fish-ease);
}

.hero-search:hover {
  border-color: var(--edge-deep);
  box-shadow: var(--shadow-md);
}

.hero-search-icon {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  color: var(--ink);
}

.hero-search-text {
  flex: 1;
  min-width: 0;
  color: var(--text-4);
  font-size: 15px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hero-search-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-width: 92px;
  min-height: 46px;
  padding: 0 22px;
  background: var(--primary-2);
  color: var(--on-primary);
  border-radius: var(--radius-full);
  font-size: 15px;
  font-weight: 600;
  box-shadow: var(--shadow-primary);
  transition: box-shadow 0.2s var(--fish-ease), background-color 0.2s var(--fish-ease);
}

.hero-search:hover .hero-search-btn {
  background: color-mix(in srgb, var(--primary-2) 86%, black);
  box-shadow: var(--shadow-primary-hover);
}

.hero-facts {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 20px;
  color: var(--text-2);
  font-size: 13px;
}

.hero-facts b {
  color: var(--primary-2);
  font-family: var(--font-mono);
  font-size: 16px;
  font-weight: 600;
}

.hero-facts i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--text-4);
}

.hero-ai-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 34px;
  padding: 4px 12px 4px 6px;
  background: var(--card);
  border: 1px solid color-mix(in srgb, var(--primary-2) 26%, var(--line));
  border-radius: var(--radius-full);
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 2px 10px -4px rgba(255, 56, 92, 0.16);
  transition:
    transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
    border-color 0.2s var(--fish-ease),
    background-color 0.2s var(--fish-ease),
    box-shadow 0.24s var(--fish-ease);
}

.hero-ai-pill:hover {
  transform: translateY(-1.5px);
  border-color: var(--primary-2);
  background: color-mix(in srgb, var(--primary-3) 55%, var(--card));
  box-shadow: 0 8px 18px -10px rgba(255, 56, 92, 0.36);
}

.hero-ai-pill:active {
  transform: translateY(0) scale(0.98);
}

.hero-ai-dot {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, var(--primary-2) 0%, #e11d48 100%);
  color: var(--on-primary);
  flex-shrink: 0;
}

.hero-ai-dot svg {
  width: 12px;
  height: 12px;
}

.hero-ai-arrow {
  color: var(--primary-2);
  font-size: 12px;
  transition: transform 0.22s var(--fish-ease);
}

.hero-ai-pill:hover .hero-ai-arrow {
  transform: translate(2px, -2px);
}

/* ---------- Hero 货架：易手 rail（拖拽惯性）外层容器 + 角标 ---------- */
.hero-showcase-wrap {
  position: relative;
  min-width: 0;
}

.showcase-tag {
  position: absolute;
  top: 14px;
  right: 14px;
  z-index: 2;
  pointer-events: none;
  padding: 9px 16px;
  background: var(--primary-2);
  color: var(--on-primary);
  border-radius: var(--radius-full);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  box-shadow: var(--shadow-primary);
  pointer-events: none;
}

/* ---------- 分类：圆角芯片横滑 ---------- */
.category-bar {
  position: sticky;
  top: calc(var(--header-height, 80px) + env(safe-area-inset-top, 0px));
  z-index: 30;
  display: flex;
  gap: 10px;
  overflow-x: auto;
  padding: 12px 0;
  margin-bottom: 6px;
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  scrollbar-width: none;
  transition: top 0.22s var(--fish-ease), box-shadow 0.22s var(--fish-ease), border-color 0.22s var(--fish-ease);
}

@media (prefers-reduced-motion: reduce) {
  .category-bar {
    transition: none;
  }
}

/* 吸附态：钉住后加一层下沉阴影，把分类条和滚动内容分开 */
.category-bar.is-stuck {
  box-shadow: 0 10px 22px -18px rgba(0, 0, 0, 0.55);
  border-bottom: 1px solid var(--line);
}

.category-bar::-webkit-scrollbar {
  display: none;
}

.category-pill {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex: 0 0 auto;
  min-height: 44px;
  padding: 0 18px;
  border: 1px solid var(--line);
  border-radius: var(--radius-full);
  background: var(--card);
  color: var(--text-2);
  font-family: var(--font-body);
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.18s var(--fish-ease), color 0.18s var(--fish-ease),
    border-color 0.18s var(--fish-ease), box-shadow 0.18s var(--fish-ease),
    transform var(--motion-fast) var(--ease-out-back);
}

.category-pill:active {
  transform: scale(0.94);
}

.cat-index {
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 11px;
}

.category-pill:hover {
  border-color: var(--edge-deep);
  color: var(--ink);
  box-shadow: var(--shadow-soft);
}

/* active 墨块：由 .cat-indicator 承担背景，pill 自身透明，滑块回弹滑向目标（ease-out-back） */
.cat-indicator {
  position: absolute;
  top: 50%;
  left: 0;
  z-index: 0;
  width: 0;
  height: 44px;
  margin-top: -22px;
  background: var(--ink);
  border-radius: var(--radius-full);
  pointer-events: none;
}

.cat-indicator.ready {
  transition: transform 0.45s var(--ease-out-back);
}

.category-pill.active {
  background: transparent;
  border-color: transparent;
  color: var(--card);
}

.category-pill.active .cat-index {
  color: color-mix(in srgb, var(--primary-3) 90%, white);
}

/* ---------- 商品流 ---------- */
.feed-section {
  padding-top: 22px;
}

.feed-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 24px;
}

.feed-heading {
  display: flex;
  align-items: baseline;
  gap: 12px;
}

.feed-heading h2 {
  margin: 0;
  color: var(--ink);
  font-family: var(--font-display);
  font-size: 30px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.feed-count {
  color: var(--primary-2);
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
}

/* bento 网格：首卡跨两列 */
.products-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 32px 18px;
}

.products-grid > .card-featured {
  grid-column: span 2;
}

/* 筛选切换：离场走 ease-in（快进快出），其余元素让位（FLIP move） */
.grid-leave-active {
  transition: opacity 0.18s var(--ease-in), transform 0.18s var(--ease-in);
}

.grid-leave-to {
  opacity: 0;
  transform: scale(0.97);
}

.grid-move {
  transition: transform 0.32s var(--ease-out-expo);
}

.products-grid > .card-featured :deep(.card-image) {
  /* 2/1 宽幅：让首卡总高与方图小卡基本持平，行内不留大片下方空白 */
  aspect-ratio: 2 / 1;
}

.products-grid > .card-featured :deep(.card-title) {
  min-height: 0;
  font-size: 18px;
  font-weight: 600;
}

.products-grid > .card-featured :deep(.price-now) {
  font-size: 20px;
}

/* ---------- 骨架 ---------- */
.skeleton-card {
  min-width: 0;
}

.skeleton-image {
  aspect-ratio: 1 / 1;
  border-radius: var(--radius-lg);
  background: var(--cream-2);
  animation: skeletonPulse 1.4s ease-in-out infinite;
}

.skeleton-copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 12px;
}

.skeleton-line {
  height: 12px;
  border-radius: 6px;
  background: var(--cream-2);
  animation: skeletonPulse 1.4s ease-in-out infinite;
}

.skeleton-line.wide { width: 82%; }
.skeleton-line.short { width: 42%; animation-delay: 0.15s; }

@keyframes skeletonPulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}

/* ---------- 加载更多 ---------- */
.load-more {
  display: flex;
  justify-content: center;
  margin-top: 48px;
}

.load-more-btn {
  min-width: 180px;
  min-height: 48px;
  padding: 0 28px;
  border: 1px solid var(--ink);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.18s var(--fish-ease), color 0.18s var(--fish-ease);
}

.load-more-btn:hover {
  background: var(--ink);
  color: var(--card);
}

/* ---------- 空状态 ---------- */
.empty-catalog {
  min-height: 360px;
  padding: 48px 32px 40px;
  border: 1px dashed var(--line-strong, #c1c1c1);
  background: linear-gradient(180deg, var(--card, #fff) 0%, var(--cream-1, #f7f7f7) 100%);
  box-shadow: none;
  border-radius: var(--radius-xl);
}

.empty-art {
  width: 104px;
  height: 104px;
  margin-bottom: 4px;
  animation: emptyFloat 3.6s var(--fish-ease) ease-in-out infinite;
}

.empty-art svg { width: 100%; height: 100%; }

@keyframes emptyFloat {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-6px); }
}

.empty-copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
  text-align: center;
  max-width: 420px;
}

.empty-title {
  margin: 0;
  color: var(--ink);
  font-size: 21px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.empty-desc {
  margin: 0;
  color: var(--text-3);
  font-size: 14px;
  line-height: 1.7;
}

/* 行动按钮：主 + 次并排，间距统一 */
.empty-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  margin-top: 4px;
}

.empty-actions .btn { min-height: 42px; }

/* 三步引导：空态下说明「接下来会发生什么」 */
.empty-steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  width: 100%;
  max-width: 640px;
  margin: 12px 0 0;
  padding: 18px 0 0;
  border-top: 1px solid var(--line);
  list-style: none;
}

.empty-steps li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  text-align: left;
}

.step-no {
  flex: none;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: var(--radius-full);
  background: var(--primary-3, #ffe4e9);
  color: var(--primary-2, #e00b41);
  font-size: 11px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.step-text { display: grid; gap: 3px; min-width: 0; }

.step-text b {
  color: var(--ink);
  font-size: 13px;
  font-weight: 700;
}

.step-text i {
  color: var(--text-3);
  font-size: 12px;
  font-style: normal;
  line-height: 1.6;
}

.empty-action {
  margin-top: 4px;
  border-radius: var(--radius-full);
}

.error-icon {
  color: var(--danger);
}

.fade-empty-enter-active,
.fade-empty-leave-active {
  transition: opacity 0.2s var(--fish-ease);
}

.fade-empty-enter-from,
.fade-empty-leave-to {
  opacity: 0;
}

/* ---------- 响应式 ---------- */
@media (max-width: 1180px) {
  .home-page { padding: 0 32px 72px; }
  .hero-inner { gap: 36px; }
  .hero-showcase-wrap :deep(.hero-rail) { height: 310px; }
  .products-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}

@media (max-width: 900px) {
  .hero-inner {
    grid-template-columns: 1fr;
    gap: 28px;
  }
  .hero-showcase-wrap :deep(.hero-rail) { height: 280px; }
}

@media (max-width: 767px) {
  /* 移动端：信息密度优先，Hero 只留一句话 + 搜索 */
  .home-page { padding: 0 14px 28px; }
  .home-hero { padding: 14px 0 6px; }
  .hero-title { font-size: 26px; margin-bottom: 6px; }
  .hero-desc { margin-bottom: 12px; font-size: 13px; }
  .hero-search { min-height: 48px; padding: 4px 4px 4px 14px; max-width: none; }
  .hero-search-icon { width: 18px; height: 18px; }
  .hero-search-text { font-size: 13px; }
  .hero-search-btn { min-width: 68px; min-height: 44px; font-size: 13px; }
  .hero-facts { margin-top: 10px; gap: 8px; font-size: 11px; }
  .hero-facts b { font-size: 13px; }
  .hero-showcase-wrap { display: none; }

  .category-bar {
    top: calc(60px + env(safe-area-inset-top, 0px));
    gap: 6px;
    padding: 8px 14px 8px 0;
    margin-bottom: 2px;
  }
  .category-pill { min-height: 44px; padding: 0 14px; font-size: 12px; gap: 5px; }
  .cat-index { font-size: 11px; }

  .feed-section { padding-top: 12px; }
  .feed-head { margin-bottom: 10px; }
  .feed-heading h2 { font-size: 18px; }
  .feed-count { font-size: 11px; }

  /* 紧凑双列网格：首卡不再跨列占满一行 */
  .products-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 10px; }
  .products-grid > .card-featured { grid-column: auto; }
  .products-grid > .card-featured :deep(.card-image) { aspect-ratio: 1 / 1; }
  .products-grid > .card-featured :deep(.card-title) { min-height: 38px; font-size: 14px; }
  .products-grid > .card-featured :deep(.price-now) { font-size: 15px; }

  .load-more { margin-top: 24px; }
  .load-more-btn { min-width: 150px; min-height: 44px; }
  .empty-catalog { min-height: 260px; }
}
</style>
