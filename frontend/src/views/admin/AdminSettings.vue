<template>
  <section class="page-enter settings-page">
    <header class="page-head">
      <div>
        <h1>系统设置</h1>
        <p class="page-sub">平台功能开关、注册与安全策略、账号巡检、未回复提醒统一在这里管理。</p>
      </div>
      <span v-if="!isSuperAdmin" class="readonly-badge">普通管理员 · 只读</span>
    </header>

    <div class="settings-grid">
      <section class="panel setting-card setting-card--wide">
        <div class="card-head">
          <div>
            <h2>平台功能开关</h2>
            <p class="card-sub">关闭后前台对应入口会隐藏，接口也会拒绝写入；已产生的数据不受影响。</p>
          </div>
          <span class="save-state" :class="{ 'is-dirty': featureDirty }">{{ featureDirty ? '有未保存修改' : '已同步' }}</span>
        </div>
        <div class="flag-grid">
          <label v-for="def in featureDefs" :key="def.key" class="flag-item" :class="{ 'is-off': !featureForm[def.key] }">
            <div class="flag-copy">
              <b>
                {{ def.label }}
                <span class="flag-chip" :class="featureForm[def.key] ? 'is-on' : 'is-off'">
                  {{ featureForm[def.key] ? '已开启' : '已关闭' }}
                </span>
              </b>
              <span>{{ def.description }}</span>
            </div>
            <AdminButton
              type="button"
              class="switch"
              role="switch"
              :aria-checked="!!featureForm[def.key]"
              :aria-label="`${def.label}开关`"
              :disabled="!isSuperAdmin || featureSaving"
              @click="toggleFlag(def.key)"
            >
              <span class="switch-knob"></span>
            </AdminButton>
          </label>
        </div>
        <div v-if="featureUpdatedAt" class="muted card-foot">最近更新：{{ formatFull(featureUpdatedAt) }}</div>
        <div v-if="isSuperAdmin" class="card-actions">
          <AdminButton type="button" class="btn-primary" :disabled="featureSaving || !featureDirty" @click="saveFeatures">
            {{ featureSaving ? '保存中…' : '保存功能开关' }}
          </AdminButton>
        </div>
        <p v-else class="readonly-note">功能开关仅超级管理员可以修改。</p>
      </section>

      <section class="panel setting-card setting-card--wide">
        <div class="card-head">
          <div>
            <h2>未回复提醒</h2>
            <p class="card-sub">反馈工单或站内私信超过设定时长仍未回复时，自动向管理员邮箱发送提醒邮件。</p>
          </div>
          <span class="save-state" :class="{ 'is-dirty': reminderDirty }">{{ reminderDirty ? '有未保存修改' : '已同步' }}</span>
        </div>

        <div class="reminder-grid">
          <label class="f-label">
            <span>超时阈值（分钟）</span>
            <AdminInput v-model.number="reminderForm.minutes" type="number" min="15" max="1440" class="ad-input" :disabled="!isSuperAdmin" />
            <small class="field-hint">默认 60 分钟，可设置 15–1440 分钟。</small>
          </label>
          <label class="f-label">
            <span>反馈收件邮箱</span>
            <AdminInput v-model="reminderForm.alertEmails" type="text" class="ad-input" placeholder="留空则发送给全部管理员邮箱" :disabled="!isSuperAdmin" />
            <small class="field-hint">多个邮箱用逗号分隔；留空时自动取所有 admin / super_admin 的注册邮箱。</small>
          </label>
        </div>

        <div class="toggle-row">
          <label class="check-line">
            <AdminCheckbox v-model="reminderForm.feedbackEnabled" :disabled="!isSuperAdmin" />
            <span>用户反馈超时提醒</span>
          </label>
          <label class="check-line">
            <AdminCheckbox v-model="reminderForm.chatEnabled" :disabled="!isSuperAdmin" />
            <span>站内私信超时提醒</span>
          </label>
        </div>

        <div class="muted card-foot">
          最近巡检：{{ reminderForm.lastRunAt ? formatFull(reminderForm.lastRunAt) : '尚未执行' }}
        </div>
        <div v-if="isSuperAdmin" class="card-actions">
          <AdminButton type="button" class="btn-ghost" :disabled="reminderRunning" @click="runReminders">
            {{ reminderRunning ? '巡检中…' : '立即巡检一次' }}
          </AdminButton>
          <AdminButton type="button" class="btn-primary" :disabled="reminderSaving || !reminderDirty" @click="saveReminders">
            {{ reminderSaving ? '保存中…' : '保存提醒设置' }}
          </AdminButton>
        </div>
        <p v-else class="readonly-note">提醒设置仅超级管理员可以修改。</p>
      </section>

      <section class="panel setting-card">
        <div class="card-head">
          <div>
            <h2>账号防线</h2>
            <p class="card-sub">未绑定手机号的普通账号会在宽限期后自动注销，巡检每小时执行一次。</p>
          </div>
        </div>
        <dl class="risk-list">
          <div>
            <dt>待补绑手机号</dt>
            <dd>{{ risk.unboundActive }}</dd>
          </div>
          <div class="is-warn">
            <dt>24h 内将自动注销</dt>
            <dd>{{ risk.expiring24h }}</dd>
          </div>
          <div class="is-danger">
            <dt>累计注销账号</dt>
            <dd>{{ risk.deactivatedTotal }}</dd>
          </div>
        </dl>
        <div class="card-actions">
          <AdminButton type="button" class="btn-ghost" :disabled="sweeping" @click="runSweep">
            {{ sweeping ? '巡检中…' : '立即巡检并提醒' }}
          </AdminButton>
        </div>
      </section>

      <section class="panel setting-card">
        <div class="card-head">
          <div>
            <h2>注册与安全策略</h2>
            <p class="card-sub">修改后立即生效，写入操作日志。仅超级管理员可保存。</p>
          </div>
        </div>

        <form class="security-form" @submit.prevent="saveSecurity">
          <div class="field-block">
            <span class="field-title">重置后默认密码</span>
            <div class="pwd-row">
              <AdminInput
                v-model="securityForm.defaultResetPassword"
                :type="showResetPwd ? 'text' : 'password'"
                class="ad-input"
                maxlength="50"
                autocomplete="new-password"
                placeholder="至少 6 位"
                :disabled="!isSuperAdmin"
              />
              <AdminButton type="button" class="pwd-action" @click="showResetPwd = !showResetPwd">{{ showResetPwd ? '隐藏' : '显示' }}</AdminButton>
            </div>
            <div class="pwd-row">
              <AdminInput
                v-model="confirmResetPwd"
                :type="showResetPwd ? 'text' : 'password'"
                class="ad-input"
                maxlength="50"
                autocomplete="new-password"
                placeholder="再次输入确认"
                :disabled="!isSuperAdmin"
              />
              <AdminButton type="button" class="pwd-action" @click="generateResetPwd">随机生成</AdminButton>
            </div>
            <p class="pwd-hint" :class="{ 'is-bad': pwdMismatch }">{{ pwdHint }}</p>
          </div>

          <div class="policy-fields">
            <label class="f-label">
              <span>手机号宽限</span>
              <AdminSelect v-model.number="securityForm.phoneGraceDays" class="filter-select full-w" :disabled="!isSuperAdmin">
                <option v-if="![3, 7, 14, 30].includes(Number(securityForm.phoneGraceDays))" :value="securityForm.phoneGraceDays">{{ securityForm.phoneGraceDays }} 天</option>
                <option :value="3">3 天</option>
                <option :value="7">7 天</option>
                <option :value="14">14 天</option>
                <option :value="30">30 天</option>
              </AdminSelect>
            </label>
            <label class="f-label">
              <span>同 IP 24h 注册上限</span>
              <AdminSelect v-model.number="securityForm.maxAccountsPerIp24h" class="filter-select full-w" :disabled="!isSuperAdmin">
                <option v-if="![1, 3, 5, 10].includes(Number(securityForm.maxAccountsPerIp24h))" :value="securityForm.maxAccountsPerIp24h">{{ securityForm.maxAccountsPerIp24h }} 个</option>
                <option :value="1">1 个</option>
                <option :value="3">3 个</option>
                <option :value="5">5 个</option>
                <option :value="10">10 个</option>
              </AdminSelect>
            </label>
            <label class="f-label">
              <span>同设备 7 天注册上限</span>
              <AdminSelect v-model.number="securityForm.maxAccountsPerDevice7d" class="filter-select full-w" :disabled="!isSuperAdmin">
                <option v-if="![1, 2, 3, 5].includes(Number(securityForm.maxAccountsPerDevice7d))" :value="securityForm.maxAccountsPerDevice7d">{{ securityForm.maxAccountsPerDevice7d }} 个</option>
                <option :value="1">1 个</option>
                <option :value="2">2 个</option>
                <option :value="3">3 个</option>
                <option :value="5">5 个</option>
              </AdminSelect>
            </label>
            <label class="f-label">
              <span>纠纷申诉期</span>
              <AdminSelect v-model.number="securityForm.disputeAppealDays" class="filter-select full-w" :disabled="!isSuperAdmin">
                <option v-if="![3, 7, 14, 30].includes(Number(securityForm.disputeAppealDays))" :value="securityForm.disputeAppealDays">{{ securityForm.disputeAppealDays }} 天</option>
                <option :value="3">3 天</option>
                <option :value="7">7 天</option>
                <option :value="14">14 天</option>
                <option :value="30">30 天</option>
              </AdminSelect>
            </label>
            <label class="f-label">
              <span>裁决履行期</span>
              <AdminSelect v-model.number="securityForm.disputeFulfillmentDays" class="filter-select full-w" :disabled="!isSuperAdmin">
                <option v-if="![3, 7, 14, 30].includes(Number(securityForm.disputeFulfillmentDays))" :value="securityForm.disputeFulfillmentDays">{{ securityForm.disputeFulfillmentDays }} 天</option>
                <option :value="3">3 天</option>
                <option :value="7">7 天</option>
                <option :value="14">14 天</option>
                <option :value="30">30 天</option>
              </AdminSelect>
            </label>
            <label class="f-label">
              <span>交易受限阈值</span>
              <AdminSelect v-model.number="securityForm.trustRestrictedLosses" class="filter-select full-w" :disabled="!isSuperAdmin">
                <option v-if="![1, 2, 3, 5].includes(Number(securityForm.trustRestrictedLosses))" :value="securityForm.trustRestrictedLosses">{{ securityForm.trustRestrictedLosses }} 次</option>
                <option :value="1">1 次</option>
                <option :value="2">2 次</option>
                <option :value="3">3 次</option>
                <option :value="5">5 次</option>
              </AdminSelect>
            </label>
            <label class="f-label">
              <span>失信公示阈值</span>
              <AdminSelect v-model.number="securityForm.trustDishonestLosses" class="filter-select full-w" :disabled="!isSuperAdmin">
                <option v-if="![2, 3, 5, 10].includes(Number(securityForm.trustDishonestLosses))" :value="securityForm.trustDishonestLosses">{{ securityForm.trustDishonestLosses }} 次</option>
                <option :value="2">2 次</option>
                <option :value="3">3 次</option>
                <option :value="5">5 次</option>
                <option :value="10">10 次</option>
              </AdminSelect>
            </label>
            <label class="f-label">
              <span>信用提醒自动恢复</span>
              <AdminSelect v-model.number="securityForm.trustRecoveryDays" class="filter-select full-w" :disabled="!isSuperAdmin">
                <option v-if="![30, 60, 90, 180].includes(Number(securityForm.trustRecoveryDays))" :value="securityForm.trustRecoveryDays">{{ securityForm.trustRecoveryDays }} 天</option>
                <option :value="30">30 天无新纠纷</option>
                <option :value="60">60 天无新纠纷</option>
                <option :value="90">90 天无新纠纷</option>
                <option :value="180">180 天无新纠纷</option>
              </AdminSelect>
            </label>
            <label class="f-label">
              <span>双向确认超时提醒</span>
              <AdminSelect v-model.number="securityForm.handoverConfirmHours" class="filter-select full-w" :disabled="!isSuperAdmin">
                <option v-if="![24, 48, 72, 168].includes(Number(securityForm.handoverConfirmHours))" :value="securityForm.handoverConfirmHours">{{ securityForm.handoverConfirmHours }} 小时</option>
                <option :value="24">24 小时</option>
                <option :value="48">48 小时</option>
                <option :value="72">72 小时</option>
                <option :value="168">7 天</option>
              </AdminSelect>
            </label>
          </div>

          <div v-if="isSuperAdmin" class="card-actions">
            <AdminButton type="submit" class="btn-primary" :disabled="savingSecurity">
              {{ savingSecurity ? '保存中…' : '保存安全策略' }}
            </AdminButton>
          </div>
        </form>
      </section>
    </div>
  </section>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import {
  getFeatureSettings,
  saveFeatureSettings,
  getReminderSettings,
  saveReminderSettings,
  runReminderSweep,
  getSecuritySettings,
  saveSecuritySettings,
  getPhoneRiskSummary,
  sweepPhoneCompliance
} from '@/api/admin'
import { useUserStore } from '@/stores/user'
import toast from '@/utils/toast'
import AdminButton from '@/components/admin/AdminButton.vue'
import AdminCheckbox from '@/components/admin/AdminCheckbox.vue'
import AdminInput from '@/components/admin/AdminInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'

const userStore = useUserStore()
const isSuperAdmin = computed(() => userStore.userInfo?.role === 'super_admin')

const featureDefs = ref([])
const featureForm = reactive({})
const featureSnapshot = ref({})
const featureUpdatedAt = ref('')
const featureSaving = ref(false)
const featureDirty = computed(() => featureDefs.value.some((d) => featureForm[d.key] !== featureSnapshot.value[d.key]))

const reminderForm = reactive({
  minutes: 60,
  feedbackEnabled: true,
  chatEnabled: true,
  alertEmails: '',
  lastRunAt: null
})
const reminderSnapshot = ref('')
const reminderSaving = ref(false)
const reminderRunning = ref(false)
const reminderDirty = computed(() => JSON.stringify({
  minutes: reminderForm.minutes,
  feedbackEnabled: reminderForm.feedbackEnabled,
  chatEnabled: reminderForm.chatEnabled,
  alertEmails: reminderForm.alertEmails.trim()
}) !== reminderSnapshot.value)

const risk = reactive({ unboundActive: 0, expiring24h: 0, deactivatedTotal: 0 })
const sweeping = ref(false)

const securityForm = reactive({
  defaultResetPassword: 'Campus@123456',
  maxAccountsPerIp24h: 3,
  maxAccountsPerDevice7d: 1,
  phoneGraceDays: 7,
  disputeAppealDays: 7,
  disputeFulfillmentDays: 7,
  trustRestrictedLosses: 2,
  trustDishonestLosses: 3,
  trustRecoveryDays: 90,
  handoverConfirmHours: 72
})
const savingSecurity = ref(false)
const showResetPwd = ref(false)
const confirmResetPwd = ref('')
const pwdMismatch = computed(() => !!confirmResetPwd.value && confirmResetPwd.value !== securityForm.defaultResetPassword)
const pwdHint = computed(() => {
  if (pwdMismatch.value) return '两次输入不一致'
  const len = String(securityForm.defaultResetPassword || '').length
  if (!len) return '至少 6 位；仅对保存后执行的重置生效，存量账号密码不变'
  return len >= 10 ? '强度良好（12 位以上更佳）' : '建议 10 位以上并混合大小写、数字与符号'
})

const formatFull = (d) => (d ? new Date(d).toLocaleString('zh-CN', { hour12: false }) : '-')

const generateResetPwd = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$'
  const bytes = new Uint8Array(14)
  crypto.getRandomValues(bytes)
  const pwd = Array.from(bytes, (b) => chars[b % chars.length]).join('')
  securityForm.defaultResetPassword = pwd
  confirmResetPwd.value = pwd
  showResetPwd.value = true
}

const loadFeatures = async () => {
  const res = await getFeatureSettings()
  featureDefs.value = res.definitions || []
  Object.keys(featureForm).forEach((key) => delete featureForm[key])
  featureDefs.value.forEach((def) => { featureForm[def.key] = !!res.flags?.[def.key] })
  featureSnapshot.value = { ...featureForm }
  featureUpdatedAt.value = res.updatedAt || ''
}

const toggleFlag = (key) => {
  if (!isSuperAdmin.value) return
  featureForm[key] = !featureForm[key]
}

const saveFeatures = async () => {
  if (!isSuperAdmin.value || featureSaving.value) return
  featureSaving.value = true
  try {
    const res = await saveFeatureSettings({ ...featureForm })
    Object.keys(featureForm).forEach((key) => { featureForm[key] = !!res.flags?.[key] })
    featureSnapshot.value = { ...featureForm }
    toast.success(res.message || '功能开关已保存')
    await loadFeatures()
  } catch (error) {
    toast.error(error?.response?.data?.error || '保存功能开关失败')
  } finally {
    featureSaving.value = false
  }
}

const loadReminders = async () => {
  const res = await getReminderSettings()
  reminderForm.minutes = res.minutes || 60
  reminderForm.feedbackEnabled = res.feedbackEnabled !== false
  reminderForm.chatEnabled = res.chatEnabled !== false
  reminderForm.alertEmails = res.alertEmails || ''
  reminderForm.lastRunAt = res.lastRunAt || null
  reminderSnapshot.value = JSON.stringify({
    minutes: reminderForm.minutes,
    feedbackEnabled: reminderForm.feedbackEnabled,
    chatEnabled: reminderForm.chatEnabled,
    alertEmails: reminderForm.alertEmails.trim()
  })
}

const saveReminders = async () => {
  if (!isSuperAdmin.value || reminderSaving.value) return
  reminderSaving.value = true
  try {
    const res = await saveReminderSettings({
      minutes: reminderForm.minutes,
      feedbackEnabled: reminderForm.feedbackEnabled,
      chatEnabled: reminderForm.chatEnabled,
      alertEmails: reminderForm.alertEmails
    })
    if (res.settings) {
      reminderForm.minutes = res.settings.minutes
      reminderForm.feedbackEnabled = res.settings.feedbackEnabled
      reminderForm.chatEnabled = res.settings.chatEnabled
      reminderForm.alertEmails = res.settings.alertEmails
      reminderForm.lastRunAt = res.settings.lastRunAt
    }
    reminderSnapshot.value = JSON.stringify({
      minutes: reminderForm.minutes,
      feedbackEnabled: reminderForm.feedbackEnabled,
      chatEnabled: reminderForm.chatEnabled,
      alertEmails: reminderForm.alertEmails.trim()
    })
    toast.success(res.message || '提醒设置已保存')
  } catch (error) {
    toast.error(error?.response?.data?.error || '保存提醒设置失败')
  } finally {
    reminderSaving.value = false
  }
}

const runReminders = async () => {
  if (!isSuperAdmin.value || reminderRunning.value) return
  reminderRunning.value = true
  try {
    const res = await runReminderSweep()
    toast.success(res.message || '巡检已完成')
    await loadReminders()
  } catch (error) {
    toast.error(error?.response?.data?.error || '巡检失败')
  } finally {
    reminderRunning.value = false
  }
}

const loadRisk = async () => {
  try {
    const res = await getPhoneRiskSummary()
    Object.assign(risk, res || {})
  } catch (error) {
    console.error('读取手机号巡检统计失败:', error)
  }
}

const runSweep = async () => {
  sweeping.value = true
  try {
    const res = await sweepPhoneCompliance()
    toast.success(res.message || '巡检完成')
    await loadRisk()
  } catch (error) {
    toast.error(error?.response?.data?.error || '巡检失败')
  } finally {
    sweeping.value = false
  }
}

const loadSecurity = async () => {
  const res = await getSecuritySettings()
  Object.assign(securityForm, res || {})
  confirmResetPwd.value = securityForm.defaultResetPassword
}

const saveSecurity = async () => {
  if (!isSuperAdmin.value || savingSecurity.value) return
  if (!securityForm.defaultResetPassword || securityForm.defaultResetPassword.trim().length < 6) {
    toast.warning('默认密码至少 6 位')
    return
  }
  if (confirmResetPwd.value !== securityForm.defaultResetPassword) {
    toast.warning('两次输入的默认密码不一致')
    return
  }
  savingSecurity.value = true
  try {
    const res = await saveSecuritySettings({ ...securityForm })
    if (res.settings) Object.assign(securityForm, res.settings)
    confirmResetPwd.value = securityForm.defaultResetPassword
    toast.success(res.message || '安全策略已保存')
  } catch (error) {
    toast.error(error?.response?.data?.error || '保存安全策略失败')
  } finally {
    savingSecurity.value = false
  }
}

onMounted(() => {
  Promise.allSettled([loadFeatures(), loadReminders(), loadRisk(), loadSecurity()]).then((results) => {
    results.filter((r) => r.status === 'rejected').forEach((r) => console.error('系统设置加载失败:', r.reason))
  })
})
</script>

<style scoped>
.settings-page { display: grid; gap: 18px; }
.page-sub { margin: 6px 0 0; color: var(--ad-ink-3); font-size: 13px; }
.readonly-badge { padding: 5px 11px; border-radius: 999px; background: var(--ad-warn-soft); color: var(--ad-warn); font-size: 12px; font-weight: 600; }
.settings-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; align-items: start; }
.setting-card { padding: 24px; display: grid; gap: 18px; }
.setting-card--wide { grid-column: 1 / -1; }
.card-head { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; }
.card-head h2 { margin: 0; font-family: var(--mg-serif, serif); font-size: 20px; letter-spacing: -.02em; }
.card-sub { margin: 6px 0 0; max-width: 720px; color: var(--ad-ink-3); font-size: 12.5px; line-height: 1.7; }
.save-state { font-family: var(--mg-mono, monospace); font-size: 12px; color: var(--ad-ink-3); white-space: nowrap; }
.save-state.is-dirty { color: var(--ad-warn); font-weight: 600; }
.flag-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; }
.flag-item {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  align-items: center;
  padding: 13px 14px;
  border: 0;
  border-radius: calc(12px * var(--mg-rk, 1));
  corner-shape: squircle;
  background: var(--mg-well, var(--ad-surface-soft));
  box-shadow: var(--mg-ring);
  transition: opacity .16s var(--mg-ease-out), background-color .16s var(--mg-ease-out);
}
.flag-item.is-off { opacity: .66; }
.flag-copy { display: grid; gap: 3px; min-width: 0; }
.flag-copy b { font-size: 13px; color: var(--ad-ink); }
.flag-copy span { color: var(--ad-ink-3); font-size: 11.5px; line-height: 1.55; }
.switch { width: 44px; height: 24px; flex: 0 0 auto; border: 0; border-radius: 999px; background: var(--ad-line-strong); padding: 3px; cursor: pointer; position: relative; transition: background .2s var(--mg-ease-out); }
.switch[aria-checked="true"] { background: var(--ad-accent); }
.switch:disabled { cursor: not-allowed; opacity: .7; }
.switch-knob { display: block; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: var(--mg-sh-xs); transition: transform .26s var(--mg-ease-spring); }
.switch[aria-checked="true"] .switch-knob { transform: translateX(20px); }
.card-foot { font-size: 12px; }
.card-actions { display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
.readonly-note { margin: 0; color: var(--ad-ink-3); font-size: 12px; }
.reminder-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.7fr); gap: 18px; align-items: start; }
.f-label { display: grid; gap: 8px; min-width: 0; align-content: start; }
.f-label > span { font-family: var(--mg-mono, monospace); font-size: 10.5px; font-weight: 500; letter-spacing: .06em; color: var(--ad-ink-3); }
.field-hint { margin: 0; color: var(--ad-ink-3); font-size: 11.5px; line-height: 1.6; }
.ad-input {
  width: 100%;
  min-height: 44px;
  padding: 0 14px;
  border: 0;
  border-radius: calc(11px * var(--mg-rk, 1));
  corner-shape: squircle;
  background: var(--mg-well, var(--ad-surface-soft));
  box-shadow: inset 0 0 0 var(--mg-hair, 1px) var(--ad-line);
  color: var(--ad-ink);
  font-family: var(--mg-sans, sans-serif);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  outline: none;
  transition: background-color .16s var(--mg-ease-out), box-shadow .16s var(--mg-ease-out);
}
.ad-input::placeholder { color: var(--ad-ink-3); }
.ad-input:focus { background: var(--ad-surface); box-shadow: inset 0 0 0 var(--mg-hair, 1px) var(--ad-accent), 0 0 0 4px color-mix(in srgb, var(--ad-accent) 11%, transparent); }
.ad-input:disabled { opacity: .7; cursor: not-allowed; }
.toggle-row { display: flex; gap: 24px; flex-wrap: wrap; }

/* 开关状态用颜色写清楚：开=绿、关=中性，别只靠滑块位置 */
.flag-copy b { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.flag-chip {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 7px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
}
.flag-chip.is-on { background: var(--animal-success-bg, #eef7e3); color: var(--animal-success-ink, #4f7f1f); }
.flag-chip.is-off { background: var(--animal-bg-secondary, #f0e8d8); color: var(--animal-text-secondary, #9f927d); }
.check-line { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; }
.risk-list { display: grid; gap: 8px; margin: 0; }
.risk-list > div { display: flex; justify-content: space-between; align-items: center; padding: 10px 12px; border-radius: calc(10px * var(--mg-rk, 1)); corner-shape: squircle; background: var(--mg-well, var(--ad-surface-soft)); }
.risk-list dt { color: var(--ad-ink-3); font-size: 13px; }
.risk-list dd { margin: 0; font-family: var(--mg-mono, monospace); font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--ad-ink); }
.risk-list .is-warn dd { color: var(--ad-warn); }
.risk-list .is-danger dd { color: var(--ad-danger); }
.security-form { display: grid; gap: 16px; }
.field-block { display: grid; gap: 10px; }
.field-title { font-size: 13px; font-weight: 600; color: var(--ad-ink); }
.pwd-row { display: flex; gap: 8px; }
.pwd-row .ad-input { flex: 1; }
.pwd-action { flex: 0 0 auto; border: 0; background: var(--ad-surface-soft); box-shadow: var(--mg-ring); color: var(--ad-ink-2); border-radius: 999px; padding: 0 14px; font-size: 12px; cursor: pointer; transition: background-color .16s var(--mg-ease-out), color .16s var(--mg-ease-out); }
.pwd-action:hover { background: var(--ad-hover); color: var(--ad-ink); }
.pwd-hint { margin: 0; color: var(--ad-ink-3); font-size: 12px; }
.pwd-hint.is-bad { color: var(--ad-danger); }
.policy-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
@media (max-width: 900px) {
  .settings-grid { grid-template-columns: 1fr; }
  .reminder-grid { grid-template-columns: 1fr; }
}
</style>
