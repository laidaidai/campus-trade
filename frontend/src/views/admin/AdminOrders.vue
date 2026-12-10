<template>
  <section class="page-enter">
    <header class="page-head">
      <div>
        <h1>订单管理</h1>
        <p class="page-sub">查看订单流转、线下交易留证与异常订单标注。</p>
      </div>
      <form class="head-tools is-filter" @submit.prevent="reload(1)">
        <label class="filter-field">
          <span>订单状态</span>
          <AdminSelect v-model="statusFilter" class="filter-select" aria-label="状态筛选" @change="reload(1)">
            <option value="all">全部状态</option>
            <option value="pending">待确认</option>
            <option value="confirmed">已确认</option>
            <option value="paid">已付款</option>
            <option value="shipped">已发货</option>
            <option value="completed">已完成</option>
            <option value="cancelled">已取消</option>
          </AdminSelect>
        </label>
        <label class="filter-field">
          <span>纠纷状态</span>
          <AdminSelect v-model="disputeFilter" class="filter-select" aria-label="纠纷筛选" @change="reload(1)">
            <option value="all">全部纠纷</option>
            <option value="disputed">纠纷中</option>
            <option value="resolved">已处理</option>
            <option value="none">无纠纷</option>
          </AdminSelect>
        </label>
        <label class="filter-field is-grow">
          <span>关键词</span>
          <AdminInput
            v-model="search"
            type="search"
            class="search-input"
            placeholder="商品 / 买家 / 卖家"
            aria-label="搜索订单"
          />
        </label>
        <div class="filter-actions"><AdminButton type="submit" class="btn-primary">查询</AdminButton></div>
      </form>
    </header>

    <div class="table-wrap">
      <AdminTableBar label="订单列表" :total="total" />
      <table class="admin-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>商品</th>
            <th>买家</th>
            <th>卖家</th>
            <th>成交价</th>
            <th>方式</th>
            <th>状态</th>
            <th>创建时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="o in items" :key="o.id">
            <td class="mono">{{ o.id }}</td>
            <td>
              <router-link
                :to="o.product_id ? `/product/${o.product_id}` : '/admin/products'"
                class="prod-title"
                :title="o.product_title || (o.product_id ? `商品 #${o.product_id}` : '商品信息缺失')"
              >
                {{ o.product_title || (o.product_id ? `商品 #${o.product_id}` : '商品信息缺失') }}
              </router-link>
            </td>
            <td class="muted">{{ o.buyer_name || '—' }}</td>
            <td class="muted">{{ o.seller_name || '—' }}</td>
            <td class="mono">¥{{ formatPrice(o.price) }}</td>
            <td class="muted">{{ o.delivery_mode === 'shipping' ? '邮寄' : '面交' }}</td>
            <td>
              <div class="status-cell">
                <span class="chip">
                  <i class="dot" :class="ORDER_DOT[o.status]" />
                  {{ ORDER_LABEL[o.status] || o.status }}
                </span>
                <span
                  v-if="o.dispute_flag && o.dispute_flag !== 'none'"
                  class="chip dispute-chip"
                  :title="o.admin_note || ''"
                >
                  <i class="dot" :class="DISPUTE_DOT[o.dispute_flag]" />
                  {{ DISPUTE_LABEL[o.dispute_flag] }}
                </span>
                <span v-else-if="o.admin_note" class="note-tag" :title="o.admin_note">有备注</span>
              </div>
            </td>
            <td class="muted">{{ formatDate(o.created_at) }}</td>
            <td>
              <AdminButton type="button" class="op-btn" @click="openDetail(o)">详情</AdminButton>
            </td>
          </tr>
          <tr v-if="!items.length && !loading">
            <td colspan="9" class="empty">没有匹配的订单</td>
          </tr>
        </tbody>
      </table>
    </div>

    <footer class="table-foot">
      <span class="muted">共 {{ total }} 笔订单</span>
      <div class="pager">
        <AdminButton type="button" class="btn-ghost" :disabled="page <= 1" @click="reload(page - 1)">上一页</AdminButton>
        <span class="mono">{{ page }} / {{ totalPages }}</span>
        <AdminButton type="button" class="btn-ghost" :disabled="page >= totalPages" @click="reload(page + 1)">下一页</AdminButton>
      </div>
    </footer>

    <!-- 订单详情居中双栏弹窗 -->
    <AdminDrawer
      :open="!!detail"
      size="lg"
      :title="detail ? `订单 #${detail.id}` : '订单详情'"
      @close="detail = null"
    >
      <template v-if="detail" #header-badge>
        <span v-if="detail.dispute_flag === 'disputed'" class="modal-badge modal-badge--danger">
          <i class="dot dot--red" />纠纷中
        </span>
        <span v-else-if="detail.dispute_flag === 'resolved'" class="modal-badge modal-badge--ok">
          <i class="dot dot--green" />纠纷已处理
        </span>
      </template>

      <template v-if="detail" #header-extra>
        <span class="modal-price">¥{{ formatPrice(detail.price) }}</span>
      </template>

      <template v-if="detail">
        <div class="modal-split">
          <div>
            <div class="drawer-sec">
              <h3>交易信息</h3>
              <div class="item-card">
                <img v-if="orderThumb" :src="orderThumb" alt="" class="thumb" loading="lazy" />
                <span v-else class="thumb item-thumb-empty" aria-hidden="true" />
                <span class="item-title">{{ detail.product_title || `#${detail.product_id}` }}</span>
              </div>
              <div class="kv"><span class="k">买家 / 卖家</span><span class="v plain name-arrow">{{ detail.buyer_name || '—' }}<IslandIcon name="ArrowRight" :size="11" aria-hidden="true" />{{ detail.seller_name || '—' }}</span></div>
              <div class="kv"><span class="k">交付方式</span><span class="v plain">{{ detail.delivery_mode === 'shipping' ? '邮寄' : '面交' }}</span></div>
              <div class="kv" v-if="detail.delivery_mode === 'meetup'">
                <span class="k">面交约定</span>
                <span class="v plain">{{ detail.meetup_place || '—' }}<br />{{ detail.meetup_time || '' }}</span>
              </div>
              <div class="kv" v-if="detail.delivery_mode === 'shipping' && detail.address_full">
                <span class="k">收货地址</span>
                <span class="v plain">{{ detail.address_name }} {{ detail.address_phone }}<br />{{ detail.address_full }}</span>
              </div>
              <div class="kv" v-if="detail.remark"><span class="k">订单备注</span><span class="v plain">{{ detail.remark }}</span></div>
            </div>

            <div class="drawer-sec">
              <h3>状态时间线</h3>
              <div class="timeline">
                <div
                  v-for="step in detail.timeline"
                  :key="step.key"
                  class="timeline-step"
                  :class="{ done: !!step.at && step.key !== 'cancelled', cancel: !!step.at && step.key === 'cancelled' }"
                >
                  <i class="timeline-dot" />
                  <div>
                    <div class="timeline-label">{{ step.label }}</div>
                    <div class="timeline-time">{{ step.at ? formatFull(step.at) : '未发生' }}</div>
                  </div>
                </div>
              </div>
            </div>

            <div v-if="detail.evidence?.length" class="drawer-sec">
              <h3>交易凭证（{{ detail.evidence.length }}/6 · 只增不删）</h3>
              <div class="order-evidence-grid">
                <a
                  v-for="ev in detail.evidence"
                  :key="`ev-${ev.id}`"
                  :href="getImageUrl(ev.image_url)"
                  target="_blank"
                  rel="noopener"
                  :aria-label="`查看交易凭证 ${ev.id}`"
                  :title="`${ev.uploader_name || '用户'} · ${ev.note || '无备注'}`"
                >
                  <img :src="getImageUrl(ev.image_url)" alt="" loading="lazy" />
                  <span>{{ ev.uploader_name || '用户' }}</span>
                </a>
              </div>
            </div>
          </div>

          <router-link
            v-if="detail.dispute_id"
            :to="`/admin/disputes?open=${detail.dispute_id}`"
            class="dispute-link-card"
          >
            <div>
              <span class="dispute-link-kicker">平台纠纷 #{{ detail.dispute_id }}</span>
              <b>{{ { open: '待受理', processing: '处理中', resolved: '已裁决 · 申诉期', rejected: '未支持 · 申诉期', cancelled: '已撤销', closed: '已结案' }[detail.dispute_status] || '处理中' }}</b>
            </div>
            <span>前往纠纷台账处理 ›</span>
          </router-link>

          <div class="modal-soft-card">
            <div class="drawer-sec">
              <h3>{{ detail.dispute_id ? '内部备注' : '管理员纠纷标注' }}</h3>
              <form id="order-note-form" class="note-form" @submit.prevent="submitNote">
                <template v-if="!detail.dispute_id">
                  <label class="field-label" for="order-dispute-select">纠纷状态</label>
                  <AdminSelect id="order-dispute-select" v-model="noteForm.dispute_flag" class="filter-select full-w">
                    <option value="none">无纠纷</option>
                    <option value="disputed">纠纷中</option>
                    <option value="resolved">已处理</option>
                  </AdminSelect>
                </template>
                <p v-else class="dispute-managed-tip">该订单已有用户发起的平台纠纷，状态与结果请在纠纷台账维护。</p>

                <div class="field-row">
                  <label class="field-label" for="order-admin-note">处理备注</label>
                  <span class="char-count mono">{{ noteForm.note.length }} / 500</span>
                </div>
                <textarea
                  id="order-admin-note"
                  v-model="noteForm.note"
                  class="note-textarea"
                  rows="4"
                  maxlength="500"
                  placeholder="记录纠纷缘由、双方沟通情况或处理结论（仅管理员可见）"
                />

                <label class="field-label" for="order-notify-target" style="margin-top: 6px">同步发送系统消息通知</label>
                <AdminSelect id="order-notify-target" v-model="noteForm.notifyTarget" class="filter-select full-w">
                  <option value="none">仅保存备注，暂不发送通知</option>
                  <option value="both">同时通知买家与卖家（推荐）</option>
                  <option value="buyer">仅通知买家（{{ detail.buyer_name }}）</option>
                  <option value="seller">仅通知卖家（{{ detail.seller_name }}）</option>
                </AdminSelect>

                <textarea
                  v-if="noteForm.notifyTarget !== 'none'"
                  v-model="noteForm.notifyMessage"
                  class="note-textarea"
                  rows="3"
                  maxlength="400"
                  placeholder="发给用户的通知正文（留空将自动按纠纷状态与备注生成）"
                />

                <p v-if="detail.note_updated_by_name" class="muted note-meta">
                  上次更新：{{ detail.note_updated_by_name }} · {{ formatFull(detail.note_updated_at) }}
                </p>
              </form>
            </div>
          </div>
        </div>
      </template>

      <template v-if="detail" #footer>
        <span v-if="noteMsg" class="note-feedback" :class="{ err: noteErr }">{{ noteMsg }}</span>
        <div class="modal-foot-actions">
          <AdminButton type="button" class="btn-ghost" @click="detail = null">关闭</AdminButton>
          <AdminButton type="submit" form="order-note-form" class="btn-primary" :disabled="savingNote" title="保存后写入操作审计日志">
            {{ savingNote ? '保存中…' : '保存标注' }}
          </AdminButton>
        </div>
      </template>
    </AdminDrawer>
  </section>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { listOrders, getOrderDetail, saveOrderNote } from '@/api/admin'
import { getImageUrl } from '@/config'
import { formatPrice } from '@/utils/price'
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
const statusFilter = ref('all')
const disputeFilter = ref('all')
const search = ref('')
const loading = ref(false)
const detail = ref(null)

const noteForm = reactive({ dispute_flag: 'none', note: '', notifyTarget: 'none', notifyMessage: '' })
const savingNote = ref(false)
const noteMsg = ref('')
const noteErr = ref(false)

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))

const orderThumb = computed(() => {
  const imgs = detail.value?.product_images
  return Array.isArray(imgs) && imgs.length ? getImageUrl(imgs[0]) : ''
})

const ORDER_LABEL = {
  pending: '待确认', confirmed: '已确认', paid: '已付款',
  shipped: '已发货', completed: '已完成', cancelled: '已取消'
}
const ORDER_DOT = {
  pending: 'dot--amber', confirmed: 'dot--blue', paid: 'dot--blue',
  shipped: 'dot--blue', completed: 'dot--green', cancelled: 'dot--gray'
}
const DISPUTE_LABEL = { none: '无纠纷', disputed: '纠纷中', resolved: '已处理' }
const DISPUTE_DOT = { disputed: 'dot--red', resolved: 'dot--green', none: 'dot--gray' }

const formatDate = (d) => {
  if (!d) return '-'
  const date = new Date(d)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const formatFull = (d) => (d ? new Date(d).toLocaleString('zh-CN', { hour12: false }) : '-')

const reload = async (p = page.value) => {
  loading.value = true
  try {
    const data = await listOrders({
      status: statusFilter.value,
      dispute: disputeFilter.value,
      search: search.value.trim(),
      page: p,
      pageSize
    })
    items.value = data.items || []
    total.value = data.total || 0
    page.value = data.page || p
  } catch (error) {
    console.error('获取订单列表失败:', error)
  } finally {
    loading.value = false
  }
}

const openDetail = async (o) => {
  noteMsg.value = ''
  noteErr.value = false
  try {
    const d = await getOrderDetail(o.id)
    detail.value = d
    noteForm.dispute_flag = d.dispute_flag || 'none'
    noteForm.note = d.admin_note || ''
    noteForm.notifyTarget = d.dispute_flag === 'disputed' ? 'both' : 'none'
    noteForm.notifyMessage = ''
  } catch (error) {
    console.error('获取订单详情失败:', error)
  }
}

// 把标注从「纠纷中」改回「无纠纷」属于撤销动作，通知默认收回「不通知」，避免自动群发两条系统消息
watch(
  () => noteForm.dispute_flag,
  (value) => {
    noteForm.notifyTarget = value === 'disputed' ? 'both' : 'none'
  }
)

const submitNote = async () => {
  if (!detail.value || savingNote.value) return
  savingNote.value = true
  noteMsg.value = ''
  noteErr.value = false
  try {
    const res = await saveOrderNote(detail.value.id, {
      dispute_flag: noteForm.dispute_flag,
      note: noteForm.note.trim(),
      notifyTarget: noteForm.notifyTarget,
      notifyMessage: noteForm.notifyMessage.trim()
    })
    const saved = res.data || {}
    detail.value.dispute_flag = saved.dispute_flag ?? noteForm.dispute_flag
    detail.value.admin_note = saved.note ?? noteForm.note.trim()
    detail.value.note_updated_by_name = saved.updated_by_name ?? detail.value.note_updated_by_name
    detail.value.note_updated_at = saved.updated_at ?? new Date().toISOString()
    const row = items.value.find((x) => x.id === detail.value.id)
    if (row) {
      row.dispute_flag = detail.value.dispute_flag
      row.admin_note = detail.value.admin_note
    }
    noteMsg.value = res.notifiedCount > 0 ? `已保存并向 ${res.notifiedCount} 方发送系统消息` : '已保存'
    noteForm.notifyMessage = ''
  } catch (error) {
    noteErr.value = true
    noteMsg.value = error?.response?.data?.error || '保存失败'
  } finally {
    savingNote.value = false
  }
}

const onRefresh = () => reload(1)

onMounted(() => {
  window.addEventListener('admin:refresh', onRefresh)
  reload(1)
})

onBeforeUnmount(() => window.removeEventListener('admin:refresh', onRefresh))
</script>

<style scoped>
.order-evidence-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: 8px;
}

.order-evidence-grid a {
  display: block;
  border: 1px solid var(--ad-line);
  border-radius: 10px;
  overflow: hidden;
  background: var(--ad-surface);
  text-decoration: none;
}

.order-evidence-grid img {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
}

.order-evidence-grid span {
  display: block;
  padding: 4px 6px;
  font-size: 11px;
  color: var(--ad-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  margin-bottom: 6px;
  background: var(--ad-soft);
  border-radius: 14px;
}

.item-thumb-empty {
  display: block;
  background: var(--ad-surface-2);
}

.item-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ad-ink);
  font-size: 14px;
  font-weight: 650;
}

.status-cell {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.dispute-chip {
  font-size: 12px;
}

.note-tag {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  color: var(--ad-ink-3, var(--text-3));
  background: var(--ad-surface-soft, var(--cream-2));
}

.note-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.field-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 4px;
}

.field-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-2);
}

.char-count {
  font-size: 11px;
  color: var(--text-3);
}

.full-w {
  width: 100%;
}

.note-textarea {
  width: 100%;
  padding: 10px 12px;
  background: var(--ad-surface);
  border: 1px solid var(--ad-line);
  border-radius: 10px;
  color: var(--ad-ink);
  font-family: inherit;
  font-size: 13.5px;
  line-height: 1.55;
  resize: vertical;
  box-sizing: border-box;
  transition: border-color 0.18s var(--fish-ease);
}

.note-textarea:focus {
  outline: none;
  border-color: var(--ad-ink);
}

.note-meta {
  margin: 4px 0 0;
  font-size: 12px;
}

.note-feedback {
  font-size: 13px;
  font-weight: 600;
  color: var(--ad-ok);
}

.note-feedback.err {
  color: var(--ad-danger);
}

@media (max-width: 720px) {
  .note-textarea {
    font-size: 16px;
  }
}

.dispute-link-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 13px 16px;
  background: var(--ad-warn-soft, var(--ad-soft));
  border-radius: 14px;
  color: var(--ad-ink);
  text-decoration: none;
  transition: transform 0.16s var(--fish-ease);
}

.dispute-link-card:hover { transform: translateY(-1px); }

.dispute-link-card > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.dispute-link-kicker {
  color: var(--ad-ink-3);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.08em;
}

.dispute-link-card b { font-size: 12.5px; font-weight: 700; }
.dispute-link-card > span { color: var(--ad-ink-3); font-size: 11.5px; }

.dispute-managed-tip {
  margin: 0;
  padding: 10px 12px;
  background: var(--ad-soft);
  border-radius: 10px;
  color: var(--ad-ink-3);
  font-size: 11.5px;
  line-height: 1.6;
}

@media (max-width: 640px) {
  .dispute-link-card { align-items: flex-start; flex-direction: column; gap: 6px; }
}
</style>
