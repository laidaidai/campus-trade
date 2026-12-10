<template>
  <section class="page-enter ai-page">
    <header class="page-head">
      <div class="head-title-row">
        <h1>AI 引擎</h1>
        <span class="engine-badge" :class="`engine-badge--${statusTone}`" :title="statusHint">
          <i class="pulse-dot" :class="`pulse-dot--${statusTone}`" aria-hidden="true" />
          <span class="engine-badge-text">{{ statusText }}</span>
          <span v-if="statusTone === 'online'" class="engine-badge-model mono">{{ form.model }}</span>
        </span>
      </div>

      <div class="head-tools">
        <AdminButton
          type="button"
          class="btn-ghost btn-test"
          :class="{ 'is-shimmer': testing }"
          :disabled="loading || testing || saving"
          @click="runTest"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
          </svg>
          <span>{{ testing ? '测活中…' : '测试连接' }}</span>
        </AdminButton>

        <AdminButton
          type="button"
          class="btn-primary btn-save"
          :disabled="loading || saving"
          @click="handleSave"
        >
          <i v-if="isDirty && !saving" class="dirty-dot" aria-hidden="true" />
          <span>{{ saving ? '保存中…' : '保存生效' }}</span>
        </AdminButton>
      </div>
    </header>

    <!-- 即时操作反馈条（成功 / 错误） -->
    <transition name="bar-slide">
      <div v-if="banner" class="status-banner" :class="`status-banner--${banner.type}`" role="status">
        <i class="dot" :class="banner.type === 'ok' ? 'dot--green' : 'dot--red'" aria-hidden="true" />
        <span class="banner-text">{{ banner.text }}</span>
        <AdminButton type="button" class="banner-close" aria-label="关闭提示" @click="banner = null">×</AdminButton>
      </div>
    </transition>

    <!-- 高频核心 1：三大能力物理弹簧开关 -->
    <div class="switch-strip">
      <div class="switch-card ad-spot" :class="{ 'is-on': form.enabled }">
        <div class="switch-info">
          <span class="switch-title">总开关</span>
          <span class="switch-state" :class="{ 'is-warn': form.enabled && !effectiveHasKey }">
            {{ !form.enabled ? '已关闭' : effectiveHasKey ? '运行中' : '缺密钥' }}
          </span>
        </div>
        <AdminButton
          type="button"
          role="switch"
          class="spring-switch"
          :class="{ checked: form.enabled }"
          :aria-checked="form.enabled"
          aria-label="全局 AI 总开关"
          @click="form.enabled = !form.enabled"
        >
          <span class="spring-thumb" />
        </AdminButton>
      </div>

      <div class="switch-card ad-spot" :class="{ 'is-on': form.enabled && form.chatEnabled, 'is-dim': !form.enabled }">
        <div class="switch-info">
          <span class="switch-title">小易对话</span>
          <span class="switch-state">{{ form.enabled && form.chatEnabled ? '前台可见' : '已隐藏' }}</span>
        </div>
        <AdminButton
          type="button"
          role="switch"
          class="spring-switch"
          :class="{ checked: form.chatEnabled }"
          :aria-checked="form.chatEnabled"
          :disabled="!form.enabled"
          aria-label="小易悬浮对话开关"
          @click="form.chatEnabled = !form.chatEnabled"
        >
          <span class="spring-thumb" />
        </AdminButton>
      </div>

      <div class="switch-card ad-spot" :class="{ 'is-on': form.enabled && form.describeEnabled, 'is-dim': !form.enabled }">
        <div class="switch-info">
          <span class="switch-title">AI 写文案</span>
          <span class="switch-state">{{ form.enabled && form.describeEnabled ? '发布页可用' : '已隐藏' }}</span>
        </div>
        <AdminButton
          type="button"
          role="switch"
          class="spring-switch"
          :class="{ checked: form.describeEnabled }"
          :aria-checked="form.describeEnabled"
          :disabled="!form.enabled"
          aria-label="发布页 AI 写文案开关"
          @click="form.describeEnabled = !form.describeEnabled"
        >
          <span class="spring-thumb" />
        </AdminButton>
      </div>
    </div>

    <!-- 高频核心 2：模型接入工作板 -->
    <section class="ai-board ad-spot" aria-label="模型接入配置">
      <div class="board-head">
        <h2>模型接入</h2>
        <div class="preset-group" role="radiogroup" aria-label="服务商预设">
          <AdminButton
            v-for="p in presets"
            :key="p.id"
            type="button"
            role="radio"
            class="preset-pill"
            :class="{ active: form.provider === p.id }"
            :aria-checked="form.provider === p.id"
            @click="selectPreset(p)"
          >
            {{ p.label }}
          </AdminButton>
          <span
            v-if="isCustomProvider"
            class="preset-pill active preset-pill--static"
            :title="`当前服务商：${form.provider}`"
          >
            自定义
          </span>
        </div>
      </div>

      <div class="field-grid">
        <div class="field">
          <label for="ai-base-url">接口地址 (Base URL)</label>
          <AdminInput
            id="ai-base-url"
            v-model.trim="form.baseUrl"
            type="url"
            class="ai-input mono"
            placeholder="https://api.deepseek.com/v1"
            autocomplete="off"
          />
        </div>

        <div class="field">
          <label for="ai-model">模型名称 (Model)</label>
          <AdminInput
            id="ai-model"
            v-model.trim="form.model"
            type="text"
            class="ai-input mono"
            placeholder="deepseek-chat"
            autocomplete="off"
          />
          <div v-if="presetModels.length" class="model-chips" role="group" aria-label="推荐模型">
            <AdminButton
              v-for="m in presetModels"
              :key="m"
              type="button"
              class="model-chip"
              :class="{ active: form.model === m }"
              :aria-pressed="form.model === m"
              @click="form.model = m"
            >{{ m }}</AdminButton>
          </div>
        </div>
      </div>

      <div class="field field-key">
        <div class="field-label-row">
          <label for="ai-api-key">API Key</label>
          <div class="key-meta">
            <span class="key-source" :class="{ 'is-ok': effectiveHasKey && !form.clearApiKey }">
              {{ keySourceText }}
            </span>
            <AdminButton
              v-if="meta.apiKeySource === 'db' && !form.clearApiKey"
              type="button"
              class="text-action"
              @click="markClearKey"
            >
              清空覆写
            </AdminButton>
            <AdminButton
              v-else-if="form.clearApiKey"
              type="button"
              class="text-action"
              @click="form.clearApiKey = false"
            >
              取消清空
            </AdminButton>
          </div>
        </div>

        <div class="key-input-wrap">
          <AdminInput
            id="ai-api-key"
            v-model.trim="form.apiKeyInput"
            :type="showKey ? 'text' : 'password'"
            class="ai-input mono"
            :placeholder="keyPlaceholder"
            autocomplete="new-password"
            @input="form.clearApiKey = false"
          />
          <AdminButton
            type="button"
            class="key-eye"
            :aria-label="showKey ? '隐藏密钥' : '显示密钥'"
            :title="showKey ? '隐藏密钥' : '显示密钥'"
            @click="showKey = !showKey"
          >
            <svg v-if="showKey" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22" />
            </svg>
            <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </AdminButton>
        </div>
      </div>

      <!-- 测试连接回执（仅测活后显示） -->
      <transition name="bar-slide">
        <div v-if="testResult" class="probe-result" :class="testResult.ok ? 'probe-result--ok' : 'probe-result--err'">
          <i class="dot" :class="testResult.ok ? 'dot--green' : 'dot--red'" aria-hidden="true" />
          <span class="probe-status">{{ testResult.ok ? '连接正常' : '连接失败' }}</span>
          <span v-if="testResult.latencyMs != null" class="probe-latency mono">{{ testResult.latencyMs }} ms</span>
          <span class="probe-detail">{{ testResult.ok ? ((testResult.reply || 'OK') + (testResult.model && testResult.model !== form.model ? `（上游返回 ${testResult.model}，配置仍为 ${form.model}）` : '')) : testResult.error }}</span>
          <AdminButton type="button" class="banner-close" aria-label="关闭测活结果" @click="testResult = null">×</AdminButton>
        </div>
      </transition>
    </section>

    <!-- 渐进式披露 1：生成参数与工具权限（默认折叠） -->
    <section class="disclosure ad-spot" :class="{ open: openParams }">
      <AdminButton
        type="button"
        class="disclosure-trigger"
        :aria-expanded="openParams"
        @click="openParams = !openParams"
      >
        <div class="disclosure-left">
          <span class="disclosure-title">生成参数与工具权限</span>
          <span class="disclosure-summary mono">
            T {{ Number(form.temperature).toFixed(2) }} · {{ form.maxTokens }} tok · {{ form.enabledTools.length }}/{{ toolsList.length || 4 }} 工具
          </span>
        </div>
        <svg class="disclosure-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </AdminButton>

      <div class="disclosure-panel">
        <div class="disclosure-inner">
          <div class="param-temp">
            <div class="field-label-row">
              <label for="ai-temp">采样温度 (Temperature)</label>
              <span class="mono temp-readout">{{ Number(form.temperature).toFixed(2) }}</span>
            </div>
            <AdminInput
              id="ai-temp"
              v-model.number="form.temperature"
              type="range"
              min="0"
              max="2"
              step="0.05"
              class="temp-slider"
            />
          </div>

          <div class="param-grid">
            <div class="field">
              <label for="ai-max-tokens">最大输出 Token</label>
              <AdminInput id="ai-max-tokens" v-model.number="form.maxTokens" type="number" min="128" max="8192" step="64" class="ai-input mono" />
            </div>
            <div class="field">
              <label for="ai-tool-rounds">工具轮数上限</label>
              <AdminInput id="ai-tool-rounds" v-model.number="form.maxToolRounds" type="number" min="1" max="8" class="ai-input mono" />
            </div>
            <div class="field">
              <label for="ai-timeout">请求超时 (ms)</label>
              <AdminInput id="ai-timeout" v-model.number="form.timeoutMs" type="number" min="5000" max="120000" step="1000" class="ai-input mono" />
            </div>
            <div class="field">
              <label for="ai-history">上下文条数</label>
              <AdminInput id="ai-history" v-model.number="form.maxHistoryMessages" type="number" min="2" max="40" class="ai-input mono" />
            </div>
          </div>

          <div class="tools-row">
            <span class="tools-label">小易可调用工具</span>
            <div class="tool-chips">
              <AdminButton
                v-for="t in toolsList"
                :key="t.name"
                type="button"
                class="tool-chip"
                :class="{ active: form.enabledTools.includes(t.name) }"
                :aria-pressed="form.enabledTools.includes(t.name)"
                :title="t.desc"
                @click="toggleTool(t.name)"
              >
                <i class="tool-check" aria-hidden="true" />
                <span>{{ t.label }}</span>
              </AdminButton>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 渐进式披露 2：提示词模板（默认折叠） -->
    <section class="disclosure ad-spot" :class="{ open: openPrompts }">
      <AdminButton
        type="button"
        class="disclosure-trigger"
        :aria-expanded="openPrompts"
        @click="openPrompts = !openPrompts"
      >
        <div class="disclosure-left">
          <span class="disclosure-title">提示词模板</span>
          <span class="disclosure-summary">{{ promptSummary }}</span>
        </div>
        <svg class="disclosure-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </AdminButton>

      <div class="disclosure-panel">
        <div class="disclosure-inner prompt-stack">
          <div class="field">
            <div class="field-label-row">
              <label for="ai-sys-prompt">小易系统提示词</label>
              <div class="prompt-actions">
                <AdminButton
                  v-if="!form.systemPrompt"
                  type="button"
                  class="text-action"
                  @click="form.systemPrompt = defaults.systemPrompt"
                >
                  载入默认模板
                </AdminButton>
                <AdminButton
                  v-else
                  type="button"
                  class="text-action"
                  @click="form.systemPrompt = ''"
                >
                  恢复内置默认
                </AdminButton>
              </div>
            </div>
            <textarea
              id="ai-sys-prompt"
              v-model="form.systemPrompt"
              rows="6"
              class="ai-textarea"
              placeholder="留空即使用系统内置提示词"
            />
          </div>

          <div class="field">
            <div class="field-label-row">
              <label for="ai-desc-prompt">商品文案提示词</label>
              <div class="prompt-actions">
                <AdminButton
                  v-if="!form.describePrompt"
                  type="button"
                  class="text-action"
                  @click="form.describePrompt = defaults.describePrompt"
                >
                  载入默认模板
                </AdminButton>
                <AdminButton
                  v-else
                  type="button"
                  class="text-action"
                  @click="form.describePrompt = ''"
                >
                  恢复内置默认
                </AdminButton>
              </div>
            </div>
            <textarea
              id="ai-desc-prompt"
              v-model="form.describePrompt"
              rows="4"
              class="ai-textarea"
              placeholder="留空即使用系统内置文案提示词"
            />
          </div>
        </div>
      </div>
    </section>

    <footer v-if="meta.updatedAt" class="ai-foot">
      <span class="muted">上次更新 · {{ meta.updatedByName || '管理员' }} · <span class="mono">{{ formatTime(meta.updatedAt) }}</span></span>
    </footer>
  </section>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue'
import { getAiSettings, saveAiSettings, testAiConnection } from '@/api/admin'
import AdminButton from '@/components/admin/AdminButton.vue'
import AdminInput from '@/components/admin/AdminInput.vue'

const loading = ref(true)
const saving = ref(false)
const testing = ref(false)
const showKey = ref(false)
const openParams = ref(false)
const openPrompts = ref(false)
const banner = ref(null)
const testResult = ref(null)

const presets = ref([])
const toolsList = ref([])
const defaults = reactive({
  systemPrompt: '',
  describePrompt: ''
})

const meta = reactive({
  hasApiKey: false,
  apiKeyMasked: '',
  apiKeySource: 'none',
  updatedByName: '',
  updatedAt: ''
})

const form = reactive({
  enabled: true,
  chatEnabled: true,
  describeEnabled: true,
  provider: 'deepseek',
  baseUrl: '',
  model: '',
  apiKeyInput: '',
  clearApiKey: false,
  temperature: 0.4,
  maxTokens: 1024,
  maxToolRounds: 4,
  timeoutMs: 30000,
  maxHistoryMessages: 12,
  enabledTools: [],
  systemPrompt: '',
  describePrompt: ''
})

const snapshot = ref('')
const isCustomProvider = computed(
  () => presets.value.length > 0 && !!form.provider && !presets.value.some((p) => p.id === form.provider)
)

// 当前服务商推荐的模型 ID（后端 presets 下发 models，避免靠记忆手填）
const presetModels = computed(() => {
  const preset = presets.value.find((p) => p.id === form.provider)
  return Array.isArray(preset?.models) ? preset.models : []
})

const serializeForm = () => JSON.stringify({
  enabled: form.enabled,
  chatEnabled: form.chatEnabled,
  describeEnabled: form.describeEnabled,
  provider: form.provider,
  baseUrl: form.baseUrl,
  model: form.model,
  apiKeyInput: form.apiKeyInput,
  clearApiKey: form.clearApiKey,
  temperature: Number(form.temperature),
  maxTokens: Number(form.maxTokens),
  maxToolRounds: Number(form.maxToolRounds),
  timeoutMs: Number(form.timeoutMs),
  maxHistoryMessages: Number(form.maxHistoryMessages),
  enabledTools: [...form.enabledTools].sort(),
  systemPrompt: form.systemPrompt.trim(),
  describePrompt: form.describePrompt.trim()
})

const isDirty = computed(() => snapshot.value !== '' && serializeForm() !== snapshot.value)

const effectiveHasKey = computed(() => {
  if (form.apiKeyInput.length > 0) return true
  if (form.clearApiKey) return false
  return meta.hasApiKey
})

const statusTone = computed(() => {
  if (!form.enabled) return 'off'
  return effectiveHasKey.value ? 'online' : 'warn'
})

const statusText = computed(() => {
  if (!form.enabled) return '已停用'
  return effectiveHasKey.value ? '在线' : '未配密钥'
})

const statusHint = computed(() => {
  if (!form.enabled) return '总开关已关闭，前台不展示 AI 入口'
  return effectiveHasKey.value ? '服务已就绪，修改保存后立即热生效' : '请配置 API Key 后启用'
})

const keySourceText = computed(() => {
  if (form.apiKeyInput) return '待保存新密钥'
  if (form.clearApiKey) return '保存后将清空覆写'
  if (meta.apiKeySource === 'db') return '来源：后台配置'
  if (meta.apiKeySource === 'env') return '来源：环境变量'
  return '未配置'
})

const keyPlaceholder = computed(() => {
  if (form.clearApiKey) return '已标记清空，保存后将回退到环境变量'
  if (meta.apiKeyMasked) return `${meta.apiKeyMasked}（留空沿用当前密钥）`
  return 'sk-...'
})

const promptSummary = computed(() => {
  const count = (form.systemPrompt.trim() ? 1 : 0) + (form.describePrompt.trim() ? 1 : 0)
  return count ? `已自定义 ${count} 项` : '内置默认'
})

const applyPayload = (data) => {
  form.enabled = Boolean(data.enabled)
  form.chatEnabled = data.chatEnabled !== false
  form.describeEnabled = data.describeEnabled !== false
  form.provider = data.provider || 'deepseek'
  form.baseUrl = data.baseUrl || ''
  form.model = data.model || ''
  form.apiKeyInput = ''
  form.clearApiKey = false
  form.temperature = Number(data.temperature ?? 0.4)
  form.maxTokens = Number(data.maxTokens ?? 1024)
  form.maxToolRounds = Number(data.maxToolRounds ?? 4)
  form.timeoutMs = Number(data.timeoutMs ?? 30000)
  form.maxHistoryMessages = Number(data.maxHistoryMessages ?? 12)
  form.enabledTools = Array.isArray(data.enabledTools) ? [...data.enabledTools] : []
  form.systemPrompt = data.systemPrompt || ''
  form.describePrompt = data.describePrompt || ''

  meta.hasApiKey = Boolean(data.hasApiKey)
  meta.apiKeyMasked = data.apiKeyMasked || ''
  meta.apiKeySource = data.apiKeySource || 'none'
  meta.updatedByName = data.updatedByName || ''
  meta.updatedAt = data.updatedAt || ''

  if (Array.isArray(data.presets)) presets.value = data.presets
  if (Array.isArray(data.tools)) toolsList.value = data.tools
  if (data.defaults) {
    defaults.systemPrompt = data.defaults.systemPrompt || ''
    defaults.describePrompt = data.defaults.describePrompt || ''
  }
  snapshot.value = serializeForm()
}

const load = async () => {
  loading.value = true
  try {
    const data = await getAiSettings()
    applyPayload(data)
  } catch (err) {
    banner.value = { type: 'err', text: err?.response?.data?.error || '加载 AI 配置失败' }
  } finally {
    loading.value = false
  }
}

const selectPreset = (preset) => {
  form.provider = preset.id
  if (preset.baseUrl) form.baseUrl = preset.baseUrl
  if (preset.model) form.model = preset.model
}

const markClearKey = () => {
  form.apiKeyInput = ''
  form.clearApiKey = true
}

const toggleTool = (name) => {
  const idx = form.enabledTools.indexOf(name)
  if (idx >= 0) form.enabledTools.splice(idx, 1)
  else form.enabledTools.push(name)
}

const handleSave = async () => {
  if (saving.value) return
  saving.value = true
  banner.value = null
  try {
    const payload = {
      enabled: form.enabled,
      chatEnabled: form.chatEnabled,
      describeEnabled: form.describeEnabled,
      provider: form.provider,
      baseUrl: form.baseUrl,
      model: form.model,
      apiKey: form.apiKeyInput || undefined,
      clearApiKey: form.clearApiKey,
      temperature: Number(form.temperature),
      maxTokens: Number(form.maxTokens),
      maxToolRounds: Number(form.maxToolRounds),
      timeoutMs: Number(form.timeoutMs),
      maxHistoryMessages: Number(form.maxHistoryMessages),
      enabledTools: form.enabledTools,
      systemPrompt: form.systemPrompt,
      describePrompt: form.describePrompt
    }
    const data = await saveAiSettings(payload)
    applyPayload(data)
    showKey.value = false
    banner.value = { type: 'ok', text: data.message || 'AI 设置已保存并即时生效' }
  } catch (err) {
    banner.value = { type: 'err', text: err?.response?.data?.error || '保存失败，请检查输入项' }
  } finally {
    saving.value = false
  }
}

const runTest = async () => {
  if (testing.value) return
  testing.value = true
  testResult.value = null
  try {
    const data = await testAiConnection({
      baseUrl: form.baseUrl,
      model: form.model,
      apiKey: form.apiKeyInput || undefined
    })
    testResult.value = data
  } catch (err) {
    testResult.value = err?.response?.data || {
      ok: false,
      error: err?.message || '连通性测试失败'
    }
  } finally {
    testing.value = false
  }
}

const formatTime = (d) => (d ? new Date(d).toLocaleString('zh-CN', { hour12: false }) : '')

const onKeydown = (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    handleSave()
  }
}

const onRefresh = () => load()

onMounted(() => {
  window.addEventListener('admin:refresh', onRefresh)
  window.addEventListener('keydown', onKeydown)
  load()
})

onBeforeUnmount(() => {
  window.removeEventListener('admin:refresh', onRefresh)
  window.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped>
.ai-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.head-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

/* 引擎在线状态胶囊 */
.engine-badge {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 28px;
  padding: 0 11px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  border: 1px solid var(--ad-line);
  background: var(--ad-surface);
  color: var(--ad-ink-2);
}

.engine-badge--online {
  border-color: color-mix(in srgb, var(--ad-ok) 30%, var(--ad-line));
  background: var(--ad-ok-soft);
  color: var(--ad-ok);
}

.engine-badge--warn {
  border-color: color-mix(in srgb, var(--ad-amber) 35%, var(--ad-line));
  color: var(--ad-amber);
}

.engine-badge-model {
  padding-left: 7px;
  border-left: 1px solid color-mix(in srgb, currentColor 25%, transparent);
  font-size: 11.5px;
  opacity: 0.9;
}

/* 呼吸状态灯 */
.pulse-dot {
  position: relative;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: none;
  background: var(--ad-ink-3);
}

.pulse-dot--online {
  background: var(--ad-ok);
}

.pulse-dot--online::after {
  content: '';
  position: absolute;
  inset: -3px;
  border-radius: 50%;
  border: 1.5px solid var(--ad-ok);
  animation: enginePulse 2.4s ease-out infinite;
}

.pulse-dot--warn {
  background: var(--ad-amber);
}

@keyframes enginePulse {
  0% { transform: scale(0.7); opacity: 0.85; }
  70% { transform: scale(1.9); opacity: 0; }
  100% { transform: scale(1.9); opacity: 0; }
}

.btn-test {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  position: relative;
  overflow: hidden;
}

.btn-test svg {
  width: 14px;
  height: 14px;
  flex: none;
}

.btn-test.is-shimmer::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, transparent 25%, color-mix(in srgb, var(--ad-accent) 18%, transparent) 50%, transparent 75%);
  animation: shimmerSweep 1.1s linear infinite;
}

@keyframes shimmerSweep {
  from { transform: translateX(-100%); }
  to { transform: translateX(100%); }
}

.btn-save {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.dirty-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ad-on-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ad-on-accent) 28%, transparent);
}

/* 操作提示横幅 */
.status-banner {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 13px;
  font-weight: 600;
  border: 1px solid var(--ad-line);
  background: var(--ad-surface);
}

.status-banner--ok {
  background: var(--ad-ok-soft);
  border-color: color-mix(in srgb, var(--ad-ok) 28%, transparent);
  color: var(--ad-ok);
}

.status-banner--err {
  background: var(--ad-danger-soft);
  border-color: color-mix(in srgb, var(--ad-danger) 28%, transparent);
  color: var(--ad-danger);
}

.banner-text {
  flex: 1;
}

.banner-close {
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: currentColor;
  opacity: 0.7;
  cursor: pointer;
  font-size: 16px;
  line-height: 1;
}

.banner-close:hover {
  opacity: 1;
  background: color-mix(in srgb, currentColor 12%, transparent);
}

/* ---------- 1. 三格高频物理开关条 ---------- */
.switch-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.switch-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 16px 18px;
  background: var(--ad-surface);
  border: 1px solid var(--ad-line);
  border-radius: 16px;
  box-shadow: var(--ad-shadow-card);
  transition: border-color 0.22s var(--ad-ease-soft), opacity 0.22s var(--ad-ease-soft);
}

.switch-card.is-on {
  border-color: color-mix(in srgb, var(--ad-accent) 24%, var(--ad-line));
}

.switch-card.is-dim {
  opacity: 0.56;
}

.switch-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.switch-title {
  font-size: 14.5px;
  font-weight: 700;
  color: var(--ad-ink);
}

.switch-state {
  font-size: 12px;
  font-weight: 600;
  color: var(--ad-ink-3);
}

.switch-state.is-warn {
  color: var(--ad-amber);
}

/* CSS linear() 弹簧物理拨动开关 */
.spring-switch {
  position: relative;
  width: 46px;
  height: 26px;
  padding: 3px;
  border: 1px solid var(--ad-line-strong);
  border-radius: 999px;
  background: var(--ad-hover);
  cursor: pointer;
  flex: none;
  transition: background-color 0.24s var(--ad-ease-soft), border-color 0.24s var(--ad-ease-soft);
}

.spring-switch.checked {
  background: var(--ad-accent);
  border-color: var(--ad-accent);
}

.spring-switch:disabled {
  cursor: not-allowed;
}

.spring-thumb {
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--ad-on-accent);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
  transform: translateX(0);
  transition: transform 0.42s var(--ad-ease-settle);
}

.spring-switch.checked .spring-thumb {
  transform: translateX(20px);
}

.spring-switch:active:not(:disabled) .spring-thumb {
  transform: translateX(0) scale(0.92);
}

.spring-switch.checked:active:not(:disabled) .spring-thumb {
  transform: translateX(20px) scale(0.92);
}

/* ---------- 2. 模型接入工作板 ---------- */
.ai-board {
  background: var(--ad-surface);
  border: 1px solid var(--ad-line);
  border-radius: 16px;
  padding: 20px 22px;
  box-shadow: var(--ad-shadow-card);
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.board-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.board-head h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: var(--ad-ink);
}

.preset-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

/* 服务商推荐模型：点选即回填，避免靠记忆手填模型 ID */
.model-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.model-chip {
  height: 26px;
  padding: 0 10px;
  border: 1px solid var(--ad-line);
  border-radius: 999px;
  background: transparent;
  color: var(--ad-ink-3);
  font-family: var(--font-mono, monospace);
  font-size: 11.5px;
  cursor: pointer;
  transition: border-color 0.18s var(--ad-ease-soft), color 0.18s var(--ad-ease-soft), background-color 0.18s var(--ad-ease-soft);
}

.model-chip:hover {
  border-color: var(--ad-line-strong);
  color: var(--ad-ink);
}

.model-chip.active {
  background: var(--ad-accent-soft);
  border-color: var(--ad-accent);
  color: var(--ad-accent-ink);
  font-weight: 650;
}

.preset-pill {
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--ad-line);
  background: var(--ad-surface-soft);
  color: var(--ad-ink-2);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background-color 0.2s var(--ad-ease-soft),
    border-color 0.2s var(--ad-ease-soft),
    color 0.2s var(--ad-ease-soft),
    transform 0.32s var(--ad-ease-settle);
}

.preset-pill:hover {
  color: var(--ad-ink);
  border-color: var(--ad-line-strong);
  background: var(--ad-hover);
}

.preset-pill.active {
  background: var(--ad-accent-soft);
  border-color: color-mix(in srgb, var(--ad-accent) 42%, transparent);
  color: var(--ad-accent-ink);
  font-weight: 700;
}

/* 当前服务商不在预设列表时，用一枚静态胶囊回显自定义态，避免「一个都没选中」的空态 */
.preset-pill--static {
  cursor: default;
  display: inline-flex;
  align-items: center;
}

.preset-pill:active {
  transform: scale(0.95);
}

.field-grid {
  display: grid;
  grid-template-columns: 1.35fr 1fr;
  gap: 14px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.field label {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ad-ink-2);
}

.field-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.key-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
}

.key-source {
  color: var(--ad-ink-3);
  font-weight: 600;
}

.key-source.is-ok {
  color: var(--ad-ok);
}

.text-action {
  border: none;
  background: transparent;
  padding: 0;
  color: var(--ad-accent-ink);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.text-action:hover {
  text-decoration: underline;
}

.ai-input {
  width: 100%;
  height: 40px;
  padding: 0 13px;
  background: var(--ad-surface-soft);
  border: 1px solid var(--ad-line);
  border-radius: 10px;
  color: var(--ad-ink);
  font-size: 13.5px;
  transition: border-color 0.18s var(--ad-ease-soft), background-color 0.18s var(--ad-ease-soft), box-shadow 0.18s var(--ad-ease-soft);
}

.ai-input:focus {
  outline: none;
  border-color: var(--ad-ink);
  background: var(--ad-surface);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ad-ink) 8%, transparent);
}

.key-input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.key-input-wrap .ai-input {
  padding-right: 42px;
}

.key-eye {
  position: absolute;
  right: 6px;
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--ad-ink-3);
  cursor: pointer;
  transition: color 0.15s, background-color 0.15s;
}

.key-eye:hover {
  color: var(--ad-ink);
  background: var(--ad-hover);
}

.key-eye svg {
  width: 16px;
  height: 16px;
}

/* 测活结果条 */
.probe-result {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 13px;
  border-radius: 10px;
  font-size: 12.5px;
  border: 1px solid var(--ad-line);
}

.probe-result--ok {
  background: var(--ad-ok-soft);
  border-color: color-mix(in srgb, var(--ad-ok) 26%, transparent);
  color: var(--ad-ok);
}

.probe-result--err {
  background: var(--ad-danger-soft);
  border-color: color-mix(in srgb, var(--ad-danger) 26%, transparent);
  color: var(--ad-danger);
}

.probe-status {
  font-weight: 700;
  white-space: nowrap;
}

.probe-latency {
  padding: 2px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, currentColor 12%, transparent);
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
}

.probe-detail {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ad-ink-2);
}

/* ---------- 3. 渐进式披露折叠面板（CSS Grid 0fr -> 1fr） ---------- */
.disclosure {
  background: var(--ad-surface);
  border: 1px solid var(--ad-line);
  border-radius: 16px;
  box-shadow: var(--ad-shadow-card);
  overflow: hidden;
}

.disclosure-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 15px 20px;
  background: transparent;
  border: none;
  color: var(--ad-ink);
  cursor: pointer;
  text-align: left;
  transition: background-color 0.16s var(--ad-ease-soft);
}

.disclosure-trigger:hover {
  background: var(--ad-surface-soft);
}

.disclosure-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex-wrap: wrap;
}

.disclosure-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ad-ink);
}

.disclosure-summary {
  font-size: 12px;
  font-weight: 600;
  color: var(--ad-ink-3);
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--ad-surface-soft);
  border: 1px solid var(--ad-line-soft);
}

.disclosure-chevron {
  width: 17px;
  height: 17px;
  color: var(--ad-ink-3);
  flex: none;
  transition: transform 0.36s var(--ad-ease-settle);
}

.disclosure.open .disclosure-chevron {
  transform: rotate(180deg);
  color: var(--ad-ink);
}

.disclosure-panel {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.32s var(--ad-ease-soft);
}

.disclosure.open .disclosure-panel {
  grid-template-rows: 1fr;
}

.disclosure-inner {
  /* 0fr → 1fr 折叠需要网格子项显式 min-height:0，否则按内容撑开导致面板塌陷 */
  min-height: 0;
  overflow: hidden;
  padding: 0 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  opacity: 0;
  transition: opacity 0.24s var(--ad-ease-soft), padding 0.32s var(--ad-ease-soft);
}

.disclosure.open .disclosure-inner {
  opacity: 1;
  padding: 12px 20px 20px;
}

.param-temp {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 10px;
}

.temp-readout {
  font-weight: 700;
  color: var(--ad-ink);
}

.temp-slider {
  width: 100%;
  accent-color: var(--ad-accent);
  cursor: pointer;
}

.param-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.tools-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding-top: 4px;
}

.tools-label {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ad-ink-2);
}

.tool-chips {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.tool-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--ad-line);
  background: var(--ad-surface-soft);
  color: var(--ad-ink-2);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.18s, border-color 0.18s, color 0.18s, transform 0.3s var(--ad-ease-settle);
}

.tool-chip:hover {
  border-color: var(--ad-line-strong);
  color: var(--ad-ink);
}

.tool-chip.active {
  background: var(--ad-accent-soft);
  border-color: color-mix(in srgb, var(--ad-accent) 42%, transparent);
  color: var(--ad-accent-ink);
}

.tool-chip:active {
  transform: scale(0.95);
}

.tool-check {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ad-line-strong);
  transition: background-color 0.18s;
}

.tool-chip.active .tool-check {
  background: var(--ad-accent);
}

.prompt-stack {
  gap: 14px;
}

.disclosure.open .prompt-stack {
  padding-top: 14px;
}

.prompt-actions {
  display: flex;
  gap: 10px;
}

.ai-textarea {
  width: 100%;
  padding: 11px 13px;
  background: var(--ad-surface-soft);
  border: 1px solid var(--ad-line);
  border-radius: 10px;
  color: var(--ad-ink);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.65;
  resize: vertical;
  transition: border-color 0.18s var(--ad-ease-soft), background-color 0.18s var(--ad-ease-soft);
}

.ai-textarea:focus {
  outline: none;
  border-color: var(--ad-ink);
  background: var(--ad-surface);
}

.ai-foot {
  padding: 0 4px;
  font-size: 12.5px;
}

/* 展开滑入过渡 */
.bar-slide-enter-active,
.bar-slide-leave-active {
  transition: opacity 0.22s var(--ad-ease-soft), transform 0.22s var(--ad-ease-soft);
}

.bar-slide-enter-from,
.bar-slide-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (max-width: 900px) {
  .switch-strip {
    grid-template-columns: 1fr;
  }

  .field-grid {
    grid-template-columns: 1fr;
  }

  .param-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .ai-input,
  .ai-textarea {
    font-size: 16px;
  }

  .ai-board {
    padding: 16px;
  }

  .disclosure-trigger {
    padding: 14px 16px;
  }

  .disclosure.open .disclosure-inner {
    padding: 6px 16px 16px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pulse-dot--online::after,
  .btn-test.is-shimmer::after {
    animation: none !important;
  }

  .spring-thumb,
  .disclosure-panel,
  .disclosure-chevron,
  .preset-pill,
  .tool-chip {
    transition: none !important;
  }
}
</style>
