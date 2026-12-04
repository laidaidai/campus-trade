<template>
  <div class="optimized-image-container" :style="{ aspectRatio: aspectRatio }">
    <!-- 占位层：直接用默认商品图，图片就绪前后视觉连续，不出现错误态 -->
    <div
      v-if="!imageLoaded && !imageError"
      class="image-placeholder"
      :style="{ backgroundImage: `url('${IMAGE_PLACEHOLDER}')` }"
    ></div>
    
    <!-- 实际图片：失效时直接切到默认商品图，不显示任何错误态 -->
    <img
      ref="imageEl"
      v-show="imageLoaded || imageError"
      :src="displaySrc"
      :alt="alt"
      :class="['optimized-image', { 'image-loaded': imageLoaded }]"
      :loading="lazy ? 'lazy' : 'eager'"
      @load="handleImageLoad"
      @error="handleImageError"
      @click="handleClick"
    />
    
    <!-- 移除加载进度条 -->
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { getImageUrl, IMAGE_PLACEHOLDER } from '@/config'
import imagePreloader from '@/utils/imagePreloader'
import performanceMonitor from '@/utils/performanceMonitor'

const props = defineProps({
  // 图片源
  src: {
    type: String,
    required: true
  },
  // 替代文本
  alt: {
    type: String,
    default: ''
  },
  // 是否懒加载
  lazy: {
    type: Boolean,
    default: false  // 默认不懒加载，避免浏览器干预
  },
  // 宽高比
  aspectRatio: {
    type: String,
    default: '1/1'
  },
  // 图片质量 (1-100)
  quality: {
    type: Number,
    default: 80  // 降低默认质量以提高加载速度
  },
  // 最大宽度
  maxWidth: {
    type: Number,
    default: 400  // 降低默认宽度以提高加载速度
  }
})

const emit = defineEmits(['load', 'error', 'click'])

const imageEl = ref(null)
const imageLoaded = ref(false)
const imageError = ref(false)
const loadingProgress = ref(0)
const retryCount = ref(0)
const maxRetries = 1

// 优化的图片源
const optimizedSrc = computed(() => {
  if (!props.src) return ''
  
  return getImageUrl(props.src, {
    quality: props.quality,
    width: props.maxWidth,
    webp: true
  })
})

// 最终失败后显示统一占位图；其余时间显示真实图片
const displaySrc = computed(() => (imageError.value ? IMAGE_PLACEHOLDER : optimizedSrc.value))

// 处理图片加载成功
const handleImageLoad = (event) => {
  // 兜底占位图加载成功时不能再切回原图，否则会反复触发失败重试
  if (imageError.value) return

  imageLoaded.value = true
  loadingProgress.value = 100

  // 记录性能数据
  const loadTime = performance.now() - (event.target._startTime || 0)
  performanceMonitor.recordImageLoad(optimizedSrc.value, loadTime, event.target.complete)

  // 添加淡入动画
  nextTick(() => {
    const img = event.target
    img.style.opacity = '0'
    img.style.transition = 'opacity 0.3s ease'
    requestAnimationFrame(() => {
      img.style.opacity = '1'
    })
  })

  emit('load', event)
}

// 处理图片加载错误：先有限次重试，仍失败则回退统一占位图
const handleImageError = (event) => {
  // 占位图自身加载失败时直接停止，避免死循环
  if (imageError.value) return

  performanceMonitor.recordImageError(optimizedSrc.value)

  if (retryCount.value < maxRetries) {
    retryCount.value++
    const img = event.target
    const attempt = retryCount.value
    setTimeout(() => {
      if (img && !imageError.value) {
        img.src = `${optimizedSrc.value}${optimizedSrc.value.includes('?') ? '&' : '?'}retry=${attempt}`
      }
    }, 1000 * attempt)
    return
  }

  imageError.value = true
  imageLoaded.value = true
  loadingProgress.value = 0
  // 回退占位图是正常兜底路径（失效图片来自历史脏数据），静默处理，不刷控制台
  emit('error', event)
}

// 处理点击事件
const handleClick = (event) => {
  emit('click', event)
}

// 快速加载，不显示进度
const simulateProgress = () => {
  loadingProgress.value = 100
}

// 预加载图片
const preloadImage = async () => {
  if (!props.src) return
  
  try {
    // 记录开始时间
    const startTime = performance.now()
    
    // 预加载图片
    await imagePreloader.preload(optimizedSrc.value, {
      timeout: 10000,
      crossOrigin: 'anonymous'
    })
    
    // 记录预加载时间
    const loadTime = performance.now() - startTime
    performanceMonitor.recordImageLoad(optimizedSrc.value, loadTime, true)
  } catch {
    // 真正的 <img> 自带失败兜底，这里不再重复刷 warn 污染控制台
    performanceMonitor.recordImageError(optimizedSrc.value)
  }
}

// 监听图片源变化
watch(() => props.src, () => {
  imageLoaded.value = false
  imageError.value = false
  loadingProgress.value = 0
  retryCount.value = 0
  
  if (props.src) {
    simulateProgress()
    // 如果不是懒加载，立即预加载
    if (!props.lazy) {
      preloadImage()
    }
  }
}, { immediate: true })

// 组件挂载时开始模拟进度
onMounted(() => {
  if (props.src && !props.lazy) {
    simulateProgress()
    preloadImage()
  }
})
</script>

<style scoped>
.optimized-image-container {
  position: relative;
  width: 100%;
  overflow: hidden;
  background: var(--cream-2);
  border-radius: var(--radius-md);
}

.optimized-image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  transition: opacity 0.3s var(--fish-ease);
}

.optimized-image.image-loaded { opacity: 1; }

/* 占位层：默认商品图铺满，与图片失效后的兜底图一致 */
.image-placeholder {
  position: absolute;
  inset: 0;
  background-color: var(--cream-2);
  background-position: center;
  background-size: cover;
  background-repeat: no-repeat;
}

/* 进度 */
.loading-progress {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 4px;
  background: var(--cream-1);
  border-top: 1px solid var(--line);
}

.progress-bar {
  height: 100%;
  background: var(--primary);
  transition: width 0.3s var(--fish-ease);
}
</style>
