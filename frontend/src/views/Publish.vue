<template>
  <div class="page">
    <main class="publish-shell">
      <header class="publish-head">
        <div class="head-copy">
          <p class="head-kicker">{{ isEdit ? 'EDIT LISTING' : 'NEW LISTING' }}</p>
          <h1 class="head-title">{{ isEdit ? '编辑这件好物' : '发布一件好物' }}</h1>
        </div>
        <div class="head-actions">
          <button type="button" class="ghost-btn" @click="handleCancel">取消</button>
          <button type="submit" form="publish-form" class="solid-btn" :disabled="submitting">
            {{ submitting ? (isEdit ? '保存中…' : '发布中…') : (isEdit ? '保存修改' : '立即发布') }}
          </button>
        </div>
      </header>

      <div v-if="!publishEnabled" class="feature-off-banner" role="alert">
        平台暂时关闭了商品发布，已上架商品仍可正常浏览和交易。如需恢复请联系管理员。
      </div>

      <form id="publish-form" class="publish-workspace" novalidate @submit.prevent="handleSubmit">
        <div v-if="errorList.length" class="form-error-summary" role="alert">
          <strong>还有 {{ errorList.length }} 项需要完善</strong>
          <ul>
            <li v-for="(msg, i) in errorList" :key="i">{{ msg }}</li>
          </ul>
        </div>

        <!-- 01 照片工作台 -->
        <section class="photo-stage">
          <div class="stage-cover" :class="{ empty: !coverImage }">
            <img v-if="coverImage" :src="coverImage" alt="封面预览" />
            <div v-else class="cover-empty">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2.5"></rect>
                <circle cx="8.5" cy="9.5" r="1.6"></circle>
                <path d="M21 15.5 16 11 5.5 20"></path>
              </svg>
              <span>第一张照片会成为封面</span>
            </div>
            <span v-if="coverImage" class="cover-tag">封面</span>
          </div>

          <div class="stage-upload">
            <header class="stage-head">
              <span class="stage-no" aria-hidden="true">01</span>
              <h2>照片<span class="req" aria-hidden="true">*</span></h2>
              <span class="stage-meta">{{ form.images.length }}/9</span>
            </header>
            <ImageUploader
              v-model="form.images"
              :max-count="9"
              :multiple="true"
              @change="handleImagesChange"
            />
            <p v-if="errors.images" class="field-error">{{ errors.images }}</p>
          </div>
        </section>

        <div class="workspace-body">
          <div class="editor-col">
            <!-- 02 标题与描述 -->
            <section class="editor-section" style="--i: 0">
              <header class="section-head">
                <span class="section-no" aria-hidden="true">02</span>
                <h2>标题与描述</h2>
              </header>

              <div class="form-field">
                <div class="field-label-row">
                  <label class="field-label" for="product-title">商品标题<span class="req" aria-hidden="true">*</span></label>
                  <span class="char-count">{{ form.title.length }}/50</span>
                </div>
                <input
                  id="product-title"
                  v-model="form.title"
                  type="text"
                  class="field-input input-title"
                  :class="{ invalid: errors.title }"
                  :aria-invalid="errors.title ? 'true' : undefined"
                  placeholder="例如：九成新《传播学概论》教材"
                  maxlength="50"
                  required
                />
                <p v-if="errors.title" class="field-error">{{ errors.title }}</p>
              </div>

              <div class="form-field">
                <div class="field-label-row">
                  <label class="field-label" for="product-desc">商品描述<span class="req" aria-hidden="true">*</span></label>
                  <div v-if="aiEnabled" class="ai-desc-actions">
                    <button
                      v-if="previousDescription && !generatingDesc"
                      type="button"
                      class="ai-revert-btn"
                      @click="revertDescription"
                    >
                      还原原文
                    </button>
                    <button
                      type="button"
                      class="ai-desc-btn"
                      :class="{ streaming: generatingDesc }"
                      @click="generatingDesc ? stopGenerateDescription() : handleGenerateDescription()"
                    >
                      <template v-if="generatingDesc">
                        <span class="ai-stop-dot" aria-hidden="true"></span>
                        <span>停止优化</span>
                      </template>
                      <template v-else>
                        <svg class="ai-spark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9L12 3Z"/>
                        </svg>
                        <span>AI 优化表述</span>
                      </template>
                    </button>
                  </div>
                </div>
                <textarea
                  id="product-desc"
                  v-model="form.description"
                  class="field-textarea"
                  :class="{ 'is-ai-streaming': generatingDesc, invalid: errors.description }"
                  :aria-invalid="errors.description ? 'true' : undefined"
                  placeholder="使用情况、成色、瑕疵，越具体越好卖。"
                  rows="6"
                  required
                ></textarea>
                <p v-if="errors.description" class="field-error">{{ errors.description }}</p>
              </div>
            </section>

            <!-- 03 价格与成色 -->
            <section class="editor-section" style="--i: 1">
              <header class="section-head">
                <span class="section-no" aria-hidden="true">03</span>
                <h2>价格与成色</h2>
              </header>

              <div class="price-row">
                <div class="form-field">
                  <label class="field-label" for="product-price">价格<span class="req" aria-hidden="true">*</span></label>
                  <div class="price-input">
                    <span class="price-symbol" aria-hidden="true">¥</span>
                    <input
                      id="product-price"
                      v-model.number="form.price"
                      type="number"
                      inputmode="decimal"
                      class="field-input input-price"
                      :class="{ invalid: errors.price }"
                      :aria-invalid="errors.price ? 'true' : undefined"
                      placeholder="0.00"
                      min="0.01"
                      max="9999999"
                      step="0.01"
                      aria-required="true"
                      required
                    />
                  </div>
                  <p v-if="errors.price" class="field-error">{{ errors.price }}</p>
                </div>

                <div class="form-field">
                  <label class="field-label" for="product-condition">成色<span class="req" aria-hidden="true">*</span></label>
                  <div class="segmented" role="radiogroup" aria-label="成色">
                    <label
                      v-for="c in CONDITIONS"
                      :key="c.value"
                      :class="['segment', { active: form.condition === c.value }]"
                    >
                      <input type="radio" :value="c.value" v-model="form.condition" />
                      <span class="segment-icon"><IslandIcon :name="conditionIconOf(c.value)" :size="16" /></span>
                      {{ c.label }}
                    </label>
                  </div>
                  <p v-if="errors.condition" class="field-error">{{ errors.condition }}</p>
                </div>
              </div>

              <div v-if="isEdit" class="form-field">
                <label class="field-label" for="product-status">商品状态</label>
                <select id="product-status" v-model="form.status" class="field-select">
                  <option value="available">在售</option>
                  <option value="sold">已售</option>
                  <option value="reserved">预定</option>
                </select>
              </div>
            </section>

            <!-- 04 分类 -->
            <section class="editor-section" style="--i: 2">
              <header class="section-head">
                <span class="section-no" aria-hidden="true">04</span>
                <h2>放在哪个分类<span class="req" aria-hidden="true">*</span></h2>
              </header>
              <div class="category-grid" :class="{ invalid: errors.category }" role="radiogroup" aria-labelledby="category-label" aria-required="true">
                <label
                  v-for="cat in categories"
                  :key="cat.dbName"
                  :class="['category-item', { active: form.category === cat.dbName }]"
                >
                  <input type="radio" :value="cat.dbName" v-model="form.category" />
                  <span class="category-icon"><IslandIcon :name="cat.icon" :size="20" /></span>
                  <span class="category-name">{{ cat.name }}</span>
                </label>
              </div>
              <span id="category-label" class="sr-only">商品分类</span>
              <p v-if="retiredCategory && !errors.category" class="field-warn">原分类「{{ retiredCategory }}」已停用，请重新选择分类</p>
              <p v-if="errors.category" class="field-error">{{ errors.category }}</p>
            </section>
          </div>

          <!-- 右：实时预览 + 完成进度 -->
          <aside class="preview-col">
            <div class="summary-card">
              <div class="summary-cover">
                <img v-if="coverImage" :src="coverImage" alt="" />
                <div v-else class="summary-cover-empty"></div>
              </div>
              <div class="summary-body">
                <span class="summary-kicker">{{ categoryLabel || '未选分类' }}</span>
                <h3 class="summary-title">{{ form.title || '未命名好物' }}</h3>
                <div class="summary-price-row">
                  <span v-if="hasPrice" class="summary-price"><i>¥</i>{{ previewPrice }}</span>
                  <span v-else class="summary-price-empty">待定价</span>
                  <span v-if="conditionLabel" class="summary-condition">{{ conditionLabel }}</span>
                </div>
                <p v-if="form.description" class="summary-desc">{{ form.description }}</p>
              </div>

              <div class="summary-progress" aria-hidden="true">
                <span v-for="n in 5" :key="n" :class="['pip', { on: n <= completion }]"></span>
              </div>

              <div class="summary-actions">
                <button type="button" class="ghost-btn" @click="handleCancel">取消</button>
                <button type="submit" class="solid-btn" :disabled="submitting">
                  {{ submitting ? (isEdit ? '保存中…' : '发布中…') : (isEdit ? '保存修改' : '立即发布') }}
                </button>
              </div>
            </div>
          </aside>
        </div>

        <div class="mobile-actions">
          <button type="button" class="ghost-btn" @click="handleCancel">取消</button>
          <button type="submit" class="solid-btn" :disabled="submitting">
            {{ submitting ? (isEdit ? '保存中…' : '发布中…') : (isEdit ? '保存修改' : '立即发布') }}
          </button>
        </div>
      </form>
    </main>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import ImageUploader from '@/components/ImageUploader.vue'
import { getCategories } from '@/api/category'
import { createProduct, getProductById, updateProduct } from '@/api/product'
import { describeStream, getAiStatus } from '@/api/ai'
import { createSmoothStreamer } from '@/utils/smoothStream'
import toast from '@/utils/toast'
import { showConfirm } from '@/utils/dialog'
import { useFeatureStore } from '@/stores/feature'
import { getImageUrl, toRelativeUploadUrl } from '@/config'
import { formatPrice } from '@/utils/price'
import { CONDITIONS, getConditionText } from '@/utils/condition'
import { categoryIconOf, conditionIconOf } from '@/config/productTags'
import IslandIcon from '@/components/island/IslandIcon.vue'

const router = useRouter()
const route = useRoute()
const featureStore = useFeatureStore()
const publishEnabled = computed(() => featureStore.isEnabled('publish'))

// 表单数据
const form = ref({
  title: '',
  description: '',
  price: null,
  condition: '',
  category: '',
  images: [],
  status: 'available'
})

// 实时预览
const coverImage = computed(() => {
  const first = form.value.images?.[0]
  return first ? getImageUrl(first) : ''
})

const hasPrice = computed(() => {
  const p = form.value.price
  return !(p === null || p === undefined || p === '' || Number(p) <= 0)
})

const previewPrice = computed(() => {
  const p = form.value.price
  return p === null || p === undefined || p === '' ? '--' : formatPrice(p)
})

const categoryLabel = computed(() => {
  const hit = categories.value.find((c) => c.dbName === form.value.category)
  return hit ? hit.name : ''
})

const conditionLabel = computed(() => {
  return form.value.condition ? getConditionText(form.value.condition) : ''
})

// 完成度：图 / 标题 / 价格 / 成色 / 分类
const completion = computed(() => {
  const f = form.value
  return [
    (f.images?.length || 0) > 0,
    !!f.title?.trim(),
    f.price !== null && f.price !== undefined && f.price !== '',
    !!f.condition,
    !!f.category
  ].filter(Boolean).length
})

const categories = ref([])
// 编辑老商品时原类目可能已被后台停用：不在可选列表里就要求改选，避免提交后卡在保存
const retiredCategory = computed(() => {
  const name = form.value.category
  if (!name || !categories.value.length) return ''
  return categories.value.some((c) => c.dbName === name) ? '' : name
})
const submitting = ref(false)
const isEdit = ref(false)
const editingId = ref(null)
// AI 文案优化
const aiEnabled = ref(false)
const generatingDesc = ref(false)
const previousDescription = ref('')

// 内联校验错误（F8：novalidate 后由前端给出字段级错误 + 顶部摘要，替代原生 required 气泡）
const errors = ref({})
const errorList = computed(() => Object.values(errors.value))

const validateForm = () => {
  const e = {}
  if (!form.value.images || form.value.images.length === 0) e.images = '请至少上传一张商品图片'
  if (!form.value.title || !form.value.title.trim()) e.title = '请填写商品标题'
  if (!form.value.description || !form.value.description.trim()) e.description = '请填写商品描述'
  const p = form.value.price
  if (p === null || p === undefined || p === '') e.price = '请填写价格'
  else if (!/^\d+(\.\d{1,2})?$/.test(String(p).trim())) e.price = '价格需为最多两位小数的数字'
  else if (Number(p) <= 0) e.price = '价格需大于 0'
  else if (Number(p) > 9999999) e.price = '价格不能超过 9,999,999 元'
  if (!form.value.condition) e.condition = '请选择成色'
  if (!form.value.category) e.category = '请选择商品分类'
  else if (retiredCategory.value) e.category = '原分类已停用，请重新选择分类'
  errors.value = e
  return Object.keys(e).length === 0
}

// 输入后即时清除已修复字段的错误态
watch(form, (val) => {
  if (!Object.keys(errors.value).length) return
  const e = { ...errors.value }
  if (e.images && val.images?.length) delete e.images
  if (e.title && val.title?.trim()) delete e.title
  if (e.description && val.description?.trim()) delete e.description
  if (e.price && /^\d+(\.\d{1,2})?$/.test(String(val.price ?? '').trim()) && Number(val.price) > 0 && Number(val.price) <= 9999999) delete e.price
  if (e.condition && val.condition) delete e.condition
  if (e.category && val.category && !retiredCategory.value) delete e.category
  errors.value = e
}, { deep: true })

// ---------- 草稿持久化（仅新发布模式；编辑模式不启用） ----------
const DRAFT_KEY = 'publish-draft-v1'
let draftRestoreTimer = null

const saveDraft = () => {
  if (isEdit.value) return
  try {
    const f = form.value
    const meaningful = f.title.trim() || f.description.trim() || (f.images && f.images.length > 0) || f.price != null || f.condition || f.category
    if (!meaningful) {
      localStorage.removeItem(DRAFT_KEY)
      return
    }
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      title: f.title,
      description: f.description,
      price: f.price,
      condition: f.condition,
      category: f.category,
      images: f.images,
      savedAt: Date.now()
    }))
  } catch (e) {
    // localStorage 满或不可用时静默降级，不打断填写
  }
}

const clearDraft = () => {
  try { localStorage.removeItem(DRAFT_KEY) } catch (e) { /* ignore */ }
}

const restoreDraft = () => {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return
    const draft = JSON.parse(raw)
    const hasContent = (draft.title && draft.title.trim()) ||
      (draft.description && draft.description.trim()) ||
      (Array.isArray(draft.images) && draft.images.length > 0)
    if (!hasContent) return
    form.value.title = draft.title || ''
    form.value.description = draft.description || ''
    form.value.price = draft.price ?? null
    form.value.condition = draft.condition || ''
    form.value.category = draft.category || ''
    form.value.images = Array.isArray(draft.images) ? draft.images : []
    toast.info('已为你恢复上次未发布的草稿')
  } catch (e) {
    // 草稿损坏则忽略
  }
}

// 表单变化防抖写入草稿（刷新/误触返回不丢内容）
watch(
  () => ({ ...form.value, images: form.value.images }),
  () => {
    if (isEdit.value) return
    clearTimeout(draftRestoreTimer)
    draftRestoreTimer = setTimeout(saveDraft, 500)
  },
  { deep: true }
)

// 获取分类列表
const fetchCategories = async () => {
  try {
    const response = await getCategories()
    if (response.success) {
      categories.value = response.data.map(cat => ({
        name: cat.name,
        dbName: cat.name,
        icon: categoryIconOf(cat.name, cat.icon)
      }))
    }
  } catch (error) {
    console.error('获取分类失败:', error)
  }
}

// 图片变化回调
const handleImagesChange = (urls) => {
  // 确保图片URL正确更新
  form.value.images = urls
}

// 提交表单
const handleSubmit = async () => {
  if (!publishEnabled.value) {
    toast.warning('平台暂时关闭了商品发布，请稍后再试')
    return
  }
  // 内联校验：字段级错误 + 顶部摘要，聚焦首个不合法字段
  if (!validateForm()) {
    const order = ['images', 'title', 'description', 'price', 'condition', 'category']
    const firstKey = order.find((k) => errors.value[k])
    const idMap = { title: 'product-title', description: 'product-desc', price: 'product-price', condition: 'product-condition' }
    const el = idMap[firstKey] ? document.getElementById(idMap[firstKey]) : null
    if (el) {
      el.focus()
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
    toast.warning('请完善表单中标红的必填项')
    return
  }

  submitting.value = true

  try {
    if (isEdit.value && editingId.value) {
      const payload = {
        title: form.value.title,
        description: form.value.description,
        price: form.value.price,
        condition: form.value.condition,
        category: form.value.category,
        images: form.value.images,
        status: form.value.status
      }
      const res = await updateProduct(editingId.value, payload)
      if (res.success !== false) {
        toast.success('保存成功！')
        router.push('/profile')
      } else {
        throw new Error(res.message || '保存失败')
      }
    } else {
      const response = await createProduct({
        title: form.value.title,
        description: form.value.description,
        price: form.value.price,
        condition: form.value.condition,
        category: form.value.category,
        images: form.value.images
      })
      if (response.success) {
        toast.success('发布成功！')
        clearDraft()
        router.push('/')
      } else {
        throw new Error(response.message || '发布失败')
      }
    }
  } catch (error) {
    console.error('提交失败:', error)
    toast.error((error.response?.data?.message) || error.message || '提交失败')
  } finally {
    submitting.value = false
  }
}

// 取消发布
const handleCancel = async () => {
  const confirmed = await showConfirm({
    title: '确认取消',
    message: '确定要取消发布吗？未保存的内容将丢失',
    type: 'warning',
    confirmText: '确定取消',
    cancelText: '继续编辑'
  })
  if (confirmed) {
    clearDraft()
    router.push('/')
  }
}

// 加载编辑数据
const loadEditingProduct = async (id) => {
  try {
    const res = await getProductById(id)
    const data = res.data || res
    if (!data) return
    form.value.title = data.title || ''
    form.value.description = data.description || ''
    form.value.price = Number(data.price) || 0
    form.value.condition = data.condition || ''
    form.value.category = data.category || ''
    // 兼容字符串/数组
    const imgs = Array.isArray(data.images)
      ? data.images
      : (typeof data.images === 'string' ? JSON.parse(data.images) : [])
    form.value.images = (imgs || []).map(url => {
      // 回填保持服务端相对路径：ImageUploader 会用 getImageUrl 渲染，
      // 若这里先转成绝对地址，保存时就会把 localhost 写进库里，换环境后图片全挂
      const imageUrl = typeof url === 'string' ? url : url.url || url
      return toRelativeUploadUrl(imageUrl)
    })
    form.value.status = data.status || 'available'
  } catch (e) {
    console.error('加载商品失败:', e)
    toast.error('加载商品信息失败')
  }
}

onMounted(() => {
  fetchCategories()
  // 探测 AI 是否启用，决定是否显示「AI 写文案」按钮
  getAiStatus()
    .then((res) => {
      const data = res.data || {}
      aiEnabled.value = data.describeEnabled !== undefined ? !!data.describeEnabled : !!data.enabled
    })
    .catch(() => { aiEnabled.value = false })
  const id = route.query.id
  if (id) {
    isEdit.value = true
    editingId.value = parseInt(id)
    loadEditingProduct(editingId.value)
  } else {
    // 新发布模式：恢复上次未发布的草稿
    restoreDraft()
  }
})

// AI 流式生成商品描述
let descAbortController = null
let descStreamer = null

const stopGenerateDescription = () => {
  if (descStreamer) {
    descStreamer.stop()
    descStreamer = null
  }
  if (descAbortController) {
    descAbortController.abort()
    descAbortController = null
  }
}

onBeforeUnmount(() => {
  stopGenerateDescription()
})

const revertDescription = () => {
  if (!previousDescription.value) return
  form.value.description = previousDescription.value
  previousDescription.value = ''
  toast.success('已还原为优化前的描述')
}

const handleGenerateDescription = async () => {
  const originalDesc = form.value.description.trim()
  if (!originalDesc) {
    toast.warning('请先写一点商品描述，AI 会帮你优化表述')
    document.getElementById('product-desc')?.focus()
    return
  }
  if (generatingDesc.value) return

  generatingDesc.value = true
  const controller = new AbortController()
  descAbortController = controller

  // 保存优化前原文快照，收到首块优化内容后再流式替换，方便随时一键还原
  const backup = form.value.description
  let received = ''
  let streamErr = ''

  const streamer = createSmoothStreamer({
    onChunk: (piece) => {
      received += piece
      form.value.description = received
    },
  })
  descStreamer = streamer

  try {
    await describeStream({
      description: originalDesc,
      title: form.value.title.trim(),
      category: form.value.category,
      condition: form.value.condition,
      signal: controller.signal,
      onEvent: (event) => {
        if (event.type === 'delta' && event.content) {
          streamer.push(event.content)
        } else if (event.type === 'error') {
          streamer.stop()
          streamErr = event.message || '优化失败，请重试'
        } else if (event.type === 'done') {
          streamer.finish()
        }
      },
    })
    streamer.finish()
    await streamer.waitDone()
    if (streamErr) {
      form.value.description = backup
      toast.error(streamErr)
    } else if (received.trim()) {
      previousDescription.value = backup
      toast.success('已优化商品描述')
    }
  } catch (e) {
    streamer.stop()
    if (e.name === 'AbortError') {
      // 用户在收到正文前中止则自动保持原文，已输出部分则保留并允许还原
      if (!received.trim()) {
        form.value.description = backup
      } else {
        previousDescription.value = backup
      }
    } else {
      form.value.description = backup
      toast.error(e.message || 'AI 优化失败，请稍后重试')
    }
  } finally {
    if (descAbortController === controller) descAbortController = null
    if (descStreamer === streamer) descStreamer = null
    generatingDesc.value = false
  }
}
</script>

<style scoped>
.page { background: var(--bg); }

.publish-shell {
  width: 100%;
  max-width: none;
  margin: 0;
  padding: 22px var(--shell-pad) 96px;
}

/* ---------- 页头 ---------- */
.publish-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  padding-bottom: 18px;
}

.head-kicker {
  margin: 0 0 6px;
  color: var(--primary-2);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.18em;
  animation: kickerIn 0.5s var(--ease-out-expo) backwards;
}

@keyframes kickerIn {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}

.head-title {
  margin: 0;
  color: var(--ink);
  font-size: 32px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.025em;
  animation: titleIn 0.55s var(--ease-out-expo) 0.04s backwards;
}

@keyframes titleIn {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: translateY(0); }
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

/* ---------- 通用按钮 ---------- */
.ghost-btn,
.solid-btn {
  min-height: 44px;
  padding: 0 22px;
  border-radius: var(--radius-full);
  font-family: var(--font-body);
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.22s var(--fish-ease), color 0.22s var(--fish-ease),
    box-shadow 0.22s var(--fish-ease), transform 0.22s var(--fish-ease);
}

.ghost-btn {
  background: var(--card);
  border: 1px solid var(--line-strong);
  color: var(--ink);
}

.ghost-btn:hover { background: var(--cream-1); border-color: var(--ink); }
.ghost-btn:active { transform: translateY(1px); }

.solid-btn {
  background: var(--primary);
  border: 0;
  box-shadow: var(--shadow-primary);
  color: var(--on-primary);
}

.solid-btn:hover:not(:disabled) {
  background: var(--primary-2);
  box-shadow: var(--shadow-primary-hover);
  transform: translateY(-1px);
}

.solid-btn:active:not(:disabled) { transform: translateY(1px); box-shadow: var(--shadow-soft); }

.solid-btn:disabled {
  background: var(--cream-2);
  box-shadow: none;
  color: var(--text-4);
  cursor: default;
}

/* ---------- 工作台 ---------- */
.publish-workspace {
  display: flex;
  flex-direction: column;
  gap: 22px;
}

.form-error-summary {
  padding: 14px 18px;
  background: var(--danger-bg);
  border-radius: var(--radius-lg);
  color: var(--danger);
  font-size: 13px;
}

.form-error-summary strong { font-weight: 700; }
.form-error-summary ul { margin: 6px 0 0; padding-left: 18px; line-height: 1.7; }

/* ---------- 01 照片工作台 ---------- */
.photo-stage {
  display: grid;
  grid-template-columns: minmax(240px, 330px) minmax(0, 1fr);
  align-items: stretch;
  gap: 22px;
  padding: 18px;
  background: var(--card);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow);
}

.stage-cover {
  position: relative;
  height: 100%;
  min-height: 200px;
  overflow: hidden;
  background: var(--cream-1);
  border-radius: var(--radius-lg);
  animation: coverCurtain 0.7s var(--ease-out-expo) backwards;
}

@keyframes coverCurtain {
  from { clip-path: inset(0 0 100% 0); opacity: 0.6; }
  to { clip-path: inset(0 0 0 0); opacity: 1; }
}

.stage-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  animation: coverSettle 0.9s var(--ease-out-expo) backwards;
}

@keyframes coverSettle {
  from { transform: scale(1.06); }
  to { transform: scale(1); }
}

.cover-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--text-4);
  font-size: 12.5px;
}

.cover-empty svg { width: 34px; height: 34px; opacity: 0.7; }

.cover-tag {
  position: absolute;
  left: 10px;
  top: 10px;
  padding: 4px 10px;
  background: var(--glass-bg);
  -webkit-backdrop-filter: blur(var(--blur-amount));
  backdrop-filter: blur(var(--blur-amount));
  border-radius: var(--radius-full);
  color: var(--ink);
  font-size: 11px;
  font-weight: 600;
}

.stage-upload { min-width: 0; display: flex; flex-direction: column; }

.stage-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 12px;
}

.stage-no {
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.stage-head h2 {
  margin: 0;
  color: var(--ink);
  font-size: 16px;
  font-weight: 600;
}

.stage-meta {
  margin-left: auto;
  color: var(--text-4);
  font-size: 11.5px;
}

/* 上传区：大瓦片网格 */
.stage-upload :deep(.image-uploader) { flex: 1; }

.stage-upload :deep(.upload-list) {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(138px, 1fr));
  gap: 10px;
  align-content: start;
}

.stage-upload :deep(.upload-item) {
  position: relative;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  background: var(--cream-1);
  border-radius: var(--radius-md);
  animation: tileIn 0.38s var(--ease-out-expo) backwards;
}

@keyframes tileIn {
  from { opacity: 0; transform: scale(0.92); }
  to { opacity: 1; transform: scale(1); }
}

.stage-upload :deep(.upload-item img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.stage-upload :deep(.upload-item-actions) {
  position: absolute;
  inset: auto 6px 6px;
  display: flex;
  justify-content: flex-end;
  gap: 4px;
  opacity: 0;
  transition: opacity 0.2s var(--fish-ease);
}

.stage-upload :deep(.upload-item:hover .upload-item-actions) { opacity: 1; }

.stage-upload :deep(.upload-item-actions button) {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  background: var(--glass-bg);
  border: 0;
  border-radius: var(--radius-full);
  color: var(--ink);
  cursor: pointer;
}

.stage-upload :deep(.upload-trigger) {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1 / 1;
  background: var(--cream-1);
  border-radius: var(--radius-md);
  cursor: pointer;
}

.stage-upload :deep(.upload-trigger:hover) { background: var(--cream-2); }

.stage-upload :deep(.upload-content) {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  color: var(--text-4);
  font-size: 12px;
  text-align: center;
}

.stage-upload :deep(.upload-text) {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.stage-upload :deep(.upload-hint) { font-family: var(--font-mono); font-size: 10.5px; }

/* ---------- 双栏 ---------- */
.workspace-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 22px;
  align-items: start;
}

.editor-col { display: flex; flex-direction: column; gap: 18px; min-width: 0; }

.editor-section {
  padding: 22px 24px 24px;
  background: var(--card);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow);
  animation: sectionIn 0.5s var(--ease-out-expo) backwards;
  animation-delay: calc(var(--i, 0) * 70ms + 120ms);
}

@keyframes sectionIn {
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: translateY(0); }
}

.section-head {
  display: flex;
  align-items: baseline;
  gap: 9px;
  margin-bottom: 18px;
}

.section-no {
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.section-head h2 {
  margin: 0;
  color: var(--ink);
  font-size: 17px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

/* ---------- 表单 ---------- */
.form-field { margin-bottom: 16px; }
.form-field:last-child { margin-bottom: 0; }

.field-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 7px;
}

.field-label {
  display: block;
  margin-bottom: 7px;
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 600;
}

.field-label .req {
  margin-left: 2px;
  color: var(--danger, #c62f3d);
}

.field-label-row .field-label { margin-bottom: 0; }

.char-count {
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 10.5px;
}

.field-input,
.field-textarea,
.field-select {
  width: 100%;
  padding: 11px 38px 11px 14px;
  background-color: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  color: var(--ink);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.55;
  outline: none;
  transition: border-color 0.2s var(--fish-ease), box-shadow 0.2s var(--fish-ease);
}

.field-input:focus,
.field-textarea:focus,
.field-select:focus {
  border-color: var(--ink);
  box-shadow: 0 0 0 3px var(--cream-1);
}

.field-input.invalid,
.field-textarea.invalid { border-color: var(--danger); }

.input-title { font-size: 16px; font-weight: 600; }

.field-textarea {
  min-height: 148px;
  resize: vertical;
}

.field-textarea.is-ai-streaming {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--primary-3);
}

.field-select { appearance: none; cursor: pointer; }

.field-error {
  margin: 6px 0 0;
  color: var(--danger);
  font-size: 12px;
}

.field-warn {
  margin: 6px 0 0;
  color: var(--warning-ink, #9a6b00);
  font-size: 12px;
}

/* 价格 */
.price-row {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: 16px;
}

.price-input {
  display: flex;
  align-items: center;
  gap: 2px;
  padding-left: 14px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  transition: border-color 0.2s var(--fish-ease), box-shadow 0.2s var(--fish-ease);
}

.price-input:focus-within {
  border-color: var(--ink);
  box-shadow: 0 0 0 3px var(--cream-1);
}

.price-symbol {
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 16px;
}

.price-input .field-input {
  border: 0;
  padding-left: 4px;
  box-shadow: none;
  font-family: var(--font-mono);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.price-input .field-input:focus { box-shadow: none; }

/* 成色分段 */
.segmented {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.segment {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 38px;
  padding: 0 13px 0 10px;
  background: var(--cream-1);
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.2s var(--fish-ease), color 0.2s var(--fish-ease);
}

.segment input { position: absolute; opacity: 0; pointer-events: none; }
.segment-icon { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; transition: background-color 0.2s var(--fish-ease); }
.segment.active .segment-icon { background: rgba(255, 255, 255, 0.92); }
.segment:hover { background: var(--cream-2); }
.segment.active { background: var(--ink); color: var(--card); font-weight: 600; }

/* 分类 */
.category-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
  gap: 8px;
}

.category-item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 46px;
  padding: 0 12px;
  background: var(--cream-1);
  border-radius: var(--radius-md);
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.2s var(--fish-ease), color 0.2s var(--fish-ease), transform 0.2s var(--fish-ease);
}

.category-item input { display: none; }
.category-item:hover { background: var(--cream-2); transform: translateY(-1px); }
.category-item.active { background: var(--primary-3); color: var(--primary-2); font-weight: 600; }

.category-icon { display: inline-flex; flex-shrink: 0; }
.category-icon :deep(svg) { width: 100%; height: 100%; }
.category-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* AI 按钮 */
.ai-desc-actions { display: inline-flex; align-items: center; gap: 8px; }

.ai-desc-btn,
.ai-revert-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 30px;
  padding: 0 11px;
  background: var(--cream-1);
  border: 0;
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.2s var(--fish-ease), color 0.2s var(--fish-ease);
}

.ai-desc-btn { color: var(--primary-2); background: var(--primary-3); }
.ai-desc-btn:hover { background: color-mix(in srgb, var(--primary-3) 70%, var(--primary)); }
.ai-revert-btn:hover { background: var(--cream-2); color: var(--ink); }
.ai-spark { width: 13px; height: 13px; }

.ai-stop-dot {
  width: 7px;
  height: 7px;
  border-radius: 2px;
  background: currentColor;
}

/* ---------- 右：预览 ---------- */
.preview-col { position: sticky; top: 92px; }

.summary-card {
  overflow: hidden;
  background: var(--card);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow);
  animation: summaryIn 0.55s var(--ease-out-expo) 0.18s backwards;
}

@keyframes summaryIn {
  from { opacity: 0; transform: translateY(18px); }
  to { opacity: 1; transform: translateY(0); }
}

.summary-cover {
  aspect-ratio: 4 / 3;
  background: var(--cream-1);
}

.summary-cover img { width: 100%; height: 100%; object-fit: cover; }

.summary-cover-empty {
  width: 100%;
  height: 100%;
  background:
    linear-gradient(120deg, var(--cream-1) 0%, var(--cream-2) 50%, var(--cream-1) 100%);
  background-size: 200% 100%;
  animation: shimmer 2.4s linear infinite;
}

@keyframes shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}

.summary-body { padding: 16px 18px 6px; }

.summary-kicker {
  display: inline-block;
  color: var(--text-4);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.summary-title {
  margin: 6px 0 8px;
  color: var(--ink);
  font-size: 17px;
  font-weight: 700;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.summary-price-row { display: flex; align-items: center; gap: 8px; }

.summary-price {
  display: inline-flex;
  align-items: flex-start;
  gap: 2px;
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 26px;
  font-weight: 600;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.summary-price i { margin-top: 3px; font-style: normal; font-size: 13px; font-weight: 500; }

.summary-price-empty {
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 12px;
  background: var(--cream-1);
  border-radius: var(--radius-full);
  color: var(--text-4);
  font-size: 12px;
  font-weight: 500;
}

.summary-condition {
  padding: 3px 9px;
  background: var(--cream-1);
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-size: 11px;
}

.summary-desc {
  margin: 9px 0 0;
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.65;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.summary-progress {
  display: flex;
  gap: 5px;
  padding: 14px 18px 0;
}

.pip {
  height: 3px;
  flex: 1;
  background: var(--cream-2);
  border-radius: var(--radius-full);
  transition: background-color 0.3s var(--fish-ease), transform 0.3s var(--ease-out-back);
}

.pip.on { background: var(--primary); transform: scaleY(1.6); }

.summary-actions {
  display: flex;
  gap: 8px;
  padding: 14px 18px 18px;
}

.summary-actions .ghost-btn { flex: 0 0 88px; padding: 0 14px; }
.summary-actions .solid-btn { flex: 1; }

/* ---------- 移动吸底 ---------- */
.mobile-actions { display: none; }

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

/* ---------- 平板 ---------- */
@media (max-width: 1180px) {
  .photo-stage { grid-template-columns: minmax(220px, 300px) minmax(0, 1fr); }
  .workspace-body { grid-template-columns: minmax(0, 1fr) 300px; }
  .price-row { grid-template-columns: 1fr; gap: 12px; }
}

/* ---------- 手机 ---------- */
@media (max-width: 767px) {
  .publish-shell { padding: 12px 14px calc(96px + env(safe-area-inset-bottom, 0px)); }

  .publish-head { align-items: flex-start; padding-bottom: 12px; }
  .head-title { font-size: 24px; }
  .head-actions { display: none; }

  .publish-workspace { gap: 12px; }

  .photo-stage {
    grid-template-columns: 1fr;
    gap: 14px;
    padding: 12px;
    border-radius: var(--radius-lg);
  }

  .stage-cover { aspect-ratio: 4 / 3; height: auto; min-height: 0; }
  .stage-upload :deep(.upload-list) { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }

  .workspace-body { display: block; }

  .editor-col { gap: 12px; }

  .editor-section { padding: 16px 14px 18px; border-radius: var(--radius-lg); }

  .section-head { margin-bottom: 14px; }

  .summary-card { display: none; }

  .mobile-actions {
    position: fixed;
    left: 12px;
    right: 12px;
    bottom: calc(env(safe-area-inset-bottom, 0px) + 10px);
    z-index: 60;
    display: flex;
    gap: 8px;
    padding: 8px;
    background: var(--card);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-lg);
  }

  .mobile-actions .ghost-btn { flex: 0 0 84px; padding: 0 12px; }
  .mobile-actions .solid-btn { flex: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .head-kicker, .head-title, .stage-cover, .stage-cover img, .editor-section, .summary-card, .summary-cover-empty {
    animation: none !important;
  }
}
.feature-off-banner {
  margin: 0 0 18px;
  padding: 12px 16px;
  border: 1px solid #f0cfae;
  border-radius: 10px;
  background: #fff8ef;
  color: #8a4b0f;
  font-size: 13px;
  line-height: 1.7;
}
</style>
