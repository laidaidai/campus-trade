<template>
  <BaseDialog
    :visible="visible"
    title="订单详情"
    kicker="订单"
    size="lg"
    :subtitle="order.id ? `${getStatusText(order.status)} · ${isBuyer ? '我是买家' : '我是卖家'}` : ''"
    @close="handleClose"
  >
    <div v-if="order.id" class="od">
      <section class="od-hero">
        <div class="od-thumb">
          <img :src="getImageUrl(order.product_image)" :alt="order.product_title" />
        </div>
        <div class="od-hero-main">
          <h3 class="od-title">{{ order.product_title }}</h3>
          <p class="od-price">¥{{ formatPrice(order.price) }}</p>
          <p class="od-hero-meta">
            <span>{{ isMeetup ? '校园面交' : '邮寄配送' }}</span>
            <i aria-hidden="true"></i>
            <span>{{ isMeetup ? (order.meetup_place || '地点待定') : '送货上门' }}</span>
          </p>
        </div>
        <span class="od-status" :class="`is-${order.status}`">
          <i aria-hidden="true"></i>{{ getStatusText(order.status) }}
        </span>
      </section>

      <section class="od-facts" :class="{ 'is-shipping': !isMeetup }">
        <div v-if="isMeetup" class="od-fact">
          <span class="od-fact-label">面交地点</span>
          <strong>{{ order.meetup_place || '待约定' }}</strong>
        </div>
        <div v-if="isMeetup" class="od-fact">
          <span class="od-fact-label">面交时间</span>
          <strong>{{ order.meetup_time || '待约定' }}</strong>
        </div>
        <div v-else class="od-fact od-fact--wide">
          <span class="od-fact-label">收货信息</span>
          <strong>{{ order.address_name || '未填写' }}<em v-if="order.address_phone">{{ order.address_phone }}</em></strong>
          <p>{{ order.address_full || order.address_detail || '未填写收货地址' }}</p>
        </div>
        <div class="od-fact">
          <span class="od-fact-label">订单编号</span>
          <strong class="od-mono">#{{ String(order.id).padStart(6, '0') }}</strong>
        </div>
      </section>

      <section class="od-block">
        <div class="od-block-head">
          <h4>订单进度</h4>
          <span class="od-block-hint">按时间顺序</span>
        </div>
        <ol class="od-timeline">
          <li
            v-for="(step, i) in timeline"
            :key="`${step.label}-${i}`"
            :class="{ 'is-pending': step.pending, 'is-danger': step.tone === 'danger' }"
          >
            <span class="od-timeline-dot" aria-hidden="true"></span>
            <div class="od-timeline-copy">
              <strong>{{ step.label }}</strong>
              <span>{{ step.time ? formatTime(step.time) : '等待中' }}</span>
            </div>
          </li>
        </ol>
      </section>

      <section v-if="handoverVisible" class="od-block od-handover">
        <div class="od-block-head">
          <h4>双向确认</h4>
          <span class="od-block-hint">双方确认后订单才完成</span>
        </div>
        <div class="od-handover-grid">
          <div class="od-handover-item" :class="{ 'is-done': !!order.buyer_received_at }">
            <span>买家确认收货{{ isMeetup ? ' / 面交' : '' }}</span>
            <strong>{{ order.buyer_received_at ? formatTime(order.buyer_received_at) : '待确认' }}</strong>
          </div>
          <div class="od-handover-item" :class="{ 'is-done': !!order.seller_delivered_at }">
            <span>卖家确认交付</span>
            <strong>{{ order.seller_delivered_at ? formatTime(order.seller_delivered_at) : '待确认' }}</strong>
          </div>
        </div>
        <p v-if="order.status !== 'completed'" class="od-handover-hint">
          平台不代管交易款，请双方在线下钱货两清后各自确认；单方确认不会自动完成订单，超时将提醒管理员核实。
        </p>
      </section>

      <section v-if="handoverVisible" class="od-block od-tx-evidence">
        <div class="od-block-head">
          <h4>交易凭证</h4>
          <button
            type="button"
            class="od-export-btn"
            :disabled="evidenceExporting"
            @click="exportPack"
          >
            {{ evidenceExporting ? '生成中…' : '导出证据包 PDF' }}
          </button>
        </div>
        <p class="od-tx-hint">转账截图、面交照片等，双方均可上传，每单最多 6 张；只增不删，将作为纠纷裁决与证据包的依据。</p>
        <div v-if="evidenceList.length" class="od-tx-list">
          <figure v-for="item in evidenceList" :key="item.id" class="od-tx-item">
            <a :href="getImageUrl(item.image_url)" target="_blank" rel="noopener" :aria-label="`查看交易凭证 ${item.id}`">
              <img :src="getImageUrl(item.image_url)" alt="" loading="lazy" />
            </a>
            <figcaption>
              <b>{{ Number(item.uploader_id) === currentUserId ? '我' : (item.uploader_name || '对方') }}</b>
              <span>{{ formatTime(item.created_at) }}</span>
              <em v-if="item.note">{{ item.note }}</em>
            </figcaption>
          </figure>
        </div>
        <p v-else class="od-tx-empty">还没有凭证，建议钱货交接后立即上传留证。</p>
        <div v-if="canUploadEvidence" class="od-tx-upload">
          <input
            v-model="evidenceNote"
            type="text"
            maxlength="100"
            class="od-tx-note"
            placeholder="凭证备注（选填，如：微信转账截图）"
          />
          <label class="btn btn-secondary od-tx-upload-btn" :class="{ 'is-loading': evidenceUploading }">
            {{ evidenceUploading ? '上传中…' : `上传凭证（${evidenceList.length}/6）` }}
            <input type="file" accept="image/*" multiple hidden :disabled="evidenceUploading" @change="uploadOrderEvidence" />
          </label>
        </div>
      </section>

      <section v-if="dispute" class="od-block od-dispute">
        <div class="od-block-head">
          <h4>平台介入</h4>
          <span class="od-dispute-status" :class="`is-${dispute.status}`">
            <i aria-hidden="true"></i>{{ disputeStatusLabel }}
          </span>
        </div>

        <div class="od-dispute-meta">
          <span>{{ disputeReasonLabel }}</span>
          <span>{{ dispute.initiator_id === currentUserId ? '由我发起' : `由${dispute.initiator_name || '对方'}发起` }}</span>
          <span>{{ formatTime(dispute.created_at) }}</span>
        </div>

        <p v-if="disputeLockHint" class="od-dispute-lock">{{ disputeLockHint }}</p>

        <div v-if="dispute.attachments?.length" class="od-evidence-row">
          <a
            v-for="(url, i) in dispute.attachments"
            :key="`init-${i}`"
            :href="getImageUrl(url)"
            target="_blank"
            rel="noopener"
            class="od-evidence-thumb"
            :aria-label="`查看纠纷凭证 ${i + 1}`"
          >
            <img :src="getImageUrl(url)" alt="" loading="lazy" />
          </a>
        </div>

        <div v-if="dispute.resolution_label || dispute.resolution_note" class="od-dispute-result">
          <span class="od-fact-label">平台处理结果</span>
          <strong>{{ resolutionLabel || '已处理' }}</strong>
          <p v-if="dispute.resolution_note">{{ dispute.resolution_note }}</p>
          <p v-if="offlineResolution" class="od-dispute-offline">平台只记录处理结论，不代管交易款；退款 / 退货 / 补偿请按结论与对方线下完成。</p>
        </div>

        <div v-if="fulfillmentVisible" class="od-fulfill">
          <span class="od-fact-label">裁决履行</span>
          <div class="od-fulfill-head">
            <strong :class="`is-${dispute.fulfillment_status}`">{{ fulfillmentStatusLabel }}</strong>
            <span v-if="dispute.fulfillment_deadline && ['pending', 'overdue'].includes(dispute.fulfillment_status)">
              履行期限 {{ formatTime(dispute.fulfillment_deadline) }}
            </span>
          </div>
          <p class="od-fulfill-note">{{ fulfillmentNote }}</p>
          <div v-if="canClaimFulfillment || canConfirmFulfillment" class="od-fulfill-actions">
            <button
              v-if="canClaimFulfillment"
              type="button"
              class="btn btn-primary"
              :disabled="fulfillmentLoading"
              @click="claimMyFulfillment"
            >
              {{ fulfillmentLoading ? '提交中…' : '我已线下履行' }}
            </button>
            <template v-if="canConfirmFulfillment">
              <button
                v-if="!confirmingFulfillment"
                type="button"
                class="btn btn-primary"
                :disabled="fulfillmentLoading"
                @click="confirmingFulfillment = true"
              >
                确认对方已履行
              </button>
              <div v-else class="od-fulfill-confirm">
                <span>请核实已实际收到退款 / 退货 / 补偿后再确认，确认后对方信用等级将回升。</span>
                <button type="button" class="btn btn-primary" :disabled="fulfillmentLoading" @click="confirmOtherFulfillment">
                  {{ fulfillmentLoading ? '确认中…' : '核实无误，确认' }}
                </button>
                <button type="button" class="od-dispute-back" @click="confirmingFulfillment = false">返回</button>
              </div>
            </template>
          </div>
        </div>

        <ol class="od-dispute-thread" aria-label="纠纷沟通记录">
          <li
            v-for="msg in dispute.messages || []"
            :key="msg.id"
            :class="{ 'is-admin': msg.sender_role === 'admin', 'is-me': Number(msg.sender_id) === currentUserId }"
          >
            <div class="od-dispute-msg-head">
              <b>{{ msg.sender_role === 'admin' ? '平台管理员' : msg.sender_name || '用户' }}</b>
              <span>{{ formatTime(msg.created_at) }}</span>
            </div>
            <p>{{ msg.content }}</p>
            <div v-if="msg.attachments?.length" class="od-evidence-row">
              <a
                v-for="(url, i) in msg.attachments"
                :key="`msg-${msg.id}-${i}`"
                :href="getImageUrl(url)"
                target="_blank"
                rel="noopener"
                class="od-evidence-thumb"
                :aria-label="`查看留言凭证 ${i + 1}`"
              >
                <img :src="getImageUrl(url)" alt="" loading="lazy" />
              </a>
            </div>
          </li>
        </ol>

        <div v-if="disputeOpen" class="od-dispute-reply">
          <textarea
            v-model="disputeMessage"
            class="od-textarea"
            rows="2"
            maxlength="500"
            placeholder="补充说明、上传单号等"
          ></textarea>
          <div class="od-evidence-edit">
            <div v-if="disputeMessageAttachments.length" class="od-evidence-row">
              <span v-for="(url, i) in disputeMessageAttachments" :key="`reply-${i}`" class="od-evidence-item">
                <img :src="getImageUrl(url)" alt="" />
                <button type="button" aria-label="移除这张图片" @click="disputeMessageAttachments.splice(i, 1)">×</button>
              </span>
            </div>
            <label v-if="disputeMessageAttachments.length < 3" class="od-evidence-add">
              <input
                type="file"
                accept="image/*"
                multiple
                :disabled="disputeReplyUploading"
                aria-label="上传补充凭证图片"
                @change="uploadDisputeEvidence($event, 'reply')"
              />
              {{ disputeReplyUploading ? '上传中…' : '＋ 凭证图片' }}
            </label>
          </div>
          <div class="od-dispute-reply-foot">
            <button
              type="button"
              class="btn btn-primary"
              :disabled="(!disputeMessage.trim() && disputeMessageAttachments.length === 0) || messageSending || disputeReplyUploading"
              @click="submitDisputeMessage"
            >
              {{ messageSending ? '发送中…' : '发送补充' }}
            </button>
            <template v-if="isDisputeInitiator">
              <button v-if="!confirmingDisputeCancel" type="button" class="od-dispute-cancel" @click="confirmingDisputeCancel = true">
                撤销申请
              </button>
              <div v-else class="od-dispute-confirm">
                <span>撤销后不可再次申请</span>
                <button type="button" class="od-dispute-cancel" :disabled="disputeActionLoading" @click="cancelMyDispute">
                  {{ disputeActionLoading ? '撤销中…' : '确认撤销' }}
                </button>
                <button type="button" class="od-dispute-back" @click="confirmingDisputeCancel = false">返回</button>
              </div>
            </template>
          </div>
        </div>
        <p v-else class="od-dispute-closed">该纠纷已结束，沟通记录仅作留存。</p>
      </section>

      <section v-else-if="canOpenDispute" class="od-block od-dispute-entry">
        <div class="od-block-head">
          <h4>交易遇到问题？</h4>
        </div>
        <p class="od-dispute-entry-copy">协商未果时，可申请平台介入，管理员会在后台受理并同步处理进度。</p>
        <button v-if="!showDisputeForm" type="button" class="btn btn-secondary" @click="showDisputeForm = true">
          申请平台介入
        </button>
        <form v-else class="od-dispute-form" @submit.prevent="submitDispute">
          <label class="od-fact-label" for="dispute-reason">问题类型</label>
          <select id="dispute-reason" v-model="disputeReason" class="od-select">
            <option value="not_received">未收到商品 / 未完成面交</option>
            <option value="not_as_described">商品与描述不符</option>
            <option value="refund">需要退款 / 退货</option>
            <option value="other">其他交易问题</option>
          </select>
          <label class="od-fact-label" for="dispute-description">情况说明</label>
          <textarea
            id="dispute-description"
            v-model="disputeDescription"
            class="od-textarea"
            rows="3"
            maxlength="1000"
            placeholder="请说明时间、问题和已沟通结果（至少 5 字）"
          ></textarea>
          <div class="od-evidence-edit">
            <div v-if="disputeAttachments.length" class="od-evidence-row">
              <span v-for="(url, i) in disputeAttachments" :key="`create-${i}`" class="od-evidence-item">
                <img :src="getImageUrl(url)" alt="" />
                <button type="button" aria-label="移除这张图片" @click="disputeAttachments.splice(i, 1)">×</button>
              </span>
            </div>
            <label v-if="disputeAttachments.length < 3" class="od-evidence-add">
              <input
                type="file"
                accept="image/*"
                multiple
                :disabled="disputeUploading"
                aria-label="上传纠纷凭证图片"
                @change="uploadDisputeEvidence($event, 'create')"
              />
              {{ disputeUploading ? '上传中…' : '＋ 上传物品照片（最多 3 张）' }}
            </label>
          </div>
          <div class="od-dispute-form-foot">
            <span class="od-count">{{ disputeDescription.length }}/1000</span>
            <div class="od-actions">
              <button type="button" class="btn btn-secondary" @click="showDisputeForm = false">取消</button>
              <button type="submit" class="btn btn-primary" :disabled="disputeSending">
                {{ disputeSending ? '提交中…' : '提交申请' }}
              </button>
            </div>
          </div>
        </form>
      </section>

      <section v-if="order.remark" class="od-note">
        <span class="od-fact-label">买家留言</span>
        <p>{{ order.remark }}</p>
      </section>

      <section v-if="order.status === 'completed'" class="od-block od-review">
        <div class="od-block-head">
          <h4>交易评价</h4>
          <span v-if="myReview" class="od-reviewed">已评价</span>
          <span v-else-if="!canReview" class="od-closed">评价已关闭</span>
        </div>

        <div v-if="otherReview" class="od-review-card">
          <div class="od-review-top">
            <span>对方评价</span>
            <span
              v-if="!otherReview.content_hidden"
              class="od-stars"
              :aria-label="`${otherReview.rating} 星`"
            >
              <svg v-for="n in 5" :key="n" viewBox="0 0 24 24" :class="{ on: n <= otherReview.rating }" aria-hidden="true">
                <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z"></path>
              </svg>
            </span>
          </div>
          <template v-if="otherReview.content_hidden">
            <p class="od-muted od-locked">
              {{ lockedReviewHint }}
            </p>
          </template>
          <p v-else-if="otherReview.content">{{ otherReview.content }}</p>
          <p v-else class="od-muted">对方没有留下文字评价</p>
        </div>

        <div v-if="myReview" class="od-review-card">
          <div class="od-review-top">
            <span>我的评价</span>
            <span class="od-stars" :aria-label="`${myReview.rating} 星`">
              <svg v-for="n in 5" :key="n" viewBox="0 0 24 24" :class="{ on: n <= myReview.rating }" aria-hidden="true">
                <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z"></path>
              </svg>
            </span>
          </div>
          <p v-if="myReview.content">{{ myReview.content }}</p>
          <p v-else class="od-muted">你没有留下文字评价</p>
        </div>

        <div v-if="canReview && reviewEnabled" class="od-review-form">
          <p class="od-review-prompt">这次交易怎么样？</p>
          <div class="od-rating" role="radiogroup" aria-label="评分">
            <button
              v-for="star in 5"
              :key="star"
              type="button"
              class="od-star"
              :class="{ on: star <= reviewRating }"
              :aria-label="`${star} 星`"
              :aria-checked="reviewRating === star"
              role="radio"
              @click="reviewRating = star"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z"></path>
              </svg>
            </button>
          </div>
          <textarea
            v-model="reviewContent"
            class="od-textarea"
            rows="3"
            maxlength="200"
            placeholder="说说这次交易的感受"
          ></textarea>
          <div class="od-review-actions">
            <span class="od-count">{{ reviewContent.length }}/200</span>
            <span v-if="reviewRating === 0" id="review-rating-hint" class="od-rating-hint" role="status">请先选择星级</span>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="reviewRating === 0 || reviewSubmitting"
              :aria-describedby="reviewRating === 0 ? 'review-rating-hint' : undefined"
              @click="submitReview"
            >
              {{ reviewSubmitting ? '提交中…' : '提交评价' }}
            </button>
          </div>
          <p class="od-review-hint">订单完成 3 天内可评价；双方互评后即可互相查看，满 3 天后对所有人公开，逾期不可再提交。</p>
        </div>

        <p v-else-if="canReview && !reviewEnabled" class="od-review-hint od-review-hint--closed">
          平台暂时关闭了交易评价，请稍后再试。
        </p>
        <p v-else-if="!myReview" class="od-review-hint od-review-hint--closed">
          评价期已于 {{ formatTime(reviewState.deadline_at) }} 结束，不能再提交评价。
        </p>
        <p v-else-if="!reviewState.revealed" class="od-review-hint">
          你的评价已提交；双方互评后即可互相查看，订单完成满 3 天后对所有人公开。
        </p>
      </section>
    </div>

    <template v-if="confirmingAction || canCancel || canConfirm || canShip || canComplete || canDeliver" #footer>
      <div v-if="confirmingAction" class="od-confirm">
        <p>{{ confirmCopy.text }}</p>
        <div v-if="needRiskAck" class="od-risk">
          <strong>线下交易风险告知</strong>
          <ul>
            <li>平台不提供线上付款与资金托管，交易款由双方线下自行交付。</li>
            <li>面交请先验货后付款；邮寄请警惕「先付款后发货」的要求。</li>
            <li>请保留转账记录、聊天记录与面交 / 收货凭证。</li>
            <li>出现问题可申请平台介入：平台依据凭证裁决并记录信用处理，但不承诺追回款项。</li>
          </ul>
          <label class="od-risk-check">
            <input v-model="riskAckChecked" type="checkbox" />
            <span>我已阅读并知晓以上风险，确认本次交易已真实完成</span>
          </label>
        </div>
        <div class="od-actions">
          <button type="button" class="btn btn-secondary" @click="confirmingAction = null">返回</button>
          <button type="button" class="btn btn-primary" :disabled="actionLoading || (needRiskAck && !riskAckChecked)" @click="performAction()">
            {{ actionLoading ? '处理中…' : confirmCopy.label }}
          </button>
        </div>
      </div>
      <div v-else class="od-actions">
        <button v-if="canCancel" type="button" class="btn btn-secondary" @click="requestAction('cancelled')">
          取消订单
        </button>
        <button v-if="canConfirm" type="button" class="btn btn-primary" @click="requestAction('confirmed')">
          确认订单
        </button>
        <button v-if="canShip" type="button" class="btn btn-primary" @click="requestAction('shipped')">
          标记发货
        </button>
        <button v-if="canDeliver" type="button" class="btn btn-primary" @click="requestAction('delivered')">
          {{ isMeetup ? '确认已交付' : '确认已送达' }}
        </button>
        <button v-if="canComplete" type="button" class="btn btn-primary" @click="requestAction('completed')">
          {{ isMeetup ? '确认已面交' : '确认收货' }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup>
import { ref, computed, watch, onUnmounted } from 'vue'
import BaseDialog from '@/components/ui/BaseDialog.vue'
import { getImageUrl } from '@/config'
import { uploadSingleImage } from '@/api/upload'
import { formatPrice } from '@/utils/price'
import { useUserStore } from '@/stores/user'
import { useFeatureStore } from '@/stores/feature'
import {
  getOrderById,
  updateOrderStatus,
  cancelOrder,
  createReview,
  createDispute,
  sendDisputeMessage,
  cancelDispute,
  ackOrderRisk,
  addOrderEvidence,
  downloadEvidencePack,
  claimDisputeFulfillment,
  confirmDisputeFulfillment
} from '@/api/order'
import toast from '@/utils/toast'

const props = defineProps({
  visible: {
    type: Boolean,
    default: false
  },
  order: {
    type: Object,
    required: true
  }
})

const emit = defineEmits(['close', 'updated'])

const userStore = useUserStore()
const featureStore = useFeatureStore()
const reviewEnabled = computed(() => featureStore.isEnabled('review'))
const currentOrder = ref(null)
const reviewRating = ref(0)
const reviewContent = ref('')
const reviewSubmitting = ref(false)
const actionLoading = ref(false)
const confirmingAction = ref(null)
const showDisputeForm = ref(false)
const disputeReason = ref('not_received')
const disputeDescription = ref('')
const disputeAttachments = ref([])
const disputeUploading = ref(false)
const disputeSending = ref(false)
const disputeMessage = ref('')
const disputeMessageAttachments = ref([])
const disputeReplyUploading = ref(false)
const messageSending = ref(false)
const confirmingDisputeCancel = ref(false)
const disputeActionLoading = ref(false)
const fulfillmentLoading = ref(false)
const confirmingFulfillment = ref(false)
const riskAckChecked = ref(false)
const evidenceUploading = ref(false)
const evidenceExporting = ref(false)
const evidenceNote = ref('')

watch(
  () => props.order,
  (value) => {
    currentOrder.value = value ? { ...value, reviews: value.reviews || [] } : null
    reviewRating.value = 0
    reviewContent.value = ''
    confirmingAction.value = null
    showDisputeForm.value = false
    disputeReason.value = 'not_received'
    disputeDescription.value = ''
    disputeAttachments.value = []
    disputeMessage.value = ''
    disputeMessageAttachments.value = []
    confirmingDisputeCancel.value = false
    confirmingFulfillment.value = false
    riskAckChecked.value = false
    evidenceNote.value = ''
  },
  { immediate: true, deep: true }
)

const order = computed(() => currentOrder.value || {})
const currentUserId = computed(() => Number(userStore.userInfo?.id))
const isBuyer = computed(() => Number(order.value.buyer_id) === currentUserId.value)
const isSeller = computed(() => Number(order.value.seller_id) === currentUserId.value)
const isMeetup = computed(() => order.value.delivery_mode === 'meetup')

const canCancel = computed(() =>
  (isBuyer.value || isSeller.value) && ['pending', 'confirmed'].includes(order.value.status) &&
  !disputeUnclosed.value && !order.value.buyer_received_at && !order.value.seller_delivered_at
)
const canConfirm = computed(() => isSeller.value && order.value.status === 'pending')
const canShip = computed(() =>
  isSeller.value && order.value.status === 'confirmed' && !isMeetup.value
)
const canComplete = computed(() =>
  isBuyer.value && !disputeUnclosed.value && !order.value.buyer_received_at && (
    (isMeetup.value && order.value.status === 'confirmed') ||
    (!isMeetup.value && order.value.status === 'shipped')
  )
)
const canDeliver = computed(() =>
  isSeller.value && !disputeUnclosed.value && !order.value.seller_delivered_at && (
    (isMeetup.value && order.value.status === 'confirmed') ||
    (!isMeetup.value && order.value.status === 'shipped')
  )
)

// 双向确认 / 交易凭证区：订单确认后到完成期间及完成后均可见
const handoverVisible = computed(() =>
  (isBuyer.value || isSeller.value) && ['confirmed', 'shipped', 'completed'].includes(order.value.status)
)
const evidenceList = computed(() => order.value.evidence || [])
const canUploadEvidence = computed(() => handoverVisible.value && evidenceList.value.length < 6)

const dispute = computed(() => order.value.dispute || null)
// 未结案（含裁决后申诉期）：订单不可完成 / 取消，与后端门禁一致
const disputeUnclosed = computed(() =>
  ['open', 'processing', 'resolved', 'rejected'].includes(dispute.value?.status)
)
const disputeStatusLabel = computed(() => ({
  open: '待受理',
  processing: '处理中',
  resolved: '已裁决 · 申诉期',
  rejected: '未支持 · 申诉期',
  cancelled: '已撤销',
  closed: '已结案'
}[dispute.value?.status] || '处理中'))
const disputeLockHint = computed(() => {
  const status = dispute.value?.status
  if (status === 'open' || status === 'processing') {
    return '纠纷处理期间商品已暂停交易，订单需待结案后才能确认完成或取消。'
  }
  if (status === 'resolved' || status === 'rejected') {
    return dispute.value?.appeal_deadline
      ? `裁决申诉期至 ${formatTime(dispute.value.appeal_deadline)}，期满无异议自动结案并解除订单与商品限制。`
      : '裁决申诉期内，期满无异议自动结案并解除订单与商品限制。'
  }
  return ''
})
const disputeReasonLabel = computed(() => ({
  not_received: '未收到商品 / 未完成面交',
  not_as_described: '商品与描述不符',
  refund: '需要退款 / 退货',
  other: '其他交易问题'
}[dispute.value?.reason] || '交易问题'))
const resolutionLabel = computed(() => ({
  refund: '退款 / 退货',
  return: '退货退款',
  compensate: '部分补偿',
  no_action: '维持原交易',
  other: '其他处理'
}[dispute.value?.resolution] || ''))
const offlineResolution = computed(() => ['refund', 'return', 'compensate'].includes(String(dispute.value?.resolution || '')))
const disputeOpen = computed(() => ['open', 'processing'].includes(dispute.value?.status))
const isDisputeInitiator = computed(() => Number(dispute.value?.initiator_id) === currentUserId.value)

// ===== 裁决履行跟踪 =====
const fulfillmentVisible = computed(() =>
  !!dispute.value && dispute.value.fulfillment_status && dispute.value.fulfillment_status !== 'none'
)
const isLiableParty = computed(() => Number(dispute.value?.liable_user_id) === currentUserId.value)
const fulfillmentStatusLabel = computed(() => ({
  pending: isLiableParty.value ? '待我履行' : '待对方履行',
  claimed: isLiableParty.value ? '已标记履行，待对方确认' : '对方已标记履行，待我核实',
  confirmed: '履行已确认',
  overdue: isLiableParty.value ? '超期未履行（已计入信用）' : '对方超期未履行'
}[dispute.value?.fulfillment_status] || ''))
const fulfillmentNote = computed(() => {
  const s = dispute.value?.fulfillment_status
  if (s === 'pending') {
    return isLiableParty.value
      ? '请按裁决在期限内与对方线下完成退款 / 退货 / 补偿，保留转账或交接凭证，完成后点击下方按钮标记。超期未履行将影响信用等级。'
      : '对方需在期限内按裁决线下履行。平台不代管交易款，请以实际到账 / 交接为准。'
  }
  if (s === 'claimed') {
    return isLiableParty.value
      ? '已通知对方核实。对方或管理员确认后，履行记录将计入信用档案；若被驳回请继续履行。'
      : '请核实实际到账或交接情况后再确认；确认后对方信用等级将按规则回升。如未履行请勿确认。'
  }
  if (s === 'overdue') {
    return isLiableParty.value
      ? '裁决义务已超期并计入信用记录。尽快线下履行并标记，经对方或管理员确认后信用等级可回升。'
      : '对方未按期履行，已计入对方信用记录。如对方后续履行，请以实际情况核实确认。'
  }
  if (s === 'confirmed') return '裁决义务已履行并获确认，记录已计入双方交易档案。'
  return ''
})
const canClaimFulfillment = computed(() =>
  fulfillmentVisible.value && isLiableParty.value && ['pending', 'overdue'].includes(dispute.value?.fulfillment_status)
)
const canConfirmFulfillment = computed(() =>
  fulfillmentVisible.value && !isLiableParty.value && (isBuyer.value || isSeller.value) &&
  dispute.value?.fulfillment_status === 'claimed'
)
const claimMyFulfillment = async () => {
  if (!dispute.value || fulfillmentLoading.value) return
  fulfillmentLoading.value = true
  try {
    await claimDisputeFulfillment(order.value.id, dispute.value.id)
    toast.success('已标记履行，等待对方或管理员确认')
    await refreshOrder()
    emit('updated')
  } catch (error) {
    toast.error(error.response?.data?.message || '标记失败，请稍后重试')
  } finally {
    fulfillmentLoading.value = false
  }
}
const confirmOtherFulfillment = async () => {
  if (!dispute.value || fulfillmentLoading.value) return
  fulfillmentLoading.value = true
  try {
    await confirmDisputeFulfillment(order.value.id, dispute.value.id)
    toast.success('已确认履行完成')
    confirmingFulfillment.value = false
    await refreshOrder()
    emit('updated')
  } catch (error) {
    toast.error(error.response?.data?.message || '确认失败，请稍后重试')
  } finally {
    fulfillmentLoading.value = false
  }
}
const canOpenDispute = computed(() =>
  !dispute.value && ['confirmed', 'shipped', 'completed'].includes(order.value.status)
)

const myReview = computed(() =>
  order.value.reviews?.find(review => Number(review.reviewer_id) === currentUserId.value) || null
)
const otherReview = computed(() =>
  order.value.reviews?.find(review => Number(review.reviewer_id) !== currentUserId.value) || null
)
const reviewState = computed(() => order.value.review_state || {
  started: false,
  window_open: false,
  can_submit: false,
  mutual: false,
  revealed: false,
  deadline_at: null,
  reveal_at: null
})
const canReview = computed(() =>
  order.value.status === 'completed' && reviewState.value.can_submit && !myReview.value
)
const lockedReviewHint = computed(() => '订单完成满 3 天后可见')

const timeline = computed(() => {
  const list = [{
    label: isBuyer.value ? '买家发起交易' : '卖家收到交易请求',
    time: order.value.created_at
  }]
  if (order.value.cancelled_at) {
    list.push({ label: '订单已取消', time: order.value.cancelled_at, tone: 'danger' })
    return list
  }
  if (order.value.confirmed_at) {
    list.push({
      label: isMeetup.value ? '卖家确认面交' : '卖家确认订单',
      time: order.value.confirmed_at
    })
  } else {
    list.push({ label: '等待卖家确认', time: null, pending: true })
  }
  if (!isMeetup.value && order.value.shipped_at) {
    list.push({ label: '卖家已发货', time: order.value.shipped_at })
  }
  if (order.value.buyer_received_at) {
    list.push({ label: '买家确认收货 / 面交', time: order.value.buyer_received_at })
  }
  if (order.value.seller_delivered_at) {
    list.push({ label: '卖家确认交付', time: order.value.seller_delivered_at })
  }
  if (order.value.completed_at) {
    list.push({
      label: isMeetup.value ? '面交完成' : '交易完成',
      time: order.value.completed_at
    })
  } else {
    list.push({
      label: '等待双方确认收货 / 交付',
      time: null,
      pending: true
    })
  }
  return list
})

const confirmCopy = computed(() => {
  if (confirmingAction.value === 'cancelled') {
    return { text: '取消后商品会重新上架，确定取消这笔订单？', label: '确认取消' }
  }
  if (confirmingAction.value === 'delivered') {
    return {
      text: isMeetup.value
        ? '确认已当面交付商品并收到货款？买家确认收货后订单才会完成。'
        : '确认商品已送达买家？买家确认收货后订单才会完成。',
      label: isMeetup.value ? '确认已交付' : '确认已送达'
    }
  }
  return {
    text: isMeetup.value
      ? '确认已完成面交、钱货两清？卖家确认交付后订单才会完成。'
      : '确认已收到商品？卖家确认交付后订单才会完成。',
    label: isMeetup.value ? '确认已面交' : '确认收货'
  }
})

// 完成交易前必须勾选线下交易风险告知（老订单未确认过风险时同样补确认）
const needRiskAck = computed(() => confirmingAction.value === 'completed' && !order.value.risk_ack_at)

const getStatusText = (status) => {
  const statusMap = {
    'pending': '待卖家确认',
    'confirmed': isMeetup.value ? '待面交' : '待发货',
    'paid': '已确认',
    'shipped': '已发货',
    'completed': '已完成',
    'cancelled': '已取消'
  }
  return statusMap[status] || status
}

const ratingStars = (rating) => {
  const value = Math.max(0, Math.min(5, Number(rating) || 0))
  return '★'.repeat(value) + '☆'.repeat(5 - value)
}

const formatTime = (time) => {
  if (!time) return '-'
  const date = new Date(time)
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

const handleClose = () => {
  emit('close')
}

const refreshOrder = async () => {
  const response = await getOrderById(order.value.id)
  if (response?.success && response.data) {
    currentOrder.value = { ...response.data, reviews: response.data.reviews || [] }
  }
}

const performAction = async (status = confirmingAction.value) => {
  if (!status || actionLoading.value) return
  actionLoading.value = true
  try {
    if (status === 'cancelled') {
      await cancelOrder(order.value.id)
      toast.success('订单已取消')
    } else {
      if (status === 'completed' && !order.value.risk_ack_at) {
        if (!riskAckChecked.value) {
          toast.error('请先阅读并勾选确认线下交易风险提示')
          actionLoading.value = false
          return
        }
        await ackOrderRisk(order.value.id)
      }
      const res = await updateOrderStatus(order.value.id, status)
      if (status === 'completed' || status === 'delivered') {
        toast.success(res?.message || (status === 'completed' ? '已确认收货' : '已确认交付'))
      } else {
        const messages = {
          confirmed: '订单已确认',
          shipped: '已标记发货'
        }
        toast.success(messages[status] || '订单状态已更新')
      }
    }
    confirmingAction.value = null
    emit('updated')
    try {
      await refreshOrder()
    } catch (refreshError) {
      console.error('刷新订单详情失败:', refreshError)
      toast.error('操作已完成，请重新打开订单查看最新状态')
      handleClose()
    }
  } catch (error) {
    toast.error(error.response?.data?.message || '操作失败，请稍后重试')
  } finally {
    actionLoading.value = false
  }
}

const requestAction = (status) => {
  if (status === 'cancelled' || status === 'completed' || status === 'delivered') {
    riskAckChecked.value = false
    confirmingAction.value = status
    return
  }
  performAction(status)
}

const uploadOrderEvidence = async (event) => {
  const files = Array.from(event.target.files || [])
  event.target.value = ''
  if (!files.length || evidenceUploading.value) return
  const remain = Math.max(0, 6 - evidenceList.value.length)
  const picked = files.slice(0, remain)
  if (!picked.length) {
    toast.error('每单最多上传 6 张凭证，已达上限')
    return
  }
  evidenceUploading.value = true
  try {
    for (const file of picked) {
      const res = await uploadSingleImage(file, 'products')
      const url = res?.data?.url
      if (!url) throw new Error('上传失败')
      await addOrderEvidence(order.value.id, { image_url: url, note: evidenceNote.value.trim() })
    }
    evidenceNote.value = ''
    toast.success('凭证已上传，双方可见且不可删除')
    emit('updated')
    await refreshOrder()
  } catch (error) {
    toast.error(error.response?.data?.message || '凭证上传失败，请稍后重试')
  } finally {
    evidenceUploading.value = false
  }
}

const exportPack = async () => {
  if (evidenceExporting.value) return
  evidenceExporting.value = true
  try {
    const blob = await downloadEvidencePack(order.value.id)
    if (blob?.type?.includes('application/json')) {
      const text = JSON.parse(await blob.text())
      throw { response: { data: text } }
    }
    const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `campus-trade-order-${order.value.id}-evidence.pdf`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    toast.success('证据包已开始下载')
  } catch (error) {
    toast.error(error.response?.data?.message || '导出证据包失败，请稍后重试')
  } finally {
    evidenceExporting.value = false
  }
}

const uploadDisputeEvidence = async (event, kind) => {
  const files = Array.from(event.target.files || [])
  event.target.value = ''
  if (!files.length) return
  const target = kind === 'reply' ? disputeMessageAttachments : disputeAttachments
  const loading = kind === 'reply' ? disputeReplyUploading : disputeUploading
  const remain = Math.max(0, 3 - target.value.length)
  const picked = files.slice(0, remain)
  if (!picked.length) return
  loading.value = true
  try {
    for (const file of picked) {
      const res = await uploadSingleImage(file, 'products')
      const url = res?.data?.url
      if (url) target.value = [...target.value, url]
    }
  } catch (error) {
    toast.error(error.response?.data?.message || '图片上传失败，请重试')
  } finally {
    loading.value = false
  }
}

const submitDispute = async () => {
  const description = disputeDescription.value.trim()
  if (description.length < 5 || disputeSending.value) {
    if (description.length < 5) toast.error('请至少填写 5 个字说明情况')
    return
  }
  disputeSending.value = true
  try {
    await createDispute(order.value.id, {
      reason: disputeReason.value,
      description,
      attachments: disputeAttachments.value
    })
    toast.success('平台介入申请已提交')
    showDisputeForm.value = false
    disputeDescription.value = ''
    disputeAttachments.value = []
    await refreshOrder()
    emit('updated')
  } catch (error) {
    toast.error(error.response?.data?.message || '提交失败，请稍后重试')
  } finally {
    disputeSending.value = false
  }
}

const submitDisputeMessage = async () => {
  const content = disputeMessage.value.trim()
  if ((!content && !disputeMessageAttachments.value.length) || !dispute.value || messageSending.value) return
  messageSending.value = true
  try {
    await sendDisputeMessage(order.value.id, dispute.value.id, content, disputeMessageAttachments.value)
    disputeMessage.value = ''
    disputeMessageAttachments.value = []
    await refreshOrder()
    emit('updated')
  } catch (error) {
    toast.error(error.response?.data?.message || '发送失败，请稍后重试')
  } finally {
    messageSending.value = false
  }
}

const cancelMyDispute = async () => {
  if (!dispute.value || disputeActionLoading.value) return
  disputeActionLoading.value = true
  try {
    await cancelDispute(order.value.id, dispute.value.id)
    toast.success('纠纷已撤销')
    confirmingDisputeCancel.value = false
    await refreshOrder()
    emit('updated')
  } catch (error) {
    toast.error(error.response?.data?.message || '撤销失败，请稍后重试')
  } finally {
    disputeActionLoading.value = false
  }
}

const submitReview = async () => {
  if (reviewRating.value === 0 || reviewSubmitting.value) return
  reviewSubmitting.value = true
  try {
    await createReview(order.value.id, {
      rating: reviewRating.value,
      content: reviewContent.value.trim()
    })
    toast.success('评价已提交')
    reviewRating.value = 0
    reviewContent.value = ''
    await refreshOrder()
    emit('updated')
  } catch (error) {
    toast.error(error.response?.data?.message || '提交评价失败')
  } finally {
    reviewSubmitting.value = false
  }
}
</script>

<style scoped>
.od {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.od-hero {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr) auto;
  align-items: center;
  gap: 18px;
  padding: 16px;
  background: var(--cream-1);
  border-radius: 20px;
}

.od-thumb {
  width: 92px;
  height: 92px;
  overflow: hidden;
  background: var(--cream-2);
  border-radius: 15px;
}

.od-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.od-hero-main { min-width: 0; }

.od-title {
  margin: 0;
  color: var(--ink);
  font-size: 17px;
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: -0.012em;
}

.od-price {
  margin: 5px 0 0;
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 22px;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.03em;
}

.od-hero-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 7px 0 0;
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.4;
}

.od-hero-meta i {
  width: 3px;
  height: 3px;
  background: var(--cream-4);
  border-radius: 50%;
}

.od-status {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  align-self: flex-start;
  padding: 7px 12px;
  background: var(--card);
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.od-status i {
  width: 6px;
  height: 6px;
  background: var(--cream-4);
  border-radius: 50%;
}

.od-status.is-pending { color: var(--warn-text); }
.od-status.is-pending i { background: currentColor; }
.od-status.is-confirmed,
.od-status.is-shipped { color: var(--text-2); }
.od-status.is-confirmed i,
.od-status.is-shipped i { background: var(--ink); }
.od-status.is-completed { color: var(--success); }
.od-status.is-completed i { background: currentColor; }
.od-status.is-cancelled { color: var(--text-3); }
.od-status.is-cancelled i { background: var(--cream-4); }

.od-facts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.od-facts.is-shipping { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); }

.od-fact {
  min-width: 0;
  padding: 14px 16px;
  background: var(--cream-1);
  border-radius: 16px;
}

.od-fact-label {
  display: block;
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.od-fact strong {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-top: 6px;
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 650;
  line-height: 1.45;
  word-break: break-word;
}

.od-fact em {
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 11.5px;
  font-style: normal;
  font-weight: 500;
}

.od-fact p {
  margin: 4px 0 0;
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.55;
  word-break: break-word;
}

.od-mono {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
}

.od-block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.od-block-head h4 {
  margin: 0;
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 700;
  letter-spacing: -0.005em;
}

.od-block-hint {
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.od-timeline {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 0;
  padding: 2px 0 2px 2px;
  list-style: none;
}

.od-timeline li {
  position: relative;
  display: grid;
  grid-template-columns: 12px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.od-timeline li:not(:last-child)::before {
  content: "";
  position: absolute;
  top: 14px;
  bottom: -14px;
  left: 5px;
  width: 1px;
  background: var(--line);
}

.od-timeline-dot {
  width: 8px;
  height: 8px;
  margin-top: 5px;
  margin-left: 1px;
  background: var(--ink);
  border: 2px solid var(--card);
  border-radius: 50%;
  box-shadow: 0 0 0 1px var(--cream-4);
}

.od-timeline li.is-pending .od-timeline-dot {
  background: var(--card);
  box-shadow: 0 0 0 1.5px var(--line-strong);
}

.od-timeline li.is-danger .od-timeline-dot {
  background: var(--danger);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--danger) 30%, transparent);
}

.od-timeline-copy {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.od-timeline-copy strong {
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}

.od-timeline-copy span {
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 10.5px;
  white-space: nowrap;
}

.od-timeline li.is-pending .od-timeline-copy strong { color: var(--text-3); font-weight: 500; }
.od-timeline li.is-danger .od-timeline-copy strong { color: var(--danger); }

.od-note {
  padding: 14px 16px;
  background: var(--cream-1);
  border-radius: 16px;
}

.od-note p {
  margin: 6px 0 0;
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}

.od-rating-hint {
  margin-right: auto;
  color: var(--text-3);
  font-size: 11.5px;
}

.od-review-card {
  padding: 14px 16px;
  background: var(--cream-1);
  border-radius: 16px;
}

.od-review-card + .od-review-card,
.od-review-card + .od-review-form,
.od-review-form {
  margin-top: 10px;
}

.od-review-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.od-review-top > span:first-child {
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 600;
}

.od-review-card p {
  margin: 8px 0 0;
  color: var(--ink);
  font-size: 13px;
  line-height: 1.65;
  word-break: break-word;
}

.od-review-card p.od-muted { color: var(--text-4); }

.od-stars { display: inline-flex; gap: 2px; }

.od-stars svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: var(--line-strong);
  stroke-width: 1.6;
  stroke-linejoin: round;
}

.od-stars svg.on {
  fill: var(--primary);
  stroke: var(--primary);
}

.od-reviewed,
.od-closed {
  padding: 4px 9px;
  background: var(--cream-1);
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-size: 10.5px;
  font-weight: 600;
}

.od-closed { color: var(--text-4); }

.od-review-card p.od-locked {
  padding: 9px 11px;
  background: var(--card);
  border-radius: 10px;
  color: var(--text-3);
  font-size: 12px;
}

.od-review-hint {
  margin: 9px 0 0;
  color: var(--text-4);
  font-size: 11px;
  line-height: 1.55;
}

.od-review-hint--closed { margin-top: 2px; }

.od-review-form {
  padding: 18px;
  background: var(--cream-1);
  border-radius: 18px;
}

.od-review-prompt {
  margin: 0 0 10px;
  color: var(--ink);
  font-size: 13px;
  font-weight: 650;
}

.od-rating { display: flex; gap: 4px; }

.od-star {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  padding: 0;
  background: transparent;
  border: 0;
  border-radius: var(--radius-full);
  color: var(--line-strong);
  cursor: pointer;
  transition: transform 0.2s var(--ease-out-expo), color 0.16s var(--fish-ease);
}

.od-star svg {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linejoin: round;
}

.od-star:hover { transform: translateY(-2px) scale(1.06); color: var(--primary); }
.od-star.on { color: var(--primary); }
.od-star.on svg { fill: currentColor; }

.od-textarea {
  width: 100%;
  margin-top: 12px;
  padding: 12px 14px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 13px;
  line-height: 1.6;
  resize: vertical;
  transition: border-color 0.22s var(--fish-ease), box-shadow 0.22s var(--fish-ease);
}

.od-textarea::placeholder { color: var(--text-4); }
.od-textarea:focus {
  outline: none;
  border-color: var(--ink);
  box-shadow: 0 0 0 3px var(--cream-2);
}

.od-review-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
}

.od-count {
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 10px;
}

.od-review-actions .btn { flex: 0 0 auto; min-width: 116px; }

.od-actions {
  display: flex;
  gap: 10px;
  width: 100%;
}

.od-actions .btn { flex: 1; }

.od-confirm { width: 100%; }

.od-confirm p {
  margin: 0 0 12px;
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.6;
}

/* 完成交易前的线下风险告知 */
.od-risk {
  margin: 0 0 12px;
  padding: 11px 13px;
  border: 1.5px solid color-mix(in srgb, var(--warn-text) 45%, var(--line));
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--warn-text) 7%, var(--card));
}

.od-risk strong {
  display: block;
  margin-bottom: 6px;
  color: var(--warn-text);
  font-size: 12.5px;
}

.od-risk ul {
  margin: 0 0 9px;
  padding-left: 17px;
  color: var(--text-2);
  font-size: 11.5px;
  line-height: 1.7;
}

.od-risk-check {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  cursor: pointer;
  color: var(--text-1, var(--ink));
  font-size: 12px;
  line-height: 1.55;
}

.od-risk-check input {
  margin-top: 2px;
  accent-color: var(--primary-2);
}

/* ---------- 平台介入 ---------- */
.od-dispute {
  padding: 16px;
  background: var(--cream-1);
  border-radius: 18px;
}

.od-dispute-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 9px;
  border-radius: var(--radius-full);
  background: var(--card);
  color: var(--text-2);
  font-size: 10.5px;
  font-weight: 650;
  white-space: nowrap;
}

.od-dispute-status i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
}

.od-dispute-status.is-open { color: var(--warn-text); }
.od-dispute-status.is-processing { color: var(--primary-2); }
.od-dispute-status.is-resolved { color: var(--warn-text); }
.od-dispute-status.is-rejected { color: var(--text-3); }
.od-dispute-status.is-cancelled { color: var(--text-3); }
.od-dispute-status.is-closed { color: var(--success); }

.od-dispute-lock {
  margin: 0 0 10px;
  padding: 8px 10px;
  border: 1px dashed color-mix(in srgb, var(--warn-text) 50%, var(--line));
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--warn-text) 7%, var(--card));
  color: var(--warn-text);
  font-size: 11.5px;
  line-height: 1.6;
}

.od-dispute-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin: -2px 0 10px;
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.5;
}

.od-dispute-meta span + span::before {
  content: "·";
  margin-right: 10px;
  color: var(--text-4);
}

.od-dispute-result {
  margin: 0 0 12px;
  padding: 11px 13px;
  background: var(--card);
  border-radius: 13px;
}

.od-dispute-result strong {
  display: block;
  margin-top: 3px;
  color: var(--ink);
  font-size: 13px;
  font-weight: 700;
}

.od-dispute-result p {
  margin: 5px 0 0;
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

/* 双向确认 */
.od-handover-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.od-handover-item {
  padding: 10px 12px;
  border: 1px dashed var(--line-strong);
  border-radius: 12px;
  background: var(--cream-1);
}

.od-handover-item.is-done {
  border-style: solid;
  border-color: color-mix(in srgb, var(--success) 45%, var(--line));
  background: color-mix(in srgb, var(--success) 7%, var(--card));
}

.od-handover-item span {
  display: block;
  font-size: 12px;
  color: var(--text-2);
}

.od-handover-item strong {
  display: block;
  margin-top: 3px;
  font-size: 13px;
}

.od-handover-hint {
  margin: 9px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-2);
}

/* 交易凭证 */
.od-export-btn {
  padding: 5px 11px;
  font-size: 12px;
  color: var(--text-1);
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  cursor: pointer;
}

.od-export-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.od-tx-hint {
  margin: 0 0 10px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-2);
}

.od-tx-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
}

.od-tx-item {
  margin: 0;
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: hidden;
  background: var(--card);
}

.od-tx-item a {
  display: block;
  aspect-ratio: 4 / 3;
  background: var(--cream-1);
}

.od-tx-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.od-tx-item figcaption {
  padding: 7px 9px;
  font-size: 11.5px;
  color: var(--text-2);
}

.od-tx-item figcaption b {
  color: var(--text-1);
  margin-right: 6px;
}

.od-tx-item figcaption em {
  display: block;
  margin-top: 3px;
  font-style: normal;
  word-break: break-word;
}

.od-tx-empty {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-2);
}

.od-tx-upload {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 10px;
  flex-wrap: wrap;
}

.od-tx-note {
  flex: 1;
  min-width: 180px;
  padding: 8px 11px;
  font-size: 12.5px;
  border: 1px solid var(--line-strong);
  border-radius: 10px;
  background: var(--card);
  color: var(--text-1);
}

.od-tx-upload-btn {
  cursor: pointer;
  white-space: nowrap;
}

.od-tx-upload-btn.is-loading {
  opacity: 0.6;
  pointer-events: none;
}

.od-fulfill {
  margin: 0 0 12px;
  padding: 11px 13px;
  background: var(--card);
  border-radius: 13px;
}
.od-fulfill-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  margin-top: 3px;
}
.od-fulfill-head strong { color: var(--ink); font-size: 13px; font-weight: 700; }
.od-fulfill-head strong.is-overdue { color: var(--danger, #b03434); }
.od-fulfill-head strong.is-confirmed { color: var(--success, #2f7d4f); }
.od-fulfill-head span { color: var(--text-3); font-size: 11.5px; font-variant-numeric: tabular-nums; }
.od-fulfill-note {
  margin: 5px 0 0;
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.6;
}
.od-fulfill-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 9px;
}
.od-fulfill-confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.od-fulfill-confirm > span {
  flex-basis: 100%;
  color: var(--text-3);
  font-size: 11.5px;
  line-height: 1.5;
}

.od-dispute-thread {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 230px;
  margin: 0;
  padding: 2px 2px 4px;
  overflow-y: auto;
  list-style: none;
  scrollbar-width: thin;
}

.od-dispute-thread li {
  max-width: 92%;
  padding: 9px 11px;
  background: var(--card);
  border-radius: 13px;
}

.od-dispute-thread li.is-me {
  align-self: flex-end;
  background: var(--cream-2);
}

.od-dispute-thread li.is-admin {
  max-width: 100%;
  background: var(--ink);
  color: var(--cream-1);
}

.od-dispute-msg-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 4px;
}

.od-dispute-msg-head b {
  font-size: 11px;
  font-weight: 700;
}

.od-dispute-msg-head span {
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 9px;
  white-space: nowrap;
}

.od-dispute-thread li.is-admin .od-dispute-msg-head span { color: color-mix(in srgb, var(--cream-1) 58%, transparent); }

.od-dispute-thread li p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.od-dispute-reply {
  margin-top: 12px;
}

.od-dispute-reply .od-textarea { margin-top: 0; }

.od-dispute-reply-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
  margin-top: 9px;
}

.od-dispute-reply-foot .btn {
  min-height: 36px;
  padding: 7px 15px;
  font-size: 12px;
}

.od-dispute-cancel,
.od-dispute-back {
  padding: 4px 0;
  background: transparent;
  border: 0;
  color: var(--text-3);
  font-size: 11.5px;
  cursor: pointer;
}

.od-dispute-cancel:hover { color: var(--danger, #b42318); }

.od-dispute-back:hover { color: var(--ink); }

.od-dispute-confirm {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  color: var(--text-3);
  font-size: 11px;
}

.od-dispute-offline {
  margin: 6px 0 0;
  color: var(--text-3);
  font-size: 11.5px;
  line-height: 1.6;
}

.od-dispute-closed {
  margin: 12px 0 0;
  color: var(--text-3);
  font-size: 11.5px;
  line-height: 1.6;
}

.od-dispute-entry-copy {
  margin: -4px 0 12px;
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.65;
}

.od-dispute-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.od-select {
  width: 100%;
  min-height: 42px;
  padding: 0 38px 0 12px;
  background-color: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 13px;
}

.od-select:focus {
  outline: none;
  border-color: var(--ink);
  box-shadow: 0 0 0 3px var(--cream-2);
}

.od-dispute-form .od-textarea { margin-top: 0; }

.od-dispute-form-foot {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-top: 2px;
}

.od-dispute-form-foot .od-actions { width: auto; }
.od-dispute-form-foot .od-actions .btn { min-width: 92px; flex: 0 0 auto; }

/* 纠纷举证：发起、补充与沟通记录共用一组缩略图 */
.od-evidence-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 10px 0 2px;
}

.od-evidence-thumb,
.od-evidence-item {
  position: relative;
  display: block;
  width: 64px;
  height: 64px;
  overflow: hidden;
  background: var(--cream-1);
  border: 1px solid var(--line);
  border-radius: 10px;
}

.od-evidence-thumb img,
.od-evidence-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.od-evidence-thumb:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

.od-evidence-item button {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 20px;
  height: 20px;
  padding: 0;
  background: rgb(18 18 18 / 72%);
  border: 0;
  border-radius: 999px;
  color: #fff;
  font-size: 13px;
  line-height: 20px;
  cursor: pointer;
}

.od-evidence-edit {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}

.od-evidence-add {
  display: inline-flex;
  align-items: center;
  min-height: 34px;
  padding: 0 12px;
  background: var(--card);
  border: 1px dashed var(--line-strong);
  border-radius: 999px;
  color: var(--text-2);
  font-size: 12px;
  cursor: pointer;
  transition: border-color 0.18s var(--fish-ease), color 0.18s var(--fish-ease);
}

.od-evidence-add:hover { border-color: var(--ink); color: var(--ink); }

.od-evidence-add input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.od-evidence-add:focus-within {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .od { gap: 16px; }

  .od-hero {
    grid-template-columns: 76px minmax(0, 1fr);
    gap: 14px;
    padding: 14px;
    border-radius: 18px;
  }

  .od-thumb { width: 76px; height: 76px; border-radius: 13px; }
  .od-title { font-size: 15.5px; }
  .od-price { font-size: 20px; }
  .od-status { grid-column: 1 / -1; justify-self: start; align-self: center; margin-top: -2px; }

  .od-facts,
  .od-facts.is-shipping { grid-template-columns: 1fr; }

  .od-fact { padding: 12px 14px; border-radius: 14px; }

  .od-timeline-copy { flex-direction: column; gap: 2px; }
  .od-timeline-copy span { font-size: 10px; }

  .od-actions { flex-direction: column; }
  .od-review-actions .btn { min-width: 0; }
  .od-textarea { font-size: 16px; }
  .od-select { font-size: 16px; }
  .od-dispute { padding: 14px; border-radius: 16px; }
  .od-dispute-thread { max-height: 200px; }
  .od-dispute-thread li { max-width: 96%; }
  .od-dispute-form-foot { align-items: stretch; flex-direction: column; }
  .od-dispute-form-foot .od-actions { width: 100%; }
  .od-dispute-form-foot .od-actions .btn { flex: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .od-star { transition: none; }
  .od-star:hover { transform: none; }
}
</style>
