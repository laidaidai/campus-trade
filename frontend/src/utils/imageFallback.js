import { IMAGE_PLACEHOLDER } from '../config'

/**
 * 全局图片兜底：在捕获阶段监听所有 <img> 的 error 事件。
 * img 的 error 不冒泡，但捕获阶段可在 document 上截获，因此一处即可覆盖
 * 后台管理全部原生 <img>（以及前台散落的头像等），无需逐个文件加 @error。
 *
 * 所有失效图片（商品图 / 证据图 / 头像）统一回退到 IMAGE_PLACEHOLDER「暂无图片」。
 * - 已自带兜底的组件（.optimized-image、标记 data-no-global-fallback）→ 跳过，避免干扰其重试逻辑
 */
export function installGlobalImageFallback() {
  const handleError = (event) => {
    const img = event.target
    if (!(img instanceof HTMLImageElement)) return
    // 已兜底过（防止占位图自身再触发 error 形成循环）
    if (img.dataset.globalFallback === '1') return
    // 前台 OptimizedImage 自带重试 + 占位逻辑，跳过以免干扰
    if (img.classList.contains('optimized-image')) return
    // 显式声明跳过全局兜底的元素
    if (img.hasAttribute('data-no-global-fallback')) return

    img.dataset.globalFallback = '1'
    img.src = IMAGE_PLACEHOLDER
  }

  // 捕获阶段：即使 error 不冒泡也能截获所有 img
  document.addEventListener('error', handleError, true)
}
