<template>
  <section class="page-enter">
    <header class="page-head">
      <div>
        <h1>操作日志</h1>
        <p class="page-sub">追踪后台操作人、目标对象与可撤销记录，满足治理审计。</p>
      </div>
      <form class="head-tools is-filter" @submit.prevent="reload(1)">
        <label class="filter-field">
          <span>操作类型</span>
          <AdminSelect v-model="actionFilter" class="filter-select" aria-label="操作类型筛选" @change="reload(1)">
            <option value="all">全部操作</option>
            <option value="ban_user">封禁用户</option>
            <option value="unban_user">解封用户</option>
            <option value="mute_user">禁言用户</option>
            <option value="unmute_user">解除禁言</option>
            <option value="ban_publish">禁止发布</option>
            <option value="unban_publish">解除发布限制</option>
            <option value="set_role">变更角色</option>
            <option value="remove_product">下架商品</option>
            <option value="restore_product">恢复商品</option>
            <option value="update_order_note">订单标注</option>
            <option value="update_dispute">处理纠纷</option>
            <option value="delete_review">删除评价</option>
            <option value="create_category">新建类目</option>
            <option value="update_category">更新类目</option>
            <option value="delete_category">删除类目</option>
            <option value="delete_file">删除文件</option>
            <option value="publish_announcement">发布公告</option>
            <option value="delete_notification">删除公告</option>
            <option value="notify_user">发送通知</option>
            <option value="sweep_phone_compliance">手机号巡检</option>
            <option value="update_ai_settings">更新 AI 配置</option>
            <option value="update_security_settings">更新安全策略</option>
            <option value="update_feature_flags">调整功能开关</option>
            <option value="update_reminder_settings">调整提醒设置</option>
            <option value="reply_feedback">回复反馈</option>
            <option value="close_feedback">关闭反馈</option>
            <option value="reset_password">重置密码</option>
          </AdminSelect>
        </label>
        <label class="filter-field is-grow">
          <span>操作人</span>
          <AdminInput
            v-model="adminSearch"
            type="search"
            class="search-input"
            placeholder="输入管理员用户名"
            aria-label="搜索操作人"
          />
        </label>
        <div class="filter-actions"><AdminButton type="submit" class="btn-primary">查询</AdminButton></div>
      </form>
    </header>

    <div class="table-wrap">
      <AdminTableBar label="操作日志" :total="total" />
      <table class="admin-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>操作人</th>
            <th>操作</th>
            <th>对象</th>
            <th>详情</th>
            <th>时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="l in items" :key="l.id">
            <td class="mono">{{ l.id }}</td>
            <td class="cell-name">{{ l.admin_name }}</td>
            <td>
              <span class="chip">
                <i class="dot" :class="ACTION_DOT[l.action] || 'dot--gray'" />
                {{ ACTION_LABEL[l.action] || l.action }}
              </span>
            </td>
            <td class="mono">{{ targetLabel(l) }}</td>
            <td class="log-detail" :title="l.detail" @click="openDetail(l)">
              {{ l.detail || '—' }}
              <span v-if="l.detail" class="detail-link">查看</span>
            </td>
            <td class="muted">{{ formatFull(l.created_at) }}</td>
            <td>
              <span
                v-if="l.reverted_at"
                class="revert-state"
                :title="`已由 ${l.reverted_by_name || '管理员'} 撤销于 ${formatFull(l.reverted_at)}`"
              >已撤销</span>
              <AdminButton
                v-else-if="isSuperAdmin && l.can_revert"
                type="button"
                class="op-btn"
                :disabled="revertingId === l.id"
                :title="l.revert_hint"
                @click="onRevert(l)"
              >{{ revertingId === l.id ? '处理中…' : '撤销' }}</AdminButton>
              <AdminButton
                v-else
                type="button"
                class="revert-state linkish"
                :title="l.revert_reason || l.revert_hint || '仅超级管理员可撤销'"
                @click="openDetail(l)"
              >查看详情</AdminButton>
            </td>
          </tr>
          <tr v-if="!items.length && !loading">
            <td colspan="7" class="empty">暂无日志</td>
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

    <AdminDrawer :open="detailOpen" title="操作日志详情" size="lg" @close="closeDetail">
      <div v-if="detailLoading" class="detail-loading">正在读取日志详情…</div>
      <div v-else-if="detail" class="log-detail-panel">
        <section class="detail-hero">
          <div class="hero-main">
            <span class="chip">
              <i class="dot" :class="ACTION_DOT[detail.log.action] || 'dot--gray'" />
              {{ ACTION_LABEL[detail.log.action] || detail.log.action }}
            </span>
            <h3>#{{ detail.log.id }} · {{ targetLabel(detail.log) }}</h3>
            <p class="muted">{{ detail.log.detail || '无操作说明' }}</p>
          </div>
          <span class="revert-badge" :class="revertBadgeClass(detail.log)">
            {{ detail.log.reverted_at ? '已撤销' : detail.log.can_revert ? '可撤销' : '不可撤销' }}
          </span>
        </section>

        <section class="detail-grid">
          <div><span>操作人</span><strong>{{ detail.log.admin_name }}</strong></div>
          <div><span>操作时间</span><strong>{{ formatFull(detail.log.created_at) }}</strong></div>
          <div><span>撤销权限</span><strong>仅超级管理员</strong></div>
          <div><span>撤销状态</span><strong>{{ detail.log.reverted_at ? `${detail.log.reverted_by_name || '管理员'} · ${formatFull(detail.log.reverted_at)}` : '未撤销' }}</strong></div>
        </section>

        <section class="detail-section">
          <h4>操作前快照</h4>
          <div v-if="prevEntries.length" class="kv-table">
            <div v-for="entry in prevEntries" :key="entry.key" class="kv-row">
              <span>{{ fieldLabel(entry.key) }}</span>
              <strong>{{ formatValue(entry.value) }}</strong>
            </div>
          </div>
          <p v-else class="empty-note">该日志未保存操作前快照{{ detail.log.can_revert ? '' : '，或该操作本身不产生可还原的状态' }}。</p>
        </section>

        <section class="detail-section">
          <h4>对象当前状态</h4>
          <div v-if="targetEntries.length" class="kv-table">
            <div v-for="entry in targetEntries" :key="entry.key" class="kv-row">
              <span>{{ fieldLabel(entry.key) }}</span>
              <strong>{{ formatValue(entry.value) }}</strong>
            </div>
          </div>
          <p v-else class="empty-note">未找到对象当前状态，可能已被删除或该操作没有具体对象。</p>
        </section>

        <section class="detail-section">
          <h4>撤销说明</h4>
          <p v-if="detail.log.can_revert" class="revert-hint">
            可撤销：{{ detail.log.revert_hint }}
          </p>
          <p v-else class="revert-reason">
            <strong>不可撤销原因：</strong>{{ detail.log.revert_reason || detail.log.revert_hint || '该操作不支持撤销' }}
          </p>
          <p v-if="!isSuperAdmin" class="empty-note">当前账号为普通管理员，仅超级管理员可以执行撤销。</p>
        </section>

        <section class="detail-section">
          <h4>同对象最近操作</h4>
          <ul v-if="detail.relatedLogs?.length" class="related-list">
            <li v-for="row in detail.relatedLogs" :key="row.id">
              <span class="mono">#{{ row.id }}</span>
              <span>{{ ACTION_LABEL[row.action] || row.action }}</span>
              <span class="muted">{{ formatFull(row.created_at) }}</span>
              <span class="related-detail">{{ row.detail || '—' }}</span>
            </li>
          </ul>
          <p v-else class="empty-note">该对象暂无其他操作记录。</p>
        </section>
      </div>
      <template #footer>
        <AdminButton type="button" class="btn-ghost" @click="closeDetail">关闭</AdminButton>
        <AdminButton
          v-if="detail && detail.log.can_revert && isSuperAdmin && !detail.log.reverted_at"
          type="button"
          class="btn-primary"
          :disabled="revertingId === detail.log.id"
          @click="onRevert(detail.log)"
        >{{ revertingId === detail.log.id ? '处理中…' : '撤销该操作' }}</AdminButton>
      </template>
    </AdminDrawer>
  </section>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { listLogs, getLogDetail, revertLog } from '@/api/admin'
import { useUserStore } from '@/stores/user'
import AdminDrawer from './AdminDrawer.vue'
import AdminTableBar from './AdminTableBar.vue'
import { showConfirm, showAlert } from '@/utils/dialog'
import AdminButton from '@/components/admin/AdminButton.vue'
import AdminInput from '@/components/admin/AdminInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'

const userStore = useUserStore()
const isSuperAdmin = computed(() => userStore.userInfo?.role === 'super_admin')

const items = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const adminSearch = ref('')
const actionFilter = ref('all')
const loading = ref(false)
const revertingId = ref(null)

const detailOpen = ref(false)
const detailLoading = ref(false)
const detail = ref(null)

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))

const ACTION_LABEL = {
  ban_user: '封禁用户', unban_user: '解封用户',
  mute_user: '禁言用户', unmute_user: '解除禁言',
  ban_publish: '禁止发布', unban_publish: '解除发布限制',
  set_role: '变更角色',
  remove_product: '下架商品', restore_product: '恢复商品',
  update_order_note: '订单标注', update_dispute: '处理纠纷',
  delete_review: '删除评价', warn_review: '评价提醒',
  create_category: '新建类目', update_category: '更新类目', delete_category: '删除类目',
  delete_file: '删除文件',
  publish_announcement: '发布公告', delete_notification: '删除公告', notify_user: '发送通知',
  send_system_message: '系统消息',
  sweep_phone_compliance: '手机号巡检',
  update_ai_settings: '更新 AI 配置',
  update_security_settings: '更新安全策略',
  update_feature_flags: '调整功能开关',
  update_reminder_settings: '调整提醒设置',
  reply_feedback: '回复反馈', close_feedback: '关闭反馈',
  reset_password: '重置密码', reset_avatar: '重置头像',
  create_user: '新建用户', update_user: '编辑用户', delete_user: '删除用户',
  adjust_user_trust: '调整信用', review_trust_appeal: '处理信用申诉',
  order_dispute: '发起纠纷', confirm_dispute_fulfillment: '确认纠纷履约',
  reject_dispute_fulfillment: '驳回纠纷履约'
}
const ACTION_DOT = {
  ban_user: 'dot--red', unban_user: 'dot--green',
  mute_user: 'dot--amber', unmute_user: 'dot--green',
  ban_publish: 'dot--amber', unban_publish: 'dot--green',
  set_role: 'dot--amber',
  remove_product: 'dot--red', restore_product: 'dot--green',
  update_order_note: 'dot--amber', update_dispute: 'dot--amber',
  delete_review: 'dot--red', warn_review: 'dot--amber',
  create_category: 'dot--blue', update_category: 'dot--blue', delete_category: 'dot--red',
  delete_file: 'dot--red',
  publish_announcement: 'dot--blue', delete_notification: 'dot--red', notify_user: 'dot--blue',
  send_system_message: 'dot--blue',
  sweep_phone_compliance: 'dot--gray',
  update_ai_settings: 'dot--blue',
  update_security_settings: 'dot--amber',
  update_feature_flags: 'dot--amber',
  update_reminder_settings: 'dot--blue',
  reply_feedback: 'dot--blue', close_feedback: 'dot--gray',
  reset_password: 'dot--amber', reset_avatar: 'dot--amber',
  create_user: 'dot--blue', update_user: 'dot--amber', delete_user: 'dot--red',
  adjust_user_trust: 'dot--amber', review_trust_appeal: 'dot--amber',
  order_dispute: 'dot--amber', confirm_dispute_fulfillment: 'dot--green',
  reject_dispute_fulfillment: 'dot--red'
}

const FIELD_LABELS = {
  id: 'ID', username: '用户名', email: '邮箱', phone: '手机号', role: '角色', status: '状态',
  ban_until: '封禁到期', ban_reason: '封禁原因',
  mute_until: '禁言到期', mute_reason: '禁言原因',
  publish_ban_until: '发布限制到期', publish_ban_reason: '发布限制原因',
  title: '标题', content: '内容', scope: '范围', category: '分类', severity: '级别',
  price: '价格', product_count: '商品数', order_count: '订单数', same_ip_count: '同 IP 账号数',
  same_device_count: '同设备账号数', name: '名称', icon: '图标', sort_order: '排序',
  is_pinned: '是否置顶', action_url: '跳转链接', action_label: '按钮文案',
  flags: '功能开关快照', mute_until: '禁言到期', publish_ban_until: '发布限制到期',
  last_user_message_at: '最后用户消息', last_admin_reply_at: '最后管理员回复'
}

const fieldLabel = (key) => FIELD_LABELS[key] || key

const formatFull = (d) => (d ? new Date(d).toLocaleString('zh-CN', { hour12: false }) : '-')

const formatValue = (value) => {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (typeof value === 'object') return JSON.stringify(value)
  const str = String(value)
  if (/^\d{4}-\d{2}-\d{2}T/.test(str) || /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(str)) {
    const d = new Date(str)
    if (!Number.isNaN(d.getTime())) return d.toLocaleString('zh-CN', { hour12: false })
  }
  return str
}

const targetLabel = (log) => {
  const typeMap = {
    user: '用户', product: '商品', category: '类目', order: '订单',
    review: '评价', file: '文件', notification: '公告', system: '系统',
    feedback: '反馈工单', order_dispute: '纠纷', trust: '信用',
    settings: '系统设置', message: '消息'
  }
  const type = typeMap[log.target_type] || log.target_type
  return log.target_id ? `${type} #${log.target_id}` : type
}

const revertBadgeClass = (log) => ({
  'is-reverted': !!log.reverted_at,
  'is-revertible': !log.reverted_at && !!log.can_revert,
  'is-irreversible': !log.reverted_at && !log.can_revert
})

const prevEntries = computed(() => {
  const state = detail.value?.prevState
  if (!state) return []
  if (Array.isArray(state)) return state.map((value, index) => ({ key: String(index), value }))
  return Object.entries(state).map(([key, value]) => ({ key, value }))
})

const targetEntries = computed(() => {
  const target = detail.value?.targetSummary
  if (!target) return []
  const priority = ['id', 'username', 'email', 'phone', 'role', 'status', 'title', 'scope', 'category', 'severity', 'price', 'ban_until', 'mute_until', 'publish_ban_until']
  const entries = Object.entries(target)
  entries.sort((a, b) => {
    const ai = priority.indexOf(a[0])
    const bi = priority.indexOf(b[0])
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi)
  })
  return entries.filter(([key]) => !['password', 'prev_state', 'normalized_email'].includes(key)).map(([key, value]) => ({ key, value }))
})

const reload = async (p = page.value) => {
  loading.value = true
  try {
    const data = await listLogs({ admin: adminSearch.value.trim(), action: actionFilter.value, page: p, pageSize })
    items.value = data.items || []
    total.value = data.total || 0
    page.value = data.page || p
  } catch (error) {
    console.error('获取日志失败:', error)
  } finally {
    loading.value = false
  }
}

const openDetail = async (log) => {
  detailOpen.value = true
  detailLoading.value = true
  detail.value = null
  try {
    detail.value = await getLogDetail(log.id)
  } catch (error) {
    console.error('读取日志详情失败:', error)
    await showAlert(error?.response?.data?.error || '读取日志详情失败', '读取失败', 'warning')
    detailOpen.value = false
  } finally {
    detailLoading.value = false
  }
}

const closeDetail = () => {
  detailOpen.value = false
  detail.value = null
}

const onRevert = async (log) => {
  if (revertingId.value) return
  if (!isSuperAdmin.value) {
    await showAlert('仅超级管理员可以撤销操作日志', '权限不足', 'warning')
    return
  }
  const ok = await showConfirm({
    title: `撤销操作 #${log.id}`,
    message: `将执行逆向操作：${log.revert_hint}。\n原记录：${log.detail || ACTION_LABEL[log.action] || log.action}`,
    type: 'warning',
    confirmText: '确认撤销',
    cancelText: '取消'
  })
  if (!ok) return
  revertingId.value = log.id
  try {
    await revertLog(log.id)
    closeDetail()
    await reload(page.value)
  } catch (error) {
    const msg = error?.response?.data?.error || '撤销失败，目标状态可能已变更'
    await showAlert(msg, '无法撤销', 'warning')
  } finally {
    revertingId.value = null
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
.log-detail {
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
  cursor: pointer;
}
.detail-link {
  margin-left: 6px;
  color: var(--primary);
  font-size: 12px;
  opacity: 0;
  transition: opacity 0.16s ease;
}
.log-detail:hover .detail-link { opacity: 1; }
.revert-state {
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
}
.linkish {
  border: 0;
  background: none;
  padding: 0;
  cursor: pointer;
  color: var(--text-3);
}
.linkish:hover { color: var(--primary); }

.detail-loading { padding: 32px 0; color: var(--ad-ink-3); text-align: center; }
.log-detail-panel { display: grid; gap: 22px; }
.detail-hero {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 4px 0 8px;
}
.hero-main { min-width: 0; }
.hero-main h3 { margin: 10px 0 6px; font-family: var(--mg-serif, serif); font-size: 18px; }
.hero-main p { margin: 0; line-height: 1.7; }
.revert-badge {
  align-self: flex-start;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  background: var(--ad-surface-soft);
  color: var(--ad-ink-2);
}
.revert-badge.is-reverted { background: var(--ad-surface-2); color: var(--ad-ink-3); }
.revert-badge.is-revertible { background: var(--ad-ok-soft); color: var(--ad-ok); }
.revert-badge.is-irreversible { background: var(--ad-warn-soft); color: var(--ad-warn); }

.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
}
.detail-grid div { display: flex; justify-content: space-between; gap: 12px; padding: 8px 12px; border-radius: calc(10px * var(--mg-rk, 1)); corner-shape: squircle; background: var(--ad-surface-soft); }
.detail-grid span { color: var(--ad-ink-3); font-size: 13px; }
.detail-grid strong { font-size: 13px; text-align: right; color: var(--ad-ink); }

.detail-section h4 { margin: 0 0 10px; font-size: 14px; font-weight: 600; color: var(--ad-ink); }
.kv-table { display: grid; gap: 2px; padding: 4px; border: 0; border-radius: calc(12px * var(--mg-rk, 1)); corner-shape: squircle; background: var(--ad-surface-soft); box-shadow: var(--mg-ring); overflow: hidden; }
.kv-row { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 12px; padding: 9px 12px; border-radius: calc(8px * var(--mg-rk, 1)); font-size: 13px; }
.kv-row:nth-child(odd) { background: var(--ad-surface); }
.kv-row span { color: var(--ad-ink-3); }
.kv-row strong { font-weight: 500; word-break: break-all; white-space: pre-wrap; color: var(--ad-ink); }
.empty-note { margin: 0; color: var(--ad-ink-3); font-size: 13px; line-height: 1.7; }
.revert-hint { margin: 0; color: var(--ad-ok); font-size: 13px; }
.revert-reason { margin: 0; padding: 12px 14px; border-radius: calc(12px * var(--mg-rk, 1)); corner-shape: squircle; background: var(--ad-warn-soft); color: var(--ad-warn); font-size: 13px; line-height: 1.7; }
.related-list { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
.related-list li { display: grid; grid-template-columns: 48px 90px 150px minmax(0, 1fr); gap: 10px; align-items: center; font-size: 12px; padding: 8px 12px; border: 0; border-radius: calc(10px * var(--mg-rk, 1)); corner-shape: squircle; background: var(--ad-surface-soft); box-shadow: var(--mg-ring); }
.related-detail { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ad-ink-2); }

@media (max-width: 767px) {
  .detail-grid { grid-template-columns: 1fr; }
  .kv-row { grid-template-columns: 110px minmax(0, 1fr); }
  .related-list li { grid-template-columns: 44px 80px minmax(0, 1fr); }
  .related-list li .muted { display: none; }
}
</style>
