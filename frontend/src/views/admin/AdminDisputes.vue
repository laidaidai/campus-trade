<template>
  <section class="page-enter">
    <header class="page-head">
      <div>
        <h1>纠纷处理</h1>
        <p class="page-sub">一单一纠纷，跟进证据、裁决结果与 7 天申诉期。</p>
      </div>
      <form class="head-tools is-filter" @submit.prevent="reload(1)">
        <label class="filter-field">
          <span>纠纷状态</span>
          <AdminSelect v-model="statusFilter" class="filter-select" aria-label="状态筛选" @change="reload(1)">
            <option value="all">全部状态</option>
            <option value="active">待处理</option>
            <option value="open">待受理</option>
            <option value="processing">处理中</option>
            <option value="appeal">申诉期</option>
            <option value="resolved">已裁决</option>
            <option value="rejected">未支持</option>
            <option value="closed">已结案</option>
            <option value="cancelled">已撤销</option>
          </AdminSelect>
        </label>
        <label class="filter-field is-grow">
          <span>关键词</span>
          <AdminInput
            v-model="search"
            type="search"
            class="search-input"
            placeholder="订单号 / 商品 / 用户"
            aria-label="搜索纠纷"
          />
        </label>
        <div class="filter-actions"><AdminButton type="submit" class="btn-primary">查询</AdminButton></div>
      </form>
    </header>

    <div class="table-wrap">
      <AdminTableBar label="纠纷列表" :total="total" />
      <table class="admin-table disputes-table">
        <thead>
          <tr>
            <th>纠纷</th>
            <th>订单 / 商品</th>
            <th>买家 / 卖家</th>
            <th>问题类型</th>
            <th>状态</th>
            <th>发起人</th>
            <th>更新时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="d in items" :key="d.id" class="dispute-row" @click="openDetail(d)">
            <td class="mono">#{{ d.id }}</td>
            <td>
              <div class="cell-stack">
                <b>订单 #{{ d.order_id }}</b>
                <span :title="d.product_title">{{ d.product_title || '商品已删除' }}</span>
              </div>
            </td>
            <td class="muted">
              <div class="cell-stack">
                <span>{{ d.buyer_name }}</span>
                <span>{{ d.seller_name }}</span>
              </div>
            </td>
            <td class="muted">{{ REASON_LABEL[d.reason] || d.reason }}</td>
            <td>
              <span class="chip">
                <i class="dot" :class="STATUS_DOT[d.status]" />
                {{ STATUS_LABEL[d.status] || d.status }}
              </span>
            </td>
            <td class="muted">{{ d.initiator_name || '—' }}</td>
            <td class="muted">{{ formatDate(d.updated_at) }}</td>
            <td>
              <AdminButton type="button" class="op-btn" @click.stop="openDetail(d)">
                {{ ['open', 'processing', 'resolved', 'rejected'].includes(d.status) ? '处理' : '查看' }}
              </AdminButton>
            </td>
          </tr>
          <tr v-if="!items.length && !loading">
            <td colspan="8" class="empty">没有匹配的纠纷</td>
          </tr>
          <tr v-if="loading">
            <td colspan="8" class="empty">加载中…</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="dispute-cards">
      <AdminButton
        v-for="d in items"
        :key="`card-${d.id}`"
        type="button"
        class="dispute-card"
        @click="openDetail(d)"
      >
        <div class="dc-head">
          <span class="mono">#{{ d.id }} · 订单 #{{ d.order_id }}</span>
          <span class="chip">
            <i class="dot" :class="STATUS_DOT[d.status]" />
            {{ STATUS_LABEL[d.status] || d.status }}
          </span>
        </div>
        <b>{{ d.product_title || '商品已删除' }}</b>
        <p>{{ REASON_LABEL[d.reason] || d.reason }}</p>
        <div class="dc-foot">
          <span>{{ d.initiator_name || '—' }} · {{ formatDate(d.updated_at) }}</span>
          <span>{{ ['open', 'processing', 'resolved', 'rejected'].includes(d.status) ? '处理 ›' : '查看 ›' }}</span>
        </div>
      </AdminButton>
      <p v-if="!items.length && !loading" class="empty">没有匹配的纠纷</p>
    </div>

    <footer class="table-foot">
      <span class="muted">共 {{ total }} 条纠纷</span>
      <div class="pager">
        <AdminButton type="button" class="btn-ghost" :disabled="page <= 1" @click="reload(page - 1)">上一页</AdminButton>
        <span class="mono">{{ page }} / {{ totalPages }}</span>
        <AdminButton type="button" class="btn-ghost" :disabled="page >= totalPages" @click="reload(page + 1)">下一页</AdminButton>
      </div>
    </footer>

    <AdminDrawer
      :open="!!detail"
      size="lg"
      :title="detail ? `纠纷 #${detail.id}` : '纠纷详情'"
      @close="closeDetail"
    >
      <template v-if="detail">
        <div class="dispute-summary">
          <img v-if="productThumb" :src="productThumb" alt="" class="summary-thumb" loading="lazy" />
          <div class="summary-main">
            <span class="summary-kicker">订单 #{{ detail.order_id }} · {{ detail.delivery_mode === 'shipping' ? '邮寄' : '面交' }}</span>
            <h3>{{ detail.product_title || '商品已删除' }}</h3>
            <p>买家 {{ detail.buyer_name }} · 卖家 {{ detail.seller_name }} · ¥{{ formatPrice(detail.price) }}</p>
          </div>
          <span class="chip">
            <i class="dot" :class="STATUS_DOT[detail.status]" />
            {{ STATUS_LABEL[detail.status] || detail.status }}
          </span>
        </div>

        <div class="dispute-reason">
          <span class="mini-label">问题类型</span>
          <b>{{ REASON_LABEL[detail.reason] || detail.reason }}</b>
          <p>{{ detail.description }}</p>
          <div v-if="detail.attachments?.length" class="dispute-evidence">
            <a
              v-for="(url, i) in detail.attachments"
              :key="`d-${i}`"
              :href="getImageUrl(url)"
              target="_blank"
              rel="noopener"
              :aria-label="`查看举证图片 ${i + 1}`"
            >
              <img :src="getImageUrl(url)" alt="" loading="lazy" />
            </a>
          </div>
          <span class="dispute-origin">由 {{ detail.initiator_name || '用户' }} 发起 · {{ formatDate(detail.created_at) }}</span>
        </div>

        <div v-if="detail.order_evidence?.length" class="dispute-reason">
          <span class="mini-label">交易凭证（{{ detail.order_evidence.length }}/6 · 双方上传，只增不删）</span>
          <div class="dispute-evidence">
            <a
              v-for="ev in detail.order_evidence"
              :key="`ev-${ev.id}`"
              :href="getImageUrl(ev.image_url)"
              target="_blank"
              rel="noopener"
              :aria-label="`查看交易凭证 ${ev.id}`"
              :title="`${ev.uploader_name || '用户'} · ${ev.note || '无备注'}`"
            >
              <img :src="getImageUrl(ev.image_url)" alt="" loading="lazy" />
            </a>
          </div>
          <span class="dispute-origin">转账截图 / 面交照片等，已自动关联为裁决依据</span>
        </div>

        <div class="dispute-thread-block">
          <div class="mini-head">
            <span class="mini-label">沟通记录</span>
            <span class="mini-count">{{ (detail.messages || []).length }} 条</span>
          </div>
          <ol v-if="detail.messages?.length" class="dispute-thread">
            <li
              v-for="m in detail.messages"
              :key="m.id"
              :class="{ 'is-admin': m.sender_role === 'admin' }"
            >
              <div class="msg-head">
                <b>{{ m.sender_role === 'admin' ? '平台管理员' : (m.sender_role === 'buyer' ? detail.buyer_name : detail.seller_name) }}</b>
                <span>{{ formatDate(m.created_at) }}</span>
              </div>
              <p>{{ m.content }}</p>
              <div v-if="m.attachments?.length" class="dispute-evidence">
                <a
                  v-for="(url, i) in m.attachments"
                  :key="`m-${m.id}-${i}`"
                  :href="getImageUrl(url)"
                  target="_blank"
                  rel="noopener"
                  :aria-label="`查看留言举证图片 ${i + 1}`"
                >
                  <img :src="getImageUrl(url)" alt="" loading="lazy" />
                </a>
              </div>
            </li>
          </ol>
          <p v-else class="muted empty-inline">暂无沟通记录</p>
        </div>

        <div v-if="detail.fulfillment_status && detail.fulfillment_status !== 'none'" class="fulfill-panel">
          <div class="mini-head">
            <span class="mini-label">裁决履行</span>
            <span class="mini-count">{{ FULFILL_LABEL[detail.fulfillment_status] || detail.fulfillment_status }}</span>
          </div>
          <p class="fulfill-meta">
            义务方：{{ detail.liable_name || '—' }}
            <template v-if="detail.fulfillment_deadline"> · 期限 {{ formatDate(detail.fulfillment_deadline) }}</template>
            <template v-if="detail.fulfillment_claimed_at"> · 标记履行 {{ formatDate(detail.fulfillment_claimed_at) }}</template>
            <template v-if="detail.fulfillment_confirmed_at"> · 确认 {{ formatDate(detail.fulfillment_confirmed_at) }}</template>
          </p>
          <p class="handle-tip">超期未履行将自动计入义务方信用（默认 1 次提醒 / 累计 2 次受限 / 3 次失信，阈值见安全设置）；确认履行后义务方信用回升一级。</p>
          <div v-if="detail.fulfillment_status !== 'confirmed'" class="fulfill-actions">
            <AdminButton type="button" class="btn-primary" :disabled="fulfillSaving" @click="handleFulfill('confirm')">
              {{ fulfillSaving ? '提交中…' : '核实已履行，确认' }}
            </AdminButton>
            <AdminButton
              v-if="detail.fulfillment_status === 'claimed'"
              type="button"
              class="btn-ghost"
              :disabled="fulfillSaving"
              @click="handleFulfill('reject')"
            >
              驳回履行声明
            </AdminButton>
          </div>
        </div>

        <form v-if="detail.status !== 'cancelled' && detail.status !== 'closed'" id="dispute-handle-form" class="dispute-handle" @submit.prevent="save">
          <div class="mini-head">
            <span class="mini-label">平台处理</span>
            <span v-if="detail.handled_by_name" class="mini-count">上次由 {{ detail.handled_by_name }} 处理</span>
          </div>

          <p v-if="appealHint" class="handle-appeal">{{ appealHint }}</p>

          <div class="handle-grid">
            <label class="field">
              <span>处理状态</span>
              <AdminSelect v-model="form.status">
                <option value="processing">处理中</option>
                <option value="resolved">裁决：已解决（进入申诉期）</option>
                <option value="rejected">裁决：未支持（进入申诉期）</option>
                <option v-if="['resolved', 'rejected'].includes(detail.status)" value="closed">核实履行，提前结案</option>
              </AdminSelect>
            </label>
            <label class="field">
              <span>处理结果</span>
              <AdminSelect v-model="form.resolution">
                <option value="">暂不选择</option>
                <option value="refund">退款 / 退货</option>
                <option value="return">退货退款</option>
                <option value="compensate">部分补偿</option>
                <option value="no_action">维持原交易</option>
                <option value="other">其他处理</option>
              </AdminSelect>
            </label>
          </div>

          <label v-if="needsLiableParty" class="field">
            <span>履行义务方（线下退款 / 退货 / 补偿）</span>
            <AdminSelect v-model="form.liable_user_id">
              <option :value="detail.seller_id">卖家 {{ detail.seller_name }}（默认）</option>
              <option :value="detail.buyer_id">买家 {{ detail.buyer_name }}</option>
            </AdminSelect>
          </label>

          <label class="field">
            <span>处理说明（用户可见）</span>
            <textarea
              v-model="form.resolution_note"
              rows="2"
              maxlength="1000"
              placeholder="说明判断依据或后续动作"
            ></textarea>
          </label>

          <label class="field">
            <span>回复双方（可选）</span>
            <textarea
              v-model="form.reply"
              rows="2"
              maxlength="1000"
              placeholder="会同步到纠纷沟通记录并通知买卖双方"
            ></textarea>
          </label>

          <p class="handle-tip">裁决后进入申诉期（默认 7 天，可在安全设置调整），期满系统自动结案并按裁决恢复商品状态；核实双方已线下履行可提前结案。系统不会自动发起退款或退货，退款 / 补偿需线下另行完成。</p>

        </form>

        <div v-else-if="detail.status === 'closed'" class="handle-closed">
          该纠纷已结案{{ detail.closed_at ? `（${formatDate(detail.closed_at)}）` : '' }}，处理结论与沟通记录留存备查，商品与订单限制已解除。
        </div>
        <div v-else class="handle-closed">该纠纷已由用户撤销，沟通记录仅作留存。</div>
      </template>

      <template #footer>
        <div class="modal-foot-actions">
          <AdminButton type="button" class="btn-ghost" @click="closeDetail">关闭</AdminButton>
          <AdminButton
            v-if="detail && detail.status !== 'cancelled' && detail.status !== 'closed'"
            type="submit"
            form="dispute-handle-form"
            class="btn-primary"
            :disabled="saving"
          >
            {{ saving ? '保存中…' : (form.status === 'closed' ? '确认结案' : '保存处理') }}
          </AdminButton>
        </div>
      </template>
    </AdminDrawer>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getDisputeDetail, listDisputes, updateDispute, handleDisputeFulfillment } from '@/api/admin'
import { getImageUrl } from '@/config'
import AdminDrawer from './AdminDrawer.vue'
import AdminTableBar from './AdminTableBar.vue'
import toast from '@/utils/toast'
import { formatPrice } from '@/utils/price'
import AdminButton from '@/components/admin/AdminButton.vue'
import AdminInput from '@/components/admin/AdminInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'

const REASON_LABEL = {
  not_received: '未收到商品 / 未完成面交',
  not_as_described: '商品与描述不符',
  refund: '需要退款 / 退货',
  other: '其他交易问题'
}

const STATUS_LABEL = {
  open: '待受理',
  processing: '处理中',
  resolved: '已裁决 · 申诉期',
  rejected: '未支持 · 申诉期',
  cancelled: '已撤销',
  closed: '已结案'
}

const STATUS_DOT = {
  open: 'dot--red',
  processing: 'dot--amber',
  resolved: 'dot--amber',
  rejected: 'dot--gray',
  cancelled: 'dot--gray',
  closed: 'dot--green'
}

const items = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const loading = ref(false)
const route = useRoute()
// 默认与其余列表一致看全部，避免历史纠纷被藏起来；仪表盘「待处理」入口带 status=active 直达待办队列
const statusFilter = ref(route.query.status === 'active' ? 'active' : 'all')
const search = ref('')
const detail = ref(null)
const saving = ref(false)
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const productThumb = computed(() => (detail.value?.product_image ? getImageUrl(detail.value.product_image) : ''))
const form = reactive({ status: 'processing', resolution: '', resolution_note: '', reply: '', liable_user_id: null })

const FULFILL_LABEL = {
  pending: '待履行',
  claimed: '已标记履行，待核实',
  confirmed: '履行已确认',
  overdue: '超期未履行'
}
const fulfillSaving = ref(false)
const needsLiableParty = computed(() =>
  form.status === 'resolved' && ['refund', 'return', 'compensate'].includes(form.resolution)
)

const handleFulfill = async (action) => {
  if (!detail.value || fulfillSaving.value) return
  fulfillSaving.value = true
  try {
    const res = await handleDisputeFulfillment(detail.value.id, action)
    toast.success(res.message || '已处理')
    const data = await getDisputeDetail(detail.value.id)
    detail.value = data
    resetForm(data)
  } catch (error) {
    toast.error(error.response?.data?.error || '履行核实失败')
  } finally {
    fulfillSaving.value = false
  }
}

const appealHint = computed(() => {
  const d = detail.value
  if (!d || !['resolved', 'rejected'].includes(d.status)) return ''
  return d.appeal_deadline
    ? `当前处于裁决申诉期，至 ${formatDate(d.appeal_deadline)} 期满自动结案。申诉期内可修正裁决；核实双方已履行后可选择「提前结案」。`
    : '当前处于裁决申诉期，期满自动结案。'
})

const formatDate = (value) => {
  if (!value) return '—'
  const d = new Date(value)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const resetForm = (data) => {
  form.status = ['open', 'processing'].includes(data.status) ? 'processing' : data.status
  form.resolution = data.resolution || ''
  form.resolution_note = data.resolution_note || ''
  form.reply = ''
  form.liable_user_id = data.liable_user_id || data.seller_id
}

const reload = async (nextPage = page.value) => {
  loading.value = true
  page.value = nextPage
  try {
    const data = await listDisputes({ status: statusFilter.value, search: search.value.trim(), page: page.value, pageSize })
    items.value = data.items || []
    total.value = data.total || 0
  } catch (error) {
    toast.error(error.response?.data?.error || '加载纠纷失败')
  } finally {
    loading.value = false
  }
}

const openDetail = async (row) => {
  try {
    const data = await getDisputeDetail(row.id)
    detail.value = data
    resetForm(data)
  } catch (error) {
    toast.error(error.response?.data?.error || '加载纠纷详情失败')
  }
}

const closeDetail = () => {
  detail.value = null
}

const save = async () => {
  if (!detail.value || saving.value) return
  if (form.status === 'resolved' && !form.resolution) {
    toast.error('标记已解决时请选择处理结果')
    return
  }
  if (form.status === 'closed' && !form.resolution && !detail.value.resolution) {
    toast.error('结案前请先记录处理结果')
    return
  }
  saving.value = true
  try {
    await updateDispute(detail.value.id, {
      status: form.status,
      resolution: form.status === 'processing' ? null : (form.resolution || null),
      resolution_note: form.resolution_note.trim(),
      reply: form.reply.trim(),
      liable_user_id: needsLiableParty.value ? form.liable_user_id : null
    })
    toast.success(form.status === 'closed' ? '纠纷已结案，已通知买卖双方' : '处理已保存，已通知买卖双方')
    form.reply = ''
    await reload()
    const data = await getDisputeDetail(detail.value.id)
    detail.value = data
    resetForm(data)
  } catch (error) {
    toast.error(error.response?.data?.error || '保存处理失败')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  await reload(1)
  const openId = Number(route.query.open)
  if (Number.isInteger(openId) && openId > 0) {
    await openDetail({ id: openId })
  }
})

// 同页切换入口（如从仪表盘「待处理纠纷」跳到侧栏「纠纷」）时同步筛选口径
watch(
  () => route.query.status,
  (value) => {
    const next = value === 'active' ? 'active' : 'all'
    if (next === statusFilter.value) return
    statusFilter.value = next
    reload(1)
  }
)
</script>

<style scoped>
.dispute-row { cursor: pointer; }

.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.cell-stack b {
  color: var(--ad-ink);
  font-size: 12.5px;
  font-weight: 650;
}

.cell-stack span {
  max-width: 220px;
  overflow: hidden;
  color: var(--ad-ink-3);
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dispute-summary {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 16px;
  background: var(--ad-soft);
  border-radius: 16px;
}

.summary-main { flex: 1; min-width: 0; }
.summary-thumb {
  width: 56px;
  height: 56px;
  flex: none;
  border-radius: 12px;
  object-fit: cover;
  background: var(--ad-surface-2);
}
.summary-kicker {
  color: var(--ad-ink-3);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.06em;
}
.summary-main h3 {
  margin: 5px 0 3px;
  color: var(--ad-ink);
  font-size: 17px;
  font-weight: 750;
  line-height: 1.35;
}
.summary-main p {
  margin: 0;
  color: var(--ad-ink-3);
  font-size: 11.5px;
}

.dispute-reason,
.dispute-thread-block,
.dispute-handle {
  margin-top: 16px;
}

.mini-label {
  color: var(--ad-ink-3);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.dispute-reason b {
  display: block;
  margin-top: 5px;
  color: var(--ad-ink);
  font-size: 13px;
}

.dispute-reason p {
  margin: 6px 0 0;
  color: var(--ad-ink-2);
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.dispute-origin {
  display: block;
  margin-top: 6px;
  color: var(--ad-ink-3);
  font-family: var(--font-mono);
  font-size: 11px;
}

.mini-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.mini-count {
  color: var(--ad-ink-3);
  font-size: 11px;
}

.dispute-evidence {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.dispute-evidence a {
  display: block;
  width: 56px;
  height: 56px;
  overflow: hidden;
  background: var(--ad-soft);
  border-radius: 9px;
}

.dispute-evidence img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.dispute-thread {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 260px;
  margin: 0;
  padding: 2px;
  overflow-y: auto;
  list-style: none;
}

.dispute-thread li {
  max-width: 92%;
  padding: 10px 12px;
  background: var(--ad-soft);
  border-radius: 13px;
}

.dispute-thread li.is-admin {
  align-self: flex-end;
  background: var(--ad-accent-grad);
  color: var(--ad-on-accent);
}

.msg-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 4px;
}

.msg-head b { font-size: 11px; font-weight: 700; }
.msg-head span { color: var(--ad-ink-3); font-family: var(--font-mono); font-size: 11px; }
.dispute-thread li.is-admin .msg-head span { color: inherit; opacity: .94; }

.dispute-thread li p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}

.dispute-handle {
  padding-top: 2px;
}

.handle-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-bottom: 12px;
  color: var(--ad-ink-3);
  font-size: 11px;
  font-weight: 600;
}

.field select,
.field textarea {
  width: 100%;
  padding: 9px 34px 9px 11px;
  background-color: var(--ad-surface);
  border: 1px solid var(--ad-line, rgb(0 0 0 / 12%));
  border-radius: 10px;
  color: var(--ad-ink);
  font-family: var(--font-body);
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
}

.field select:focus,
.field textarea:focus {
  outline: none;
  border-color: var(--ad-ink);
}

.handle-tip {
  margin: 0 0 12px;
  color: var(--ad-ink-3);
  font-size: 11px;
  line-height: 1.6;
}

.handle-appeal {
  margin: 0 0 12px;
  padding: 9px 12px;
  background: var(--ad-soft);
  border-radius: 10px;
  color: var(--ad-ink-2);
  font-size: 11.5px;
  line-height: 1.6;
}


.handle-closed {
  margin-top: 16px;
  padding: 12px 14px;
  background: var(--ad-soft);
  border-radius: 12px;
  color: var(--ad-ink-3);
  font-size: 12px;
}

.fulfill-panel {
  margin-top: 16px;
  padding: 12px 14px;
  background: var(--ad-soft);
  border-radius: 12px;
}
.fulfill-meta {
  margin: 6px 0 8px;
  color: var(--ad-ink-2);
  font-size: 12px;
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
}
.fulfill-actions { display: flex; flex-wrap: wrap; gap: 8px; }

.empty-inline { margin: 0; }

@media (max-width: 640px) {
  .handle-grid { grid-template-columns: 1fr; }
  .dispute-summary { flex-direction: column; }
  .dispute-thread li { max-width: 96%; }
  .field select,
  .field textarea { font-size: 16px; }
}

/* 1190px 桌面档：列多时允许横向滚动，并让「操作」列吸附右侧，避免被裁掉 */
.disputes-table { min-width: 1040px; }
.disputes-table th:nth-child(7),
.disputes-table td:nth-child(7) { white-space: nowrap; }
.disputes-table th:last-child,
.disputes-table td:last-child {
  position: sticky;
  right: 0;
  z-index: 2;
  background: var(--ad-surface);
  box-shadow: -10px 0 18px -12px rgb(var(--mg-shadow-rgb, 24 22 20) / .22);
}

.disputes-table tbody tr:nth-child(even) td:last-child { background: var(--ad-surface-soft); }
.disputes-table tbody tr:hover td:last-child { background: var(--ad-accent-soft); }

/* 1190～1400 桌面档：收起「发起人」（手机卡片仍保留），压缩内边距让八列表格完整落在容器内 */
@media (max-width: 1400px) {
  .disputes-table { min-width: 0; }
  .disputes-table th,
  .disputes-table td { padding-left: 10px; padding-right: 10px; }
  .disputes-table th:nth-child(6),
  .disputes-table td:nth-child(6) { display: none; }
  .disputes-table td:nth-child(2) .cell-stack span { max-width: 180px; }
}

.dispute-cards { display: none; }

@media (max-width: 640px) {
  .table-wrap { display: none; }
  .dispute-cards {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .dispute-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;
    padding: 14px;
    background: var(--ad-surface);
    border: 0;
    border-radius: 16px;
    text-align: left;
    box-shadow: var(--ad-shadow-card);
    cursor: pointer;
  }

  .dc-head,
  .dc-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .dc-head > .mono {
    color: var(--ad-ink-3);
    font-family: var(--font-mono);
    font-size: 11px;
    letter-spacing: 0.04em;
  }

  .dispute-card > b {
    color: var(--ad-ink);
    font-size: 14px;
    font-weight: 700;
    line-height: 1.4;
  }

  .dispute-card > p {
    margin: 0;
    color: var(--ad-ink-3);
    font-size: 11.5px;
  }

  .dc-foot {
    margin-top: 2px;
    color: var(--ad-ink-3);
    font-size: 11px;
  }

  .dc-foot span:last-child { color: var(--ad-ink); font-weight: 650; }
}
</style>
