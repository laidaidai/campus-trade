<template>
  <section class="page-enter">
    <header class="page-head">
      <div>
        <h1>用户反馈</h1>
        <p class="page-sub">用户与系统之间的沟通工单。超过设定时长未回复会在「系统设置」中触发邮件提醒。</p>
      </div>
      <form class="head-tools is-filter" @submit.prevent="reload(1)">
        <label class="filter-field is-grow">
          <span>关键词</span>
          <AdminInput v-model="keyword" type="search" class="search-input" placeholder="主题 / 用户名 / 邮箱" aria-label="搜索反馈" />
        </label>
        <label class="filter-field">
          <span>工单状态</span>
          <AdminSelect v-model="status" class="filter-select" aria-label="状态筛选" @change="reload(1)">
            <option value="all">全部状态</option>
            <option value="pending">待回复</option>
            <option value="replied">已回复</option>
            <option value="closed">已关闭</option>
          </AdminSelect>
        </label>
        <div class="filter-actions"><AdminButton type="submit" class="btn-primary">查询</AdminButton></div>
      </form>
    </header>

    <div class="stat-strip">
      <AdminButton type="button" class="stat-cell" :class="{ active: status === 'pending' }" @click="setStatus('pending')">
        <span>待回复</span><b>{{ stats.pending }}</b>
      </AdminButton>
      <AdminButton type="button" class="stat-cell is-warn" :class="{ active: overdueOnly }" @click="toggleOverdue">
        <span>超时未回复</span><b>{{ stats.overdue }}</b>
      </AdminButton>
      <AdminButton type="button" class="stat-cell" :class="{ active: status === 'replied' }" @click="setStatus('replied')">
        <span>已回复</span><b>{{ stats.replied }}</b>
      </AdminButton>
      <AdminButton type="button" class="stat-cell" :class="{ active: status === 'closed' }" @click="setStatus('closed')">
        <span>已关闭</span><b>{{ stats.closed }}</b>
      </AdminButton>
    </div>

    <div class="table-wrap">
      <AdminTableBar label="反馈列表" :total="total" />
      <table class="admin-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>用户</th>
            <th>类型</th>
            <th>主题</th>
            <th>状态</th>
            <th>等待</th>
            <th>提交时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in items" :key="t.id">
            <td class="mono">{{ t.id }}</td>
            <td>
              <div class="cell-name">{{ t.username }}</div>
              <div class="muted email">{{ t.contact_email }}</div>
            </td>
            <td><span class="chip">{{ CATEGORY_LABEL[t.category] || t.category }}</span></td>
            <td class="subject" :title="t.subject">
              <span v-if="t.priority === 'high'" class="high-pill">高</span>
              {{ t.subject }}
            </td>
            <td><span class="chip" :class="statusClass(t)"><i class="dot" :class="statusDot(t)" />{{ STATUS_LABEL[t.status] }}</span></td>
            <td class="mono" :class="{ 'overdue-text': isOverdue(t) }">{{ waitText(t) }}</td>
            <td class="muted">{{ formatFull(t.created_at) }}</td>
            <td>
              <AdminButton type="button" class="op-btn" @click="openDetail(t)">处理</AdminButton>
            </td>
          </tr>
          <tr v-if="!items.length && !loading">
            <td colspan="8" class="empty">暂无反馈工单</td>
          </tr>
        </tbody>
      </table>
    </div>

    <footer class="table-foot">
      <span class="muted">共 {{ total }} 条</span>
      <div class="pager">
        <AdminButton type="button" class="btn-ghost" :disabled="page <= 1" @click="reload(page - 1)">上一页</AdminButton>
        <span class="mono">{{ page }} / {{ totalPages }}</span>
        <AdminButton type="button" class="btn-ghost" :disabled="page >= totalPages" @click="reload(page + 1)">下一页</AdminButton>
      </div>
    </footer>

    <AdminDrawer :open="!!detail" size="lg" :title="detail ? `反馈 #${detail.ticket.id}` : '反馈详情'" @close="detail = null">
      <template v-if="detail" #header-badge>
        <span class="chip" :class="statusClass(detail.ticket)">
          <i class="dot" :class="statusDot(detail.ticket)" />
          {{ STATUS_LABEL[detail.ticket.status] }}
        </span>
      </template>

      <div v-if="detail" class="feedback-detail">
        <section class="detail-top">
          <h3>{{ detail.ticket.subject }}</h3>
          <div class="meta-grid">
            <div><span>用户</span><strong>{{ detail.ticket.username || '访客' }}</strong></div>
            <div><span>联系邮箱</span><strong>{{ detail.ticket.contact_email }}</strong></div>
            <div><span>类型</span><strong>{{ CATEGORY_LABEL[detail.ticket.category] || detail.ticket.category }}</strong></div>
            <div><span>提交时间</span><strong>{{ formatFull(detail.ticket.created_at) }}</strong></div>
            <div><span>等待时长</span><strong :class="{ 'overdue-text': isOverdue(detail.ticket) }">{{ waitText(detail.ticket) }}</strong></div>
            <div><span>账号状态</span><strong>{{ detail.user ? userStatusText(detail.user.status) : '访客提交' }}</strong></div>
          </div>
        </section>

        <section class="thread">
          <div class="thread-item is-ticket">
            <div class="thread-head"><b>{{ detail.ticket.username || '访客' }}</b><span class="muted">{{ formatFull(detail.ticket.created_at) }}</span></div>
            <p>{{ detail.ticket.content }}</p>
          </div>
          <div
            v-for="m in detail.messages"
            :key="m.id"
            class="thread-item"
            :class="m.sender_type === 'admin' ? 'is-admin' : m.sender_type === 'system' ? 'is-system' : 'is-user'"
          >
            <div class="thread-head">
              <b>{{ m.sender_name }}</b>
              <span class="muted">{{ formatFull(m.created_at) }}</span>
            </div>
            <p>{{ m.content }}</p>
          </div>
        </section>

        <section v-if="detail.ticket.status !== 'closed'" class="reply-box">
          <label class="f-label">
            <span>回复用户（会发送站内信；访客通过邮件中的专属链接继续沟通）</span>
            <textarea v-model="replyContent" class="ad-textarea" rows="4" maxlength="2000" placeholder="请填写 2-2000 个字的回复" />
          </label>
          <div class="reply-actions">
            <AdminButton type="button" class="btn-ghost" :disabled="saving" @click="togglePriority">
              {{ detail.ticket.priority === 'high' ? '取消高优先级' : '设为高优先级' }}
            </AdminButton>
            <AdminButton type="button" class="btn-ghost danger-text" :disabled="saving" @click="closeTicket">关闭工单</AdminButton>
            <AdminButton type="button" class="btn-primary" :disabled="saving || replyContent.trim().length < 2" @click="sendReply">
              {{ saving ? '发送中…' : '发送回复' }}
            </AdminButton>
          </div>
        </section>
        <p v-else class="closed-note">该工单已关闭，如需继续沟通请让用户重新提交反馈。</p>
      </div>
    </AdminDrawer>
  </section>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import {
  listFeedback,
  getFeedbackStats,
  getFeedbackDetail,
  replyFeedback,
  closeFeedback,
  setFeedbackPriority
} from '@/api/admin'
import AdminDrawer from './AdminDrawer.vue'
import AdminTableBar from './AdminTableBar.vue'
import toast from '@/utils/toast'
import { showConfirm } from '@/utils/dialog'
import AdminButton from '@/components/admin/AdminButton.vue'
import AdminInput from '@/components/admin/AdminInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'

const CATEGORY_LABEL = {
  account: '账号问题', trade: '交易纠纷', report: '违规举报', suggestion: '产品建议', other: '其他'
}
const STATUS_LABEL = { pending: '待回复', replied: '已回复', closed: '已关闭' }

const items = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const userStatusText = (s) => (s === 'banned' ? '已封禁' : s === 'deactivated' ? '已注销' : '正常')

const status = ref('all')
const keyword = ref('')
const overdueOnly = ref(false)
const loading = ref(false)
const stats = ref({ pending: 0, overdue: 0, replied: 0, closed: 0 })

const detail = ref(null)
const replyContent = ref('')
const saving = ref(false)

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const formatFull = (d) => (d ? new Date(d).toLocaleString('zh-CN', { hour12: false }) : '-')
const isOverdue = (t) => t?.status === 'pending' && Number(t?.wait_minutes || 0) >= 60
const waitText = (t) => {
  if (t?.status !== 'pending') return '—'
  const minutes = Number(t.wait_minutes || 0)
  if (minutes < 60) return `${minutes} 分钟`
  if (minutes < 1440) return `${Math.floor(minutes / 60)} 小时`
  return `${Math.floor(minutes / 1440)} 天`
}
const statusDot = (t) => (t.status === 'pending' ? (isOverdue(t) ? 'dot--red' : 'dot--amber') : t.status === 'replied' ? 'dot--green' : 'dot--gray')
const statusClass = (t) => ({ 'chip--warn': t.status === 'pending' && isOverdue(t) })

const reload = async (p = page.value) => {
  loading.value = true
  try {
    const data = await listFeedback({
      status: status.value,
      keyword: keyword.value.trim(),
      overdue: overdueOnly.value ? '1' : '',
      page: p,
      pageSize
    })
    items.value = data.items || []
    total.value = data.total || 0
    page.value = data.page || p
  } catch (error) {
    console.error('读取反馈列表失败:', error)
  } finally {
    loading.value = false
  }
}

const reloadStats = async () => {
  try {
    const res = await getFeedbackStats()
    stats.value = res.stats || stats.value
  } catch (error) {
    console.error('读取反馈统计失败:', error)
  }
}

const setStatus = (value) => {
  status.value = status.value === value ? 'all' : value
  overdueOnly.value = false
  reload(1)
}

const toggleOverdue = () => {
  overdueOnly.value = !overdueOnly.value
  status.value = 'pending'
  reload(1)
}

const openDetail = async (t) => {
  try {
    detail.value = await getFeedbackDetail(t.id)
    replyContent.value = ''
    await reloadStats()
  } catch (error) {
    toast.error(error?.response?.data?.error || '读取反馈详情失败')
  }
}

const refreshDetail = async () => {
  if (!detail.value) return
  detail.value = await getFeedbackDetail(detail.value.ticket.id)
}

const sendReply = async () => {
  if (!detail.value || saving.value) return
  const content = replyContent.value.trim()
  if (content.length < 2) return
  saving.value = true
  try {
    const res = await replyFeedback(detail.value.ticket.id, content)
    toast.success(res.message || '回复已发送')
    replyContent.value = ''
    await refreshDetail()
    await Promise.all([reload(), reloadStats()])
  } catch (error) {
    toast.error(error?.response?.data?.error || '发送回复失败')
  } finally {
    saving.value = false
  }
}

const togglePriority = async () => {
  if (!detail.value || saving.value) return
  const next = detail.value.ticket.priority === 'high' ? 'normal' : 'high'
  saving.value = true
  try {
    await setFeedbackPriority(detail.value.ticket.id, next)
    toast.success(next === 'high' ? '已设为高优先级' : '已取消高优先级')
    await Promise.all([refreshDetail(), reload()])
  } catch (error) {
    toast.error(error?.response?.data?.error || '更新优先级失败')
  } finally {
    saving.value = false
  }
}

const closeTicket = async () => {
  if (!detail.value || saving.value) return
  const ok = await showConfirm({
    title: '关闭反馈工单',
    message: `关闭后用户仍可查看历史记录，但不能继续回复。确定关闭「${detail.value.ticket.subject}」？`,
    type: 'warning',
    confirmText: '确认关闭',
    cancelText: '取消'
  })
  if (!ok) return
  saving.value = true
  try {
    const res = await closeFeedback(detail.value.ticket.id, '管理员已处理并关闭工单')
    toast.success(res.message || '工单已关闭')
    await refreshDetail()
    await Promise.all([reload(), reloadStats()])
  } catch (error) {
    toast.error(error?.response?.data?.error || '关闭工单失败')
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  reload(1)
  reloadStats()
})
onBeforeUnmount(() => {})
</script>

<style scoped>
.page-sub { margin: 6px 0 0; color: var(--ad-ink-3); font-size: 13px; }
.stat-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0;
  padding: 7px;
  border-radius: calc(20px * var(--mg-rk, 1));
  corner-shape: squircle;
  background: var(--mg-glass-card, var(--ad-surface));
  backdrop-filter: blur(20px) saturate(1.3);
  -webkit-backdrop-filter: blur(20px) saturate(1.3);
  box-shadow: inset 0 1px 0 var(--mg-glass-edge, rgb(255 255 255 / .7)), var(--mg-sh-xs), var(--mg-ring);
}
.stat-cell {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  gap: 7px;
  min-height: 84px;
  padding: 14px 16px;
  border: 0;
  border-radius: calc(13px * var(--mg-rk, 1));
  corner-shape: squircle;
  background: transparent;
  box-shadow: none;
  cursor: pointer;
  font-size: 13px;
  color: var(--ad-ink-2);
  transition: background-color .16s var(--mg-ease-out), box-shadow .2s var(--mg-ease-out);
}
.stat-cell span { font-size: 11px; letter-spacing: .02em; color: var(--ad-ink-3); white-space: nowrap; }
.stat-cell:hover { background: var(--ad-hover); box-shadow: none; }
.stat-cell b {
  order: -1;
  font-family: var(--mg-mono, monospace);
  font-size: 27px;
  line-height: 1;
  font-weight: 600;
  letter-spacing: -.045em;
  font-variant-numeric: tabular-nums;
  color: var(--ad-ink);
}
.stat-cell.active { background: var(--ad-accent-soft); color: var(--ad-accent-ink); box-shadow: inset 0 0 0 var(--mg-hair, 1px) color-mix(in srgb, var(--ad-accent) 34%, transparent); }
.stat-cell.active span { color: var(--ad-accent-ink); }
.stat-cell.active b { color: var(--ad-accent-ink); }
.stat-cell.is-warn b { color: var(--ad-warn); }
.email { font-size: 11.5px; }
.subject { max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.high-pill { display: inline-block; margin-right: 6px; padding: 2px 7px; border-radius: 999px; background: var(--ad-danger-soft); color: var(--ad-danger); font-size: 11px; font-weight: 700; }
.overdue-text { color: var(--ad-danger); font-weight: 700; }
.detail-top h3 { margin: 0 0 12px; font-family: var(--mg-serif, serif); font-size: 18px; }
.meta-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 24px; }
.meta-grid div { display: flex; justify-content: space-between; gap: 12px; padding: 8px 12px; border-radius: calc(10px * var(--mg-rk, 1)); corner-shape: squircle; background: var(--ad-surface-soft); font-size: 13px; }
.meta-grid span { color: var(--ad-ink-3); }
.meta-grid strong { font-weight: 500; text-align: right; word-break: break-all; color: var(--ad-ink); }
.thread { display: grid; gap: 10px; max-height: 44vh; overflow-y: auto; padding-right: 4px; }
.thread-item { padding: 12px 14px; border-radius: calc(12px * var(--mg-rk, 1)); corner-shape: squircle; border: 0; background: var(--ad-surface); box-shadow: var(--mg-ring); }
.thread-item.is-ticket { background: var(--ad-surface-soft); }
.thread-item.is-admin { background: var(--ad-accent-soft); box-shadow: inset 0 0 0 var(--mg-hair, 1px) color-mix(in srgb, var(--ad-accent) 26%, transparent); }
.thread-item.is-system { background: var(--ad-surface-2); }
.thread-head { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; margin-bottom: 6px; color: var(--ad-ink-2); }
.thread-item p { margin: 0; white-space: pre-wrap; word-break: break-word; font-size: 13px; line-height: 1.7; color: var(--ad-ink); }
.reply-box { display: grid; gap: 10px; padding-top: 12px; }
.reply-actions { display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
.danger-text { color: var(--ad-danger); }
.closed-note { margin: 0; padding: 10px 12px; border-radius: calc(10px * var(--mg-rk, 1)); corner-shape: squircle; background: var(--ad-surface-soft); color: var(--ad-ink-3); font-size: 12.5px; }
@media (max-width: 767px) {
  .stat-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .meta-grid { grid-template-columns: 1fr; }
}
</style>
