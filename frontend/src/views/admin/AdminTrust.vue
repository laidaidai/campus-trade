<template>
  <section class="page-enter">
    <header class="page-head">
      <div>
        <h1>信用申诉</h1>
        <p class="page-sub">复核用户信用等级申诉，并回溯关联纠纷的裁决依据。</p>
      </div>
      <form class="head-tools is-filter" @submit.prevent="reload(1)">
        <label class="filter-field">
          <span>复核状态</span>
          <AdminSelect v-model="statusFilter" class="filter-select" aria-label="申诉状态筛选" @change="reload(1)">
            <option value="pending">待复核</option>
            <option value="approved">已通过</option>
            <option value="rejected">未通过</option>
            <option value="all">全部</option>
          </AdminSelect>
        </label>
        <div class="filter-actions"><AdminButton type="submit" class="btn-primary">查询</AdminButton></div>
      </form>
    </header>

    <div class="table-wrap">
      <AdminTableBar label="信用申诉" :total="total" />
      <table class="admin-table">
        <thead>
          <tr>
            <th>申诉</th>
            <th>用户</th>
            <th>当前等级</th>
            <th>关联纠纷</th>
            <th>状态</th>
            <th>提交时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="a in items" :key="a.id" class="appeal-row" @click="openDetail(a)">
            <td class="mono">#{{ a.id }}</td>
            <td><b>{{ a.username || `用户 #${a.user_id}` }}</b></td>
            <td>
              <span class="chip">
                <i class="dot" :class="LEVEL_DOT[a.current_level]" />
                {{ LEVEL_LABEL[a.current_level] || a.current_level }}
              </span>
            </td>
            <td class="muted mono">{{ a.dispute_id ? `#${a.dispute_id}` : '—' }}</td>
            <td>
              <span class="chip">
                <i class="dot" :class="APPEAL_DOT[a.appeal_status]" />
                {{ APPEAL_LABEL[a.appeal_status] || a.appeal_status }}
              </span>
            </td>
            <td class="muted">{{ formatDate(a.created_at) }}</td>
            <td>
              <AdminButton type="button" class="op-btn" @click.stop="openDetail(a)">
                {{ a.appeal_status === 'pending' ? '复核' : '查看' }}
              </AdminButton>
            </td>
          </tr>
          <tr v-if="!items.length && !loading">
            <td colspan="7" class="empty">没有匹配的申诉</td>
          </tr>
          <tr v-if="loading">
            <td colspan="7" class="empty">加载中…</td>
          </tr>
        </tbody>
      </table>
    </div>

    <footer class="table-foot">
      <span class="muted">共 {{ total }} 条申诉</span>
      <div class="pager">
        <AdminButton type="button" class="btn-ghost" :disabled="page <= 1" @click="reload(page - 1)">上一页</AdminButton>
        <span class="mono">{{ page }} / {{ totalPages }}</span>
        <AdminButton type="button" class="btn-ghost" :disabled="page >= totalPages" @click="reload(page + 1)">下一页</AdminButton>
      </div>
    </footer>

    <AdminDrawer
      :open="!!detail"
      size="md"
      :title="detail ? `申诉 #${detail.id} · ${detail.username || ''}` : '申诉详情'"
      @close="detail = null"
    >
      <template v-if="detail">
        <div class="drawer-sec">
          <h3>申诉内容</h3>
          <div class="kv"><span class="k">用户当前等级</span><span class="v">{{ LEVEL_LABEL[detail.current_level] || detail.current_level }}</span></div>
          <div class="kv"><span class="k">关联纠纷</span><span class="v mono">{{ detail.dispute_id ? `#${detail.dispute_id}` : '未关联' }}</span></div>
          <div class="kv"><span class="k">提交时间</span><span class="v plain mono">{{ formatDate(detail.created_at) }}</span></div>
          <p class="appeal-reason">{{ detail.reason }}</p>
          <div v-if="detail.attachments && detail.attachments.length" class="appeal-evidence">
            <a v-for="(url, i) in detail.attachments" :key="i" :href="getImageUrl(url)" target="_blank" rel="noopener" class="appeal-thumb">
              <img :src="getImageUrl(url)" alt="" loading="lazy" />
            </a>
          </div>
        </div>

        <form v-if="detail.appeal_status === 'pending'" id="appeal-review-form" class="drawer-sec" @submit.prevent="review">
          <h3>复核结论</h3>
          <div class="review-grid">
            <label class="f-label">
              <span>结论</span>
              <AdminSelect v-model="reviewForm.decision" class="filter-select full-w">
                <option value="approved">通过：恢复信用等级</option>
                <option value="rejected">驳回：维持当前限制</option>
              </AdminSelect>
            </label>
            <label v-if="reviewForm.decision === 'approved'" class="f-label">
              <span>恢复至</span>
              <AdminSelect v-model="reviewForm.to_level" class="filter-select full-w">
                <option value="normal">信用正常</option>
                <option v-if="detail.current_level === 'dishonest'" value="warned">信用提醒</option>
                <option v-if="detail.current_level === 'dishonest'" value="restricted">交易受限</option>
              </AdminSelect>
            </label>
          </div>
          <label class="f-label">
            <span>复核说明（必填，用户可见）</span>
            <textarea
              v-model="reviewForm.note"
              rows="3"
              maxlength="1000"
              class="review-note"
              placeholder="写明核实过程与结论依据（5-1000 字）"
            ></textarea>
          </label>
          <p class="review-tip">通过后立即恢复等级并解除对应限制（失信冻结商品自动解冻）；驳回则维持限制，用户仍可通过履行裁决义务回升。复核结果将站内通知用户并记录审计。</p>
        </form>

        <div v-else class="drawer-sec">
          <h3>复核结果</h3>
          <div class="kv"><span class="k">结论</span><span class="v">{{ APPEAL_LABEL[detail.appeal_status] }}</span></div>
          <div class="kv"><span class="k">复核人</span><span class="v">{{ detail.reviewer_name || '—' }}</span></div>
          <div class="kv"><span class="k">复核时间</span><span class="v plain mono">{{ formatDate(detail.reviewed_at) }}</span></div>
          <p class="appeal-reason">{{ detail.review_note }}</p>
        </div>
      </template>

      <template v-if="detail" #footer>
        <span class="muted">申诉 ID #{{ detail.id }}</span>
        <div class="modal-foot-actions">
          <AdminButton type="button" class="btn-ghost" @click="detail = null">关闭</AdminButton>
          <AdminButton
            v-if="detail.appeal_status === 'pending'"
            type="submit"
            form="appeal-review-form"
            class="btn-primary"
            :disabled="reviewForm.note.trim().length < 5 || saving"
          >
            {{ saving ? '提交中…' : '提交复核' }}
          </AdminButton>
        </div>
      </template>
    </AdminDrawer>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { listTrustAppeals, reviewTrustAppeal } from '@/api/admin'
import { getImageUrl } from '@/config'
import AdminDrawer from './AdminDrawer.vue'
import AdminTableBar from './AdminTableBar.vue'
import toast from '@/utils/toast'
import AdminButton from '@/components/admin/AdminButton.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'

const LEVEL_LABEL = { normal: '信用正常', warned: '信用提醒', restricted: '交易受限', dishonest: '失信公示' }
const LEVEL_DOT = { normal: 'dot--green', warned: 'dot--amber', restricted: 'dot--amber', dishonest: 'dot--red' }
const APPEAL_LABEL = { pending: '待复核', approved: '已通过', rejected: '未通过' }
const APPEAL_DOT = { pending: 'dot--amber', approved: 'dot--green', rejected: 'dot--gray' }

const items = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const loading = ref(false)
const statusFilter = ref('pending')
const detail = ref(null)
const saving = ref(false)
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const reviewForm = reactive({ decision: 'approved', to_level: 'normal', note: '' })

const formatDate = (value) => {
  if (!value) return '—'
  const d = new Date(value)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const reload = async (nextPage = page.value) => {
  loading.value = true
  page.value = nextPage
  try {
    const data = await listTrustAppeals({ status: statusFilter.value, page: page.value, pageSize })
    items.value = data.items || []
    total.value = data.total || 0
  } catch (error) {
    toast.error(error.response?.data?.error || '加载申诉队列失败')
  } finally {
    loading.value = false
  }
}

const openDetail = (row) => {
  detail.value = row
  reviewForm.decision = 'approved'
  reviewForm.to_level = 'normal'
  reviewForm.note = ''
}

const review = async () => {
  if (!detail.value || saving.value || reviewForm.note.trim().length < 5) return
  saving.value = true
  try {
    const res = await reviewTrustAppeal(detail.value.id, {
      decision: reviewForm.decision,
      to_level: reviewForm.decision === 'approved' ? reviewForm.to_level : undefined,
      note: reviewForm.note.trim()
    })
    toast.success(res.message || '复核已提交')
    detail.value = null
    await reload()
  } catch (error) {
    toast.error(error.response?.data?.error || '复核提交失败')
  } finally {
    saving.value = false
  }
}

onMounted(() => reload(1))
</script>

<style scoped>
.appeal-row { cursor: pointer; }
.appeal-reason {
  margin: 10px 0 0;
  padding: 10px 12px;
  background: var(--ad-soft);
  border-radius: 10px;
  color: var(--ad-ink-2);
  font-size: 12.5px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}
.appeal-evidence { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.appeal-thumb { width: 72px; height: 72px; }
.appeal-thumb img { width: 100%; height: 100%; object-fit: cover; border-radius: 9px; }
.review-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 10px;
}
.review-note {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border: 1px solid var(--ad-line);
  border-radius: 9px;
  background: var(--ad-surface);
  color: var(--ad-ink);
  font-size: 12px;
  line-height: 1.6;
  resize: vertical;
}
.review-tip {
  margin: 10px 0 0;
  color: var(--ad-ink-3);
  font-size: 11px;
  line-height: 1.6;
}
@media (max-width: 640px) {
  .review-grid { grid-template-columns: 1fr; }
}
</style>