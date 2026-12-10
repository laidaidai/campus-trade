<template>
  <section class="page-enter dash">
    <header class="page-head">
      <div>
        <h1>工作台</h1>
        <p class="dash-sub">{{ todayLabel }} · 更新于 {{ updatedAt || '—' }}</p>
      </div>
      <div class="head-tools">
        <AdminButton type="button" class="btn-ghost" :disabled="loading" @click="load">刷新</AdminButton>
      </div>
    </header>

    <div v-if="loading" class="dash-skeleton" aria-label="正在加载工作台">
      <div v-for="i in 4" :key="i" class="dash-sk"></div>
      <div class="dash-sk is-wide"></div>
      <div class="dash-sk"></div>
    </div>

    <div v-else-if="loadError" class="panel dash-error">
      <p>{{ loadError }}</p>
      <AdminButton type="button" class="btn-ghost" @click="load">重新加载</AdminButton>
    </div>

    <template v-else-if="stats">
      <!-- 一个重要数字 + 贴边迷你走势：涨跌看一眼就够，不单独占一张大图 -->
      <div class="dash-kpis">
        <router-link v-for="item in kpis" :key="item.key" :to="item.to" class="panel dash-kpi" :class="`kpi--${item.key}`">
          <span class="dash-label">{{ item.label }}</span>
          <strong class="dash-big">{{ item.value }}</strong>
          <span class="dash-spark" aria-hidden="true">
            <svg viewBox="0 0 100 30" preserveAspectRatio="none">
              <path class="dash-spark-area" :d="item.area" />
              <path :d="item.path" vector-effect="non-scaling-stroke" />
            </svg>
            <i :style="{ top: item.dotTop + '%' }"></i>
          </span>
          <span class="dash-delta" :class="item.tone">{{ item.delta }}</span>
        </router-link>
      </div>

      <!-- 一周节奏：一行一类动作、一格一天，颜色深浅就是量的大小 -->
      <div class="dash-row">
        <article class="panel dash-card span-8">
          <header class="panel-head">
            <h2>{{ weekTitle }}</h2>
            <router-link to="/admin/logs" class="dash-more">日志</router-link>
          </header>

          <div class="dash-activity">
            <div class="dash-activity-head">
              <span></span>
              <span v-for="row in weekTrends" :key="row.date" :class="{ 'is-today': row.date === todayKey }">{{ row.label }}</span>
            </div>
            <div v-for="row in activityRows" :key="row.key" class="dash-activity-row">
              <span class="dash-activity-label"><i :style="{ background: `var(${row.tone})` }"></i>{{ row.label }}</span>
              <span
                v-for="day in weekTrends"
                :key="day.date"
                class="dash-activity-cell"
                :class="{ 'is-zero': !day[row.key], 'is-today': day.date === todayKey }"
                :style="day[row.key] ? activityStyle(day[row.key], row.key, row.tone) : null"
              ><template v-if="day[row.key]">{{ day[row.key] }}</template><i v-else class="dash-zero-dot"></i></span>
            </div>
            <p class="dash-activity-foot">今天共 <b>{{ todayActions }}</b> 条运营动作，过去 7 天合计 {{ formatNum(weekTotal) }} 条</p>
          </div>
        </article>

        <article class="panel dash-card span-4">
          <header class="panel-head">
            <h2>{{ orderTitle }}</h2>
            <router-link to="/admin/orders" class="dash-more">订单</router-link>
          </header>
          <ul v-if="orderRank.length" class="dash-rank">
            <li v-for="row in orderRank" :key="row.key">
              <span class="dash-rank-name">{{ row.label }}</span>
              <span class="dash-rank-bar"><i :class="{ 'is-top': row.isTop }" :style="{ width: row.width + '%' }"></i></span>
              <b>{{ row.value }}</b>
            </li>
          </ul>
        </article>
      </div>

      <!-- 14 个时间点的走势用折线；类目是互相独立的项，比大小 -->
      <div class="dash-row">
        <article class="panel dash-card span-8">
          <header class="panel-head">
            <h2>{{ gmvTitle }}</h2>
            <router-link to="/admin/orders" class="dash-more">订单</router-link>
          </header>
          <div
            class="dash-plot"
            :class="{ 'is-empty': !gmvPeak }"
            role="img"
            aria-label="近 14 天成交额走势"
            @pointermove="onPlotMove"
            @pointerleave="hoverIndex = null"
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <path class="dash-plot-area" :d="gmvArea" />
              <path class="dash-plot-line" :d="gmvLine" vector-effect="non-scaling-stroke" />
            </svg>
            <p v-if="!gmvPeak" class="dash-plot-empty">每天都是 ¥0</p>
            <span v-if="gmvPeak" class="dash-plot-peak" :style="gmvPeakStyle">
              ¥{{ formatNum(gmvPeak.gmv) }} · {{ gmvPeak.label }}
            </span>
            <template v-if="hoverPoint">
              <i class="dash-plot-guide" :style="{ left: pointX(hoverIndex) + '%' }"></i>
              <div class="dash-plot-tip" :style="tipStyle">
                <b>{{ hoverPoint.label }}</b>
                <span>成交 ¥{{ formatNum(hoverPoint.gmv) }}</span>
                <span>订单 {{ hoverPoint.orders }} 笔</span>
              </div>
            </template>
          </div>
          <div class="dash-axis">
            <span>{{ trends[0]?.label }}</span>
            <span>{{ trends[Math.floor(trends.length / 2)]?.label }}</span>
            <span>{{ trends.at(-1)?.label }}</span>
          </div>
        </article>

        <article class="panel dash-card span-4">
          <header class="panel-head">
            <h2>{{ categoryTitle }}</h2>
            <router-link to="/admin/products" class="dash-more">商品</router-link>
          </header>
          <ul v-if="categoryRank.length" class="dash-rank">
            <li v-for="row in categoryRank" :key="row.category">
              <span class="dash-rank-name">{{ row.category }}</span>
              <span class="dash-rank-bar"><i :class="{ 'is-top': row.isTop }" :style="{ width: row.width + '%' }"></i></span>
              <b>{{ row.count }}</b>
            </li>
          </ul>
          <p v-else class="dash-empty-note">上架商品后，这里按类目列出在售数量排行。</p>
          <p v-if="categoryRest" class="dash-note">另有 {{ categoryRest }} 件在售商品未进入前 {{ categoryRank.length }} 个类目</p>
        </article>
      </div>

      <!-- 组成用分段条；纠纷是三个有先后的阶段；只有总量的一排数字 -->
      <div class="dash-row">
        <article class="panel dash-card span-4">
          <header class="panel-head">
            <h2>{{ productTitle }}</h2>
            <router-link to="/admin/products" class="dash-more">商品</router-link>
          </header>
          <div v-if="productSegs.length" class="dash-seg">
            <i v-for="seg in productSegs" :key="seg.key" :style="{ width: seg.percent + '%', background: seg.color }"></i>
          </div>
          <p v-else class="dash-empty-note">平台还没有商品，在售、预留、已售、已下架的占比暂时为空。</p>
          <ul v-if="productSegs.length" class="dash-seg-list">
            <li v-for="seg in productSegs" :key="seg.key">
              <i :style="{ background: seg.color }"></i>
              <span>{{ seg.label }}</span>
              <b>{{ seg.value }}</b>
              <em>{{ seg.percent }}%</em>
            </li>
          </ul>
        </article>

        <article class="panel dash-card span-4">
          <header class="panel-head">
            <h2>{{ disputeTitle }}</h2>
            <router-link to="/admin/disputes" class="dash-more">纠纷</router-link>
          </header>
          <ol class="dash-steps">
            <li v-for="step in disputeSteps" :key="step.key" :class="`is-${step.state}`">
              <span class="dash-step-dot"></span>
              <b>{{ step.value }}</b>
              <span class="dash-step-name">{{ step.label }}</span>
            </li>
          </ol>
        </article>

        <article class="panel dash-card span-4">
          <header class="panel-head">
            <h2>平台总量</h2>
          </header>
          <dl class="dash-facts">
            <div v-for="fact in facts" :key="fact.label">
              <dt class="dash-label">{{ fact.label }}</dt>
              <dd>{{ fact.value }}</dd>
            </div>
          </dl>
        </article>
      </div>

      <!-- 明细与入口：表格和清单，不画图 -->
      <div class="dash-row">
        <article class="panel dash-card span-4">
          <header class="panel-head">
            <h2>需要跟进</h2>
            <span class="dash-count">{{ todoTotal }} 项</span>
          </header>
          <ul class="dash-todo">
            <li v-for="item in todos" :key="item.label">
              <router-link :to="item.to">
                <span>{{ item.label }}</span>
                <b :class="{ 'is-alert': item.value > 0 }">{{ item.value }}</b>
              </router-link>
            </li>
          </ul>
        </article>

        <article class="panel dash-card span-8">
          <header class="panel-head">
            <h2>最近订单</h2>
            <router-link to="/admin/orders" class="dash-more">全部</router-link>
          </header>
          <div class="dash-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th>订单</th>
                  <th>商品</th>
                  <th>买家</th>
                  <th>卖家</th>
                  <th>金额</th>
                  <th>状态</th>
                  <th>时间</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="order in recentOrders" :key="order.id">
                  <td>#{{ order.id }}</td>
                  <td class="dash-cell-title" :title="order.product_title">{{ order.product_title || '—' }}</td>
                  <td>{{ order.buyer_name || '—' }}</td>
                  <td>{{ order.seller_name || '—' }}</td>
                  <td>¥{{ formatPrice(order.price) }}</td>
                  <td><span class="chip"><i class="dot" :class="order.dot"></i>{{ order.label }}</span></td>
                  <td>{{ shortDate(order.created_at) }}</td>
                </tr>
                <tr v-if="!recentOrders.length">
                  <td colspan="7" class="dash-empty">暂无订单</td>
                </tr>
              </tbody>
            </table>
          </div>
        </article>
      </div>
    </template>
  </section>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { getStats, listOrders, getFeedbackStats } from '@/api/admin'
import { formatPrice } from '@/utils/price'
import AdminButton from '@/components/admin/AdminButton.vue'

/* 形状按「这组数据想说的话」定：
   四个总量 + 涨跌 → 大数字配迷你走势；一周节奏 → 一格一天的深浅格（3 行 × 7 列）；
   14 天成交额 → 折线（12 点以上主角就是趋势）；订单状态 / 在售类目 → 横向排行条；
   商品四态 → 分段条（加起来是整体）；纠纷三阶段 → 节点圆点。 */

const stats = ref(null)
const recentOrders = ref([])
const feedbackStats = ref({ pending: 0 })
const loading = ref(true)
const loadError = ref('')
const updatedAt = ref('')
const hoverIndex = ref(null)
const todayLabel = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })

const formatNum = (v) => Number(v || 0).toLocaleString('zh-CN')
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
const ORDER_DOT = {
  pending: 'dot--amber', confirmed: 'dot--blue', paid: 'dot--blue', shipped: 'dot--blue',
  completed: 'dot--green', cancelled: 'dot--gray'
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
        dot: ORDER_DOT[order.status] || 'dot--gray'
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
const series = (key) => trends.value.map((row) => Number(row[key] || 0))

/* ---------- 迷你走势：0..100 × 0..28 坐标系，线宽靠 non-scaling-stroke 保持 ---------- */
const spark = (values) => {
  const max = Math.max(...values, 1)
  const last = values.at(-1) || 0
  const y = (v) => 21 - (v / max) * 15
  const pt = (v, i) => [
    values.length <= 1 ? 50 : (i / (values.length - 1)) * 100,
    y(v)
  ]
  // 相邻点取中点做控制点，得到穿过各点的平滑折线
  const pts = values.map(pt)
  let d = `M${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]
    const [x1, y1] = pts[i]
    const cx = (x0 + x1) / 2
    d += ` C${cx.toFixed(2)} ${y0.toFixed(2)} ${cx.toFixed(2)} ${y1.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`
  }
  const area = `${d} L${pts.at(-1)[0].toFixed(2)} 30 L${pts[0][0].toFixed(2)} 30 Z`
  return { path: d, area, dotTop: (y(last) / 30) * 100 }
}

const kpis = computed(() => {
  const s = stats.value
  if (!s) return []
  const today = trends.value.at(-1) || {}
  const build = (key, label, value, raw, deltaValue, prefix, to) => {
    const values = series(raw)
    const { path, area, dotTop } = spark(values)
    return {
      key, label, value, to, path, area, dotTop,
      delta: `${prefix}${formatNum(deltaValue)}`,
      tone: Number(deltaValue) > 0 ? 'is-up' : 'is-flat'
    }
  }
  return [
    build('gmv', '成交总额', `¥${formatNum(Math.round(Number(s.gmv) || 0))}`, 'gmv', Math.round(Number(today.gmv || 0)), '今日 +¥', '/admin/orders'),
    build('orders', '订单总数', formatNum(s.orders.total), 'orders', Number(today.orders || 0), '今日 +', '/admin/orders'),
    build('products', '在售商品', formatNum(s.products.available), 'products', Number(s.products.today || 0), '今日 +', '/admin/products'),
    build('users', '用户总数', formatNum(s.users.total), 'users', Number(s.users.today || 0), '今日 +', '/admin/users')
  ]
})

/* ---------- 一周节奏 ---------- */
const weekTrends = computed(() => trends.value.slice(-7))
const todayKey = (() => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
})()
const countKeys = ['orders', 'products', 'users']
const dayTotal = (row) => countKeys.reduce((sum, key) => sum + Number(row[key] || 0), 0)
/* 同一主色的三档深浅：订单最重要最深，用户最轻 */
const activityRows = [
  { key: 'orders', label: '订单', tone: '--dk-2' },
  { key: 'products', label: '商品', tone: '--dk-3' },
  { key: 'users', label: '用户', tone: '--dk-4' }
]
const weekTotal = computed(() => weekTrends.value.reduce((sum, row) => sum + dayTotal(row), 0))
const todayActions = computed(() => {
  const row = weekTrends.value.find((item) => item.date === todayKey)
  return row ? dayTotal(row) : 0
})
const weekTitle = computed(() => {
  if (!weekTotal.value) return '近 7 天还没有新的运营动作'
  const today = todayActions.value
  if (!today) return `近 7 天 ${weekTotal.value} 条运营动作，今天还没有新增`
  return `近 7 天 ${weekTotal.value} 条运营动作，今天 ${today} 条`
})
/* 格子底色 = 主色按「占本行最大值多少」混进卡片底，最多三成，保证数字仍可读 */
const activityStyle = (value, key, tone) => {
  const max = Math.max(...weekTrends.value.map((row) => Number(row[key] || 0)), 1)
  const strength = 8 + Math.round((Number(value) / max) * 22)
  return { background: `color-mix(in srgb, var(${tone}) ${strength}%, var(--ad-data))` }
}

/* ---------- 折线 ---------- */
const gmvValues = computed(() => series('gmv'))
const pointX = (i) => (trends.value.length <= 1 ? 50 : (i / (trends.value.length - 1)) * 100)
const pointY = (v) => 92 - (v / Math.max(...gmvValues.value, 1)) * 80
const gmvLine = computed(() =>
  gmvValues.value
    .map((v, i) => `${i ? 'L' : 'M'}${pointX(i).toFixed(2)} ${pointY(v).toFixed(2)}`)
    .join(' ')
)
const gmvArea = computed(() => (gmvLine.value ? `${gmvLine.value} L100 100 L0 100 Z` : ''))
const gmvPeak = computed(() => {
  const list = trends.value
  if (!list.length) return null
  const top = list.reduce((best, row) => (Number(row.gmv) > Number(best.gmv) ? row : best), list[0])
  return Number(top.gmv) > 0 ? top : null
})
const gmvPeakStyle = computed(() => {
  if (!gmvPeak.value) return null
  const i = trends.value.indexOf(gmvPeak.value)
  return {
    left: `${Math.min(90, Math.max(10, pointX(i)))}%`,
    top: `${pointY(Number(gmvPeak.value.gmv))}%`
  }
})
const gmvTitle = computed(() => {
  const total = gmvValues.value.reduce((sum, v) => sum + v, 0)
  if (!total) return '近 14 天还没有成交'
  const peak = gmvPeak.value
  return `近 14 天成交 ¥${formatNum(Math.round(total))}，${peak.label} 最高 ¥${formatNum(Math.round(Number(peak.gmv)))}`
})

const hoverPoint = computed(() => (hoverIndex.value == null ? null : trends.value[hoverIndex.value] || null))
const tipStyle = computed(() => {
  const x = pointX(hoverIndex.value)
  return x > 62 ? { right: `${100 - x + 2}%`, top: '6px' } : { left: `${x + 2}%`, top: '6px' }
})
const onPlotMove = (event) => {
  const rect = event.currentTarget.getBoundingClientRect()
  if (!rect.width || !trends.value.length) return
  const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
  hoverIndex.value = Math.round(ratio * (trends.value.length - 1))
}

/* ---------- 横向排行条 ---------- */
const rank = (rows) => {
  const max = Math.max(...rows.map((row) => row.value), 1)
  return rows.map((row, i) => ({ ...row, isTop: i === 0, width: Math.max(2, (row.value / max) * 100) }))
}

const orderRank = computed(() => {
  const o = stats.value?.orders || {}
  const rows = Object.keys(ORDER_LABEL)
    .map((key) => ({ key, label: ORDER_LABEL[key], value: Number(o[key] || 0) }))
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value)
  return rank(rows)
})
const orderTitle = computed(() => {
  const rows = orderRank.value
  if (!rows.length) return '还没有订单'
  const total = Number(stats.value?.orders?.total || 0)
  if (rows.length === 1) return `${total} 笔订单全部停在${rows[0].label}`
  return `订单主要停在${rows[0].label}，${rows[0].value} 笔占 ${Math.round((rows[0].value / total) * 100)}%`
})

const categoryRank = computed(() => rank((stats.value?.categories || []).map((row) => ({ ...row, value: Number(row.count || 0) }))))
const categoryRest = computed(() => {
  const available = Number(stats.value?.products?.available || 0)
  const listed = categoryRank.value.reduce((sum, row) => sum + row.value, 0)
  return Math.max(0, available - listed)
})
const categoryTitle = computed(() => {
  const rows = categoryRank.value
  if (!rows.length) return '暂无在售商品'
  return `${rows[0].category}最多，${rows[0].count} 件在售`
})

/* ---------- 分段条 ---------- */
const PRODUCT_SEG = [
  { key: 'available', label: '在售', color: 'var(--dk-2)' },
  { key: 'reserved', label: '预留', color: 'var(--dk-3)' },
  { key: 'sold', label: '已售', color: 'var(--dk-4)' },
  { key: 'removed', label: '已下架', color: 'var(--dk-5)' }
]
const productSegs = computed(() => {
  const p = stats.value?.products || {}
  const total = Number(p.total || 0)
  return PRODUCT_SEG
    .map((seg) => ({ ...seg, value: Number(p[seg.key] || 0) }))
    .filter((seg) => seg.value > 0)
    .map((seg) => ({ ...seg, percent: Math.round((seg.value / total) * 100) }))
})
const productTitle = computed(() => {
  const p = stats.value?.products || {}
  const total = Number(p.total || 0)
  const available = Number(p.available || 0)
  if (!total) return '还没有商品'
  if (available === total) return `${total} 件商品全部在售`
  return `在售 ${available} 件，占 ${Math.round((available / total) * 100)}%`
})

/* ---------- 节点圆点 ---------- */
const disputeSteps = computed(() => {
  const d = stats.value?.disputes || {}
  const open = Number(d.open || 0)
  const processing = Number(d.processing || 0)
  const closed = Math.max(0, Number(d.total || 0) - open - processing)
  const stages = [
    { key: 'open', label: '待受理', value: open },
    { key: 'processing', label: '处理中', value: processing },
    { key: 'closed', label: '已结案', value: closed }
  ]
  // 有单的阶段实心，没单的空心；最需要动的那个阶段（待受理优先，其次处理中）加外环
  const attention = open ? 0 : processing ? 1 : -1
  return stages.map((stage, i) => ({
    ...stage,
    state: stage.value === 0 ? 'todo' : i === attention ? 'current' : 'done'
  }))
})
const disputeTitle = computed(() => {
  const d = stats.value?.disputes || {}
  const open = Number(d.open || 0)
  const processing = Number(d.processing || 0)
  if (open) return `${open} 笔纠纷待受理`
  if (processing) return `${processing} 笔纠纷处理中`
  if (Number(d.total || 0)) return `${d.total} 笔纠纷已全部结案`
  return '目前没有纠纷'
})

/* ---------- 只有总量的数字 ---------- */
const facts = computed(() => {
  const s = stats.value
  if (!s) return []
  return [
    { label: '站内消息', value: formatNum(s.messages) },
    { label: '会话', value: formatNum(s.conversations) },
    { label: '评价', value: formatNum(s.reviews) },
    { label: '收藏', value: formatNum(s.favorites) },
    { label: '商品浏览', value: formatNum(s.views) },
    { label: '上传文件', value: formatNum(s.files) }
  ]
})

/* ---------- 入口清单 ---------- */
const todos = computed(() => {
  const s = stats.value
  const d = s?.disputes || {}
  return [
    { label: '待处理纠纷', value: Number(d.open || 0) + Number(d.processing || 0), to: '/admin/disputes?status=active' },
    { label: '待回复反馈', value: Number(feedbackStats.value.pending || 0), to: '/admin/feedback' },
    { label: '待确认订单', value: Number(s?.orders?.pending || 0), to: '/admin/orders' }
  ]
})
const todoTotal = computed(() => todos.value.reduce((sum, item) => sum + item.value, 0))

const onRefresh = () => load()
onMounted(() => {
  load()
  window.addEventListener('admin:refresh', onRefresh)
})
onBeforeUnmount(() => window.removeEventListener('admin:refresh', onRefresh))
</script>

<style scoped>
/* ============================================================
   工作台 — 图表主色跟随「外观设置」里的强调色（--campus-accent），
   由它混出五档深浅；无网格线、无图例，数字贴着图形写。
   所有行共用 12 列栅格，卡片边界对齐在 1/3、2/3 两条竖线上。
   ============================================================ */
.dash {
  --dk-1: color-mix(in srgb, var(--campus-accent-ink, #4f46e5) 92%, #0b1030);
  --dk-2: var(--campus-accent, #6366f1);
  --dk-3: color-mix(in srgb, var(--campus-accent, #6366f1) 62%, #fff);
  --dk-4: color-mix(in srgb, var(--campus-accent, #6366f1) 38%, #fff);
  --dk-5: color-mix(in srgb, var(--campus-accent, #6366f1) 13%, #fff);
  /* 峰值标签底色：白字要 ≥4.5:1，浅色用强调色的深字档 */
  --dk-pill: var(--campus-accent-ink, #4f46e5);
  /* 待办计数用实心危险色档：15px 文字要 ≥4.5:1，浅色 --ad-danger 只有 3.5:1 */
  --dk-contrast: #b42d3b;
  display: grid;
  gap: 16px;
}

/* 深色下要向黑里混，混白会变成一团亮色 */
:global(.admin-shell[data-admin-theme='dark'] .dash) {
  --dk-1: color-mix(in srgb, var(--campus-accent-ink, #b7acff) 94%, #fff);
  --dk-3: color-mix(in srgb, var(--campus-accent, #8b7bff) 70%, #161618);
  --dk-4: color-mix(in srgb, var(--campus-accent, #8b7bff) 46%, #161618);
  --dk-5: color-mix(in srgb, var(--campus-accent, #8b7bff) 16%, #161618);
  --dk-pill: color-mix(in srgb, var(--campus-accent, #8b7bff) 24%, #0b0e15);
  --dk-contrast: #ff6b8a;
}

.dash-label { color: var(--ad-ink-2); font-size: 11px; letter-spacing: .02em; }
.dash-big { color: var(--ad-ink); font-size: 28px; line-height: 1.1; font-weight: 700; letter-spacing: -.02em; }
.dash-note { margin: 10px 0 0; color: var(--ad-ink-2); font-size: 11px; }
.dash-count { color: var(--ad-ink-2); font-size: 11px; white-space: nowrap; }
.dash-more { color: var(--ad-ink-2); font-size: 12px; text-decoration: none; white-space: nowrap; }
.dash-more:hover { color: var(--ad-ink); }
.dash-sub { margin: 6px 0 0; color: var(--ad-ink-2); font-size: 12.5px; }

/* ---------- 大数字 + 迷你走势 ---------- */
.dash-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.dash-kpi { display: grid; gap: 6px; align-content: start; text-decoration: none; transition: transform .24s var(--mg-ease-spring), box-shadow .2s var(--mg-ease-out); }
.dash-kpi:hover { transform: translateY(-2px); }
.dash-spark { position: relative; display: block; height: 28px; margin-top: 2px; }
.dash-spark svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.dash-spark path { fill: none; stroke: var(--dk-2); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.dash-spark i { position: absolute; right: 0; width: 7px; height: 7px; margin-top: -3.5px; border-radius: 50%; background: var(--dk-2); }
.dash-delta { font-size: 12px; font-weight: 600; color: var(--ad-ink-2); }
.dash-delta.is-up { color: var(--dk-1); }

/* ---------- 12 列栅格：所有行共用一套竖线 ---------- */
.dash-row { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; align-items: stretch; }
.dash-row > .span-4 { grid-column: span 4; }
.dash-row > .span-8 { grid-column: span 8; }
.dash-card { min-width: 0; display: flex; flex-direction: column; }
.dash-card > .panel-head { flex: none; }

/* ---------- 一周节奏 ---------- */
.dash-activity { flex: 1; display: flex; flex-direction: column; justify-content: center; min-height: 0; }
.dash-activity-head,
.dash-activity-row { display: grid; grid-template-columns: 84px repeat(7, minmax(0, 1fr)); align-items: center; gap: 8px; }
.dash-activity-head span { padding-bottom: 8px; color: var(--ad-ink-2); font-size: 10px; text-align: center; white-space: nowrap; }
.dash-activity-head span.is-today { color: var(--dk-1); font-weight: 650; }
.dash-activity-row + .dash-activity-row { margin-top: 8px; }
.dash-activity-label { display: inline-flex; align-items: center; gap: 6px; color: var(--ad-ink-2); font-size: 11px; }
.dash-activity-label i { width: 6px; height: 6px; border-radius: 50%; flex: none; }
.dash-activity-cell {
  height: 40px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  background: var(--ad-surface-soft);
  color: var(--ad-ink);
  font-size: 13px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  transition: background .2s ease, box-shadow .2s ease;
}
.dash-activity-cell.is-zero { color: var(--ad-ink-2); font-weight: 400; }
.dash-activity-cell.is-today:not(.is-zero) { box-shadow: inset 0 0 0 1px var(--campus-accent-line, rgb(99 102 241 / .22)); }
.dash-zero-dot { width: 4px; height: 4px; border-radius: 50%; background: var(--ad-line-strong); font-style: normal; }
.dash-activity-foot { margin: 14px 0 0; color: var(--ad-ink-2); font-size: 11px; }
.dash-activity-foot b { color: var(--ad-ink); font-weight: 650; font-variant-numeric: tabular-nums; }

/* ---------- 折线（成交额） ---------- */
.dash-plot { position: relative; flex: 1; min-height: 170px; height: 200px; touch-action: pan-y; }
/* 全为 0 时不撑出空白：矮一档的画布，线仍在，说明走势是平的 */
/* 零成交时保留同高画布：贴底零线 + 一句「每天都是 ¥0」，比一张空卡片说得清 */
.dash-plot-empty {
  position: absolute;
  inset: 0;
  margin: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ad-ink-2);
  font-size: 12px;
}
.dash-plot svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.dash-plot-line { fill: none; stroke: var(--dk-2); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.dash-plot-area { fill: var(--dk-5); opacity: .75; }
.dash-plot-peak {
  position: absolute;
  transform: translate(-50%, -135%);
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--dk-pill);
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  pointer-events: none;
}
.dash-plot-guide { position: absolute; top: 0; bottom: 0; width: 1px; background: var(--dk-4); pointer-events: none; }
.dash-plot-tip {
  position: absolute;
  display: grid;
  gap: 2px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--ad-ink);
  color: var(--ad-canvas);
  font-size: 11px;
  line-height: 1.5;
  white-space: nowrap;
  pointer-events: none;
  box-shadow: var(--mg-sh-sm);
}
.dash-plot-tip b { font-size: 12px; }
.dash-axis { flex: none; display: flex; justify-content: space-between; margin-top: 8px; color: var(--ad-ink-2); font-size: 11px; }

/* ---------- 横向排行条 ---------- */
.dash-rank { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 10px; margin: 0; padding: 0; list-style: none; }
.dash-rank li { display: grid; grid-template-columns: 84px minmax(0, 1fr) 34px; align-items: center; gap: 10px; }
.dash-rank-name { color: var(--ad-ink-2); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dash-rank-bar { height: 8px; border-radius: 4px; background: var(--dk-5); overflow: hidden; }
.dash-rank-bar i { display: block; height: 100%; border-radius: 4px; background: var(--dk-4); }
.dash-rank-bar i.is-top { background: var(--dk-2); }
.dash-rank b { color: var(--ad-ink); font-size: 12px; font-weight: 650; text-align: right; }

/* ---------- 分段条 ---------- */
.dash-seg { flex: none; margin-top: auto; display: flex; gap: 2px; height: 12px; border-radius: 6px; overflow: hidden; }
.dash-seg i { display: block; height: 100%; }
.dash-seg-list { flex: none; margin: 14px 0 auto; display: flex; flex-direction: column; gap: 8px; padding: 0; list-style: none; }
.dash-seg-list li { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto 40px; align-items: center; gap: 8px; font-size: 12px; }
.dash-seg-list i { width: 8px; height: 8px; border-radius: 2px; }
.dash-seg-list span { color: var(--ad-ink-2); }
.dash-seg-list b { color: var(--ad-ink); font-weight: 650; text-align: right; }
.dash-seg-list em { color: var(--ad-ink-2); font-style: normal; text-align: right; }

/* ---------- 节点圆点 ---------- */
.dash-steps { flex: 1; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-content: center; margin: 0; padding: 0; list-style: none; }
.dash-steps li { position: relative; display: grid; justify-items: center; gap: 4px; padding-top: 4px; }
.dash-steps li::before {
  content: '';
  position: absolute;
  top: 9px;
  left: -50%;
  width: 100%;
  height: 1px;
  background: var(--dk-4);
}
.dash-steps li:first-child::before { display: none; }
.dash-step-dot { position: relative; width: 11px; height: 11px; border-radius: 50%; background: var(--dk-2); }
.dash-steps b { color: var(--ad-ink); font-size: 15px; font-weight: 700; }
.dash-step-name { color: var(--ad-ink-2); font-size: 11px; }
.dash-steps .is-todo .dash-step-dot { background: transparent; box-shadow: inset 0 0 0 1.5px var(--dk-4); }
.dash-steps .is-todo b { color: var(--ad-ink-2); }
.dash-steps .is-current .dash-step-dot { box-shadow: 0 0 0 4px var(--dk-5); }

/* ---------- 只有总量的数字 ---------- */
.dash-facts { flex: 1; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-content: center; gap: 14px 12px; margin: 0; }
.dash-facts div { display: grid; gap: 2px; }
.dash-facts dt { margin: 0; }
.dash-facts dd { margin: 0; color: var(--ad-ink); font-size: 17px; font-weight: 700; font-variant-numeric: tabular-nums; }

/* ---------- 入口清单 ---------- */
.dash-todo { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 6px; margin: 0; padding: 0; list-style: none; }
.dash-todo a {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--ad-surface-soft);
  color: var(--ad-ink-2);
  font-size: 13px;
  text-decoration: none;
  transition: background-color .18s var(--mg-ease-out);
}
.dash-todo a:hover { background: var(--ad-hover); }
.dash-todo b { color: var(--ad-ink-2); font-size: 15px; font-weight: 700; }
.dash-todo b.is-alert { color: var(--dk-contrast); }

/* ---------- 最近订单 ---------- */
.dash-table-wrap { flex: 1; min-height: 0; overflow-x: auto; }
.dash-cell-title { max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dash-empty { padding: 18px; color: var(--ad-ink-2); font-size: 12px; text-align: center; }

/* ---------- 加载 / 出错 ---------- */
.dash-skeleton { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.dash-sk { height: 118px; border-radius: calc(20px * var(--mg-rk, 1)); background: var(--ad-surface-soft); }
.dash-sk.is-wide { grid-column: span 2; height: 268px; }
.dash-error { display: grid; justify-items: start; gap: 12px; }
.dash-error p { margin: 0; color: var(--ad-ink-2); font-size: 13px; }

/* ---------- 响应式：窄屏全部落到单列，卡片回到整行 ---------- */
@media (max-width: 1180px) {
  .dash-row > .span-4,
  .dash-row > .span-8 { grid-column: 1 / -1; }
  .dash-plot { height: 220px; }
}

@media (max-width: 900px) {
  .dash-kpis,
  .dash-skeleton { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dash-sk.is-wide { grid-column: span 2; }
}

@media (max-width: 640px) {
  .dash-activity-head,
  .dash-activity-row { grid-template-columns: 52px repeat(7, minmax(0, 1fr)); gap: 4px; }
  .dash-activity-cell { height: 34px; font-size: 12px; }
  .dash-activity-head span { font-size: 9px; }
  .dash-rank li { grid-template-columns: 64px minmax(0, 1fr) 30px; gap: 8px; }
  .dash-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dash-plot { height: 172px; }
  .dash-big { font-size: 24px; }
  /* 窄屏只留能判断状态的四列，避免横向滑动才能看到状态 */
  .dash-table-wrap :is(th, td):is(:nth-child(4), :nth-child(5), :nth-child(7)) { display: none; }
  .dash-table-wrap .dash-cell-title { max-width: 92px; }
  /* 共享样式在 ≤720 给表格塞了 860px 最小宽；这里只留四列，直接放开，避免状态列被推到视野外 */
  .dash .dash-table-wrap .admin-table { min-width: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .dash-kpi { transition: none; }
  .dash-kpi:hover { transform: none; }
}
</style>
