<template>
  <section class="page-enter notice-page">
    <header class="page-head">
      <div class="title-block">
        <h1>公告通知</h1>
        <span class="title-count mono" aria-live="polite">{{ total }} 条</span>
      </div>
      <div class="head-tools">
        <AdminButton type="button" class="btn-ghost head-action" @click="openComposer('direct')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 3 10 14"></path>
            <path d="m21 3-7 18-4-7-7-4 18-7Z"></path>
          </svg>
          发定向消息
        </AdminButton>
        <AdminButton type="button" class="btn-primary head-action" @click="openComposer('broadcast')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14"></path>
          </svg>
          发布全站公告
        </AdminButton>
      </div>
    </header>

    <div class="desk">
      <main class="stream panel" aria-labelledby="stream-title">
        <div class="stream-head">
          <div class="stream-title-row">
            <h2 id="stream-title">通知流</h2>
            <span class="stream-page mono">{{ loading ? '加载中' : `第 ${page} / ${totalPages} 页` }}</span>
          </div>

          <div class="filter-row">
            <div class="scope-tabs" role="group" aria-label="消息范围">
              <AdminButton
                v-for="s in SCOPE_TABS"
                :key="s.value"
                type="button"
                :class="{ active: scopeFilter === s.value }"
                :aria-pressed="scopeFilter === s.value"
                @click="setScope(s.value)"
              >{{ s.label }}</AdminButton>
            </div>
            <AdminSelect v-model="categoryFilter" class="filter-select category-select" aria-label="分类筛选" @change="reload(1)">
              <option value="all">全部分类</option>
              <option v-for="c in CATEGORY_OPTIONS" :key="c.value" :value="c.value">{{ c.label }}</option>
            </AdminSelect>
            <form class="search-wrap" @submit.prevent="reload(1)">
              <AdminInput
                v-model="search"
                type="search"
                placeholder="搜索标题 / 正文 / 接收人"
                aria-label="搜索系统消息"
              />
              <AdminButton type="submit" class="search-submit" aria-label="搜索">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7"></circle>
                  <path d="m20 20-4-4"></path>
                </svg>
              </AdminButton>
            </form>
          </div>

          <div class="stream-brief" aria-label="本页构成与发布须知">
            <div class="brief-coverage">
              <span class="brief-title">本页构成</span>
              <div
                class="coverage-bar"
                role="img"
                :aria-label="`全站公告 ${coverage.broadcast} 条，定向消息 ${coverage.direct} 条`"
              >
                <span v-if="coverage.broadcast" class="bar-broadcast" :style="{ width: `${coverage.broadcastPct}%` }"></span>
                <span v-if="coverage.direct" class="bar-direct" :style="{ width: `${coverage.directPct}%` }"></span>
                <span v-if="!coverage.total" class="bar-empty"></span>
              </div>
              <span class="brief-count"><i class="legend-dot is-broadcast"></i>全站 <b>{{ coverage.broadcast }}</b></span>
              <span class="brief-count"><i class="legend-dot is-direct"></i>定向 <b>{{ coverage.direct }}</b></span>
              <span class="brief-count"><i class="legend-dot is-pinned"></i>置顶 <b>{{ coverage.pinned }}</b></span>
            </div>
            <p class="brief-policy">
              <span class="brief-title">发布须知</span>
              <span>全站公告所有用户可见，定向消息仅目标用户可见，送达后不可撤回；账号巡检见<span class="brief-nowrap">「系统设置」</span>。</span>
            </p>
          </div>
        </div>

        <div v-if="loading && !items.length" class="feed-skeleton" aria-hidden="true">
          <div v-for="n in 4" :key="n" class="skeleton-row">
            <span class="sk sk-chip"></span>
            <span class="sk sk-title"></span>
            <span class="sk sk-line"></span>
          </div>
        </div>

        <div v-else-if="items.length" class="feed" :aria-busy="loading">
          <div v-for="group in groupedItems" :key="group.key" class="date-group">
            <div class="date-head">
              <span>{{ group.label }}</span>
              <span class="mono">{{ group.items.length }} 条</span>
            </div>

            <article
              v-for="(n, index) in group.items"
              :key="n.id"
              class="notice"
              :class="{ 'is-pinned': n.is_pinned, 'is-expanded': expandedId === n.id }"
              :style="{ '--i': Math.min(index, 7) }"
            >
              <AdminButton
                type="button"
                class="notice-body"
                :aria-expanded="expandedId === n.id"
                :aria-controls="`notice-detail-${n.id}`"
                @click="toggleExpanded(n.id)"
              >
                <span class="notice-line">
                  <span class="chip">
                    <i class="dot" :class="n.scope === 'broadcast' ? 'dot--blue' : severityDot(n.severity)" />
                    {{ n.scope === 'broadcast' ? '全站公告' : '定向消息' }}
                  </span>
                  <span class="sub-tag">{{ categoryLabel(n.category) }}</span>
                  <span v-if="n.is_pinned" class="sub-tag is-pin">置顶</span>
                  <span class="notice-id mono">#{{ n.id }}</span>
                  <span class="notice-caret" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="m6 9 6 6 6-6"></path>
                    </svg>
                  </span>
                </span>

                <span class="notice-title">{{ n.title }}</span>
                <span class="notice-excerpt">{{ n.content }}</span>

                <span class="notice-meta">
                  <span class="meta-item">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <circle cx="12" cy="8" r="3.2"></circle>
                      <path d="M5 20c.7-4 3.2-6 7-6s6.3 2 7 6"></path>
                    </svg>
                    {{ recipientLabel(n) }}
                  </span>
                  <span class="meta-item">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M4 20v-1.5A5.5 5.5 0 0 1 9.5 13h5a5.5 5.5 0 0 1 5.5 5.5V20"></path>
                      <circle cx="12" cy="7" r="4"></circle>
                    </svg>
                    {{ n.sender_name }}
                  </span>
                  <span class="meta-item">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="8.5"></circle>
                      <path d="M12 7.5V12l3 1.8"></path>
                    </svg>
                    {{ formatDate(n.created_at) }}
                  </span>
                  <span class="read-state" :class="readClass(n)">{{ readLabel(n) }}</span>
                </span>
              </AdminButton>

              <div class="notice-actions">
                <AdminButton
                  type="button"
                  class="withdraw"
                  :aria-label="`撤回通知：${n.title}`"
                  @click="removeItem(n)"
                >撤回</AdminButton>
              </div>

              <div
                v-if="expandedId === n.id"
                :id="`notice-detail-${n.id}`"
                class="notice-detail"
              >
                <p>{{ n.content }}</p>
                <div class="detail-foot">
                  <span v-if="n.action_url" class="detail-link mono">跳转 {{ n.action_url }}<template v-if="n.action_label"> · {{ n.action_label }}</template></span>
                  <span v-else class="detail-muted">无跳转</span>
                  <span class="detail-id mono">ID {{ n.id }}</span>
                </div>
              </div>
            </article>
          </div>
        </div>

        <div v-else class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"></path>
            <path d="M10 21h4"></path>
          </svg>
          <p>{{ hasFilters ? '没有匹配的通知' : '还没有通知' }}</p>
          <AdminButton v-if="hasFilters" type="button" class="btn-ghost" @click="resetFilters">清除筛选</AdminButton>
          <AdminButton v-else type="button" class="btn-primary" @click="openComposer('broadcast')">发布第一条公告</AdminButton>
        </div>

        <footer v-if="total" class="stream-foot">
          <span class="mono">共 {{ total }} 条记录</span>
          <div class="pager">
            <AdminButton type="button" class="btn-ghost" :disabled="page <= 1" @click="reload(page - 1)">上一页</AdminButton>
            <span class="mono">{{ page }} / {{ totalPages }}</span>
            <AdminButton type="button" class="btn-ghost" :disabled="page >= totalPages" @click="reload(page + 1)">下一页</AdminButton>
          </div>
        </footer>
      </main>

    </div>

    <!-- 发布公告 / 发送定向系统消息 -->
    <AdminDrawer
      :open="composerOpen"
      size="md"
      :title="form.scope === 'broadcast' ? '发布全站公告' : '发送定向系统消息'"
      @close="composerOpen = false"
    >
      <div class="tpl-bar" role="group" aria-label="快捷模板">
        <AdminButton
          v-for="tpl in QUICK_TEMPLATES"
          :key="tpl.label"
          type="button"
          class="tpl-chip"
          @click="applyTemplate(tpl)"
        >
          {{ tpl.label }}
        </AdminButton>
      </div>

      <form id="notif-composer-form" class="composer-form" @submit.prevent="submitComposer">
        <div class="form-row-2">
          <label class="sec-field">
            <span>发送范围</span>
            <AdminSelect v-model="form.scope" class="filter-select full-w">
              <option value="broadcast">全站公告（全体可见）</option>
              <option value="direct">定向消息（指定用户）</option>
            </AdminSelect>
          </label>
          <label class="sec-field">
            <span>消息分类</span>
            <AdminSelect v-model="form.category" class="filter-select full-w">
              <option v-for="c in CATEGORY_OPTIONS" :key="c.value" :value="c.value">{{ c.label }}</option>
            </AdminSelect>
          </label>
        </div>

        <div class="form-row-2">
          <label class="sec-field">
            <span>提醒等级</span>
            <AdminSelect v-model="form.severity" class="filter-select full-w">
              <option value="info">普通通知（蓝/灰）</option>
              <option value="warning">规范警告（橙）</option>
              <option value="danger">紧急提醒/违规处理（红）</option>
            </AdminSelect>
          </label>
          <div v-if="form.scope === 'broadcast'" class="sec-field check-field">
            <span>公告置顶</span>
            <label class="check-label">
              <AdminCheckbox v-model="form.isPinned" />
              置顶在用户系统通知最顶部
            </label>
          </div>
        </div>

        <div v-if="form.scope === 'direct'" class="sec-field user-picker-field">
          <span>接收用户</span>
          <div class="user-picker" @focusout="onPickerBlur">
            <div v-if="pickedUsers.length" class="picker-chips">
              <span v-for="u in pickedUsers" :key="u.id" class="picker-chip">
                {{ u.username }}<em>#{{ u.id }}</em>
                <AdminButton type="button" :aria-label="`移除 ${u.username}`" @click="unpickUser(u.id)">×</AdminButton>
              </span>
            </div>
            <div class="picker-input-wrap">
              <AdminInput
                v-model="userQuery"
                type="search"
                class="ad-input"
                placeholder="点击直接选择，或输入用户名 / 邮箱筛选"
                aria-label="搜索并选择用户"
                autocomplete="off"
                role="combobox"
                aria-controls="user-picker-menu"
                :aria-expanded="pickerOpen"
                aria-autocomplete="list"
                @focus="openPicker"
                @input="onQueryInput"
                @keydown.down.prevent="moveHighlight(1)"
                @keydown.up.prevent="moveHighlight(-1)"
                @keydown.enter.prevent="onPickerEnter"
                @keydown.esc="closePicker"
              />
              <div v-if="pickerOpen" class="picker-menu">
                <div class="picker-menu-head">
                  <span>{{ userQuery.trim() ? '搜索结果' : '最近注册的用户' }}</span>
                  <span class="picker-menu-count">{{ userResults.length }} 人</span>
                </div>
                <ul id="user-picker-menu" class="picker-list" role="listbox" aria-label="可选用户">
                  <li v-if="userSearching" class="picker-empty">加载中…</li>
                  <template v-else>
                    <li
                      v-for="(u, i) in userResults"
                      :key="u.id"
                      role="option"
                      :aria-selected="pickedIds.includes(u.id)"
                      :class="{ picked: pickedIds.includes(u.id), active: i === pickerHighlight }"
                      @mousedown.prevent="pickUser(u)"
                      @mouseenter="pickerHighlight = i"
                    >
                      <img v-if="u.avatar" :src="resolveAvatar(u.avatar, u.username)" alt="" class="pu-avatar" />
                      <span v-else class="pu-avatar pu-avatar--text">{{ (u.username || '?').slice(0, 1) }}</span>
                      <span class="pu-main">
                        <span class="pu-name">{{ u.username }}</span>
                        <span class="pu-meta">#{{ u.id }} · {{ u.email || '无邮箱' }} · {{ u.status === 'active' ? '正常' : '已停用' }}</span>
                      </span>
                      <IslandIcon v-if="pickedIds.includes(u.id)" name="Check" :size="16" class="pu-check" aria-hidden="true" />
                    </li>
                    <li v-if="!userResults.length" class="picker-empty">
                      没有匹配用户，换个关键词，或手动输入用户 ID
                    </li>
                  </template>
                </ul>
                <div class="picker-menu-foot">
                  <span>已选 {{ pickedUsers.length }} 人</span>
                  <AdminButton type="button" class="picker-done" @click="closePicker">完成</AdminButton>
                </div>
              </div>
            </div>
            <AdminButton
              v-if="!manualIdOpen"
              type="button"
              class="picker-manual-toggle"
              @click="manualIdOpen = true"
            >找不到用户？手动输入 ID</AdminButton>
            <AdminInput
              v-else
              v-model="form.userIdsText"
              type="text"
              class="ad-input mono manual-id-input"
              placeholder="手动输入用户 ID，多个用逗号分隔，如 35, 100"
              aria-label="手动输入用户 ID"
            />
          </div>
          <p class="picker-summary">
            将发送给 {{ directIds.length }} 人<span v-if="pickedUsers.length">：{{ pickedUsers.map((u) => u.username).join('、') }}</span>
          </p>
        </div>

        <label class="sec-field">
          <span>通知标题</span>
          <AdminInput
            v-model="form.title"
            type="text"
            class="ad-input"
            maxlength="120"
            placeholder="简明扼要说明公告或问题主题"
            required
          />
        </label>

        <label class="sec-field">
          <span>通知正文</span>
          <textarea
            v-model="form.content"
            class="ad-textarea"
            rows="5"
            maxlength="3000"
            placeholder="请填写详细内容、整改要求或公告细则"
            required
          />
        </label>

        <div class="form-row-2">
          <label class="sec-field">
            <span>跳转路径（可选）</span>
            <AdminInput
              v-model="form.actionUrl"
              type="text"
              class="ad-input"
              placeholder="如 /profile 或 /profile?tab=orders"
            />
          </label>
          <label class="sec-field">
            <span>跳转按钮文案（可选）</span>
            <AdminInput
              v-model="form.actionLabel"
              type="text"
              class="ad-input"
              placeholder="如 前往个人中心"
            />
          </label>
        </div>
        <div class="action-presets" role="group" aria-label="常用跳转目标">
          <AdminButton
            v-for="p in ACTION_PRESETS"
            :key="p.url"
            type="button"
            class="action-chip"
            :class="{ active: form.actionUrl === p.url }"
            @click="applyActionPreset(p)"
          >{{ p.name }}</AdminButton>
          <AdminButton v-if="form.actionUrl" type="button" class="action-chip action-chip--clear" @click="clearActionPreset">清除跳转</AdminButton>
        </div>

        <div v-if="form.scope === 'direct'" class="email-opt-box">
          <label class="check-label">
            <AdminCheckbox v-model="form.sendEmail" />
            <span>同步发送至目标用户注册邮箱</span>
          </label>
          <p class="email-opt-hint">若目标用户已封禁或已注销（无法登录系统），不勾选也会自动通过邮箱兜底送达。</p>
        </div>
      </form>

      <template #footer>
        <AdminButton type="button" class="btn-ghost" @click="composerOpen = false">取消</AdminButton>
        <AdminButton
          type="submit"
          form="notif-composer-form"
          class="btn-primary"
          :disabled="sending"
        >
          {{ sending ? '发送中...' : form.scope === 'broadcast' ? '立即发布公告' : '立即发送通知' }}
        </AdminButton>
      </template>
    </AdminDrawer>

  </section>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import {
  listNotifications,
  createNotification,
  deleteNotification,
  listUsers
} from '@/api/admin'
import AdminDrawer from './AdminDrawer.vue'
import { resolveAvatar } from '@/utils/avatar'
import { showConfirm } from '@/utils/dialog'
import toast from '@/utils/toast'
import AdminButton from '@/components/admin/AdminButton.vue'
import AdminCheckbox from '@/components/admin/AdminCheckbox.vue'
import AdminInput from '@/components/admin/AdminInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'
import IslandIcon from '@/components/island/IslandIcon.vue'

const ACTION_PRESETS = [
  { name: '个人中心', url: '/profile', label: '前往个人中心' },
  { name: '我的订单', url: '/profile?tab=orders', label: '查看我的订单' },
  { name: '我的收藏', url: '/profile?tab=favorites', label: '查看我的收藏' },
  { name: '消息', url: '/messages', label: '前往消息中心' },
  { name: '发布商品', url: '/publish', label: '去发布商品' }
]

const CATEGORY_OPTIONS = [
  { value: 'announcement', label: '平台公告' },
  { value: 'phone_reminder', label: '手机号绑定提醒' },
  { value: 'account_security', label: '账号安全/密码' },
  { value: 'profile_issue', label: '昵称/头像整改' },
  { value: 'review_issue', label: '评价违规处理' },
  { value: 'product_issue', label: '商品违规处理' },
  { value: 'order_dispute', label: '订单纠纷通知' },
  { value: 'general', label: '通用系统通知' }
]

const SCOPE_TABS = [
  { value: 'all', label: '全部' },
  { value: 'broadcast', label: '全站公告' },
  { value: 'direct', label: '定向消息' }
]

const QUICK_TEMPLATES = [
  {
    label: '全站安全公告',
    scope: 'broadcast',
    category: 'announcement',
    severity: 'info',
    isPinned: true,
    title: '关于校园交易实行「一人一号」与手机号实名校验的公告',
    content: '各位同学：为营造安全可信的校园二手交易环境，平台已全面实行「一人一号」规则。新注册账号须核验真实邮箱，并在 7 天内前往「个人中心」绑定 11 位有效手机号；逾期未绑定系统将自动注销账号。感谢大家的支持与配合！',
    actionUrl: '/profile?menu=profile',
    actionLabel: '核对我的账号资料'
  },
  {
    label: '昵称/头像整改',
    scope: 'direct',
    category: 'profile_issue',
    severity: 'warning',
    isPinned: false,
    title: '您的昵称或头像存在不规范问题，请及时修改',
    content: '您好：经管理员核查，您的账号昵称或头像包含不符合校园社区规范的内容。请于 24 小时内前往「个人中心」完成修改，逾期管理员将强制重置或限制账号功能。',
    actionUrl: '/profile?menu=profile',
    actionLabel: '前往修改资料'
  },
  {
    label: '评论违规警告',
    scope: 'direct',
    category: 'review_issue',
    severity: 'warning',
    isPinned: false,
    title: '您的交易评价存在不当用语，请文明交流',
    content: '您好：平台核查到您近期发布的交易评价存在不当表述。请遵守校园友善交易准则，若再次违规将删除相关评价并影响账号信用。',
    actionUrl: '/profile',
    actionLabel: '查看个人中心'
  },
  {
    label: '订单纠纷介入',
    scope: 'direct',
    category: 'order_dispute',
    severity: 'danger',
    isPinned: false,
    title: '您有一笔订单存在交易纠纷，请配合核实',
    content: '您好：平台管理员已介入核查您名下的争议订单，请尽快前往「我的订单」核对交易详情并保持联系方式畅通，便于尽快协商处理。',
    actionUrl: '/profile?tab=orders',
    actionLabel: '查看我的订单'
  }
]

const items = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const scopeFilter = ref('all')
const categoryFilter = ref('all')
const search = ref('')
const loading = ref(false)
const expandedId = ref(null)

const composerOpen = ref(false)
const sending = ref(false)
const form = ref({
  scope: 'broadcast',
  category: 'announcement',
  severity: 'info',
  isPinned: false,
  userIdsText: '',
  title: '',
  content: '',
  actionUrl: '',
  actionLabel: '',
  sendEmail: false
})

/* 定向消息接收人：点开即列出用户直接选，搜索只用于筛选，手输 ID 兜底 */
const userQuery = ref('')
const userResults = ref([])
const userSearching = ref(false)
const pickerOpen = ref(false)
const pickerHighlight = ref(-1)
const manualIdOpen = ref(false)
const pickedUsers = ref([])
const pickedIds = computed(() => pickedUsers.value.map((u) => u.id))
const manualIds = computed(() =>
  form.value.userIdsText
    .split(/[,，\s]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
)
const directIds = computed(() => Array.from(new Set([...pickedIds.value, ...manualIds.value])))

let userSearchTimer = null
const fetchPickerUsers = async (q = '') => {
  userSearching.value = true
  try {
    const data = await listUsers({ search: q, page: 1, pageSize: q ? 8 : 20 })
    userResults.value = (data.items || []).slice(0, q ? 8 : 20)
    pickerHighlight.value = userResults.value.length ? 0 : -1
  } catch {
    userResults.value = []
    pickerHighlight.value = -1
  } finally {
    userSearching.value = false
  }
}

const openPicker = () => {
  pickerOpen.value = true
  if (!userResults.value.length) fetchPickerUsers(userQuery.value.trim())
}

const closePicker = () => {
  pickerOpen.value = false
  pickerHighlight.value = -1
}

const onQueryInput = () => {
  clearTimeout(userSearchTimer)
  pickerOpen.value = true
  userSearchTimer = setTimeout(() => fetchPickerUsers(userQuery.value.trim()), 240)
}

const moveHighlight = (step) => {
  if (!pickerOpen.value) {
    openPicker()
    return
  }
  const n = userResults.value.length
  if (!n) return
  pickerHighlight.value = (pickerHighlight.value + step + n) % n
}

const onPickerEnter = () => {
  if (!pickerOpen.value) return
  const u = userResults.value[pickerHighlight.value]
  if (u) pickUser(u)
}

const pickUser = (u) => {
  if (pickedUsers.value.some((x) => x.id === u.id)) {
    unpickUser(u.id)
    return
  }
  pickedUsers.value.push({ id: u.id, username: u.username, avatar: u.avatar || '' })
}

const unpickUser = (id) => {
  pickedUsers.value = pickedUsers.value.filter((u) => u.id !== id)
}

const onPickerBlur = (e) => {
  if (!e.currentTarget.contains(e.relatedTarget)) closePicker()
}

const applyActionPreset = (p) => {
  form.value.actionUrl = p.url
  if (!form.value.actionLabel.trim()) form.value.actionLabel = p.label
}

const clearActionPreset = () => {
  form.value.actionUrl = ''
  form.value.actionLabel = ''
}

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const hasFilters = computed(
  () => scopeFilter.value !== 'all' || categoryFilter.value !== 'all' || !!search.value.trim()
)

const coverage = computed(() => {
  const totalCount = items.value.length
  const broadcast = items.value.filter((n) => n.scope === 'broadcast').length
  const direct = totalCount - broadcast
  const pinned = items.value.filter((n) => n.is_pinned).length
  return {
    total: totalCount,
    broadcast,
    direct,
    pinned,
    broadcastPct: totalCount ? (broadcast / totalCount) * 100 : 0,
    directPct: totalCount ? (direct / totalCount) * 100 : 0
  }
})

const groupKey = (value) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'older'
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
}

const groupLabel = (value) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '较早'
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const diff = Math.round((start - day) / 86400000)
  if (diff === 0) return '今天'
  if (diff === 1) return '昨天'
  if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1} 月 ${date.getDate()} 日`
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`
}

const groupedItems = computed(() => {
  const groups = []
  const map = new Map()
  for (const n of items.value) {
    const key = groupKey(n.created_at)
    if (!map.has(key)) {
      const group = { key, label: groupLabel(n.created_at), items: [] }
      map.set(key, group)
      groups.push(group)
    }
    map.get(key).items.push(n)
  }
  return groups
})

const categoryLabel = (val) => CATEGORY_OPTIONS.find((c) => c.value === val)?.label || val || '系统通知'
const severityDot = (s) => (s === 'danger' ? 'dot--red' : s === 'warning' ? 'dot--amber' : 'dot--green')
const recipientLabel = (n) => (n.scope === 'broadcast' ? '全体用户' : n.target_username || `用户 #${n.user_id}`)
const readLabel = (n) => (n.scope === 'broadcast' ? `${n.read_count || 0} 人已读` : n.is_read ? '已读' : '未读')
const readClass = (n) => {
  if (n.scope === 'broadcast') return 'is-broadcast'
  return n.is_read ? 'is-read' : 'is-unread'
}

const formatDate = (d) => {
  if (!d) return '-'
  const date = new Date(d)
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const toggleExpanded = (id) => {
  expandedId.value = expandedId.value === id ? null : id
}

const setScope = (scope) => {
  if (scopeFilter.value === scope) return
  scopeFilter.value = scope
  expandedId.value = null
  reload(1)
}

const resetFilters = () => {
  scopeFilter.value = 'all'
  categoryFilter.value = 'all'
  search.value = ''
  reload(1)
}

const reload = async (p = page.value) => {
  loading.value = true
  try {
    const data = await listNotifications({
      scope: scopeFilter.value,
      category: categoryFilter.value,
      search: search.value.trim(),
      page: p,
      pageSize
    })
    items.value = data.items || []
    total.value = data.total || 0
    page.value = data.page || p
    expandedId.value = null
  } catch (err) {
    console.error('加载系统通知列表失败:', err)
  } finally {
    loading.value = false
  }
}

const openComposer = (scope) => {
  form.value = {
    scope,
    category: scope === 'broadcast' ? 'announcement' : 'general',
    severity: 'info',
    isPinned: scope === 'broadcast',
    userIdsText: '',
    title: '',
    content: '',
    actionUrl: '',
    actionLabel: '',
    sendEmail: false
  }
  userQuery.value = ''
  userResults.value = []
  pickedUsers.value = []
  manualIdOpen.value = false
  pickerOpen.value = false
  composerOpen.value = true
}

const applyTemplate = (tpl) => {
  form.value = {
    ...form.value,
    scope: tpl.scope,
    category: tpl.category,
    severity: tpl.severity,
    isPinned: tpl.isPinned,
    title: tpl.title,
    content: tpl.content,
    actionUrl: tpl.actionUrl,
    actionLabel: tpl.actionLabel
  }
}

const submitComposer = async () => {
  const payload = {
    scope: form.value.scope,
    category: form.value.category,
    severity: form.value.severity,
    isPinned: form.value.isPinned,
    title: form.value.title.trim(),
    content: form.value.content.trim(),
    actionUrl: form.value.actionUrl.trim(),
    actionLabel: form.value.actionLabel.trim()
  }
  if (payload.scope === 'direct') {
    const ids = directIds.value
    if (!ids.length) {
      toast.warning('请先选择接收用户，或手动输入有效的用户 ID')
      return
    }
    payload.userIds = ids
    payload.sendEmail = Boolean(form.value.sendEmail)
  }

  sending.value = true
  try {
    const res = await createNotification(payload)
    const invalid = Array.isArray(res?.invalidUserIds) ? res.invalidUserIds : []
    if (invalid.length) {
      toast.warning(`已发送 ${res?.count ?? 0} 人，${invalid.length} 个 ID 不存在：${invalid.join('、')}`)
    } else if (res?.emailSummary?.failed > 0) {
      toast.warning(res?.message || '站内消息已发送，部分邮件投递失败')
    } else {
      toast.success(res?.message || '发送成功')
    }
    composerOpen.value = false
    await reload(1)
  } catch (err) {
    toast.error(err.response?.data?.error || '发送失败')
  } finally {
    sending.value = false
  }
}

const removeItem = async (n) => {
  const ok = await showConfirm({
    title: '撤回并删除通知',
    message: `确定撤回「${n.title}」吗？撤回后用户端将不再显示该条通知。`,
    type: 'danger',
    confirmText: '撤回删除',
    cancelText: '取消'
  })
  if (!ok) return
  try {
    await deleteNotification(n.id)
    toast.success('通知已撤回')
    await reload()
  } catch (err) {
    toast.error(err.response?.data?.error || '撤回失败')
  }
}

const onRefresh = () => {
  reload(1)
}

onMounted(() => {
  window.addEventListener('admin:refresh', onRefresh)
  reload(1)
})

onBeforeUnmount(() => window.removeEventListener('admin:refresh', onRefresh))
</script>

<style scoped>
.title-block {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.title-count {
  padding: 4px 9px;
  border-radius: 999px;
  background: var(--ad-surface-soft);
  color: var(--ad-ink-2);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.head-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
}

.head-action svg {
  width: 15px;
  height: 15px;
}

.desk {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  margin-top: 16px;
}

/* ---------- 通知流 ---------- */
.stream {
  padding: 0;
  overflow: hidden;
}

.stream-head {
  padding: 18px 20px 14px;
  background: var(--ad-surface);
}

.stream-title-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.stream-title-row h2 {
  margin: 0;
  font-size: 17px;
  line-height: 1.3;
  font-weight: 760;
  letter-spacing: -0.025em;
  color: var(--ad-ink);
}

.stream-page {
  color: var(--ad-ink-2);
  font-size: 11px;
}

.filter-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.scope-tabs {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border-radius: 999px;
  background: var(--ad-surface-2);
}

.scope-tabs button {
  height: 34px;
  padding: 0 14px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ad-ink-2);
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.18s var(--ad-ease-soft), color 0.18s var(--ad-ease-soft), box-shadow 0.24s var(--ad-ease-settle);
}

.scope-tabs button:hover {
  color: var(--ad-ink);
}

.scope-tabs button.active {
  background: var(--ad-surface);
  color: var(--ad-ink);
  box-shadow: var(--mg-sh-xs), var(--mg-ring);
}

.category-select {
  width: 148px;
  height: 40px;
}

.search-wrap {
  position: relative;
  flex: 1 1 260px;
  max-width: 460px;
  min-width: 160px;
  margin-left: auto;
}

.search-wrap input {
  width: 100%;
  height: 40px;
  padding: 0 44px 0 15px;
  border: 0;
  border-radius: 999px;
  background: var(--ad-surface-2);
  color: var(--ad-ink);
  font-size: 13px;
  box-shadow: inset 0 0 0 1px transparent;
  transition: box-shadow 0.18s var(--ad-ease-soft), background-color 0.18s var(--ad-ease-soft);
}

.search-wrap input::placeholder {
  color: var(--ad-ink-2);
}

.search-wrap input:focus {
  outline: none;
  background: var(--ad-surface);
  box-shadow: inset 0 0 0 1px var(--ad-accent), 0 0 0 4px color-mix(in srgb, var(--ad-accent) 10%, transparent);
}

.search-submit {
  position: absolute;
  top: 4px;
  right: 4px;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: var(--ad-accent);
  color: var(--ad-on-accent, #ffffff);
  box-shadow: 0 4px 10px color-mix(in srgb, var(--ad-accent) 28%, transparent);
  cursor: pointer;
  transition: background-color 0.18s var(--ad-ease-soft), transform 0.24s var(--ad-ease-settle);
}

.search-submit svg {
  width: 15px;
  height: 15px;
}

.search-submit:hover {
  background: var(--ad-accent-2);
}

.search-submit:active {
  transform: scale(0.9);
}

.stream-brief {
  display: grid;
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
  align-items: center;
  gap: 24px;
  margin: 14px 20px 0;
  padding: 10px 14px;
  border: 1px solid var(--ad-line);
  border-radius: 8px;
  background: var(--ad-surface-soft);
}

.brief-coverage {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.brief-title {
  flex: none;
  color: var(--ad-ink-3);
  font-size: 11px;
  font-weight: 650;
  white-space: nowrap;
}

.brief-coverage .coverage-bar {
  flex: 0 1 104px;
  width: 104px;
  height: 6px;
  margin: 0;
}

.brief-count {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--ad-ink-2);
  font-size: 11px;
  white-space: nowrap;
}

.brief-count b {
  color: var(--ad-ink);
  font-family: var(--ad-font-mono, ui-monospace, monospace);
  font-size: 11px;
  font-weight: 600;
}

.brief-policy {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  color: var(--ad-ink-3);
  font-size: 11px;
  line-height: 1.55;
}

.brief-nowrap {
  white-space: nowrap;
}

.feed {
  padding: 8px;
  background: var(--ad-surface-soft);
}

.date-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 12px 7px;
  color: var(--ad-ink-2);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.notice {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  border-radius: 12px;
  background: var(--ad-surface);
  animation: noticeIn 0.32s var(--ad-ease-soft) both;
  animation-delay: calc(var(--i, 0) * 24ms);
  transition: background-color 0.18s var(--ad-ease-soft);
}

.notice + .notice {
  margin-top: 4px;
}

.notice:hover,
.notice.is-expanded {
  background: var(--ad-surface-soft);
}

.notice.is-pinned {
  background: color-mix(in srgb, var(--ad-accent-soft) 56%, var(--ad-surface));
}

.notice.is-pinned:hover,
.notice.is-pinned.is-expanded {
  background: color-mix(in srgb, var(--ad-accent-soft) 82%, var(--ad-surface));
}

.notice-body {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
  padding: 14px 8px 13px 14px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.notice-body:focus-visible {
  outline: 2px solid var(--ad-accent);
  outline-offset: -2px;
}

.notice-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.notice-id {
  margin-left: auto;
  color: var(--ad-ink-2);
  font-size: 11px;
}

.sub-tag {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--ad-surface-2);
  color: var(--ad-ink-2);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.sub-tag.is-pin {
  background: var(--ad-accent-grad);
  color: var(--ad-on-accent);
}

.notice-title {
  color: var(--ad-ink);
  font-size: 15px;
  line-height: 1.4;
  font-weight: 700;
  letter-spacing: -0.012em;
  overflow-wrap: anywhere;
}

.notice-excerpt {
  display: -webkit-box;
  max-width: 78ch;
  max-height: 3.3em;
  overflow: hidden;
  color: var(--ad-ink-2);
  font-size: 12.5px;
  line-height: 1.62;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.notice-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin-top: 1px;
  color: var(--ad-ink-2);
  font-size: 11.5px;
}

.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.meta-item svg {
  width: 12px;
  height: 12px;
  flex: none;
}

.read-state {
  margin-left: auto;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--ad-surface-2);
  color: var(--ad-ink-2);
  font-size: 11px;
  font-weight: 650;
  white-space: nowrap;
}

.read-state.is-broadcast {
  background: var(--ad-accent-soft);
  color: var(--ad-accent-ink);
}

.read-state.is-read {
  background: var(--ad-ok-soft);
  color: color-mix(in srgb, var(--ad-ok) 62%, var(--ad-ink));
}

.read-state.is-unread {
  background: var(--ad-gold-soft);
  color: color-mix(in srgb, var(--ad-warn) 82%, var(--ad-ink));
}

.notice-caret {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  margin-left: 1px;
  color: var(--ad-ink-2);
  transition: transform 0.28s var(--ad-ease-settle), color 0.18s var(--ad-ease-soft);
}

.notice-caret svg {
  width: 14px;
  height: 14px;
}

.notice:hover .notice-caret {
  color: var(--ad-ink-2);
}

.notice.is-expanded .notice-excerpt {
  display: none;
}

.notice.is-expanded .notice-caret {
  transform: rotate(180deg);
}

.notice-actions {
  padding: 12px 12px 0 0;
}

.withdraw {
  height: 30px;
  padding: 0 11px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ad-ink-2);
  font-size: 11.5px;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.18s var(--ad-ease-soft), color 0.18s var(--ad-ease-soft);
}

.withdraw:hover {
  background: var(--ad-danger-soft);
  color: var(--ad-danger-btn);
}

.notice-detail {
  grid-column: 1 / -1;
  padding: 0 58px 15px 14px;
  animation: detailIn 0.2s var(--ad-ease-soft) both;
}

.notice-detail p {
  max-width: 82ch;
  margin: 0;
  color: var(--ad-ink-2);
  font-size: 12.5px;
  line-height: 1.72;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.detail-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: 10px;
  color: var(--ad-ink-2);
  font-size: 11px;
}

.detail-link {
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--ad-surface);
  color: var(--ad-accent-ink);
  overflow-wrap: anywhere;
}

.detail-muted {
  color: var(--ad-ink-2);
}

.detail-id {
  margin-left: auto;
  color: var(--ad-ink-2);
}

.stream-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding: 12px 18px 16px;
  background: var(--ad-surface);
  color: var(--ad-ink-2);
  font-size: 11px;
}

.pager {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pager .mono {
  min-width: 54px;
  text-align: center;
  color: var(--ad-ink-2);
}

.pager .btn-ghost {
  height: 34px;
  padding: 0 13px;
  font-size: 12px;
}

/* 加载骨架 */
.feed-skeleton {
  padding: 8px;
}

.skeleton-row {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 15px 14px;
  border-radius: 12px;
  background: var(--ad-surface-soft);
}

.skeleton-row + .skeleton-row {
  margin-top: 4px;
}

.sk {
  display: block;
  height: 10px;
  border-radius: 6px;
  background: linear-gradient(90deg, var(--ad-surface-2) 25%, var(--ad-surface) 42%, var(--ad-surface-2) 64%);
  background-size: 400% 100%;
  animation: shimmer 1.25s ease-in-out infinite;
}

.sk-chip {
  width: 116px;
  height: 20px;
}

.sk-title {
  width: 46%;
  height: 14px;
}

.sk-line {
  width: 72%;
}

/* 空态 */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 390px;
  padding: 40px 24px;
  text-align: center;
}

.empty-state svg {
  width: 36px;
  height: 36px;
  color: var(--ad-ink-2);
  opacity: 0.8;
}

.empty-state p {
  margin: 12px 0 16px;
  color: var(--ad-ink-2);
  font-size: 13.5px;
}

/* ---------- 右侧运营轨 ---------- */
.rail {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.rail-card {
  padding: 18px;
}

.rail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.rail-head h2 {
  margin: 0;
  color: var(--ad-ink);
  font-size: 14.5px;
  line-height: 1.3;
  font-weight: 750;
  letter-spacing: -0.02em;
}

.rail-head > .mono {
  color: var(--ad-ink-2);
  font-size: 11px;
}

.rail-sub {
  margin: 3px 0 8px;
  color: var(--ad-ink-2);
  font-size: 11.5px;
}

.info-dot {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--ad-surface-2);
  color: var(--ad-ink-2);
  cursor: help;
}

.info-dot svg {
  width: 11px;
  height: 11px;
}

.coverage-bar {
  display: flex;
  gap: 2px;
  height: 8px;
  margin-top: 14px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--ad-surface-2);
}

.coverage-bar span {
  height: 100%;
  transition: width 0.45s var(--ad-ease-settle);
}

.bar-broadcast {
  background: var(--ad-accent);
}

.bar-direct {
  background: var(--ad-violet);
}

.bar-empty {
  width: 100%;
  background: var(--ad-line);
}

.coverage-legend {
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin: 13px 0 0;
}

.coverage-legend > div,
.risk-list > div,
.policy-list > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.coverage-legend dt {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--ad-ink-2);
  font-size: 12px;
}

.coverage-legend dd,
.risk-list dd,
.policy-list dd {
  margin: 0;
}

.coverage-legend dd {
  color: var(--ad-ink);
  font-size: 11.5px;
  font-weight: 700;
}

.legend-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
}

.legend-dot.is-broadcast {
  background: var(--ad-accent);
}

.legend-dot.is-direct {
  background: var(--ad-violet);
}

.legend-dot.is-pinned {
  background: var(--ad-gold);
}

.risk-list,
.policy-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
}

.risk-list > div {
  padding: 9px 0;
}

.risk-list dt {
  color: var(--ad-ink-2);
  font-size: 12px;
}

.risk-list dd {
  color: var(--ad-ink);
  font-family: var(--font-mono, monospace);
  font-size: 21px;
  line-height: 1;
  font-weight: 780;
  font-variant-numeric: tabular-nums;
}

.risk-list .is-warn dd {
  color: var(--ad-warn);
}

.risk-list .is-danger dd {
  color: var(--ad-danger);
}

.policy-status {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--ad-ok-soft);
  color: color-mix(in srgb, var(--ad-ok) 62%, var(--ad-ink));
  font-size: 11px;
  font-weight: 700;
}

.policy-list {
  margin-top: 12px;
}

.policy-list > div {
  padding: 7px 0;
}

.policy-list dt {
  color: var(--ad-ink-2);
  font-size: 11.5px;
}

.policy-list dd {
  color: var(--ad-ink);
  font-size: 12px;
  font-weight: 650;
  text-align: right;
}

.rail-action {
  width: 100%;
  height: 38px;
  margin-top: 12px;
  justify-content: center;
  font-size: 12px;
}

/* ---------- 表单与抽屉 ---------- */
.sec-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: var(--ad-ink-2);
  font-size: 12px;
}

.sec-field > span {
  font-weight: 650;
}

.ad-input,
.ad-textarea {
  width: 100%;
  padding: 9px 12px;
  border: 0;
  border-radius: 10px;
  background: var(--ad-surface-2);
  color: var(--ad-ink);
  font-size: 13px;
  font-family: inherit;
  box-shadow: inset 0 0 0 1px transparent;
  transition: box-shadow 0.18s var(--ad-ease-soft), background-color 0.18s var(--ad-ease-soft);
}

.ad-input:focus,
.ad-textarea:focus {
  outline: none;
  background: var(--ad-surface);
  box-shadow: inset 0 0 0 1px var(--ad-accent), 0 0 0 4px color-mix(in srgb, var(--ad-accent) 10%, transparent);
}

.ad-input::placeholder,
.ad-textarea::placeholder {
  color: var(--ad-ink-2);
  opacity: 0.9;
}

.ad-textarea {
  resize: vertical;
  line-height: 1.6;
}

.composer-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.form-row-2,
.policy-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.policy-fields {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 2px;
}

.full-w {
  width: 100%;
}

.check-field {
  justify-content: center;
}

.check-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ad-ink);
  font-size: 13px;
  cursor: pointer;
}

.pwd-row {
  display: flex;
  gap: 8px;
}

.pwd-row .ad-input {
  flex: 1;
  min-width: 0;
}

.pwd-action {
  flex: none;
  height: 38px;
  padding: 0 12px;
  border: 0;
  border-radius: 10px;
  background: var(--ad-surface-2);
  color: var(--ad-ink-2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.18s var(--ad-ease-soft), color 0.18s var(--ad-ease-soft);
}

.pwd-action:hover {
  background: var(--ad-accent-soft);
  color: var(--ad-accent-ink);
}

.pwd-hint {
  margin: -4px 0 0;
  color: var(--ad-ink-2);
  font-size: 11.5px;
}

.pwd-hint.is-bad {
  color: var(--ad-danger-btn);
}

.tpl-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 14px;
}

.tpl-chip {
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: var(--ad-surface-2);
  color: var(--ad-ink-2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.18s var(--ad-ease-soft), color 0.18s var(--ad-ease-soft);
}

.tpl-chip:hover {
  background: var(--ad-accent-soft);
  color: var(--ad-accent-ink);
}

.email-opt-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--ad-surface-soft);
}

.email-opt-hint {
  margin: 0;
  color: var(--ad-ink-2);
  font-size: 11.5px;
  line-height: 1.5;
}

/* 定向消息接收人选择器 */
.user-picker-field > span {
  display: block;
  margin-bottom: 6px;
  color: var(--ad-ink-2);
  font-size: 12.5px;
  font-weight: 650;
}

.user-picker {
  position: relative;
}

.picker-input-wrap {
  position: relative;
}

.picker-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}

.picker-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 4px 0 10px;
  border-radius: 999px;
  background: var(--ad-accent-soft);
  color: var(--ad-ink);
  font-size: 12.5px;
  font-weight: 650;
}

.picker-chip em {
  color: var(--ad-ink-2);
  font-style: normal;
  font-family: var(--font-mono, monospace);
  font-size: 11px;
}

.picker-chip button {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ad-ink-2);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}

.picker-chip button:hover {
  background: var(--ad-surface);
  color: var(--ad-danger);
}

.picker-menu {
  position: absolute;
  z-index: 30;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  max-height: 302px;
  overflow: hidden;
  padding: 6px;
  border-radius: 14px;
  background: var(--ad-surface);
  box-shadow: var(--ad-shadow-modal, 0 18px 40px -18px rgb(0 0 0 / 30%));
}

.picker-menu-head,
.picker-menu-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 4px 8px 6px;
  color: var(--ad-ink-2);
  font-size: 11.5px;
}

.picker-menu-foot {
  margin-top: 6px;
  padding: 8px 8px 2px;
}

.picker-menu-count {
  font-family: var(--font-mono, monospace);
}

.picker-list {
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.picker-list li {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 8px;
  border-radius: 9px;
  cursor: pointer;
}

.picker-list li:hover,
.picker-list li.active {
  background: var(--ad-surface-soft);
}

.picker-list li.picked {
  background: var(--ad-accent-soft);
}

.pu-avatar {
  width: 26px;
  height: 26px;
  flex: none;
  border-radius: 50%;
  object-fit: cover;
  background: var(--ad-surface-soft);
}

.pu-avatar--text {
  display: grid;
  place-items: center;
  color: var(--ad-ink-2);
  font-size: 12px;
  font-weight: 700;
}

.pu-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.pu-name {
  color: var(--ad-ink);
  font-size: 13px;
  font-weight: 650;
}

.pu-meta {
  overflow: hidden;
  color: var(--ad-ink-2);
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pu-check {
  flex: none;
  color: var(--ad-accent-ink);
  font-size: 12px;
  font-weight: 700;
}

.picker-done {
  height: 24px;
  padding: 0 12px;
  border: 0;
  border-radius: 999px;
  background: var(--ad-surface-2);
  color: var(--ad-ink);
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
}

.picker-done:hover {
  background: var(--ad-accent-soft);
  color: var(--ad-accent-ink);
}

.picker-list .picker-empty {
  cursor: default;
  color: var(--ad-ink-2);
  font-size: 12.5px;
}

.action-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: -4px 0 4px;
}

.action-chip {
  height: 28px;
  padding: 0 11px;
  border: 0;
  border-radius: 999px;
  background: var(--ad-surface-2);
  color: var(--ad-ink-2);
  font-size: 12px;
  cursor: pointer;
  transition: background-color 0.18s var(--ad-ease-soft), color 0.18s var(--ad-ease-soft);
}

.action-chip:hover {
  color: var(--ad-ink);
}

.action-chip.active {
  background: var(--ad-accent-soft);
  color: var(--ad-accent-ink);
  font-weight: 650;
}

.action-chip--clear {
  color: var(--ad-ink-2);
}

.picker-manual-toggle {
  margin-top: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ad-ink-2);
  font-size: 12px;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.picker-manual-toggle:hover {
  color: var(--ad-ink);
}

.manual-id-input {
  margin-top: 8px;
}

.picker-summary {
  margin: 8px 0 0;
  color: var(--ad-ink-2);
  font-size: 12px;
}

/* ---------- 动效 ---------- */
@keyframes noticeIn {
  from { opacity: 0; transform: translateY(7px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes detailIn {
  from { opacity: 0; transform: translateY(-3px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes shimmer {
  from { background-position: 100% 0; }
  to { background-position: -100% 0; }
}

/* ---------- 响应式 ---------- */
@media (max-width: 1180px) {
  .desk {
    grid-template-columns: 1fr;
  }

  .rail {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    align-items: stretch;
  }

  .rail-card {
    height: 100%;
  }
}

@media (max-width: 860px) {
  .stream-brief {
    grid-template-columns: 1fr;
    gap: 8px;
    margin: 12px 14px 0;
    padding: 10px 12px;
  }

  .brief-coverage {
    flex-wrap: wrap;
    row-gap: 8px;
  }

  .brief-coverage .coverage-bar {
    order: 3;
    flex: 1 1 100%;
    width: auto;
    margin-top: 2px;
  }

  .rail {
    grid-template-columns: 1fr;
  }

  .policy-fields {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 720px) {
  .title-block {
    width: 100%;
  }

  .stream-head {
    padding: 16px 14px 12px;
  }

  .filter-row {
    gap: 7px;
  }

  .scope-tabs {
    flex: 1 1 100%;
  }

  .scope-tabs button {
    flex: 1;
    padding: 0 8px;
  }

  .category-select {
    flex: 1 1 148px;
    width: auto;
  }

  .search-wrap {
    flex: 1 1 100%;
    order: 3;
  }

  .feed {
    padding: 6px;
  }

  .notice-body {
    padding: 13px 6px 12px 12px;
  }

  .notice-id {
    display: none;
  }

  .notice-caret {
    margin-left: auto;
  }

  .notice-actions {
    padding: 11px 6px 0 0;
  }

  .notice-detail {
    padding-right: 12px;
  }

  .form-row-2 {
    grid-template-columns: 1fr;
  }

  .stream-foot {
    padding: 12px 14px 14px;
  }
}

@media (max-width: 480px) {
  .head-action {
    flex: 1;
    padding: 0 14px;
  }

  .notice-title {
    font-size: 14.5px;
  }

  .notice-meta {
    gap: 6px 10px;
  }

  .read-state {
    margin-left: 0;
  }

  .withdraw {
    padding: 0 8px;
    font-size: 11px;
  }

  .pager {
    width: 100%;
    justify-content: space-between;
  }
}

@media (pointer: coarse) {
  .scope-tabs button,
  .withdraw,
  .search-submit,
  .rail-action {
    min-height: 44px;
  }

  .search-wrap input {
    height: 48px;
  }

  .search-submit {
    top: 4px;
    width: 40px;
    height: 40px;
  }

  .category-select {
    height: 44px;
  }

  .notice-body {
    padding-top: 16px;
    padding-bottom: 15px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .notice,
  .notice-detail,
  .sk {
    animation: none;
  }

  .notice,
  .notice-caret,
  .coverage-bar span,
  .search-submit,
  .scope-tabs button {
    transition: none;
  }
}
</style>
