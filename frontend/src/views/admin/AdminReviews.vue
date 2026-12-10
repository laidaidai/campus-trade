<template>
  <section class="page-enter">
    <header class="page-head">
      <div>
        <h1>评价治理</h1>
        <p class="page-sub">查看评分分布、审核评价内容并处理违规或恶意评价。</p>
      </div>
      <form class="head-tools is-filter" @submit.prevent="reload(1)">
        <label class="filter-field">
          <span>评分区间</span>
          <AdminSelect v-model="ratingFilter" class="filter-select" aria-label="评分筛选" @change="reload(1)">
            <option value="all">全部评分</option>
            <option v-for="n in 5" :key="n" :value="String(n)">{{ n }} 星</option>
          </AdminSelect>
        </label>
        <label class="filter-field is-grow">
          <span>关键词</span>
          <AdminInput
            v-model="search"
            type="search"
            class="search-input"
            placeholder="内容 / 评价人 / 被评人"
            aria-label="搜索评价"
          />
        </label>
        <div class="filter-actions"><AdminButton type="submit" class="btn-primary">查询</AdminButton></div>
      </form>
    </header>

    <!-- 评分分布 -->
    <div v-if="summary" class="summary-band">
      <div class="summary-score">
        <b v-if="summary.avg" class="score-num">{{ summary.avg }}</b>
        <b v-else class="score-na">暂无评分</b>
        <span>{{ summary.avg ? '平均评分' : '尚无评价' }} · 共 {{ summary.total }} 条</span>
      </div>
      <div class="summary-bars">
        <div v-for="n in [5, 4, 3, 2, 1]" :key="n" class="dist-row">
          <span class="lbl">{{ n }} 星</span>
          <div class="bar">
            <i :style="{ width: distWidth(n) }" />
          </div>
          <span class="num">{{ summary.dist[n] || 0 }}</span>
        </div>
      </div>
    </div>

    <div class="table-wrap">
      <AdminTableBar label="评价列表" :total="total" />
      <table class="admin-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>商品</th>
            <th>评分</th>
            <th>内容</th>
            <th><span class="th-arrow">评价人<IslandIcon name="ArrowRight" :size="12" aria-hidden="true" />被评人</span></th>
            <th>时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in items" :key="r.id">
            <td class="mono">{{ r.id }}</td>
            <td>
              <router-link :to="`/product/${r.product_id}`" class="prod-title" :title="r.product_title">
                {{ r.product_title || `订单 #${r.order_id}` }}
              </router-link>
            </td>
            <td>
              <span class="stars" aria-hidden="true">
                <IslandIcon v-for="i in 5" :key="i" name="Star" :size="14" :class="{ off: i > r.rating }" />
              </span>
            </td>
            <td class="review-content" :title="r.content">{{ r.content || '—' }}</td>
            <td class="muted"><span class="name-arrow">{{ r.reviewer_name }}<IslandIcon name="ArrowRight" :size="12" aria-hidden="true" />{{ r.reviewee_name }}</span></td>
            <td class="muted">{{ formatDate(r.created_at) }}</td>
            <td>
              <div class="op-cell">
                <AdminButton type="button" class="op-btn" @click="detail = r">详情</AdminButton>
                <AdminRowMenu>
                  <AdminButton type="button" role="menuitem" class="row-menu-item" @click="warn(r)">提醒评价人</AdminButton>
                  <AdminButton type="button" role="menuitem" class="row-menu-item danger" @click="remove(r)">删除评价</AdminButton>
                </AdminRowMenu>
              </div>
            </td>
          </tr>
          <tr v-if="!items.length && !loading">
            <td colspan="7" class="empty">没有匹配的评价</td>
          </tr>
        </tbody>
      </table>
    </div>

    <footer class="table-foot">
      <span class="muted">共 {{ total }} 条评价</span>
      <div class="pager">
        <AdminButton type="button" class="btn-ghost" :disabled="page <= 1" @click="reload(page - 1)">上一页</AdminButton>
        <span class="mono">{{ page }} / {{ totalPages }}</span>
        <AdminButton type="button" class="btn-ghost" :disabled="page >= totalPages" @click="reload(page + 1)">下一页</AdminButton>
      </div>
    </footer>

    <!-- 评价详情（只读，处理动作仍在行内菜单） -->
    <AdminDrawer
      :open="!!detail"
      size="sm"
      :title="detail ? `评价 #${detail.id}` : '评价详情'"
      @close="detail = null"
    >
      <template v-if="detail" #header-badge>
        <span class="stars detail-stars" :aria-label="`${detail.rating} 星`">
          <IslandIcon v-for="i in 5" :key="i" name="Star" :size="14" :class="{ off: i > detail.rating }" />
        </span>
      </template>

      <template v-if="detail">
        <blockquote class="review-quote">
          <p>{{ detail.content || '（无文字内容，仅评分）' }}</p>
          <footer>
            <span class="name-arrow">{{ detail.reviewer_name }}<IslandIcon name="ArrowRight" :size="12" aria-hidden="true" />{{ detail.reviewee_name }}</span>
            <time class="mono">{{ formatFull(detail.created_at) }}</time>
          </footer>
        </blockquote>

        <div class="drawer-sec review-facts">
          <div class="kv">
            <span class="k">商品</span>
            <span class="v plain">
              <router-link v-if="detail.product_id" :to="`/product/${detail.product_id}`" class="review-link">
                {{ detail.product_title || `商品 #${detail.product_id}` }}
              </router-link>
              <template v-else>已删除</template>
            </span>
          </div>
          <div class="kv"><span class="k">订单</span><span class="v mono">#{{ detail.order_id }}</span></div>
          <div class="kv"><span class="k">评分</span><span class="v mono">{{ detail.rating }} / 5</span></div>
        </div>
      </template>

      <template v-if="detail" #footer>
        <span class="muted">评价 ID #{{ detail.id }}</span>
        <div class="modal-foot-actions">
          <AdminButton type="button" class="btn-ghost" @click="detail = null">关闭</AdminButton>
        </div>
      </template>
    </AdminDrawer>
  </section>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { listReviews, getReviewSummary, deleteReview, warnReview } from '@/api/admin'
import { showConfirm, showConfirmForm } from '@/utils/dialog'
import toast from '@/utils/toast'
import AdminRowMenu from './AdminRowMenu.vue'
import AdminDrawer from './AdminDrawer.vue'
import AdminTableBar from './AdminTableBar.vue'
import AdminButton from '@/components/admin/AdminButton.vue'
import AdminInput from '@/components/admin/AdminInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'
import IslandIcon from '@/components/island/IslandIcon.vue'

const items = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const search = ref('')
const ratingFilter = ref('all')
const summary = ref(null)
const loading = ref(false)
const detail = ref(null)

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))

const distWidth = (n) => {
  const s = summary.value
  if (!s || !s.total) return '0%'
  const c = s.dist[n] || 0
  return `${Math.round((c / Math.max(...Object.values(s.dist), 1)) * 100)}%`
}

const formatFull = (d) => (d ? new Date(d).toLocaleString('zh-CN', { hour12: false }) : '-')

const formatDate = (d) => {
  if (!d) return '-'
  const date = new Date(d)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const reload = async (p = page.value) => {
  loading.value = true
  try {
    const data = await listReviews({ search: search.value.trim(), rating: ratingFilter.value, page: p, pageSize })
    items.value = data.items || []
    total.value = data.total || 0
    page.value = data.page || p
  } catch (error) {
    console.error('获取评价列表失败:', error)
  } finally {
    loading.value = false
  }
}

const loadSummary = async () => {
  try {
    summary.value = await getReviewSummary()
  } catch {
    summary.value = null
  }
}

const warn = async (r) => {
  const res = await showConfirmForm({
    title: '向评价人发送违规提醒',
    message: `将向评价发布者「${r.reviewer_name}」发送含所选问题的规范提醒。`,
    type: 'warning',
    confirmText: '发送提醒',
    cancelText: '取消',
    fields: [
      {
        name: 'reason',
        label: '问题类型',
        type: 'chips',
        required: true,
        options: ['言语攻击 / 辱骂', '泄露他人隐私', '广告或站外导流', '与交易无关的内容', '其他']
      },
      {
        name: 'note',
        label: '补充说明（可选，随提醒发送）',
        type: 'textarea',
        maxlength: 200,
        placeholder: '补充具体不当表述，便于评价人修改'
      }
    ]
  })
  if (!res.ok) return
  const reason = res.values.note ? `${res.values.reason}：${res.values.note}` : res.values.reason
  try {
    await warnReview(r.id, reason)
    toast.success(`已向「${r.reviewer_name}」发送评价规范系统提醒`)
  } catch (error) {
    toast.error(error?.response?.data?.error || '发送提醒失败')
  }
}

const remove = async (r) => {
  const res = await showConfirmForm({
    title: '删除违规评价并通知',
    message: `删除后该评价将从「${r.reviewee_name}」的主页与商品页立即消失，并向评价人「${r.reviewer_name}」发送含所选原因的删评通知。`,
    type: 'danger',
    confirmText: '删除并通知',
    cancelText: '取消',
    fields: [
      {
        name: 'reason',
        label: '删除原因',
        type: 'chips',
        required: true,
        options: ['含侮辱 / 攻击性表述', '泄露他人隐私', '广告或站外导流', '虚假评价', '其他']
      },
      {
        name: 'note',
        label: '补充说明（可选，随通知发送）',
        type: 'textarea',
        maxlength: 200,
        placeholder: '补充具体违规点，便于评价人知晓处理依据'
      }
    ]
  })
  if (!res.ok) return
  const reason = res.values.note ? `${res.values.reason}：${res.values.note}` : res.values.reason
  try {
    await deleteReview(r.id, reason)
    toast.success('评价已删除并已通过系统消息通知评价人')
    await Promise.all([reload(), loadSummary()])
  } catch (error) {
    toast.error(error?.response?.data?.error || '删除评价失败')
  }
}

const onRefresh = () => { reload(1); loadSummary() }

onMounted(() => {
  window.addEventListener('admin:refresh', onRefresh)
  reload(1)
  loadSummary()
})

onBeforeUnmount(() => window.removeEventListener('admin:refresh', onRefresh))
</script>

<style scoped>
.summary-band {
  display: flex;
  align-items: center;
  gap: 28px;
  margin-top: 16px;
  padding: 16px 20px;
  background: var(--ad-surface);
  border: 1px solid var(--ad-line);
  border-radius: 16px;
  box-shadow: var(--ad-shadow-card);
}

.summary-score {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: none;
}

.summary-score b {
  font-size: 28px;
  font-weight: 800;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.summary-score span {
  font-size: 12px;
  color: var(--text-3);
}

.summary-bars {
  flex: 1;
  min-width: 0;
}

.review-content {
  max-width: 260px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  color: var(--text-1, var(--ink));
}

.detail-stars {
  font-size: 12px;
}

.review-quote {
  margin: 0 0 18px;
  padding: 14px 16px;
  background: var(--ad-soft);
  border-radius: 14px;
}

.review-quote p {
  margin: 0;
  color: var(--ad-ink);
  font-size: 14px;
  line-height: 1.7;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.review-quote footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px 16px;
  margin-top: 10px;
  color: var(--ad-ink-2);
  font-size: 12px;
}

.review-link {
  color: var(--ad-accent-ink);
  font-weight: 600;
  text-decoration: none;
}

.review-link:hover {
  text-decoration: underline;
}
</style>
