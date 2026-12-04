<template>
  <section class="feedback-page">
    <header class="page-head">
      <div>
        <p class="eyebrow">联系平台</p>
        <h1>意见反馈</h1>
        <p class="page-sub">账号申诉、交易纠纷、违规举报或产品建议，都可以在这里提交。管理员回复后会通过站内信和邮箱通知你。</p>
      </div>
      <button v-if="view === 'ticket'" type="button" class="btn-ghost" @click="backToList">返回反馈列表</button>
    </header>

    <div v-if="loadingTicket" class="panel loading-panel">正在读取工单…</div>

    <section v-else-if="view === 'ticket' && ticket" class="panel ticket-panel">
      <div class="ticket-head">
        <div>
          <span class="chip" :class="statusClass(ticket.status)">{{ STATUS_LABEL[ticket.status] }}</span>
          <h2>{{ ticket.subject }}</h2>
          <p class="muted">工单 #{{ ticket.id }} · {{ CATEGORY_LABEL[ticket.category] }} · {{ formatFull(ticket.created_at) }}</p>
        </div>
        <span v-if="ticket.status === 'pending'" class="wait-note">等待管理员回复</span>
      </div>

      <div class="thread">
        <div class="thread-item is-user">
          <div class="thread-head"><b>{{ ticket.username || '我' }}</b><span class="muted">{{ formatFull(ticket.created_at) }}</span></div>
          <p>{{ ticket.content }}</p>
        </div>
        <div
          v-for="m in messages"
          :key="m.id"
          class="thread-item"
          :class="m.sender_type === 'admin' ? 'is-admin' : m.sender_type === 'system' ? 'is-system' : 'is-user'"
        >
          <div class="thread-head"><b>{{ m.sender_name }}</b><span class="muted">{{ formatFull(m.created_at) }}</span></div>
          <p>{{ m.content }}</p>
        </div>
      </div>

      <div v-if="ticket.status !== 'closed'" class="reply-box">
        <textarea v-model="followUp" class="ad-textarea" rows="3" maxlength="2000" placeholder="补充说明（2-2000 字）" />
        <div class="reply-actions">
          <button type="button" class="btn-primary" :disabled="sending || followUp.trim().length < 2" @click="sendFollowUp">
            {{ sending ? '发送中…' : '发送补充说明' }}
          </button>
        </div>
      </div>
      <p v-else class="closed-note">该工单已关闭。如仍有问题，可以重新提交一条反馈。</p>
    </section>

    <template v-else>
      <section v-if="isEnabled('feedback')" class="panel form-panel">
        <div class="form-head">
          <h2>{{ isLoggedIn ? '提交新反馈' : '访客反馈' }}</h2>
          <p class="muted">{{ isLoggedIn ? '回复会发送到站内消息中心，也会发到你的注册邮箱。' : '请填写常用邮箱，回复会发送到邮箱，凭邮件中的链接可继续沟通。' }}</p>
        </div>

        <form class="feedback-form" @submit.prevent="submit">
          <div class="form-grid">
            <label class="f-label">
              <span>反馈类型</span>
              <select v-model="form.category" class="filter-select full-w">
                <option v-for="c in CATEGORY_OPTIONS" :key="c.value" :value="c.value">{{ c.label }}</option>
              </select>
            </label>
            <label class="f-label">
              <span>反馈主题</span>
              <input v-model="form.subject" type="text" class="ad-input full-w" maxlength="120" placeholder="4-120 个字，一句话说明问题" />
            </label>
            <label v-if="!isLoggedIn" class="f-label">
              <span>你的称呼</span>
              <input v-model="form.username" type="text" class="ad-input full-w" maxlength="20" placeholder="2-20 个字" />
            </label>
            <label v-if="!isLoggedIn" class="f-label">
              <span>联系邮箱</span>
              <input v-model="form.email" type="email" class="ad-input full-w" maxlength="150" placeholder="用于接收回复和专属链接" />
            </label>
          </div>
          <label class="f-label">
            <span>详细说明</span>
            <textarea v-model="form.content" class="ad-textarea full-w" rows="6" maxlength="2000" placeholder="请描述具体情况，涉及订单或商品请附上编号，便于管理员核查（10-2000 字）" />
          </label>
          <div class="form-actions">
            <span class="muted counter">{{ form.content.length }} / 2000</span>
            <button type="submit" class="btn-primary" :disabled="submitting">
              {{ submitting ? '提交中…' : '提交反馈' }}
            </button>
          </div>
        </form>

        <div v-if="createdGuestLink" class="created-box">
          <b>反馈已提交</b>
          <p>请保存下面的专属链接，管理员回复后可凭链接查看并继续沟通：</p>
          <div class="link-row">
            <input :value="createdGuestLink" class="ad-input mono" readonly />
            <button type="button" class="btn-ghost" @click="copyLink">复制链接</button>
          </div>
        </div>
      </section>
      <section v-else class="panel loading-panel">用户反馈功能已暂时关闭，已提交的工单仍可通过邮件链接查看。</section>

      <section v-if="isLoggedIn" class="panel list-panel">
        <div class="form-head">
          <h2>我的反馈</h2>
          <span class="muted">{{ myTickets.length }} 条</span>
        </div>
        <div v-if="myTickets.length" class="ticket-list">
          <button v-for="t in myTickets" :key="t.id" type="button" class="ticket-card" @click="openTicket(t.id)">
            <div class="ticket-card-main">
              <span class="chip" :class="statusClass(t.status)">{{ STATUS_LABEL[t.status] }}</span>
              <b>{{ t.subject }}</b>
              <span class="muted">{{ CATEGORY_LABEL[t.category] }} · {{ formatFull(t.created_at) }}</span>
            </div>
            <span v-if="Number(t.unread_replies) > 0" class="unread-pill">{{ t.unread_replies }} 条新回复</span>
            <span v-else class="muted">查看 →</span>
          </button>
        </div>
        <p v-else class="muted empty-note">还没有提交过反馈。</p>
      </section>
    </template>
  </section>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createFeedback, listMyFeedback, getFeedbackTicket, addFeedbackMessage } from '@/api/feedback'
import { useUserStore } from '@/stores/user'
import { useFeatureStore } from '@/stores/feature'
import toast from '@/utils/toast'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const featureStore = useFeatureStore()

const isLoggedIn = computed(() => !!userStore.token)
const isEnabled = (key) => featureStore.isEnabled(key)

const CATEGORY_OPTIONS = [
  { value: 'account', label: '账号问题 / 申诉' },
  { value: 'trade', label: '交易纠纷' },
  { value: 'report', label: '违规举报' },
  { value: 'suggestion', label: '产品建议' },
  { value: 'other', label: '其他' }
]
const CATEGORY_LABEL = Object.fromEntries(CATEGORY_OPTIONS.map((c) => [c.value, c.label]))
const STATUS_LABEL = { pending: '待回复', replied: '已回复', closed: '已关闭' }
const statusClass = (s) => ({ 'is-pending': s === 'pending', 'is-replied': s === 'replied', 'is-closed': s === 'closed' })

const view = ref('form')
const loadingTicket = ref(false)
const ticket = ref(null)
const messages = ref([])
const token = ref('')
const followUp = ref('')
const sending = ref(false)

const submitting = ref(false)
const createdGuestLink = ref('')
const myTickets = ref([])
const form = reactive({ category: 'account', subject: '', content: '', username: '', email: '' })

const formatFull = (d) => (d ? new Date(d).toLocaleString('zh-CN', { hour12: false }) : '-')

const resetForm = () => {
  form.category = 'account'
  form.subject = ''
  form.content = ''
}

const submit = async () => {
  if (submitting.value) return
  if (form.subject.trim().length < 4) {
    toast.warning('反馈主题至少 4 个字')
    return
  }
  if (form.content.trim().length < 10) {
    toast.warning('详细说明至少 10 个字')
    return
  }
  if (!isLoggedIn.value) {
    if (form.username.trim().length < 2) {
      toast.warning('请填写 2-20 个字的称呼')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      toast.warning('请填写有效的联系邮箱')
      return
    }
  }
  submitting.value = true
  try {
    const res = await createFeedback({
      category: form.category,
      subject: form.subject.trim(),
      content: form.content.trim(),
      username: form.username.trim(),
      email: form.email.trim()
    })
    toast.success(res.message || '反馈已提交')
    resetForm()
    if (isLoggedIn.value) {
      await loadMine()
      if (res.ticket?.id) openTicket(res.ticket.id)
    } else {
      const t = res.ticket?.id
      const accessToken = res.accessToken || res.ticket?.access_token || ''
      createdGuestLink.value = `${window.location.origin}/feedback?ticket=${t}${accessToken ? `&token=${accessToken}` : ''}`
    }
  } catch (error) {
    toast.error(error?.response?.data?.error || '提交反馈失败')
  } finally {
    submitting.value = false
  }
}

const copyLink = async () => {
  try {
    await navigator.clipboard.writeText(createdGuestLink.value)
    toast.success('链接已复制')
  } catch {
    toast.warning('复制失败，请手动选中复制')
  }
}

const loadMine = async () => {
  if (!isLoggedIn.value) return
  try {
    const res = await listMyFeedback()
    myTickets.value = res.items || []
  } catch (error) {
    console.error('读取我的反馈失败:', error)
  }
}

const openTicket = async (id) => {
  if (!id) return
  loadingTicket.value = true
  view.value = 'ticket'
  try {
    const res = await getFeedbackTicket(id, token.value)
    ticket.value = res.ticket
    messages.value = res.messages || []
    followUp.value = ''
    await loadMine()
  } catch (error) {
    toast.error(error?.response?.data?.error || '读取工单失败，请使用邮件中的专属链接')
    view.value = 'form'
  } finally {
    loadingTicket.value = false
  }
}

const sendFollowUp = async () => {
  if (!ticket.value || sending.value) return
  const content = followUp.value.trim()
  if (content.length < 2) return
  sending.value = true
  try {
    const res = await addFeedbackMessage(ticket.value.id, content, token.value)
    toast.success(res.message || '已补充说明')
    followUp.value = ''
    const detail = await getFeedbackTicket(ticket.value.id, token.value)
    ticket.value = detail.ticket
    messages.value = detail.messages || []
  } catch (error) {
    toast.error(error?.response?.data?.error || '发送失败')
  } finally {
    sending.value = false
  }
}

const backToList = () => {
  view.value = 'form'
  ticket.value = null
  messages.value = []
  router.replace({ path: '/feedback' })
  loadMine()
}

const bootFromQuery = async () => {
  const id = Number(route.query.ticket)
  token.value = String(route.query.token || '')
  if (Number.isInteger(id) && id > 0) {
    await openTicket(id)
  }
}

onMounted(async () => {
  await featureStore.load()
  await loadMine()
  await bootFromQuery()
})

watch(() => route.query.ticket, () => bootFromQuery())
</script>

<style scoped>
.feedback-page { width: min(980px, calc(100% - 32px)); margin: 0 auto; padding: 28px 0 64px; display: grid; gap: 18px; }
.eyebrow { margin: 0; color: var(--primary, #d96b2b); font-size: 12px; font-weight: 700; letter-spacing: .08em; }
.page-head { display: flex; justify-content: space-between; gap: 16px; align-items: flex-end; flex-wrap: wrap; }
.page-head h1 { margin: 6px 0 0; font-size: 26px; }
.page-sub { margin: 8px 0 0; max-width: 640px; color: var(--text-3); font-size: 13px; line-height: 1.7; }
.panel { border: 1px solid var(--line); border-radius: 14px; background: #fff; padding: 20px; }
.loading-panel { color: var(--text-3); text-align: center; padding: 40px 20px; }
.form-panel, .list-panel { display: grid; gap: 16px; }
.form-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; flex-wrap: wrap; }
.form-head h2 { margin: 0; font-size: 17px; }
.form-head p, .form-head .muted { margin: 6px 0 0; color: var(--text-3); font-size: 12.5px; line-height: 1.6; }
.feedback-form { display: grid; gap: 14px; }
.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.form-actions { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.created-box { display: grid; gap: 8px; padding: 14px; border-radius: 10px; background: #f4faf5; border: 1px solid #cfe8d5; }
.created-box p { margin: 0; font-size: 13px; color: #2c6a3d; }
.link-row { display: flex; gap: 8px; }
.link-row .ad-input { flex: 1; }
.ticket-list { display: grid; gap: 10px; }
.ticket-card { display: flex; justify-content: space-between; align-items: center; gap: 14px; padding: 13px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--cream-1, #fbf9f5); text-align: left; cursor: pointer; }
.ticket-card-main { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-width: 0; }
.ticket-card-main b { font-size: 13.5px; }
.ticket-card-main .muted { font-size: 12px; }
.unread-pill { flex: 0 0 auto; padding: 3px 8px; border-radius: 999px; background: #fff1e6; color: #a45b13; font-size: 11.5px; font-weight: 700; }
.ticket-panel { display: grid; gap: 16px; }
.ticket-head { display: flex; justify-content: space-between; gap: 14px; align-items: flex-start; flex-wrap: wrap; }
.ticket-head h2 { margin: 8px 0 6px; font-size: 19px; }
.ticket-head p { margin: 0; font-size: 12.5px; }
.wait-note { padding: 4px 10px; border-radius: 999px; background: #fff4e8; color: #a45b13; font-size: 12px; font-weight: 700; }
.thread { display: grid; gap: 10px; }
.thread-item { padding: 12px 14px; border-radius: 10px; border: 1px solid var(--line); }
.thread-item.is-user { background: var(--cream-1, #fbf9f5); }
.thread-item.is-admin { background: #fff7f0; border-color: #f1d4bc; }
.thread-item.is-system { background: #f5f5f3; }
.thread-head { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; margin-bottom: 6px; }
.thread-item p { margin: 0; white-space: pre-wrap; word-break: break-word; font-size: 13.5px; line-height: 1.75; }
.reply-box { display: grid; gap: 10px; padding-top: 14px; border-top: 1px solid var(--line); }
.reply-actions { display: flex; justify-content: flex-end; }
.closed-note { margin: 0; padding: 10px 12px; border-radius: 8px; background: #f5f5f3; color: var(--text-3); font-size: 12.5px; }
.chip { display: inline-flex; align-items: center; padding: 3px 8px; border-radius: 999px; font-size: 11.5px; font-weight: 700; }
.chip.is-pending { background: #fff4e8; color: #a45b13; }
.chip.is-replied { background: #edf8f0; color: #217a3b; }
.chip.is-closed { background: #f1f1f1; color: #777; }
@media (max-width: 700px) {
  .feedback-page { padding-top: 18px; }
  .form-grid { grid-template-columns: 1fr; }
}
</style>
