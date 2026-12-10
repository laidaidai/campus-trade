<template>
  <section class="page-enter">
    <header class="page-head">
      <div><h1>消息监管</h1></div>
      <form class="head-tools is-filter" @submit.prevent="reload(1)">
        <label class="filter-field is-grow">
          <span>关键词</span>
          <AdminInput
            v-model="search"
            type="search"
            class="search-input"
            placeholder="商品 / 用户"
            aria-label="搜索会话"
          />
        </label>
        <div class="filter-actions"><AdminButton type="submit" class="btn-primary">查询</AdminButton></div>
        <span
          class="readonly-lock"
          role="img"
          aria-label="只读"
          title="只读"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="4" y="10" width="16" height="11" rx="2"></rect>
            <path d="M8 10V7a4 4 0 0 1 8 0v3"></path>
          </svg>
          <em>只读</em>
        </span>
      </form>
    </header>

    <div class="table-wrap">
      <AdminTableBar label="会话列表" :total="total" />
      <table class="admin-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>商品</th>
            <th>参与双方</th>
            <th>最后一条消息</th>
            <th>消息数</th>
            <th>未读（买/卖）</th>
            <th>最近活跃</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in items" :key="c.id">
            <td class="mono">{{ c.id }}</td>
            <td>
              <div class="prod-cell">
                <img v-if="thumbOf(c)" :src="thumbOf(c)" alt="" class="thumb" loading="lazy" />
                <span class="prod-title" :title="c.product_title">{{ c.product_title || '—' }}</span>
              </div>
            </td>
            <td>
              <span class="party-pair">
                <span class="party-line">
                  <span class="party-role is-buyer" aria-hidden="true">买</span>
                  <span class="party-name" :title="c.buyer_name">{{ c.buyer_name || '—' }}</span>
                </span>
                <span class="party-line">
                  <span class="party-role is-seller" aria-hidden="true">卖</span>
                  <span class="party-name" :title="c.seller_name">{{ c.seller_name || '—' }}</span>
                </span>
              </span>
            </td>
            <td class="conv-last" :title="readable(c.last_message, 'text')">{{ readable(c.last_message, 'text') || '—' }}</td>
            <td class="mono">{{ c.message_count }}</td>
            <td class="mono">{{ c.buyer_unread_count }} / {{ c.seller_unread_count }}</td>
            <td class="muted">{{ formatDate(c.last_message_time || c.created_at) }}</td>
            <td>
              <AdminButton type="button" class="op-btn" @click="openThread(c)">查看消息</AdminButton>
            </td>
          </tr>
          <tr v-if="!items.length && !loading">
            <td colspan="8" class="empty">没有匹配的会话</td>
          </tr>
        </tbody>
      </table>
    </div>

    <footer class="table-foot">
      <span class="muted">共 {{ total }} 个会话</span>
      <div class="pager">
        <AdminButton type="button" class="btn-ghost" :disabled="page <= 1" @click="reload(page - 1)">上一页</AdminButton>
        <span class="mono">{{ page }} / {{ totalPages }}</span>
        <AdminButton type="button" class="btn-ghost" :disabled="page >= totalPages" @click="reload(page + 1)">下一页</AdminButton>
      </div>
    </footer>

    <!-- 消息监管只读聊天框弹窗 -->
    <AdminDrawer
      :open="!!thread"
      size="md"
      :title="thread?.conversation?.id ? `会话 #${thread.conversation.id}` : '消息流'"
      @close="thread = null"
    >
      <template #header-badge>
        <span class="msg-ro" role="img" aria-label="只读监管，不可发送消息">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="4" y="10" width="16" height="11" rx="2"></rect>
            <path d="M8 10V7a4 4 0 0 1 8 0v3"></path>
          </svg>
          只读
        </span>
      </template>

      <template v-if="thread">
        <div class="msg-conv-head">
          <div class="conv-pill">
            <img v-if="convThumb" :src="convThumb" alt="" class="conv-pill-thumb" />
            <span class="conv-pill-title" :title="conversation.product_title">{{ conversation.product_title || '未关联商品' }}</span>
          </div>
          <div class="conv-meta">
            <span class="conv-party"><i class="conv-dot conv-dot--buyer" aria-hidden="true"></i>买家 {{ conversation.buyer_name || '—' }}</span>
            <span class="conv-party"><i class="conv-dot conv-dot--seller" aria-hidden="true"></i>卖家 {{ conversation.seller_name || '—' }}</span>
          </div>
        </div>

        <div
          ref="streamRef"
          class="msg-flow"
          role="log"
          aria-live="polite"
          :aria-label="`消息记录，共 ${messages.length} 条`"
        >
          <template v-for="(m, i) in messages" :key="m.id">
            <div v-if="showDay(i)" class="day-chip"><span>{{ dayLabel(m.created_at) }}</span></div>

            <div class="msg-row" :class="sideOf(m)">
              <div v-if="showAvatar(i)" class="msg-avatar" aria-hidden="true">{{ initialOf(m.sender_name) }}</div>

              <div class="msg-main">
                <div v-if="showAvatar(i)" class="msg-who">{{ m.sender_name }}</div>

                <div v-if="m.type === 'text'" class="bubble bubble-text">{{ m.content }}</div>

                <AdminButton
                  v-else-if="m.type === 'image' && imageUrlOf(m)"
                  type="button"
                  class="bubble-img"
                  :aria-label="`查看聊天图片 ${i + 1}`"
                  @click="previewUrl = imageUrlOf(m)"
                >
                  <img :src="imageUrlOf(m)" alt="聊天图片" />
                </AdminButton>

                <div v-else-if="m.type === 'order' && orderOf(m)" class="order-card" :class="`status-${orderOf(m).status}`">
                  <div class="order-card-head">
                    <span class="order-card-tag">订单信息</span>
                    <span class="order-card-status">{{ orderStatusText(orderOf(m).status) }}</span>
                  </div>
                  <div class="order-card-body">
                    <img v-if="orderImage(orderOf(m))" :src="orderImage(orderOf(m))" alt="" class="order-card-thumb" />
                    <div class="order-card-info">
                      <div class="order-card-title">{{ orderOf(m).product_title }}</div>
                      <div class="order-card-price">
                        <span v-if="String(orderOf(m).original_price) !== String(orderOf(m).final_price)" class="order-card-origin">¥{{ formatPrice(orderOf(m).original_price) }}</span>
                        <span class="order-card-final">¥{{ formatPrice(orderOf(m).final_price) }}</span>
                      </div>
                    </div>
                  </div>
                  <div v-if="orderOf(m).delivery_mode === 'meetup' && orderOf(m).meetup_place" class="order-card-line">
                    面交：{{ orderOf(m).meetup_place }}<span v-if="orderOf(m).meetup_time"> · {{ orderOf(m).meetup_time }}</span>
                  </div>
                  <div v-else-if="addressLine(orderOf(m))" class="order-card-line">收货地址：{{ addressLine(orderOf(m)) }}</div>
                  <div v-if="orderOf(m).remark" class="order-card-line">留言：{{ orderOf(m).remark }}</div>
                </div>

                <div v-else class="bubble bubble-text">{{ m.content || '—' }}</div>

                <div v-if="showMeta(i)" class="msg-meta"><time>{{ timeLabel(m.created_at) }}</time></div>
              </div>
            </div>
          </template>

          <div v-if="!messages.length" class="msg-empty">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 8.5-8.5 8.38 8.38 0 0 1 8.5 8.5z"></path>
            </svg>
            <p>该会话暂无消息</p>
          </div>
        </div>

        <div v-if="previewUrl" class="msg-preview" role="dialog" aria-label="图片预览" @click.self="previewUrl = ''">
          <img :src="previewUrl" alt="聊天图片预览" />
          <AdminButton type="button" class="msg-preview-close" aria-label="关闭预览" @click="previewUrl = ''">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </AdminButton>
        </div>
      </template>

      <template v-if="thread" #footer>
        <span class="muted">共 {{ messages.length }} 条私信记录 · 只读监管</span>
        <div class="modal-foot-actions">
          <AdminButton type="button" class="btn-ghost" @click="thread = null">关闭</AdminButton>
        </div>
      </template>
    </AdminDrawer>
  </section>
</template>

<script setup>
import { ref, computed, nextTick, watch, onMounted, onBeforeUnmount } from 'vue'
import { listConversations, getConversationMessages } from '@/api/admin'
import { getImageUrl } from '@/config'
import { formatPrice } from '@/utils/price'
import AdminDrawer from './AdminDrawer.vue'
import AdminTableBar from './AdminTableBar.vue'
import AdminButton from '@/components/admin/AdminButton.vue'
import AdminInput from '@/components/admin/AdminInput.vue'

const BURST_GAP = 5 * 60 * 1000

const items = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const search = ref('')
const loading = ref(false)
const thread = ref(null)
const streamRef = ref(null)
const previewUrl = ref('')

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const conversation = computed(() => thread.value?.conversation || {})
const messages = computed(() => thread.value?.messages || [])
const convThumb = computed(() =>
  conversation.value.product_image ? getImageUrl(conversation.value.product_image) : ''
)

const thumbOf = (c) => {
  const imgs = Array.isArray(c.product_images) ? c.product_images : []
  return imgs.length ? getImageUrl(imgs[0]) : ''
}

/* 列表「最后一条消息」预览：非文本类型给占位文案 */
const readable = (text, type) => {
  if (type === 'image') return '[图片]'
  if (type === 'order') return '[订单卡片]'
  if (typeof text === 'string' && text.trim().startsWith('{')) {
    try {
      const o = JSON.parse(text)
      if (o && typeof o === 'object' && 'product_id' in o) return '[订单卡片]'
    } catch { /* 普通文本正好以 { 开头时按原文显示 */ }
  }
  return text || ''
}

const formatDate = (d) => {
  if (!d) return '-'
  const date = new Date(d)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/* ---------- 消息流分组 / 展示辅助 ---------- */
const dayKey = (d) => {
  const t = new Date(d)
  return `${t.getFullYear()}-${t.getMonth() + 1}-${t.getDate()}`
}

const showDay = (i) =>
  i === 0 || dayKey(messages.value[i].created_at) !== dayKey(messages.value[i - 1].created_at)

const sameBurst = (a, b) => {
  if (!a || !b || a.sender_id !== b.sender_id) return false
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime() < BURST_GAP
}

const showAvatar = (i) =>
  i === 0 || !sameBurst(messages.value[i - 1], messages.value[i]) || showDay(i)

const showMeta = (i) => {
  const next = messages.value[i + 1]
  return !next || !sameBurst(messages.value[i], next) || showDay(i + 1)
}

/* 买家靠左，卖家靠右 */
const sideOf = (m) =>
  Number(m.sender_id) === Number(conversation.value.buyer_id) ? 'them' : 'mine'

const initialOf = (name) => (name || '?').trim().charAt(0).toUpperCase()

const timeLabel = (d) => {
  const t = new Date(d)
  return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
}

const dayLabel = (d) => {
  const t = new Date(d)
  const now = new Date()
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startDay = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()
  if (startDay === startToday) return '今天'
  if (startDay === startToday - 86400000) return '昨天'
  const sameYear = t.getFullYear() === now.getFullYear()
  return sameYear
    ? `${t.getMonth() + 1} 月 ${t.getDate()} 日`
    : `${t.getFullYear()} 年 ${t.getMonth() + 1} 月 ${t.getDate()} 日`
}

const orderOf = (m) => {
  if (m.type !== 'order') return null
  try {
    const o = JSON.parse(m.content)
    return o && typeof o === 'object' ? o : null
  } catch {
    return null
  }
}

const ORDER_STATUS_TEXT = {
  pending: '待卖家确认',
  modified: '价格已修改',
  confirmed: '交易已确认',
  rejected: '已取消',
  cancelled: '已取消'
}
const orderStatusText = (s) => ORDER_STATUS_TEXT[s] || s || '—'
const orderImage = (o) => (o?.product_image ? getImageUrl(o.product_image) : '')

/* 订单消息里的 address_detail 可能是字符串、地址对象或整段 JSON，统一压成一行中文地址 */
const addressLine = (o) => {
  let addr = o?.address_detail
  if (!addr) return ''
  if (typeof addr === 'string') {
    const text = addr.trim()
    if (!text) return ''
    if (!text.startsWith('{')) return text
    try {
      addr = JSON.parse(text)
    } catch {
      return text
    }
  }
  if (typeof addr === 'object') {
    const place = [addr.province, addr.city, addr.district, addr.detail].filter(Boolean).join(' ')
    if (!place) return ''
    return addr.name ? `${addr.name} · ${place}` : place
  }
  return String(addr)
}

const imageUrlOf = (m) => {
  const c = (m.content || '').trim()
  if (!c) return ''
  if (c.startsWith('/') || /^https?:\/\//.test(c)) return getImageUrl(c)
  try {
    const o = JSON.parse(c)
    if (o?.url || o?.image) return getImageUrl(o.url || o.image)
  } catch { /* 非 JSON 图片占位 */ }
  return ''
}

const scrollToBottom = () => {
  const el = streamRef.value
  if (el) el.scrollTop = el.scrollHeight
}

const reload = async (p = page.value) => {
  loading.value = true
  try {
    const data = await listConversations({ search: search.value.trim(), page: p, pageSize })
    items.value = data.items || []
    total.value = data.total || 0
    page.value = data.page || p
  } catch (error) {
    console.error('获取会话列表失败:', error)
  } finally {
    loading.value = false
  }
}

const openThread = async (c) => {
  try {
    const data = await getConversationMessages(c.id)
    if (data?.conversation) data.conversation.product_image = thumbOf(c)
    thread.value = data
    previewUrl.value = ''
    await nextTick()
    scrollToBottom()
    window.setTimeout(scrollToBottom, 260)
  } catch (error) {
    console.error('获取消息失败:', error)
  }
}

watch(
  () => messages.value.length,
  async () => {
    await nextTick()
    scrollToBottom()
  }
)

const onRefresh = () => reload(1)

onMounted(() => {
  window.addEventListener('admin:refresh', onRefresh)
  reload(1)
})

onBeforeUnmount(() => window.removeEventListener('admin:refresh', onRefresh))
</script>

<style scoped>
.readonly-lock {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--ad-surface-2);
  color: var(--ad-muted);
  cursor: help;
}

.readonly-lock em {
  font-style: normal;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.readonly-lock svg {
  width: 13px;
  height: 13px;
}

.conv-last {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
}

/* 参与双方：用角色字标替代双向箭头，避免把「会话关系」误读成「消息流向」 */
.party-pair {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.party-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.party-role {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 16px;
  height: 16px;
  border-radius: 5px;
  font-size: 9.5px;
  font-weight: 800;
  line-height: 1;
}

.party-role.is-buyer {
  background: var(--ad-accent-soft);
  color: var(--ad-accent-ink);
}

.party-role.is-seller {
  background: var(--ad-gold-soft);
  color: var(--ad-warn);
}

.party-name {
  min-width: 0;
  max-width: 150px;
  overflow: hidden;
  color: var(--ad-ink);
  font-size: 12.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
