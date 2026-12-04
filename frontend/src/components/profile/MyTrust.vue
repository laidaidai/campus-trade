<template>
  <div class="my-trust">
    <div v-if="loading" class="tr-loading">加载中…</div>

    <template v-else-if="trust">
      <!-- 当前等级 -->
      <section :class="['tr-card', `tr-card--${trust.trust_level}`]">
        <div class="tr-card-head">
          <span class="tr-level">{{ trust.trust_level_label }}</span>
          <span v-if="trust.appeal_pending" class="tr-appeal-flag">申诉复核中</span>
        </div>
        <p class="tr-limit">{{ trust.limit_note }}</p>
        <p class="tr-rules">
          规则：裁决确定的退款 / 退货 / 补偿须在线下限期履行；超期 {{ trust.rules.restricted_losses }} 次交易受限、{{ trust.rules.dishonest_losses }} 次失信公示；
          履行经对方或管理员确认后回升一级；信用提醒满 {{ trust.rules.recovery_days }} 天无新纠纷自动恢复。平台不代管交易款，不承诺追回损失。
        </p>
      </section>

      <!-- 申诉入口 -->
      <section v-if="trust.can_appeal" class="tr-appeal">
        <h4>信用申诉</h4>
        <template v-if="trust.appeal_pending">
          <p class="tr-appeal-wait">您的申诉正在等待管理员复核，复核期间当前限制维持，结果将站内通知。</p>
        </template>
        <template v-else>
          <p class="tr-appeal-hint">对信用处理有异议可提交一次申诉，请写明事实与依据并附凭证（转账记录、聊天截图等）。复核期间限制维持。</p>
          <textarea
            v-model="appealReason"
            class="tr-textarea"
            rows="4"
            maxlength="1000"
            placeholder="申诉说明（10-1000 字）：写明哪次处理有误、事实经过与依据"
          ></textarea>
          <div class="tr-evidence">
            <span v-for="(url, i) in appealAttachments" :key="i" class="tr-evidence-item">
              <img :src="getImageUrl(url)" alt="" />
              <button type="button" aria-label="移除这张凭证" @click="appealAttachments.splice(i, 1)">×</button>
            </span>
            <label v-if="appealAttachments.length < 3" class="tr-evidence-add">
              <input type="file" accept="image/*" multiple :disabled="uploading" aria-label="上传申诉凭证" @change="uploadEvidence" />
              {{ uploading ? '上传中…' : '＋ 凭证图片' }}
            </label>
          </div>
          <button
            type="button"
            class="tr-submit"
            :disabled="appealReason.trim().length < 10 || submitting || uploading"
            @click="submitAppeal"
          >
            {{ submitting ? '提交中…' : '提交申诉' }}
          </button>
        </template>
      </section>

      <!-- 事件流水 -->
      <section class="tr-events">
        <h4>信用事件</h4>
        <p v-if="!trust.events.length" class="tr-empty">暂无信用事件，保持良好交易记录即可。</p>
        <ol v-else class="tr-timeline">
          <li v-for="e in trust.events" :key="e.id" :class="`is-${e.event_type}`">
            <div class="tr-event-head">
              <b>{{ e.event_label }}</b>
              <span>{{ formatTime(e.created_at) }}</span>
            </div>
            <p class="tr-event-change">
              <template v-if="e.event_type !== 'appeal'">{{ e.from_label }} → {{ e.to_label }}</template>
              <template v-else>
                申诉状态：{{ { pending: '复核中', approved: '已通过', rejected: '未通过' }[e.appeal_status] || '已提交' }}
              </template>
            </p>
            <p v-if="e.reason" class="tr-event-reason">{{ e.reason }}</p>
            <div v-if="e.attachments && e.attachments.length" class="tr-evidence-row">
              <a v-for="(url, i) in e.attachments" :key="i" :href="getImageUrl(url)" target="_blank" rel="noopener" class="tr-thumb">
                <img :src="getImageUrl(url)" alt="" loading="lazy" />
              </a>
            </div>
            <p v-if="e.review_note" class="tr-event-review">复核说明：{{ e.review_note }}</p>
          </li>
        </ol>
      </section>
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { getMyTrust, submitTrustAppeal } from '@/api/trust'
import { uploadSingleImage } from '@/api/upload'
import { getImageUrl } from '@/config'
import toast from '@/utils/toast'

const trust = ref(null)
const loading = ref(false)
const appealReason = ref('')
const appealAttachments = ref([])
const uploading = ref(false)
const submitting = ref(false)

const formatTime = (raw) => {
  if (!raw) return ''
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const fetchTrust = async () => {
  loading.value = true
  try {
    const res = await getMyTrust()
    trust.value = res.data || null
  } catch (error) {
    toast.error(error.response?.data?.message || '获取信用记录失败')
  } finally {
    loading.value = false
  }
}

const uploadEvidence = async (event) => {
  const files = Array.from(event.target.files || [])
  event.target.value = ''
  if (!files.length) return
  const remain = 3 - appealAttachments.value.length
  const picked = files.slice(0, remain)
  uploading.value = true
  try {
    for (const file of picked) {
      const res = await uploadSingleImage(file, 'products')
      const url = res.data?.url || res.url
      if (url) appealAttachments.value.push(url)
    }
  } catch (error) {
    toast.error(error.response?.data?.message || '凭证上传失败')
  } finally {
    uploading.value = false
  }
}

const submitAppeal = async () => {
  if (appealReason.value.trim().length < 10 || submitting.value) return
  submitting.value = true
  try {
    await submitTrustAppeal({
      reason: appealReason.value.trim(),
      attachments: appealAttachments.value
    })
    toast.success('申诉已提交，复核结果将站内通知')
    appealReason.value = ''
    appealAttachments.value = []
    await fetchTrust()
  } catch (error) {
    toast.error(error.response?.data?.message || '申诉提交失败')
  } finally {
    submitting.value = false
  }
}

onMounted(fetchTrust)
</script>

<style scoped>
.my-trust { display: flex; flex-direction: column; gap: 16px; }
.tr-loading { padding: 40px 0; color: var(--text-3); text-align: center; font-size: 13px; }

.tr-card {
  padding: 16px 18px;
  border-radius: 14px;
  background: var(--card);
  border: 1px solid var(--line, #e8e2d6);
}
.tr-card--warned { background: #fdf6ec; border-color: #ecd9ae; }
.tr-card--restricted { background: #fdf1e7; border-color: #f0cfb2; }
.tr-card--dishonest { background: #fceeee; border-color: #eec2c2; }
.tr-card-head { display: flex; align-items: center; gap: 10px; }
.tr-level { color: var(--ink); font-family: var(--font-serif); font-size: 20px; font-weight: 700; }
.tr-appeal-flag {
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--card);
  border: 1px solid var(--line, #e8e2d6);
  color: var(--text-2);
  font-size: 11px;
}
.tr-limit { margin: 8px 0 0; color: var(--text-2); font-size: 13px; line-height: 1.7; }
.tr-rules { margin: 8px 0 0; color: var(--text-3); font-size: 11.5px; line-height: 1.7; }

.tr-appeal {
  padding: 14px 16px;
  border-radius: 14px;
  background: var(--card);
  border: 1px solid var(--line, #e8e2d6);
}
.tr-appeal h4, .tr-events h4 {
  margin: 0 0 8px;
  color: var(--ink);
  font-size: 14px;
  font-weight: 700;
}
.tr-appeal-hint, .tr-appeal-wait { margin: 0 0 10px; color: var(--text-3); font-size: 12px; line-height: 1.6; }
.tr-textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border: 1px solid var(--line, #e8e2d6);
  border-radius: 10px;
  background: var(--bg);
  color: var(--ink);
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
}
.tr-evidence { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.tr-evidence-item { position: relative; width: 64px; height: 64px; }
.tr-evidence-item img { width: 100%; height: 100%; object-fit: cover; border-radius: 8px; }
.tr-evidence-item button {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 50%;
  background: var(--ink);
  color: var(--card);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}
.tr-evidence-add {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  border: 1px dashed var(--line, #cfc7b8);
  border-radius: 8px;
  color: var(--text-3);
  font-size: 11px;
  cursor: pointer;
}
.tr-evidence-add input { display: none; }
.tr-submit {
  margin-top: 12px;
  padding: 9px 20px;
  border: none;
  border-radius: 10px;
  background: var(--ink);
  color: var(--card);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.tr-submit:disabled { opacity: 0.45; cursor: not-allowed; }

.tr-events {
  padding: 14px 16px;
  border-radius: 14px;
  background: var(--card);
  border: 1px solid var(--line, #e8e2d6);
}
.tr-empty { margin: 4px 0; color: var(--text-3); font-size: 12.5px; }
.tr-timeline { display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 0; list-style: none; }
.tr-timeline li {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--bg);
  border-left: 3px solid var(--line, #cfc7b8);
}
.tr-timeline li.is-downgrade { border-left-color: #c98a3d; }
.tr-timeline li.is-upgrade { border-left-color: #4d9a6c; }
.tr-timeline li.is-manual { border-left-color: #7a6bb0; }
.tr-event-head { display: flex; justify-content: space-between; gap: 8px; }
.tr-event-head b { color: var(--ink); font-size: 13px; }
.tr-event-head span { color: var(--text-4); font-size: 11px; font-variant-numeric: tabular-nums; }
.tr-event-change { margin: 4px 0 0; color: var(--text-2); font-size: 12px; }
.tr-event-reason { margin: 4px 0 0; color: var(--text-3); font-size: 12px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; }
.tr-event-review { margin: 6px 0 0; padding: 6px 9px; border-radius: 8px; background: var(--card); color: var(--text-2); font-size: 12px; line-height: 1.6; }
.tr-evidence-row { display: flex; gap: 6px; margin-top: 6px; }
.tr-thumb { width: 52px; height: 52px; }
.tr-thumb img { width: 100%; height: 100%; object-fit: cover; border-radius: 7px; }
</style>