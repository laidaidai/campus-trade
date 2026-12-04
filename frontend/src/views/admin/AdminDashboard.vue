<template>
  <section class="page-enter workbench">
    <div v-if="loading" class="wk-skeleton" aria-label="正在加载工作台">
      <div v-for="i in 4" :key="i" class="sk-card"></div>
      <div class="sk-chart"></div>
      <div class="sk-row"></div>
    </div>

    <div v-else-if="loadError" class="wk-error">
      <p>{{ loadError }}</p>
      <button type="button" class="wk-btn" @click="load">重新加载</button>
    </div>

    <template v-else-if="stats">
      <div class="wk-overview">
        <p>今日运营概览 · {{ todayLabel }}</p>
        <div class="wk-overview-meta">
          <span>数据更新于 {{ updatedAt || '—' }}</span>
          <button type="button" class="wk-overview-refresh" @click="load" aria-label="刷新数据">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/></svg>
            刷新数据
          </button>
        </div>
      </div>

      <!-- 指标先行：四张 KPI -->
      <div class="wk-kpis">
        <router-link v-for="item in kpis" :key="item.label" :to="item.to" class="wk-kpi">
          <div class="wk-kpi-top">
            <span class="wk-kpi-label">{{ item.label }}</span>
            <span class="wk-delta" :class="item.trend">{{ item.delta }}</span>
          </div>
          <strong class="wk-kpi-value">{{ item.value }}</strong>
          <span class="wk-kpi-note">{{ item.note }}</span>
        </router-link>
      </div>

      <!-- 图表区 2:1，固定 320 高 -->
      <div class="wk-chart-grid">
        <article class="wk-panel wk-chart-panel wk-week">
          <header class="wk-panel-head">
            <div>
              <h2>近 7 天运营节奏</h2>
              <p>{{ formatNum(weekTotals.users) }} 位新用户 · {{ formatNum(weekTotals.products) }} 件新商品 · {{ formatNum(weekTotals.orders) }} 笔订单</p>
            </div>
            <div class="wk-legend">
              <span><i class="is-user"></i>用户</span>
              <span><i class="is-product"></i>商品</span>
              <span><i class="is-order"></i>订单</span>
            </div>
          </header>

          <div class="wk-well wk-activity-wrap">
            <div class="wk-activity">
              <div class="wk-activity-head">
                <span></span>
                <span
                  v-for="row in weekTrends"
                  :key="row.date"
                  :class="{ 'is-today': row.date === todayKey }"
                >{{ row.label }}</span>
              </div>
              <div v-for="series in activityRows" :key="series.key" class="wk-activity-row">
                <span class="wk-activity-label"><i :style="{ background: series.color }"></i>{{ series.label }}</span>
                <span
                  v-for="row in weekTrends"
                  :key="row.date"
                  class="wk-activity-cell"
                  :class="{ 'is-zero': !row[series.key], 'is-today': row.date === todayKey }"
                  :style="row[series.key] ? activityStyle(row[series.key], series.color, series.key) : null"
                ><template v-if="row[series.key]">{{ row[series.key] }}</template><i v-else class="wk-zero-dot"></i></span>
              </div>
              <div class="wk-activity-foot">
                <span>今天共 <b>{{ todayActions }}</b> 条运营动作</span>
                <span>按日累计 · 今天高亮</span>
              </div>
            </div>
          </div>
        </article>

        <article class="wk-panel wk-chart-panel wk-structure">
          <header class="wk-panel-head">
            <div>
              <h2>订单结构</h2>
              <p>全部订单状态分布</p>
            </div>
            <router-link to="/admin/orders" class="wk-link">订单管理</router-link>
          </header>

          <div class="wk-well wk-structure-well">
            <div class="wk-donut-row">
              <div class="wk-donut" :style="{ background: orderDonutStyle }">
                <span><b>{{ stats.orders.total || 0 }}</b><small>全部订单</small></span>
              </div>
              <div class="wk-structure-legend">
                <div v-for="row in orderBreakdown" :key="row.key">
                  <span><i :class="row.tone"></i>{{ row.label }}</span>
                  <b>{{ row.value }}</b>
                </div>
                <p v-if="!orderBreakdown.length" class="wk-empty">暂无订单</p>
              </div>
            </div>

            <div class="wk-product-mix">
              <div class="wk-product-mix-head"><span>商品结构</span><small>共 {{ stats.products.total || 0 }} 件</small></div>
              <div class="wk-mix-bar">
                <i v-for="row in productMix" :key="row.key" :class="row.tone" :style="{ width: row.percent + '%' }"></i>
              </div>
              <div class="wk-mix-legend">
                <span v-for="row in productMix" :key="row.key"><i :class="row.tone"></i>{{ row.label }} {{ row.value }}</span>
              </div>
            </div>
          </div>
        </article>
      </div>

      <!-- 最近订单：满宽数据表 -->
      <article class="wk-panel wk-orders-panel">
        <header class="wk-panel-head">
          <div>
            <h2>最近订单</h2>
            <p>最近 5 笔平台交易与买卖双方</p>
          </div>
          <router-link to="/admin/orders" class="wk-link">查看全部</router-link>
        </header>

        <div class="wk-table-wrap">
          <table class="wk-table">
            <thead>
              <tr>
                <th>订单</th>
                <th>商品</th>
                <th>买家</th>
                <th>卖家</th>
                <th class="is-num">金额</th>
                <th>状态</th>
                <th>时间</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="order in recentOrders" :key="order.id">
                <td><span class="wk-order-id">#{{ order.id }}</span></td>
                <td class="wk-product-cell" :title="order.product_title">{{ order.product_title || '—' }}</td>
                <td>{{ order.buyer_name || '买家' }}</td>
                <td>{{ order.seller_name || '卖家' }}</td>
                <td class="is-num mono">¥{{ formatPrice(order.price) }}</td>
                <td><span class="wk-status" :class="order.tone">{{ order.label }}</span></td>
                <td class="mono wk-time">{{ shortDate(order.created_at) }}</td>
              </tr>
              <tr v-if="!recentOrders.length">
                <td colspan="7"><div class="wk-table-empty">暂无订单</div></td>
              </tr>
            </tbody>
          </table>
        </div>

        <footer class="wk-table-foot">
          <div><span>待确认</span><b>{{ stats.orders.pending || 0 }}</b></div>
          <div><span>已完成</span><b>{{ stats.orders.completed || 0 }}</b></div>
          <div><span>成交总额</span><b>¥{{ formatNum(Math.round(Number(stats.gmv) || 0)) }}</b></div>
        </footer>
      </article>

      <!-- 待办 + 平台动态 -->
      <div class="wk-bottom-grid">
        <article class="wk-panel wk-todo">
          <header class="wk-panel-head">
            <div>
              <h2>待办事项</h2>
              <p>需要运营跟进</p>
            </div>
            <span class="wk-count">{{ todoTotal }} 项</span>
          </header>
          <div class="wk-todo-list">
            <router-link v-for="item in todos" :key="item.label" :to="item.to" class="wk-todo-row">
              <span class="wk-todo-icon" :class="item.tone" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path :d="item.icon" /></svg>
              </span>
              <span class="wk-todo-copy"><b>{{ item.label }}</b><small>{{ item.note }}</small></span>
              <strong class="wk-todo-value" :class="{ 'is-zero': !item.value }">{{ item.value }}</strong>
            </router-link>
          </div>
          <footer class="wk-panel-foot">
            <span>数据更新于 {{ updatedAt || '—' }}</span>
            <button type="button" class="wk-text-btn" @click="load">刷新</button>
          </footer>
        </article>

        <article class="wk-panel wk-pulse-card">
          <header class="wk-panel-head">
            <div>
              <h2>平台动态</h2>
              <p>今天的运营脉搏</p>
            </div>
            <router-link to="/admin/logs" class="wk-link">操作日志</router-link>
          </header>
          <div class="wk-feed">
            <div v-for="row in feed" :key="row.label" class="wk-feed-row">
              <span class="wk-feed-dot" :class="row.tone"></span>
              <span class="wk-feed-copy"><b>{{ row.label }}</b><small>{{ row.note }}</small></span>
              <strong>{{ row.value }}</strong>
            </div>
          </div>
        </article>
      </div>

      <!-- 平台健康：整行细条，避免把右卡撑高 -->
      <section class="wk-panel wk-health-bar" aria-label="平台健康">
        <span class="wk-health-title">平台健康</span>
        <div v-for="row in health" :key="row.label" class="wk-health-metric">
          <span>{{ row.label }}</span>
          <i><em :style="{ width: row.rate + '%' }"></em></i>
          <b>{{ row.rate }}%</b>
        </div>
      </section>
    </template>
  </section>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { getStats, listOrders, getFeedbackStats } from '@/api/admin'
import { formatPrice } from '@/utils/price'

const stats = ref(null)
const recentOrders = ref([])
const feedbackStats = ref({ pending: 0, overdue: 0, replied: 0, closed: 0 })
const loading = ref(true)
const loadError = ref('')
const updatedAt = ref('')
const todayLabel = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })

const formatNum = (v) => Number(v || 0).toLocaleString('zh-CN')
const pct = (part, total) => (Number(total) ? Math.round((Number(part) / Number(total)) * 100) : 0)
const clampPct = (v) => Math.min(100, Math.max(0, Math.round(v)))
const shortDate = (value) => {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10)
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const ORDER_LABEL = {
  pending: '待确认', confirmed: '已确认', paid: '已付款', shipped: '已发货',
  completed: '已完成', cancelled: '已取消'
}
const ORDER_TONE = {
  pending: 'is-warn', confirmed: 'is-blue', paid: 'is-blue', shipped: 'is-blue',
  completed: 'is-ok', cancelled: 'is-muted'
}

const load = async () => {
  loading.value = true
  loadError.value = ''
  try {
    const [base, ordersRes, feedbackRes] = await Promise.allSettled([
      getStats(),
      listOrders({ page: 1, pageSize: 5 }),
      getFeedbackStats()
    ])
    if (base.status === 'fulfilled') stats.value = base.value
    else throw base.reason

    if (ordersRes.status === 'fulfilled') {
      recentOrders.value = (ordersRes.value.items || []).map((order) => ({
        ...order,
        label: ORDER_LABEL[order.status] || order.status,
        tone: ORDER_TONE[order.status] || 'is-muted'
      }))
    }
    if (feedbackRes.status === 'fulfilled') {
      feedbackStats.value = feedbackRes.value.stats || feedbackStats.value
    }
    updatedAt.value = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  } catch (error) {
    loadError.value = '工作台数据加载失败，请检查网络后重试。'
    console.error('获取工作台数据失败:', error)
  } finally {
    loading.value = false
  }
}

const trends = computed(() => stats.value?.trends || [])
const weekTrends = computed(() => trends.value.slice(-7))
const todayKey = (() => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
})()
const periodTotals = computed(() => trends.value.reduce((sum, row) => ({
  users: sum.users + Number(row.users || 0),
  products: sum.products + Number(row.products || 0),
  orders: sum.orders + Number(row.orders || 0),
  gmv: sum.gmv + Number(row.gmv || 0)
}), { users: 0, products: 0, orders: 0, gmv: 0 }))
const weekTotals = computed(() => weekTrends.value.reduce((sum, row) => ({
  users: sum.users + Number(row.users || 0),
  products: sum.products + Number(row.products || 0),
  orders: sum.orders + Number(row.orders || 0),
  gmv: sum.gmv + Number(row.gmv || 0)
}), { users: 0, products: 0, orders: 0, gmv: 0 }))
const weekDayTotal = (row) => Number(row.users || 0) + Number(row.products || 0) + Number(row.orders || 0)
const activityRows = [
  { key: 'users', label: '用户', color: 'var(--ad-warn)' },
  { key: 'products', label: '商品', color: 'var(--ad-accent)' },
  { key: 'orders', label: '订单', color: 'var(--ad-ok)' }
]
const todayActions = computed(() => {
  const row = weekTrends.value.find((item) => item.date === todayKey)
  return row ? weekDayTotal(row) : 0
})
const activityStyle = (value, color, key) => {
  const max = Math.max(...weekTrends.value.map((row) => Number(row[key] || 0)), 1)
  const strength = 10 + Math.round((Number(value) / max) * 26)
  return { background: `color-mix(in srgb, ${color} ${strength}%, var(--ad-data))` }
}

const kpis = computed(() => {
  const s = stats.value
  if (!s) return []
  const todayUsers = Number(s.users.today || 0)
  const todayProducts = Number(s.products.today || 0)
  const pendingOrders = Number(s.orders.pending || 0)
  return [
    {
      label: '用户总数', value: formatNum(s.users.total),
      delta: `+${todayUsers}`, trend: todayUsers > 0 ? 'is-pos' : 'is-neutral',
      note: `今日新增 ${todayUsers} 人`, to: '/admin/users'
    },
    {
      label: '在售商品', value: formatNum(s.products.available),
      delta: `+${todayProducts}`, trend: todayProducts > 0 ? 'is-pos' : 'is-neutral',
      note: `今日发布 ${todayProducts} 件`, to: '/admin/products'
    },
    {
      label: '订单总数', value: formatNum(s.orders.total),
      delta: `${pendingOrders} 待确认`, trend: pendingOrders > 0 ? 'is-neg' : 'is-neutral',
      note: `待确认订单 ${pendingOrders} 笔`, to: '/admin/orders'
    },
    {
      label: '成交总额', value: `¥${formatNum(Math.round(Number(s.gmv) || 0))}`,
      delta: '近 14 天', trend: 'is-neutral',
      note: `累计成交 ¥${formatNum(Math.round(periodTotals.value.gmv))} · ${formatNum(s.orders.total)} 笔订单`, to: '/admin/orders'
    }
  ]
})

const todoTotal = computed(() => {
  const s = stats.value
  const d = s?.disputes || {}
  return Number(d.open || 0) + Number(d.processing || 0) + Number(feedbackStats.value.pending || 0) + Number(s?.orders?.pending || 0)
})

const todos = computed(() => {
  const s = stats.value
  const d = s?.disputes || {}
  return [
    {
      label: '待处理纠纷', value: Number(d.open || 0) + Number(d.processing || 0),
      note: '冻结商品与订单跟进', to: '/admin/disputes', tone: 'is-rose',
      icon: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10ZM12 8v5M12 16h.01'
    },
    {
      label: '待回复反馈', value: Number(feedbackStats.value.pending || 0),
      note: feedbackStats.value.overdue ? `${feedbackStats.value.overdue} 条已超时` : '用户工单待响应',
      to: '/admin/feedback', tone: 'is-blue',
      icon: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z'
    },
    {
      label: '待确认订单', value: Number(s?.orders?.pending || 0),
      note: '等待买卖双方确认', to: '/admin/orders', tone: 'is-amber',
      icon: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 6v6l4 2'
    }
  ]
})

const ORDER_FLOW = [
  { key: 'pending', label: '待确认', tone: 'is-warn', color: 'var(--ad-warn)' },
  { key: 'confirmed', label: '已确认', tone: 'is-blue', color: 'var(--ad-accent)' },
  { key: 'paid', label: '已付款', tone: 'is-blue', color: 'var(--ad-accent)' },
  { key: 'shipped', label: '已发货', tone: 'is-blue', color: 'var(--ad-accent)' },
  { key: 'completed', label: '已完成', tone: 'is-green', color: 'var(--ad-ok)' },
  { key: 'cancelled', label: '已取消', tone: 'is-muted', color: 'var(--ad-ink-3)' }
]

const orderBreakdown = computed(() => {
  const o = stats.value?.orders || {}
  const total = Number(o.total || 0)
  return ORDER_FLOW
    .map((item) => ({ ...item, value: Number(o[item.key] || 0) }))
    .filter((item) => item.value > 0)
    .map((item) => ({ ...item, percent: total ? (item.value / total) * 100 : 0 }))
})

const orderDonutStyle = computed(() => {
  const total = Number(stats.value?.orders?.total || 0)
  if (!total || !orderBreakdown.value.length) return 'conic-gradient(var(--ad-line) 0 100%)'
  let cursor = 0
  const stops = orderBreakdown.value.map((row) => {
    const start = cursor
    cursor += row.percent
    return `${row.color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`
  })
  return `conic-gradient(${stops.join(', ')})`
})

const PRODUCT_FLOW = [
  { key: 'available', label: '在售', tone: 'is-blue' },
  { key: 'reserved', label: '预留', tone: 'is-amber' },
  { key: 'sold', label: '已售', tone: 'is-green' },
  { key: 'removed', label: '已下架', tone: 'is-muted' }
]

const productMix = computed(() => {
  const p = stats.value?.products || {}
  const total = Number(p.total || 0)
  return PRODUCT_FLOW
    .map((item) => ({ ...item, value: Number(p[item.key] || 0) }))
    .filter((item) => item.value > 0)
    .map((item) => ({ ...item, percent: total ? (item.value / total) * 100 : 0 }))
})

const feed = computed(() => {
  const s = stats.value
  if (!s) return []
  return [
    { label: '新增用户', note: '今日完成注册', value: `+${s.users.today}`, tone: 'is-blue' },
    { label: '新增商品', note: '今日发布商品', value: `+${s.products.today}`, tone: 'is-green' },
    { label: '会话消息', note: '今日站内消息', value: formatNum(s.trends?.at(-1)?.messages || 0), tone: 'is-violet' },
    { label: '用户反馈', note: '待回复工单', value: formatNum(feedbackStats.value.pending || 0), tone: 'is-amber' }
  ]
})

const health = computed(() => {
  const s = stats.value
  if (!s) return []
  return [
    { label: '商品在售率', rate: clampPct(pct(s.products.available, s.products.total)) },
    { label: '订单完成率', rate: clampPct(pct(s.orders.completed, s.orders.total)) },
    { label: '评价覆盖率', rate: clampPct(pct(s.reviews, s.orders.completed || s.orders.total)) }
  ]
})

const onRefresh = () => load()
onMounted(() => {
  load()
  window.addEventListener('admin:refresh', onRefresh)
})
onBeforeUnmount(() => window.removeEventListener('admin:refresh', onRefresh))
</script>

<style scoped>
/* ============================================================
   Workbench — 指标先行 · 图表 2:1 · 满宽数据表 · 昼夜玻璃
   ============================================================ */
.workbench { display: grid; gap: 24px; }

/* 概览行 */
.wk-overview { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 20px; }
.wk-overview p { margin: 0; color: var(--ad-ink-3); font-size: 11px; letter-spacing: .02em; }
.wk-overview-meta { display: flex; align-items: center; gap: 10px; color: var(--ad-ink-3); font-size: 11px; }
.wk-overview-refresh {
  display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 8px;
  border: 0; border-radius: 8px; background: transparent; color: var(--ad-ink-2);
  font: inherit; font-size: 11px; cursor: pointer; transition: background-color .16s ease, color .16s ease;
}
.wk-overview-refresh:hover { background: var(--ad-hover); color: var(--ad-accent-ink); }

/* 基础面板：玻璃壳 */
.wk-panel {
  min-width: 0;
  border: 1px solid var(--ad-line);
  border-radius: 12px;
  background: var(--ad-surface);
  box-shadow: var(--ad-shadow);
  backdrop-filter: blur(var(--ad-glass-blur)) saturate(150%);
  -webkit-backdrop-filter: blur(var(--ad-glass-blur)) saturate(150%);
}
.wk-panel-head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 16px;
  padding: 16px 16px 0;
}
.wk-panel-head h2 { margin: 0; color: var(--ad-ink); font-size: 20px; line-height: 1.3; font-weight: 600; letter-spacing: -.01em; }
.wk-panel-head p { margin: 4px 0 0; color: var(--ad-ink-3); font-size: 11px; line-height: 1.5; }
.wk-link { color: var(--ad-accent-ink); font-size: 12px; text-decoration: none; white-space: nowrap; }
.wk-link:hover { text-decoration: underline; }
.wk-count { color: var(--ad-ink-3); font-size: 11px; white-space: nowrap; }

/* 数据内层：永远实底、不模糊 */
.wk-well { background: var(--ad-data); border: 1px solid var(--ad-line); border-radius: 8px; backdrop-filter: none; -webkit-backdrop-filter: none; }

/* KPI：名称 + 芯片 / 数字 / 说明 */
.wk-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.wk-kpi {
  display: flex; flex-direction: column; min-width: 0; min-height: 138px;
  padding: 20px; border: 1px solid var(--ad-line); border-radius: 12px;
  background: var(--ad-surface); color: var(--ad-ink); text-decoration: none;
  box-shadow: var(--ad-shadow);
  backdrop-filter: blur(var(--ad-glass-blur)) saturate(150%);
  -webkit-backdrop-filter: blur(var(--ad-glass-blur)) saturate(150%);
  transition: border-color .16s ease, box-shadow .16s ease, transform .12s ease, background-color .16s ease;
  animation: wk-scale .4s var(--mg-ease-out) both;
}
.wk-kpi:nth-child(2) { animation-delay: .05s; }
.wk-kpi:nth-child(3) { animation-delay: .1s; }
.wk-kpi:nth-child(4) { animation-delay: .15s; }
.wk-kpi:hover { transform: translateY(-2px); box-shadow: var(--ad-shadow-hover); }
.wk-kpi:hover .wk-kpi-label { color: var(--ad-ink); }
.wk-kpi-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.wk-kpi-label { color: var(--ad-ink-2); font-size: 13px; font-weight: 500; transition: color .16s ease; }
.wk-delta {
  display: inline-flex; align-items: center; height: 22px; padding: 2px 8px;
  border-radius: 8px; font-size: 11px; font-weight: 500; line-height: 1;
  white-space: nowrap; font-variant-numeric: tabular-nums;
}
.wk-delta.is-pos { background: rgb(16 185 129 / .10); color: var(--ad-ok); }
.wk-delta.is-neg { background: rgb(239 68 68 / .10); color: var(--ad-danger); }
.wk-delta.is-neutral { background: var(--ad-surface-2); color: var(--ad-ink-2); }
.wk-kpi-value {
  margin-top: 14px; color: var(--ad-ink); font-family: var(--mg-mono);
  font-size: 36px; line-height: 1.15; font-weight: 700; letter-spacing: -.02em;
  font-variant-numeric: tabular-nums; white-space: nowrap;
}
.wk-kpi-note { margin-top: 10px; color: var(--ad-ink-3); font-size: 11px; line-height: 1.4; }

/* 图表区 2:1 */
.wk-chart-grid { display: grid; grid-template-columns: minmax(0, 2fr) minmax(320px, 1fr); gap: 16px; align-items: stretch; }
.wk-chart-panel { height: 320px; display: flex; flex-direction: column; overflow: hidden; animation: wk-fade .3s var(--mg-ease-out) both; }
.wk-chart-panel:nth-child(2) { animation-delay: .05s; }
.wk-well { min-height: 0; }
.wk-activity-wrap { flex: 1; margin: 12px 16px 16px; padding: 12px 14px; display: flex; flex-direction: column; }
.wk-activity { flex: 1; display: flex; flex-direction: column; justify-content: center; min-height: 0; }
.wk-activity-head, .wk-activity-row { display: grid; grid-template-columns: 54px repeat(7, minmax(0, 1fr)); align-items: center; gap: 8px; }
.wk-activity-head span { padding-bottom: 8px; color: var(--ad-ink-3); font-size: 10px; text-align: center; white-space: nowrap; }
.wk-activity-head span.is-today { color: var(--ad-accent-ink); font-weight: 600; }
.wk-activity-row { margin-top: 8px; }
.wk-activity-label { display: inline-flex; align-items: center; gap: 6px; color: var(--ad-ink-2); font-size: 11px; }
.wk-activity-label i { width: 6px; height: 6px; border-radius: 50%; flex: none; }
.wk-activity-cell {
  height: 40px; display: grid; place-items: center; border-radius: 8px;
  background: var(--ad-surface-soft); color: var(--ad-ink); font-size: 13px; font-weight: 500;
  font-variant-numeric: tabular-nums; transition: background .2s ease, box-shadow .2s ease;
}
.wk-activity-cell.is-zero { color: var(--ad-ink-3); font-weight: 400; }
.wk-activity-cell.is-today:not(.is-zero) { box-shadow: inset 0 0 0 1px var(--ad-accent-line); }
.wk-zero-dot { width: 4px; height: 4px; border-radius: 50%; background: var(--ad-line); font-style: normal; }
.wk-activity-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--ad-line);
  color: var(--ad-ink-3); font-size: 10px;
}
.wk-activity-foot b { color: var(--ad-ink); font-weight: 600; font-variant-numeric: tabular-nums; }
.wk-legend { display: flex; align-items: center; gap: 12px; padding-top: 5px; color: var(--ad-ink-3); font-size: 10px; white-space: nowrap; }
.wk-legend span { display: inline-flex; align-items: center; gap: 5px; }
.wk-legend i { width: 6px; height: 6px; border-radius: 50%; }
.wk-legend .is-user, .wk-mix-legend .is-user { background: var(--ad-warn); }
.wk-legend .is-product, .wk-mix-legend .is-product { background: var(--ad-accent); }
.wk-legend .is-order, .wk-mix-legend .is-order { background: var(--ad-ok); }

/* 订单结构 */
.wk-structure-well { flex: 1; margin: 12px 16px 16px; padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; justify-content: space-between; }
.wk-donut-row { display: flex; align-items: center; gap: 20px; min-height: 0; }
.wk-donut {
  position: relative; width: 126px; height: 126px; flex: none; border-radius: 50%;
  display: grid; place-items: center;
}
.wk-donut::before { content: ""; position: absolute; inset: 14px; border-radius: 50%; background: var(--ad-data); }
.wk-donut span { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; gap: 2px; }
.wk-donut b { color: var(--ad-ink); font-family: var(--mg-mono); font-size: 24px; line-height: 1; font-weight: 600; }
.wk-donut small { color: var(--ad-ink-3); font-size: 9px; white-space: nowrap; }
.wk-structure-legend { flex: 1; min-width: 0; display: grid; gap: 8px; }
.wk-structure-legend > div { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.wk-structure-legend span { display: inline-flex; align-items: center; gap: 7px; color: var(--ad-ink-2); font-size: 11px; white-space: nowrap; }
.wk-structure-legend i { width: 7px; height: 7px; border-radius: 50%; }
.wk-structure-legend i.is-blue { background: var(--ad-accent); }
.wk-structure-legend i.is-warn { background: var(--ad-warn); }
.wk-structure-legend i.is-ok { background: var(--ad-ok); }
.wk-structure-legend i.is-muted { background: var(--ad-ink-3); }
.wk-structure-legend b { color: var(--ad-ink); font-family: var(--mg-mono); font-size: 12px; font-weight: 500; }
.wk-product-mix { flex: none; }
.wk-product-mix-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; color: var(--ad-ink-2); font-size: 11px; }
.wk-product-mix-head small { color: var(--ad-ink-3); font-size: 10px; }
.wk-mix-bar { display: flex; width: 100%; height: 8px; margin-top: 8px; border-radius: 4px; overflow: hidden; background: var(--ad-surface-2); }
.wk-mix-bar i { display: block; height: 100%; }
.wk-mix-legend { display: flex; flex-wrap: wrap; gap: 8px 12px; margin-top: 8px; color: var(--ad-ink-3); font-size: 10px; }
.wk-mix-legend span { display: inline-flex; align-items: center; gap: 5px; }
.wk-mix-legend i { width: 5px; height: 5px; border-radius: 50%; }
.wk-mix-bar .is-blue, .wk-mix-legend .is-blue { background: var(--ad-accent); }
.wk-mix-bar .is-amber, .wk-mix-legend .is-amber { background: var(--ad-warn); }
.wk-mix-bar .is-green, .wk-mix-legend .is-green { background: var(--ad-ok); }
.wk-mix-bar .is-muted, .wk-mix-legend .is-muted { background: var(--ad-ink-3); }

/* 满宽订单表 */
.wk-orders-panel { animation: wk-fade .3s var(--mg-ease-out) .1s both; }
.wk-table-wrap { margin: 12px 16px 0; border: 1px solid var(--ad-line); border-radius: 8px; background: var(--ad-data); overflow-x: auto; }
.wk-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.wk-table th {
  height: 36px; padding: 0 14px; border-bottom: 1px solid var(--ad-line);
  background: var(--ad-surface-soft); color: var(--ad-ink-3);
  font-size: 11px; font-weight: 500; letter-spacing: .04em; text-transform: uppercase;
  text-align: left; white-space: nowrap;
}
.wk-table td { height: 44px; padding: 7px 14px; border-bottom: 1px solid var(--ad-line); color: var(--ad-ink-2); line-height: 1.4; white-space: nowrap; }
.wk-table tbody tr:hover td { background: var(--ad-hover); }
.wk-table tbody tr:last-child td { border-bottom: 0; }
.wk-table th.is-num, .wk-table td.is-num { text-align: right; }
.wk-table td.mono { font-family: var(--mg-mono); font-size: 12px; font-variant-numeric: tabular-nums; }
.wk-order-id { color: var(--ad-accent-ink); font-family: var(--mg-mono); font-size: 11px; }
.wk-product-cell { max-width: 260px; overflow: hidden; text-overflow: ellipsis; color: var(--ad-ink); }
.wk-time { color: var(--ad-ink-3) !important; }
.wk-status { display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 8px; font-size: 11px; font-weight: 500; line-height: 1; }
.wk-status.is-blue { background: var(--ad-accent-soft); color: var(--ad-accent-ink); }
.wk-status.is-ok { background: rgb(16 185 129 / .10); color: var(--ad-ok); }
.wk-status.is-warn { background: rgb(245 158 11 / .10); color: var(--ad-warn); }
.wk-status.is-rose { background: rgb(239 68 68 / .10); color: var(--ad-danger); }
.wk-status.is-muted { background: var(--ad-surface-2); color: var(--ad-ink-3); }
.wk-table-empty { padding: 24px 0; text-align: center; color: var(--ad-ink-3); font-size: 12px; }
.wk-table-foot {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px;
  margin: 12px 16px 16px; border: 1px solid var(--ad-line); border-radius: 8px; overflow: hidden; background: var(--ad-line);
}
.wk-table-foot > div { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; padding: 10px 14px; background: var(--ad-data); }
.wk-table-foot span { color: var(--ad-ink-3); font-size: 10px; }
.wk-table-foot b { color: var(--ad-ink); font-family: var(--mg-mono); font-size: 13px; font-weight: 500; }

/* 底部双栏 */
.wk-bottom-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: stretch; }
.wk-todo, .wk-pulse-card { display: flex; flex-direction: column; animation: wk-fade .3s var(--mg-ease-out) .15s both; }
.wk-pulse-card { padding-bottom: 12px; }
.wk-todo-list { display: flex; flex-direction: column; gap: 1px; margin: 12px 16px 0; border: 1px solid var(--ad-line); border-radius: 8px; overflow: hidden; background: var(--ad-line); }
.wk-todo-row { display: flex; align-items: center; gap: 12px; min-height: 54px; padding: 9px 12px; background: var(--ad-data); text-decoration: none; }
.wk-todo-row:hover { background: var(--ad-hover); }
.wk-todo-icon { width: 30px; height: 30px; flex: none; display: grid; place-items: center; border-radius: 8px; background: var(--ad-surface-2); color: var(--ad-ink-2); }
.wk-todo-icon svg { width: 16px; height: 16px; }
.wk-todo-icon.is-rose { background: rgb(239 68 68 / .10); color: var(--ad-danger); }
.wk-todo-icon.is-blue { background: var(--ad-accent-soft); color: var(--ad-accent); }
.wk-todo-icon.is-amber { background: rgb(245 158 11 / .10); color: var(--ad-warn); }
.wk-todo-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.wk-todo-copy b { color: var(--ad-ink); font-size: 12px; font-weight: 500; }
.wk-todo-copy small { color: var(--ad-ink-3); font-size: 10px; }
.wk-todo-value { margin-left: auto; color: var(--ad-ink); font-family: var(--mg-mono); font-size: 16px; font-weight: 500; }
.wk-todo-value.is-zero { color: var(--ad-ink-3); }
.wk-panel-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: auto; padding: 12px 16px 14px; color: var(--ad-ink-3); font-size: 10px; }
.wk-text-btn { border: 0; background: transparent; color: var(--ad-accent-ink); font: inherit; font-size: 11px; cursor: pointer; }
.wk-text-btn:hover { text-decoration: underline; }

/* 动态 + 健康 */
.wk-feed { display: grid; gap: 1px; margin: 12px 16px 0; border: 1px solid var(--ad-line); border-radius: 8px; overflow: hidden; background: var(--ad-line); }
.wk-feed-row { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 8px 12px; background: var(--ad-data); }
.wk-feed-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--ad-accent); flex: none; }
.wk-feed-dot.is-green { background: var(--ad-ok); }
.wk-feed-dot.is-violet { background: var(--ad-accent-2); }
.wk-feed-dot.is-amber { background: var(--ad-warn); }
.wk-feed-copy { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.wk-feed-copy b { color: var(--ad-ink); font-size: 12px; font-weight: 500; }
.wk-feed-copy small { color: var(--ad-ink-3); font-size: 10px; }
.wk-feed-row strong { margin-left: auto; color: var(--ad-ink); font-family: var(--mg-mono); font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; }
.wk-health-bar {
  display: grid;
  grid-template-columns: 96px repeat(3, minmax(0, 1fr));
  align-items: center;
  gap: 20px;
  margin-top: 16px;
  padding: 14px 18px;
}
.wk-health-title { color: var(--ad-ink); font-size: 13px; font-weight: 600; white-space: nowrap; }
.wk-health-metric { display: grid; grid-template-columns: 70px minmax(0, 1fr) 36px; align-items: center; gap: 10px; color: var(--ad-ink-3); font-size: 11px; }
.wk-health-metric i { height: 6px; border-radius: 3px; background: var(--ad-surface-2); font-style: normal; overflow: hidden; }
.wk-health-metric em { display: block; height: 100%; border-radius: 3px; background: var(--ad-accent); font-style: normal; }
.wk-health-metric b { text-align: right; color: var(--ad-ink-2); font-family: var(--mg-mono); font-size: 11px; font-weight: 500; }

/* 空 / 错误 / 加载 */
.wk-empty { padding: 20px 0; text-align: center; color: var(--ad-ink-3); font-size: 12px; }
.wk-error { display: grid; place-items: center; gap: 12px; min-height: 320px; border: 1px solid var(--ad-line); border-radius: 12px; background: var(--ad-surface); color: var(--ad-ink-3); font-size: 13px; }
.wk-btn { border: 1px solid var(--ad-line); border-radius: 8px; background: var(--ad-surface); color: var(--ad-ink-2); cursor: pointer; }
.wk-skeleton { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.sk-card, .sk-chart, .sk-row { border: 1px solid var(--ad-line); border-radius: 12px; background: var(--ad-surface-soft); animation: wk-pulse 1.4s ease-in-out infinite; }
.sk-card { height: 138px; }
.sk-chart { grid-column: span 2; height: 320px; }
.sk-row { grid-column: span 2; height: 260px; }

/* 动画：只动 opacity / transform */
@keyframes wk-fade { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@keyframes wk-scale { from { opacity: 0; transform: scale(.965); } to { opacity: 1; transform: none; } }
@keyframes wk-pulse { 0%, 100% { opacity: .65; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .wk-kpi, .wk-chart-panel, .wk-todo, .wk-pulse-card, .wk-orders-panel { animation: none !important; }
  .wk-kpi:hover { transform: none; }
}

/* 响应式：1280 图表单列 + KPI 2；1024 图标栏；760 单列 */
@media (max-width: 1280px) {
  .wk-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .wk-chart-grid { grid-template-columns: minmax(0, 1fr); }
  .wk-chart-panel { height: 320px; }
}
@media (max-width: 960px) {
  .wk-bottom-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 760px) {
  .wk-kpis { grid-template-columns: minmax(0, 1fr); }
  .wk-overview { align-items: flex-start; }
  .wk-overview-meta > span { display: none; }
  .wk-kpi { min-height: 118px; padding: 16px; }
  .wk-kpi-value { margin-top: 10px; font-size: 30px; }
  .wk-chart-panel { height: 300px; }
  .wk-panel-head { padding: 14px 14px 0; }
  .wk-panel-head h2 { font-size: 18px; }
  .wk-activity-wrap { margin: 10px 12px 12px; padding: 10px; }
  .wk-activity-head, .wk-activity-row { grid-template-columns: 44px repeat(7, minmax(0, 1fr)); gap: 4px; }
  .wk-activity-cell { height: 32px; font-size: 11px; }
  .wk-legend { display: none; }
  .wk-structure-well { margin: 10px 12px 12px; padding: 12px; }
  .wk-donut { width: 108px; height: 108px; }
  .wk-donut b { font-size: 21px; }
  .wk-table-wrap, .wk-table-foot { margin-left: 12px; margin-right: 12px; }
  .wk-table th, .wk-table td { padding-left: 10px; padding-right: 10px; }
  .wk-table-foot > div { flex-direction: column; align-items: flex-start; gap: 3px; padding: 9px 10px; }
  .wk-todo-list, .wk-feed { margin-left: 12px; margin-right: 12px; }
  .wk-panel-foot { padding-left: 12px; padding-right: 12px; }
  .wk-health-bar { grid-template-columns: 1fr; gap: 10px; padding: 14px 12px; }
}
@media (max-width: 480px) {
  .workbench { gap: 16px; }
  .wk-health-bar { padding: 12px; }
  .wk-panel-head { gap: 10px; }
  .wk-panel-head h2 { font-size: 17px; }
  .wk-activity-head, .wk-activity-row { grid-template-columns: 36px repeat(7, minmax(0, 1fr)); gap: 3px; }
  .wk-activity-cell { height: 28px; border-radius: 6px; font-size: 10px; }
  .wk-activity-label { font-size: 10px; gap: 4px; }
  .wk-activity-label i { width: 5px; height: 5px; }
  .wk-donut-row { gap: 14px; }
  .wk-donut { width: 96px; height: 96px; }
  .wk-donut::before { inset: 11px; }
  .wk-structure-legend > div { gap: 6px; }
  .wk-table-foot { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
