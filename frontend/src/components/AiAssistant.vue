<template>
  <!-- 全屏态半透磨砂幕布 -->
  <transition name="backdrop-fade">
    <div
      v-if="isOpen && isFullscreen"
      class="ai-backdrop"
      aria-hidden="true"
      @click="exitFullscreen"
    />
  </transition>

  <!-- 悬浮 / 全屏聊天面板 -->
  <div
    v-if="isOpen"
    ref="panelRef"
    class="ai-panel"
    :class="{ 'is-fullscreen': isFullscreen }"
    :role="isFullscreen ? 'dialog' : 'region'"
    :aria-modal="isFullscreen ? 'true' : undefined"
    :aria-label="isFullscreen ? '小易 AI 全屏聊天' : '小易 AI 助理'"
    @click.stop
    @keydown="onPanelKeydown"
  >
    <!-- 头部 -->
    <div class="ai-panel-header">
      <div class="header-inner">
        <div class="header-left">
          <div class="avatar-sm" :class="{ thinking: sending }">
            <svg v-if="sending" class="avatar-orbit" viewBox="0 0 42 42" aria-hidden="true">
              <rect x="2" y="2" width="38" height="38" rx="11" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="36 108" stroke-linecap="round" />
            </svg>
            <span class="avatar-glyph" aria-hidden="true">易</span>
            <i v-if="aiEnabled" class="avatar-presence" />
          </div>
          <div class="header-meta">
            <div class="header-title">
              <span>小易</span>
              <span v-if="sending" class="status-pill">回复中</span>
              <span v-else-if="isFullscreen" class="mode-pill">沉浸全屏</span>
            </div>
            <div v-if="!aiEnabled" class="header-sub">暂未启用</div>
          </div>
        </div>
        <div class="panel-actions">
          <button
            type="button"
            class="icon-btn"
            title="清空对话"
            aria-label="清空对话"
            :disabled="messages.length === 0 || sending"
            @click="clearHistory"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
            </svg>
          </button>
          <button
            type="button"
            class="icon-btn fullscreen-btn"
            :class="{ active: isFullscreen }"
            :title="isFullscreen ? '退出全屏 (Esc)' : '全屏聊天'"
            :aria-label="isFullscreen ? '退出全屏聊天模式' : '进入全屏聊天模式'"
            :aria-pressed="isFullscreen"
            @click="toggleFullscreen"
          >
            <!-- 全屏态：内收还原图标 -->
            <svg v-if="isFullscreen" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M8 3v3a2 2 0 0 1-2 2H3" />
              <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
              <path d="M3 16h3a2 2 0 0 1 2 2v3" />
              <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
            </svg>
            <!-- 悬浮态：外扩全屏图标 -->
            <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M15 3h6v6" />
              <path d="M9 21H3v-6" />
              <path d="M21 3l-7 7" />
              <path d="M3 21l7-7" />
            </svg>
          </button>
          <button type="button" class="icon-btn" title="关闭助手" aria-label="关闭助手" @click="closePanel">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
    </div>

    <!-- 消息区 -->
    <div ref="scrollRef" class="ai-panel-body" @scroll="handleScroll">
      <div class="chat-column">
        <!-- 未启用 -->
        <div v-if="!aiEnabled" class="empty-state">
          <p class="empty-title">助手暂未启用</p>
        </div>

        <!-- 未登录 -->
        <div v-else-if="!isLoggedIn" class="empty-state">
          <p class="empty-title">登录后开启小易</p>
          <button
            type="button"
            class="login-btn"
            @click="$router.push({ path: '/auth', query: { redirect: route.fullPath } })"
          >
            去登录
          </button>
        </div>

        <!-- 欢迎舞台（含 #15 Verlet Text Curtain 物理字符帘） -->
        <div v-else-if="messages.length === 0" class="welcome">
          <div ref="curtainStageRef" class="curtain-stage" aria-label="你好，我是小易">
            <canvas
              ref="curtainCanvasRef"
              class="curtain-canvas"
              @pointermove="onCurtainMove"
              @pointerleave="onCurtainLeave"
            />
            <span class="curtain-sr">你好，我是小易，帮你找校园闲置与查订单</span>
          </div>
          <div class="suggestion-list">
            <button
              v-for="(s, i) in suggestions"
              :key="s"
              type="button"
              class="suggestion-chip"
              :style="{ animationDelay: 90 + i * 55 + 'ms' }"
              @click="sendQuick(s)"
            >
              <span class="chip-arrow" aria-hidden="true">↗</span>
              <span>{{ s }}</span>
            </button>
          </div>
        </div>

        <!-- 对话列表 -->
        <template v-else>
          <div
            v-for="(msg, i) in messages"
            :key="i"
            class="msg-row"
            :class="[msg.role, { entering: i >= enterFrom }]"
          >
            <div v-if="msg.role === 'assistant'" class="msg-avatar" :class="{ active: msg.streaming }" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9L12 3Z" />
              </svg>
            </div>
            <div class="msg-bubble-wrap">
              <!-- 助手消息：实时安全 Markdown 渲染 + 流式行尾光脉光标 -->
              <div
                v-if="msg.role === 'assistant'"
                class="msg-bubble md-bubble"
                :class="{ 'is-streaming': msg.streaming }"
              >
                <div v-if="msg.pending && !msg.content" class="thinking-dots" aria-label="思考中">
                  <i /><i /><i />
                </div>
                <div
                  v-else
                  class="md-body"
                  :class="{ 'is-streaming': msg.streaming }"
                  v-html="renderMarkdown(msg.content)"
                ></div>
              </div>

              <!-- 用户消息：纯文本 -->
              <div v-else class="msg-bubble">{{ msg.content }}</div>

              <!-- 助手回复轻量操作条（完成后显示：一键复制） -->
              <div v-if="msg.role === 'assistant' && !msg.pending && !msg.streaming && msg.content" class="msg-tools">
                <button
                  type="button"
                  class="msg-tool-btn"
                  :class="{ copied: copiedIdx === i }"
                  :aria-label="copiedIdx === i ? '已复制' : '复制回复'"
                  @click="copyReply(msg.content, i)"
                >
                  <svg v-if="copiedIdx !== i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <span>{{ copiedIdx === i ? '已复制' : '复制' }}</span>
                </button>
              </div>

              <!-- 商品推荐卡片：#3 Clip-Path 揭幕 + 错峰弹簧 -->
              <div v-if="msg.cards && msg.cards.length" class="cards-grid">
                <div
                  v-for="(card, ci) in msg.cards"
                  :key="card.id"
                  class="product-card"
                  :style="{ animationDelay: ci * 75 + 'ms' }"
                  @click="goProduct(card)"
                >
                  <div class="card-img-wrap">
                    <img
                      v-if="card.image"
                      :src="getImageUrl(card.image)"
                      :alt="card.title"
                      loading="lazy"
                      @error="onImgError"
                    />
                    <div v-else class="card-img-fallback"></div>
                  </div>
                  <div class="card-body">
                    <div class="card-title">{{ card.title }}</div>
                    <div class="card-meta">
                      <span class="card-price">¥{{ formatPrice(card.price) }}</span>
                      <span class="card-cond">{{ card.condition }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 工具执行状态芯片 -->
          <div v-if="toolStatus" class="tool-status">
            <svg class="tool-orbit" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" />
            </svg>
            <span class="tool-text">{{ toolStatus }}</span>
          </div>
        </template>
      </div>
    </div>

    <!-- 输入区 -->
    <div class="ai-panel-footer">
      <div class="footer-dock">
        <textarea
          ref="inputRef"
          v-model="inputText"
          class="ai-input"
          rows="1"
          placeholder="找闲置、查订单、问交易规则…"
          :disabled="!aiEnabled || !isLoggedIn"
          @keydown.enter.exact="handleEnter"
          @input="autoResize"
        ></textarea>
        <button
          ref="sendBtnRef"
          type="button"
          class="send-btn"
          :class="{ sending }"
          :style="magneticStyle"
          :disabled="!sending && !canSend"
          :aria-label="sending ? '停止生成' : '发送'"
          :title="sending ? '停止生成' : '发送'"
          @click="sending ? stopGeneration() : sendMessage()"
          @pointermove="onBtnMagneticMove"
          @pointerleave="onBtnMagneticLeave"
        >
          <svg v-if="!sending" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" />
          </svg>
          <span v-else class="stop-square" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getAiStatus, chatStream } from '@/api/ai'
import { getImageUrl } from '@/config'
import { useUserStore } from '@/stores/user'
import { formatPrice } from '@/utils/price'
import { createSmoothStreamer } from '@/utils/smoothStream'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

const router = useRouter()
const route = useRoute()
const userStore = useUserStore()
watch(() => route.path, () => {
  isFullscreen.value = false
  isOpen.value = false
})

const isOpen = ref(false)
const isFullscreen = ref(false)
const aiEnabled = ref(false)
const inputText = ref('')
const sending = ref(false)
const toolStatus = ref('')
const messages = ref([]) // [{role, content, cards?, pending?, streaming?}]
const panelRef = ref(null)
const curtainStageRef = ref(null)
const scrollRef = ref(null)
const inputRef = ref(null)
const sendBtnRef = ref(null)
const enterFrom = ref(0)
const copiedIdx = ref(-1)
const stickToBottom = ref(true)
let activeController = null
let activeStreamer = null
let copyTimer = null
let resizeTimer = null
let prevBodyOverflow = ''
let bodyLocked = false
let openerEl = null

const isLoggedIn = computed(() => userStore.isLoggedIn)

const suggestions = [
  '有什么自行车卖？',
  '帮我找找 100 块以内的教材',
  '我最近买的订单到哪了？',
  '怎么发布闲置？',
]

const canSend = computed(() =>
  aiEnabled.value &&
  isLoggedIn.value &&
  !sending.value &&
  inputText.value.trim().length > 0
)

const toolStatusText = {
  search_products: '正在搜索在售商品…',
  get_product_detail: '正在读取商品详情…',
  get_my_orders: '正在查询你的订单…',
  get_categories: '正在加载商品分类…',
}

/* ---------- 安全 Markdown 流式渲染（marked + DOMPurify） ---------- */
const mdRenderer = new marked.Renderer()
mdRenderer.link = ({ href, title, tokens }) => {
  const text = mdRenderer.parser.parseInline(tokens)
  const safeHref = typeof href === 'string' && /^(https?:\/\/|\/)/i.test(href) ? href : '#'
  const titleAttr = title ? ` title="${String(title).replace(/"/g, '&quot;')}"` : ''
  return `<a href="${safeHref}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`
}
marked.use({ gfm: true, breaks: true, renderer: mdRenderer })

const renderMarkdown = (text) => {
  if (!text) return ''
  const html = marked.parse(text)
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p', 'br', 'strong', 'em', 'del', 'code', 'pre', 'blockquote',
      'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'a', 'hr', 'table',
      'thead', 'tbody', 'tr', 'th', 'td', 'span',
    ],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'class', 'title'],
    FORBID_ATTR: ['style', 'onerror', 'onclick', 'onload'],
  })
}

/* ---------- #2 Magnetic Hover：主发送键微磁吸 ---------- */
const magOffset = ref({ x: 0, y: 0 })
const magneticStyle = computed(() =>
  magOffset.value.x === 0 && magOffset.value.y === 0
    ? {}
    : { transform: `translate3d(${magOffset.value.x}px, ${magOffset.value.y}px, 0)` }
)

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const onBtnMagneticMove = (e) => {
  if (prefersReducedMotion() || e.pointerType !== 'mouse') return
  const el = sendBtnRef.value
  if (!el || el.disabled) return
  const rect = el.getBoundingClientRect()
  const dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)
  const dy = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)
  magOffset.value = { x: Number((dx * 3.5).toFixed(2)), y: Number((dy * 3.5).toFixed(2)) }
}

const onBtnMagneticLeave = () => {
  magOffset.value = { x: 0, y: 0 }
}

/* ---------- #15 Verlet Text Curtain（欢迎舞台物理字符帘） ---------- */
// 取机制不取皮：仅垂直 Verlet 约束 + 5 次 Gauss-Seidel 迭代 + 0.35 软锚点 + 各向异性指针排斥，
// 视觉皮层完全贴合本站纯白/暖灰底 + 近黑墨字 + Rausch Red 速度微光。
const curtainCanvasRef = ref(null)
let curtainRaf = 0
let curtainNodes = []
let curtainPtr = { x: -999, y: -999, active: false }
const CURTAIN_LINES = ['你好，我是小易', '校园闲置随手淘', '找好物 · 查订单']

const stopCurtain = () => {
  if (curtainRaf) {
    cancelAnimationFrame(curtainRaf)
    curtainRaf = 0
  }
}

const initCurtain = () => {
  stopCurtain()
  const canvas = curtainCanvasRef.value
  if (!canvas) return
  const full = isFullscreen.value
  const stageWidth = curtainStageRef.value?.clientWidth || (full ? 640 : 332)
  const W = full ? Math.min(620, Math.max(280, stageWidth - 28)) : Math.min(316, Math.max(260, stageWidth - 16))
  const H = full ? 168 : 104
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = W * dpr
  canvas.height = H * dpr
  canvas.style.width = `${W}px`
  canvas.style.height = `${H}px`

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const styles = getComputedStyle(document.documentElement)
  const inkColor = styles.getPropertyValue('--ink').trim() || '#222222'
  const mutedColor = styles.getPropertyValue('--text-3').trim() || '#717171'
  const accentColor = styles.getPropertyValue('--primary').trim() || '#ff385c'

  const compactFull = full && W < 440
  const nodes = []
  const rowY = full ? [38, 92, 138] : [24, 56, 86]
  const rowSizes = full ? (compactFull ? [23, 15, 13.5] : [30, 17, 15]) : [19, 13.5, 12.5]
  const rowWeights = [800, 700, 600]

  CURTAIN_LINES.forEach((line, r) => {
    const chars = Array.from(line)
    const baseStep = full
      ? (r === 0 ? (compactFull ? 30 : 40) : (compactFull ? 24 : 30))
      : (r === 0 ? 25 : 21)
    const maxStep = chars.length > 1 ? (W - 32) / (chars.length - 1) : baseStep
    const step = Math.min(baseStep, maxStep)
    const startX = W / 2 - ((chars.length - 1) * step) / 2
    chars.forEach((ch, c) => {
      const x = startX + c * step
      const y = rowY[r]
      nodes.push({
        ch,
        r,
        c,
        ox: x,
        oy: y,
        x,
        y,
        px: x,
        py: y,
        size: rowSizes[r],
        weight: rowWeights[r],
      })
    })
  })
  curtainNodes = nodes

  const drawFrame = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    for (const n of curtainNodes) {
      const speed = Math.hypot(n.x - n.px, n.y - n.py)
      const heat = Math.min(1, speed / 3.2)
      ctx.font = `${n.weight} ${n.size}px "PingFang SC", -apple-system, BlinkMacSystemFont, sans-serif`
      if (heat > 0.14) {
        ctx.fillStyle = accentColor
        ctx.globalAlpha = Math.min(1, 0.72 + heat * 0.28)
      } else {
        ctx.fillStyle = n.r === 0 ? inkColor : mutedColor
        ctx.globalAlpha = n.r === 0 ? 1 : 0.92
      }
      ctx.fillText(n.ch, n.x, n.y)
    }
    ctx.globalAlpha = 1
  }

  if (prefersReducedMotion()) {
    drawFrame()
    return
  }

  const RADIUS = full ? 102 : 68
  const DAMPING = 0.88
  const ANCHOR_STIFFNESS = 0.35
  const neighborReach = full ? 42 : 24

  const tick = () => {
    for (const n of curtainNodes) {
      const vx = (n.x - n.px) * DAMPING
      const vy = (n.y - n.py) * DAMPING
      n.px = n.x
      n.py = n.y
      n.x += vx + (n.ox - n.x) * ANCHOR_STIFFNESS
      n.y += vy + (n.oy - n.y) * ANCHOR_STIFFNESS

      if (curtainPtr.active) {
        const dx = n.x - curtainPtr.x
        const dy = n.y - curtainPtr.y
        const dist = Math.hypot(dx, dy)
        if (dist > 0.1 && dist < RADIUS) {
          const force = (1 - dist / RADIUS) * (full ? 8.2 : 6.5)
          n.x += (dx / dist) * force * 1.0
          n.y += (dy / dist) * force * 0.35
        }
      }
    }

    for (let iter = 0; iter < 5; iter++) {
      for (let i = 0; i < curtainNodes.length; i++) {
        const a = curtainNodes[i]
        if (a.r === 2) continue
        let best = null
        let bestDx = neighborReach
        for (let j = 0; j < curtainNodes.length; j++) {
          const b = curtainNodes[j]
          if (b.r !== a.r + 1) continue
          const d = Math.abs(b.ox - a.ox)
          if (d < bestDx) {
            bestDx = d
            best = b
          }
        }
        if (!best) continue
        const targetDist = Math.hypot(best.ox - a.ox, best.oy - a.oy)
        const dx = best.x - a.x
        const dy = best.y - a.y
        const d = Math.hypot(dx, dy) || 0.001
        const diff = ((d - targetDist) / d) * 0.22
        a.x += dx * diff
        a.y += dy * diff
        best.x -= dx * diff
        best.y -= dy * diff
      }
    }

    drawFrame()
    curtainRaf = requestAnimationFrame(tick)
  }

  curtainRaf = requestAnimationFrame(tick)
}

const onCurtainMove = (e) => {
  const canvas = curtainCanvasRef.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  curtainPtr = {
    x: e.clientX - rect.left,
    y: e.clientY - rect.top,
    active: true,
  }
}

const onCurtainLeave = () => {
  curtainPtr.active = false
}

/* ---------- 全屏锁定、FLIP 形态弹簧切换与键盘焦点环 ---------- */
const syncBodyScrollLock = (locked) => {
  if (typeof document === 'undefined') return
  if (locked && !bodyLocked) {
    prevBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    bodyLocked = true
  } else if (!locked && bodyLocked) {
    document.body.style.overflow = prevBodyOverflow
    bodyLocked = false
  }
}

// #5 FLIP 弹簧形态切换：纯 GPU translate + scale 合成过渡，避免动画 width/height 触发布局抖动
const setFullscreenWithFlip = (nextState) => {
  if (isFullscreen.value === nextState) return
  const el = panelRef.value
  const firstRect = el && !prefersReducedMotion() ? el.getBoundingClientRect() : null

  isFullscreen.value = nextState

  nextTick(() => {
    if (el && firstRect && typeof el.animate === 'function') {
      const lastRect = el.getBoundingClientRect()
      if (lastRect.width > 0 && lastRect.height > 0) {
        const dx = firstRect.left - lastRect.left
        const dy = firstRect.top - lastRect.top
        const sx = firstRect.width / lastRect.width
        const sy = firstRect.height / lastRect.height
        el.animate(
          [
            {
              transformOrigin: 'top left',
              transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`,
              borderRadius: nextState ? '16px' : '0px',
            },
            {
              transformOrigin: 'top left',
              transform: 'translate3d(0, 0, 0) scale(1, 1)',
              borderRadius: nextState ? '0px' : '16px',
            },
          ],
          {
            duration: 380,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          }
        )
      }
    }
    autoResize()
    scrollBottom(true)
    if (aiEnabled.value && isLoggedIn.value && messages.value.length === 0) {
      initCurtain()
    }
    inputRef.value?.focus()
  })
}

const toggleFullscreen = () => setFullscreenWithFlip(!isFullscreen.value)
const exitFullscreen = () => setFullscreenWithFlip(false)

const onGlobalKeydown = (e) => {
  if (!isOpen.value || e.key !== 'Escape') return
  e.preventDefault()
  if (isFullscreen.value) {
    exitFullscreen()
  } else {
    closePanel()
  }
}

const onPanelKeydown = (e) => {
  // 全屏模态下约束 Tab 焦点环留在面板内
  if (e.key === 'Tab' && isFullscreen.value && panelRef.value) {
    const focusables = Array.from(
      panelRef.value.querySelectorAll(
        'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
      )
    )
    if (focusables.length === 0) return
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }
}

const onWindowResize = () => {
  if (!isOpen.value || messages.value.length > 0 || !aiEnabled.value || !isLoggedIn.value) return
  if (resizeTimer) clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => initCurtain(), 120)
}

watch(
  () => [isOpen.value, isFullscreen.value],
  ([open, full]) => {
    syncBodyScrollLock(open && full)
  }
)

watch(
  () => [isOpen.value, isFullscreen.value, aiEnabled.value, isLoggedIn.value, messages.value.length],
  ([open, _full, enabled, logged, count]) => {
    if (open && enabled && logged && count === 0) {
      nextTick(() => initCurtain())
    } else {
      stopCurtain()
    }
  }
)

/* ---------- 面板开关与滚动控制 ---------- */
const openAssistant = (event) => {
  if (!isOpen.value && typeof document !== 'undefined') {
    openerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }
  isOpen.value = true
  if (event?.detail?.fullscreen) {
    isFullscreen.value = true
  }
  const preset = typeof event?.detail?.prompt === 'string' ? event.detail.prompt.trim() : ''
  const autoSend = Boolean(event?.detail?.autoSend)
  nextTick(() => {
    if (preset && !sending.value && isLoggedIn.value && aiEnabled.value) {
      inputText.value = preset
      autoResize()
      if (autoSend) {
        sendMessage()
        return
      }
    } else {
      autoResize()
    }
    inputRef.value?.focus()
    if (aiEnabled.value && isLoggedIn.value && messages.value.length === 0) {
      initCurtain()
    }
  })
}

const closePanel = () => {
  isFullscreen.value = false
  isOpen.value = false
  stopCurtain()
  syncBodyScrollLock(false)
  if (openerEl && typeof openerEl.focus === 'function' && document.contains(openerEl)) {
    openerEl.focus()
  }
  openerEl = null
}

onMounted(async () => {
  window.addEventListener('open-ai-assistant', openAssistant)
  window.addEventListener('resize', onWindowResize, { passive: true })
  window.addEventListener('keydown', onGlobalKeydown)
  try {
    const res = await getAiStatus()
    const data = res.data || {}
    aiEnabled.value = data.chatEnabled !== undefined ? !!data.chatEnabled : !!data.enabled
  } catch {
    aiEnabled.value = false
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('open-ai-assistant', openAssistant)
  window.removeEventListener('resize', onWindowResize)
  window.removeEventListener('keydown', onGlobalKeydown)
  activeStreamer?.stop()
  activeController?.abort()
  stopCurtain()
  syncBodyScrollLock(false)
  if (copyTimer) clearTimeout(copyTimer)
  if (resizeTimer) clearTimeout(resizeTimer)
})

const autoResize = () => {
  const el = inputRef.value
  if (!el) return
  el.style.height = 'auto'
  const maxH = isFullscreen.value ? 180 : 108
  el.style.height = Math.min(el.scrollHeight, maxH) + 'px'
}

const handleScroll = () => {
  const el = scrollRef.value
  if (!el) return
  stickToBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 72
}

const scrollBottom = (force = false) => {
  if (!force && !stickToBottom.value) return
  nextTick(() => {
    if (scrollRef.value) {
      scrollRef.value.scrollTop = scrollRef.value.scrollHeight
    }
  })
}

const goProduct = (card) => {
  isFullscreen.value = false
  isOpen.value = false
  router.push(`/product/${card.id}`)
}

const onImgError = (e) => {
  e.target.style.display = 'none'
  const fallback = e.target.parentElement.querySelector('.card-img-fallback')
  if (!fallback) {
    const d = document.createElement('div')
    d.className = 'card-img-fallback'
    e.target.parentElement.appendChild(d)
  }
}

const copyReply = async (content, idx) => {
  try {
    await navigator.clipboard.writeText(content)
    copiedIdx.value = idx
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      if (copiedIdx.value === idx) copiedIdx.value = -1
    }, 1800)
  } catch {
    /* 降级忽略 */
  }
}

const handleEnter = (event) => {
  // 中文输入法/拼音候选框的回车只用于上屏，不发送消息
  if (event?.isComposing || event?.keyCode === 229) return
  event?.preventDefault()
  if (canSend.value) sendMessage()
}

const stopGeneration = () => {
  if (activeStreamer) {
    activeStreamer.stop()
    activeStreamer = null
  }
  if (activeController) {
    activeController.abort()
    activeController = null
  }
}

const sendMessage = async () => {
  const text = inputText.value.trim()
  if (!text || !canSend.value) return

  inputText.value = ''
  nextTick(autoResize)
  stickToBottom.value = true

  messages.value.push({ role: 'user', content: text })
  messages.value.push({ role: 'assistant', content: '', pending: true, streaming: false, cards: [] })
  enterFrom.value = messages.value.length - 2
  scrollBottom(true)

  const assistantMsg = messages.value[messages.value.length - 1]
  const controller = new AbortController()
  activeController = controller

  const streamer = createSmoothStreamer({
    onChunk: (piece) => {
      assistantMsg.pending = false
      assistantMsg.streaming = true
      assistantMsg.content += piece
      scrollBottom()
    },
  })
  activeStreamer = streamer

  const history = messages.value
    .slice(0, -1)
    .filter((m) => !m.pending && m.content)
    .slice(-20)
    .map((m) => ({ role: m.role, content: m.content }))

  sending.value = true
  try {
    await chatStream({
      message: text,
      history,
      onEvent: (event) => {
        switch (event.type) {
          case 'delta':
            toolStatus.value = ''
            streamer.push(event.content)
            break
          case 'replace':
            streamer.stop()
            assistantMsg.pending = false
            assistantMsg.streaming = false
            assistantMsg.content = event.content || ''
            toolStatus.value = ''
            scrollBottom()
            break
          case 'tool_start':
            toolStatus.value = toolStatusText[event.name] || '正在查询…'
            scrollBottom()
            break
          case 'cards':
            assistantMsg.cards.push(...(event.cards || []))
            scrollBottom()
            break
          case 'error':
            streamer.stop()
            assistantMsg.pending = false
            assistantMsg.streaming = false
            assistantMsg.content = assistantMsg.content || `${event.message}`
            toolStatus.value = ''
            break
          case 'done':
            toolStatus.value = ''
            streamer.finish()
            break
        }
      },
      signal: controller.signal,
    })
    streamer.finish()
    await streamer.waitDone()
  } catch (e) {
    streamer.stop()
    if (e.name === 'AbortError') {
      if (!assistantMsg.content) {
        assistantMsg.content = '已停止生成'
      }
    } else {
      assistantMsg.pending = false
      assistantMsg.streaming = false
      assistantMsg.content = assistantMsg.content || `${e.message || '网络错误，请稍后重试'}`
    }
  } finally {
    if (activeController === controller) activeController = null
    if (activeStreamer === streamer) activeStreamer = null
    assistantMsg.pending = false
    assistantMsg.streaming = false
    toolStatus.value = ''
    sending.value = false
    scrollBottom()
  }
}

const sendQuick = (text) => {
  inputText.value = text
  sendMessage()
  nextTick(() => inputRef.value?.focus())
}

const clearHistory = () => {
  if (sending.value) return
  messages.value = []
}
</script>

<style scoped>
/* ---------- 全屏背景幕布 ---------- */
.ai-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: rgba(24, 24, 27, 0.28);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.backdrop-fade-enter-active,
.backdrop-fade-leave-active {
  transition: opacity 0.24s var(--fish-ease);
}

.backdrop-fade-enter-from,
.backdrop-fade-leave-to {
  opacity: 0;
}

/* ---------- 动效令牌：motion-web spring-snappy / spring-bouncy → CSS linear() ---------- */
.ai-panel {
  --spring-snappy: linear(0, 0.434 8.3%, 0.857 17%, 1.126 26.2%, 1.175 31.6%, 1.133 37.6%, 1.013 49.4%, 0.994 55.4%, 1.001 63.9%, 1);
  --spring-bouncy: linear(0, 0.28 6.7%, 0.632 14.7%, 0.885 23.4%, 1.023 30.6%, 1.081 36.9%, 1.078 44.2%, 1.024 54.9%, 0.997 64.4%, 1.001 77.7%, 1);
}

/* 悬浮面板：弹簧展开 + 三层柔光阴影 */
.ai-panel {
  position: fixed;
  top: calc(76px + env(safe-area-inset-top, 0px) + 14px);
  right: 28px;
  z-index: 9998;
  display: flex;
  flex-direction: column;
  width: 396px;
  height: min(588px, calc(100vh - 118px - env(safe-area-inset-top, 0px)));
  overflow: hidden;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  box-shadow:
    0 0 0 1px rgba(34, 34, 34, 0.03),
    0 12px 32px rgba(34, 34, 34, 0.09),
    0 28px 64px rgba(34, 34, 34, 0.14);
  transform-origin: 100% 0;
  animation: panelSpring 0.44s var(--spring-bouncy) both;
}

/* ---------- 头部 ---------- */
.ai-panel-header {
  background: var(--card);
  border-bottom: 1px solid var(--line-2);
  flex-shrink: 0;
}

.header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 13px 16px;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.avatar-sm {
  position: relative;
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  background: var(--primary);
  border-radius: var(--radius-md);
  color: var(--on-primary);
  box-shadow: 0 4px 12px rgba(255, 56, 92, 0.24);
}

/* #14 Drawn Annotation Ring 变体：生成中流动轨道环 */
.avatar-orbit {
  position: absolute;
  inset: -4px;
  width: 46px;
  height: 46px;
  color: var(--primary);
  pointer-events: none;
  animation: orbitDash 1.3s linear infinite;
}

@keyframes orbitDash {
  to { stroke-dashoffset: -144; }
}

.avatar-glyph {
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.02em;
}

.avatar-presence {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--success, #1f7a4c);
  border: 2px solid var(--card);
}

.avatar-presence::after {
  content: '';
  position: absolute;
  inset: -1px;
  border-radius: 50%;
  border: 1.5px solid var(--success, #1f7a4c);
  animation: presencePulse 2.4s ease-out infinite;
}

@keyframes presencePulse {
  0% { transform: scale(0.8); opacity: 0.8; }
  70% { transform: scale(2); opacity: 0; }
  100% { transform: scale(2); opacity: 0; }
}

.header-meta {
  min-width: 0;
}

.header-title {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--ink);
  font-size: 15px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.2;
}

.status-pill {
  padding: 1px 7px;
  border-radius: var(--radius-full);
  background: var(--primary-3);
  color: var(--primary-2);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.header-sub {
  margin-top: 2px;
  color: var(--text-4);
  font-size: 11px;
  font-weight: 600;
}

.panel-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.icon-btn {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  background: transparent;
  border: 0;
  border-radius: var(--radius-sm);
  color: var(--text-3);
  cursor: pointer;
  transition: background-color 180ms var(--fish-ease), color 180ms var(--fish-ease), transform 0.34s var(--spring-snappy);
}

.icon-btn svg {
  width: 16px;
  height: 16px;
}

.icon-btn:hover:not(:disabled) {
  background: var(--cream-1);
  color: var(--ink);
}

.icon-btn:active:not(:disabled) {
  transform: scale(0.9);
}

.icon-btn:disabled {
  opacity: 0.38;
  cursor: not-allowed;
}

@keyframes panelSpring {
  from { opacity: 0; transform: translateY(14px) scale(0.92); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.mode-pill {
  padding: 2px 8px;
  border-radius: var(--radius-full);
  background: var(--cream-1);
  color: var(--text-3);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.fullscreen-btn.active,
.fullscreen-btn.active:hover:not(:disabled) {
  background: var(--primary-3);
  color: var(--primary-2);
}

.icon-btn:focus-visible,
.suggestion-chip:focus-visible,
.msg-tool-btn:focus-visible,
.send-btn:focus-visible,
.login-btn:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}

/* ---------- 消息区 ---------- */
.ai-panel-body {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
  scrollbar-width: thin;
  overscroll-behavior: contain;
}

.chat-column {
  min-height: 100%;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.empty-state,
.welcome {
  margin: auto;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 20px 8px;
  text-align: center;
}

.empty-title {
  margin: 0;
  color: var(--text-2);
  font-size: 14px;
  font-weight: 800;
}

.login-btn {
  min-height: 40px;
  padding: 8px 24px;
  background: var(--primary-2);
  border: 1px solid var(--primary-2);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-soft);
  color: var(--on-primary);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.34s var(--spring-snappy), filter 180ms var(--fish-ease);
}

.login-btn:hover {
  transform: translateY(-1px);
  filter: brightness(1.05);
}

/* #15 Verlet Text Curtain 欢迎字符帘舞台 */
.curtain-stage {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  padding: 10px 6px 6px;
  border-radius: var(--radius-md);
  background: var(--cream-1);
  border: 1px solid var(--line-2);
  user-select: none;
  animation: riseIn 0.42s var(--ease-out-expo) both;
}

.curtain-canvas {
  display: block;
  max-width: 100%;
  cursor: crosshair;
  touch-action: pan-y;
}

.curtain-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

@keyframes riseIn {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

/* #16 建议 chips：错峰弹簧浮入 */
.suggestion-list {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.suggestion-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 6px 13px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  animation: chipIn 0.44s var(--spring-bouncy) backwards;
  transition:
    background-color 180ms var(--fish-ease),
    color 180ms var(--fish-ease),
    border-color 180ms var(--fish-ease),
    transform 0.34s var(--spring-snappy),
    box-shadow 180ms var(--fish-ease);
}

.chip-arrow {
  font-size: 11px;
  color: var(--primary);
  transition: transform 0.3s var(--spring-snappy), color 180ms var(--fish-ease);
}

@keyframes chipIn {
  from { opacity: 0; transform: translateY(10px) scale(0.88); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.suggestion-chip:hover {
  background: var(--primary-2);
  border-color: var(--primary-2);
  color: var(--on-primary);
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(255, 56, 92, 0.22);
}

.suggestion-chip:hover .chip-arrow {
  color: var(--on-primary);
  transform: translate(1.5px, -1.5px);
}

.suggestion-chip:active {
  transform: scale(0.94);
}

/* ---------- 消息行：弹簧入场 ---------- */
.msg-row {
  display: flex;
  gap: 9px;
  align-items: flex-start;
}

.msg-row.entering {
  animation: msgSpring 0.4s var(--spring-bouncy) both;
}

@keyframes msgSpring {
  from { opacity: 0; transform: translateY(10px) scale(0.96); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.msg-row.user {
  flex-direction: row-reverse;
}

.msg-avatar {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  background: var(--primary-3);
  border-radius: var(--radius-sm);
  color: var(--primary-2);
  transition: transform 0.32s var(--spring-snappy);
}

.msg-avatar.active {
  animation: avatarPulse 1.6s var(--fish-ease) infinite;
}

@keyframes avatarPulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.08); }
}

.msg-avatar svg {
  width: 15px;
  height: 15px;
}

.msg-bubble-wrap {
  min-width: 0;
  max-width: calc(100% - 40px);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.msg-row.user .msg-bubble-wrap {
  align-items: flex-end;
}

.msg-bubble {
  padding: 10px 14px;
  background: var(--cream-1);
  border: 1px solid var(--line-2);
  border-radius: var(--radius-md);
  border-top-left-radius: 4px;
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.65;
  word-break: break-word;
  white-space: pre-wrap;
}

.msg-row.user .msg-bubble {
  background: var(--primary-2);
  border-color: var(--primary-2);
  color: var(--on-primary);
  border-top-left-radius: var(--radius-md);
  border-top-right-radius: 4px;
  box-shadow: 0 4px 14px rgba(255, 56, 92, 0.22);
}

.md-bubble {
  background: var(--cream-1);
  white-space: normal;
  transition: border-color 0.24s var(--fish-ease);
}

.md-bubble.is-streaming {
  border-color: color-mix(in srgb, var(--primary) 35%, var(--line));
}

/* ---------- 流式 Markdown 排版样式（scoped 下必须 :deep 命中 v-html 节点） ---------- */
.md-body {
  font-size: 13px;
  line-height: 1.72;
  color: var(--text-2);
  word-break: break-word;
}

.md-body :deep(> :first-child) { margin-top: 0; }
.md-body :deep(> :last-child) { margin-bottom: 0; }

/* 流式行尾光标：直接紧跟最后一个块级元素的末尾字符，不另起一行 */
.md-body.is-streaming :deep(> :last-child::after) {
  content: '';
  display: inline-block;
  width: 2px;
  height: 1.05em;
  margin-left: 3px;
  vertical-align: -0.15em;
  background: var(--primary);
  border-radius: 1px;
  animation: caretBlink 0.85s steps(1) infinite;
}

@keyframes caretBlink {
  0%, 55% { opacity: 1; }
  56%, 100% { opacity: 0; }
}

.md-body :deep(p) {
  margin: 6px 0;
}

.md-body :deep(strong) {
  color: var(--ink);
  font-weight: 800;
}

.md-body :deep(em) {
  font-style: italic;
  color: var(--text-2);
}

.md-body :deep(a) {
  color: var(--primary-2);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.md-body :deep(ul),
.md-body :deep(ol) {
  margin: 6px 0;
  padding-left: 18px;
}

.md-body :deep(li) {
  margin: 3px 0;
}

.md-body :deep(li::marker) {
  color: var(--primary);
  font-weight: 700;
}

.md-body :deep(h1),
.md-body :deep(h2),
.md-body :deep(h3),
.md-body :deep(h4) {
  margin: 10px 0 6px;
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 800;
  letter-spacing: -0.01em;
  line-height: 1.4;
}

.md-body :deep(code) {
  padding: 1px 5px;
  background: var(--cream-2);
  border: 1px solid var(--line-2);
  border-radius: 4px;
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--ink);
}

.md-body :deep(pre) {
  margin: 8px 0;
  padding: 10px 12px;
  background: var(--ink);
  border-radius: var(--radius-sm);
  overflow-x: auto;
}

.md-body :deep(pre code) {
  padding: 0;
  background: transparent;
  border: 0;
  color: #f5f5f5;
  font-size: 12px;
}

.md-body :deep(blockquote) {
  margin: 8px 0;
  padding: 4px 12px;
  background: var(--card);
  border-left: 3px solid var(--primary);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  color: var(--text-3);
}

.md-body :deep(hr) {
  margin: 10px 0;
  border: none;
  border-top: 1px solid var(--line);
}

.md-body :deep(table) {
  width: 100%;
  margin: 8px 0;
  border-collapse: collapse;
  font-size: 12px;
  background: var(--card);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.md-body :deep(th),
.md-body :deep(td) {
  padding: 6px 8px;
  text-align: left;
  border-bottom: 1px solid var(--line);
}

.md-body :deep(th) {
  color: var(--ink);
  font-weight: 700;
  background: var(--cream-2);
}

/* ---------- 轻量操作条 ---------- */
.msg-tools {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-left: 2px;
  opacity: 0.72;
  transition: opacity 180ms var(--fish-ease);
}

.msg-row:hover .msg-tools,
.msg-tools:focus-within {
  opacity: 1;
}

.msg-tool-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-4);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 160ms var(--fish-ease), color 160ms var(--fish-ease), transform 0.28s var(--spring-snappy);
}

.msg-tool-btn svg {
  width: 12px;
  height: 12px;
}

.msg-tool-btn:hover {
  background: var(--cream-1);
  color: var(--ink);
}

.msg-tool-btn.copied {
  color: var(--success, #1f7a4c);
}

.msg-tool-btn:active {
  transform: scale(0.92);
}

/* ---------- 思考中：三点呼吸 ---------- */
.thinking-dots {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 2px;
}

.thinking-dots i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-4);
  animation: dotBreath 1.25s var(--fish-ease) infinite;
}

.thinking-dots i:nth-child(2) { animation-delay: 0.16s; }
.thinking-dots i:nth-child(3) { animation-delay: 0.32s; }

@keyframes dotBreath {
  0%, 60%, 100% { transform: translateY(0) scale(1); opacity: 0.45; }
  30% { transform: translateY(-4px) scale(1.14); opacity: 1; background: var(--primary); }
}

/* ---------- 商品卡：#3 Clip-Path 揭幕 + 错峰弹簧 ---------- */
.cards-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
  margin-top: 2px;
}

.product-card {
  overflow: hidden;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  cursor: pointer;
  animation: cardCurtain 0.48s var(--spring-bouncy) backwards;
  transition: transform 0.34s var(--spring-snappy), box-shadow 200ms var(--fish-ease), border-color 200ms var(--fish-ease);
}

@keyframes cardCurtain {
  from {
    opacity: 0;
    clip-path: inset(12% 0 0 0 round 12px);
    transform: translateY(14px) scale(0.94);
  }
  to {
    opacity: 1;
    clip-path: inset(0 0 0 0 round 12px);
    transform: translateY(0) scale(1);
  }
}

.product-card:hover {
  transform: translateY(-3px);
  border-color: var(--line-strong);
  box-shadow: var(--shadow-md);
}

.product-card:active {
  transform: scale(0.97);
}

.card-img-wrap {
  aspect-ratio: 1 / 1;
  overflow: hidden;
  background: var(--cream-2);
}

.card-img-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.4s var(--ease-out-expo);
}

.product-card:hover .card-img-wrap img {
  transform: scale(1.05);
}

.card-img-fallback {
  width: 100%;
  height: 100%;
  background: var(--cream-2);
}

.card-body {
  padding: 8px 10px 10px;
}

.card-title {
  margin-bottom: 4px;
  color: var(--ink);
  font-size: 11.5px;
  font-weight: 700;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
}

.card-price {
  color: var(--primary-2);
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.card-cond {
  color: var(--text-4);
  font-size: 11px;
  white-space: nowrap;
}

/* ---------- 工具状态芯片：轨道旋转 + 文字扫光 ---------- */
.tool-status {
  display: flex;
  align-items: center;
  gap: 8px;
  align-self: flex-start;
  padding: 7px 13px;
  background: var(--cream-1);
  border: 1px solid var(--line-2);
  border-radius: var(--radius-full);
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
  animation: chipIn 0.36s var(--spring-bouncy) both;
}

.tool-orbit {
  width: 14px;
  height: 14px;
  color: var(--primary);
  animation: orbitSpin 0.9s linear infinite;
}

@keyframes orbitSpin {
  to { transform: rotate(360deg); }
}

.tool-text {
  color: var(--text-2);
  animation: toolTextPulse 1.6s ease-in-out infinite;
}

@keyframes toolTextPulse {
  0%, 100% { opacity: 0.62; }
  50% { opacity: 1; }
}

/* ---------- 输入区 ---------- */
.ai-panel-footer {
  padding: 12px 14px 14px;
  background: var(--card);
  border-top: 1px solid var(--line-2);
  flex-shrink: 0;
}

.footer-dock {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  width: 100%;
}

.ai-input {
  flex: 1;
  min-height: 42px;
  max-height: 108px;
  padding: 10px 13px;
  background: var(--cream-1);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  color: var(--ink);
  font-size: 13px;
  font-family: inherit;
  line-height: 1.5;
  resize: none;
  caret-color: var(--primary);
  transition: border-color 0.24s var(--fish-ease), box-shadow 0.24s var(--fish-ease), background-color 0.24s var(--fish-ease);
}

.ai-input:focus {
  outline: none;
  background: var(--card);
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--primary-3);
}

.ai-input:disabled {
  background: var(--cream-2);
  cursor: not-allowed;
}

.send-btn {
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  background: var(--primary);
  border: none;
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-soft);
  color: var(--on-primary);
  cursor: pointer;
  transition: transform 0.34s var(--spring-snappy), filter 180ms var(--fish-ease), background-color 180ms var(--fish-ease);
}

.send-btn:hover:not(:disabled) {
  filter: brightness(1.06);
}

.send-btn:active:not(:disabled) {
  transform: scale(0.9) !important;
}

.send-btn:disabled {
  background: var(--cream-2);
  box-shadow: none;
  color: var(--text-4);
  cursor: not-allowed;
}

/* 生成中：发送键变为可点击的停止键 */
.send-btn.sending {
  background: var(--ink);
  box-shadow: 0 4px 12px rgba(34, 34, 34, 0.2);
}

.stop-square {
  width: 12px;
  height: 12px;
  border-radius: 2.5px;
  background: var(--on-primary);
  animation: stopBreath 1.4s var(--fish-ease) infinite;
}

@keyframes stopBreath {
  0%, 100% { opacity: 0.75; transform: scale(0.94); }
  50% { opacity: 1; transform: scale(1); }
}

.send-btn svg {
  width: 18px;
  height: 18px;
}

/* ---------- 全屏沉浸式聊天模式（浅灰画布 + 纯白浮起面块，黄金阅读宽度） ---------- */
.ai-panel.is-fullscreen {
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 10000;
  width: 100vw;
  height: 100dvh;
  border: 0;
  border-radius: 0;
  background: var(--cream-1);
  box-shadow: none;
  animation: none;
}

.ai-panel.is-fullscreen .ai-panel-header {
  border-bottom: 0;
  background: color-mix(in srgb, var(--cream-1) 88%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 1px 0 rgba(34, 34, 34, 0.045);
  padding-top: env(safe-area-inset-top, 0px);
}

.ai-panel.is-fullscreen .header-inner {
  max-width: 920px;
  margin: 0 auto;
  padding: 16px 28px;
}

.ai-panel.is-fullscreen .avatar-sm {
  width: 42px;
  height: 42px;
}

.ai-panel.is-fullscreen .avatar-orbit {
  width: 50px;
  height: 50px;
}

.ai-panel.is-fullscreen .mode-pill {
  background: var(--card);
  color: var(--text-3);
  box-shadow: 0 1px 4px rgba(34, 34, 34, 0.06);
}

.ai-panel.is-fullscreen .header-title {
  font-size: 16px;
}

.ai-panel.is-fullscreen .header-sub {
  font-size: 12px;
}

.ai-panel.is-fullscreen .icon-btn {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-md);
}

.ai-panel.is-fullscreen .icon-btn svg {
  width: 18px;
  height: 18px;
}

.ai-panel.is-fullscreen .ai-panel-body {
  padding: 28px 28px 20px;
}

.ai-panel.is-fullscreen .chat-column {
  max-width: 820px;
  margin: 0 auto;
  gap: 20px;
}

.ai-panel.is-fullscreen .welcome {
  max-width: 720px;
  gap: 28px;
  padding: 24px 0 36px;
}

.ai-panel.is-fullscreen .curtain-stage {
  padding: 22px 18px 18px;
  border: 0;
  border-radius: 22px;
  background: var(--card);
  box-shadow:
    0 2px 12px rgba(34, 34, 34, 0.04),
    0 16px 40px rgba(34, 34, 34, 0.06);
}

.ai-panel.is-fullscreen .suggestion-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  width: 100%;
}

.ai-panel.is-fullscreen .suggestion-chip {
  justify-content: flex-start;
  min-height: 54px;
  padding: 13px 18px;
  border: 0;
  border-radius: 16px;
  background: var(--card);
  box-shadow: 0 2px 10px rgba(34, 34, 34, 0.045);
  font-size: 14px;
  text-align: left;
}

.ai-panel.is-fullscreen .suggestion-chip:hover {
  transform: translateY(-2px);
  box-shadow: 0 10px 24px rgba(255, 56, 92, 0.2);
}

.ai-panel.is-fullscreen .msg-row {
  gap: 14px;
}

.ai-panel.is-fullscreen .msg-avatar {
  width: 34px;
  height: 34px;
  border-radius: 11px;
}

.ai-panel.is-fullscreen .msg-avatar svg {
  width: 17px;
  height: 17px;
}

.ai-panel.is-fullscreen .msg-bubble-wrap {
  max-width: min(740px, calc(100% - 48px));
  gap: 8px;
}

.ai-panel.is-fullscreen .msg-bubble {
  padding: 14px 18px;
  border: 0;
  border-radius: 18px;
  border-top-left-radius: 6px;
  background: var(--card);
  box-shadow: 0 2px 12px rgba(34, 34, 34, 0.045);
  font-size: 15px;
  line-height: 1.76;
}

.ai-panel.is-fullscreen .msg-row.user .msg-bubble {
  background: var(--primary-2);
  border-top-left-radius: 18px;
  border-top-right-radius: 6px;
  box-shadow: 0 8px 22px rgba(255, 56, 92, 0.24);
}

.ai-panel.is-fullscreen .md-bubble.is-streaming {
  box-shadow:
    0 0 0 1.5px color-mix(in srgb, var(--primary) 32%, transparent),
    0 6px 20px rgba(255, 56, 92, 0.08);
}

.ai-panel.is-fullscreen .md-body {
  font-size: 15px;
  line-height: 1.78;
}

.ai-panel.is-fullscreen .md-body :deep(h1),
.ai-panel.is-fullscreen .md-body :deep(h2),
.ai-panel.is-fullscreen .md-body :deep(h3),
.ai-panel.is-fullscreen .md-body :deep(h4) {
  font-size: 16px;
  margin: 14px 0 8px;
}

.ai-panel.is-fullscreen .cards-grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-top: 6px;
}

.ai-panel.is-fullscreen .card-body {
  padding: 10px 12px 12px;
}

.ai-panel.is-fullscreen .card-title {
  font-size: 13px;
}

.ai-panel.is-fullscreen .card-price {
  font-size: 14.5px;
}

.ai-panel.is-fullscreen .ai-panel-footer {
  border-top: 0;
  background: linear-gradient(180deg, color-mix(in srgb, var(--cream-1) 0%, transparent) 0%, var(--cream-1) 28%);
  padding: 10px 28px calc(22px + env(safe-area-inset-bottom, 0px));
}

.ai-panel.is-fullscreen .footer-dock {
  max-width: 820px;
  margin: 0 auto;
  padding: 8px 8px 8px 10px;
  background: var(--card);
  border-radius: 22px;
  box-shadow:
    0 0 0 1px rgba(34, 34, 34, 0.06),
    0 12px 32px rgba(34, 34, 34, 0.08);
  transition: box-shadow 0.24s var(--fish-ease);
}

.ai-panel.is-fullscreen .footer-dock:focus-within {
  box-shadow:
    0 0 0 1.5px var(--primary),
    0 14px 36px rgba(255, 56, 92, 0.14);
}

.ai-panel.is-fullscreen .ai-input {
  min-height: 46px;
  max-height: 180px;
  padding: 11px 10px;
  background: transparent;
  border: 0;
  font-size: 15px;
  box-shadow: none;
}

.ai-panel.is-fullscreen .ai-input:focus {
  background: transparent;
  box-shadow: none;
}

.ai-panel.is-fullscreen .send-btn {
  width: 46px;
  height: 46px;
  border-radius: 15px;
}

@media (max-height: 520px) and (orientation: landscape) {
  .ai-panel:not(.is-fullscreen) { display: none; }
}

@media (max-width: 767px) {
  .ai-panel {
    top: calc(62px + env(safe-area-inset-top, 0px) + 8px);
    right: 12px;
    left: 12px;
    width: auto;
    height: calc(100dvh - 62px - env(safe-area-inset-top, 0px) - var(--mobile-nav-space) - 16px);
  }
  .icon-btn { width: 42px; height: 42px; }

  .ai-panel.is-fullscreen {
    top: 0;
    right: 0;
    bottom: 0;
    left: 0;
    width: 100%;
    height: 100dvh;
  }
  .ai-panel.is-fullscreen .header-inner {
    padding: 12px 14px;
  }
  .ai-panel.is-fullscreen .icon-btn {
    width: 44px;
    height: 44px;
  }
  .ai-panel.is-fullscreen .ai-panel-body {
    padding: 16px 14px 12px;
  }
  .ai-panel.is-fullscreen .welcome {
    gap: 18px;
    padding: 12px 0 20px;
  }
  .ai-panel.is-fullscreen .curtain-stage {
    padding: 14px 10px 10px;
    border-radius: 16px;
  }
  .ai-panel.is-fullscreen .suggestion-list {
    grid-template-columns: 1fr;
    gap: 10px;
  }
  .ai-panel.is-fullscreen .suggestion-chip {
    min-height: 48px;
    padding: 11px 14px;
    font-size: 13.5px;
  }
  .ai-panel.is-fullscreen .cards-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .ai-panel.is-fullscreen .ai-panel-footer {
    padding: 8px 12px calc(12px + env(safe-area-inset-bottom, 0px));
  }
  .ai-panel.is-fullscreen .footer-dock {
    border-radius: 18px;
  }
  .ai-panel.is-fullscreen .send-btn {
    width: 44px;
    height: 44px;
    border-radius: 13px;
  }
}

/* ---------- 动效降级（prefers-reduced-motion） ---------- */
@media (prefers-reduced-motion: reduce) {
  .ai-panel,
  .msg-row.entering,
  .suggestion-chip,
  .product-card,
  .tool-status,
  .curtain-stage,
  .login-btn {
    animation: none !important;
  }

  .md-body.is-streaming :deep(> :last-child::after),
  .thinking-dots i,
  .avatar-presence::after,
  .avatar-orbit,
  .msg-avatar.active,
  .tool-orbit,
  .tool-text,
  .stop-square {
    animation: none !important;
  }

  .tool-text {
    opacity: 1;
  }
}
</style>
