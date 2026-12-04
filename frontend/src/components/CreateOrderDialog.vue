<template>
  <BaseDialog
    :visible="visible"
    title="发起交易"
    kicker="交易请求"
    size="md"
    @close="handleClose"
  >
    <div class="co">
      <section class="co-product">
        <div class="co-thumb">
          <img :src="getImageUrl(product.image)" :alt="product.title" />
        </div>
        <div class="co-product-main">
          <h3>{{ product.title }}</h3>
          <p>¥{{ formatPrice(product.price) }}</p>
        </div>
      </section>

      <section class="co-section">
        <span class="co-label" id="delivery-mode-label">交易方式</span>
        <div class="co-segment" role="group" aria-labelledby="delivery-mode-label">
          <button
            type="button"
            :class="{ active: deliveryMode === 'meetup' }"
            :aria-pressed="deliveryMode === 'meetup'"
            @click="deliveryMode = 'meetup'"
          >
            校园面交
          </button>
          <button
            type="button"
            :class="{ active: deliveryMode === 'shipping' }"
            :aria-pressed="deliveryMode === 'shipping'"
            @click="deliveryMode = 'shipping'"
          >
            邮寄
          </button>
        </div>
      </section>

      <section v-if="deliveryMode === 'meetup'" class="co-section co-fields">
        <div class="co-field">
          <label class="co-label" for="meetup-place">面交地点 *</label>
          <div class="co-chips" role="group" aria-label="常用面交地点">
            <button
              v-for="spot in commonSpots"
              :key="spot"
              type="button"
              :class="{ active: meetupPlace === spot }"
              @click="meetupPlace = meetupPlace === spot ? '' : spot"
            >
              {{ spot }}
            </button>
          </div>
          <input
            id="meetup-place"
            v-model="meetupPlace"
            type="text"
            class="co-input"
            placeholder="或输入具体地点，如「图书馆南门」"
            maxlength="200"
          />
        </div>

        <div class="co-grid">
          <div class="co-field">
            <label class="co-label" for="meetup-date">面交日期</label>
            <select id="meetup-date" v-model="meetupDate" class="co-select">
              <option v-for="d in dateOptions" :key="d.value" :value="d.value">{{ d.label }}</option>
            </select>
          </div>
          <div class="co-field">
            <label class="co-label" for="meetup-slot">时间段</label>
            <select id="meetup-slot" v-model="meetupSlot" class="co-select">
              <option v-for="t in timeSlots" :key="t" :value="t">{{ t }}</option>
            </select>
          </div>
        </div>
      </section>

      <section v-if="deliveryMode === 'shipping'" class="co-section co-fields">
        <div class="co-field">
          <div class="co-label-row">
            <label class="co-label" for="shipping-address-select">收货地址 *</label>
            <button type="button" class="co-text-btn" @click="goToAddressManagement">新增地址</button>
          </div>
          <select
            id="shipping-address-select"
            v-model="selectedAddressId"
            class="co-select"
            @change="handleAddressChange"
          >
            <option :value="null">请选择收货地址</option>
            <option v-for="addr in addresses" :key="addr.id" :value="addr.id">
              {{ formatAddressShort(addr) }}
            </option>
          </select>
        </div>

        <div v-if="selectedAddress" class="co-address">
          <div class="co-address-top">
            <strong>{{ selectedAddress.name }}</strong>
            <span>{{ selectedAddress.phone }}</span>
          </div>
          <p>{{ formatAddressRegion(selectedAddress) }} {{ selectedAddress.detail }}</p>
        </div>

        <div v-if="addresses.length === 0" class="co-empty">
          <p>还没有收货地址</p>
          <button type="button" class="co-text-btn" @click="goToAddressManagement">立即添加</button>
        </div>
      </section>

      <section class="co-section co-field">
        <div class="co-label-row">
          <label class="co-label" for="order-remark-input">买家留言</label>
          <span class="co-count">{{ remark.length }}/200</span>
        </div>
        <textarea
          id="order-remark-input"
          v-model="remark"
          class="co-textarea"
          placeholder="选填，说明购买意向或约定细节"
          rows="3"
          maxlength="200"
        ></textarea>
      </section>

      <section class="co-section">
        <div class="co-risk">
          <strong>线下交易风险告知</strong>
          <ul>
            <li>平台不提供线上付款与资金托管，交易款由双方线下自行交付。</li>
            <li>面交请先验货后付款；邮寄请警惕「先付款后发货」的要求。</li>
            <li>请保留转账记录、聊天记录与面交 / 收货凭证，出现问题可申请平台介入。</li>
            <li>平台依据凭证裁决并记录信用处理，但不承诺追回款项。</li>
          </ul>
          <label class="co-risk-check">
            <input v-model="riskAck" type="checkbox" />
            <span>我已阅读并知晓以上风险，自愿发起本次线下交易</span>
          </label>
        </div>
      </section>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="handleClose">取消</button>
      <button
        type="button"
        class="btn btn-primary"
        :disabled="!canSubmit || submitting"
        @click="handleSubmit"
      >
        {{ submitting ? '发送中…' : '发送交易请求' }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import BaseDialog from '@/components/ui/BaseDialog.vue'
import { getImageUrl } from '@/config'
import { getMyAddresses } from '@/api/address'
import toast from '@/utils/toast'
import { useRouter } from 'vue-router'
import { formatPrice } from '@/utils/price'

const router = useRouter()

const props = defineProps({
  visible: {
    type: Boolean,
    default: false
  },
  product: {
    type: Object,
    required: true
  }
})

const emit = defineEmits(['close', 'submit'])

const addresses = ref([])
const selectedAddressId = ref(null)
const selectedAddress = ref(null)
const deliveryMode = ref('meetup')
const meetupPlace = ref('')
const remark = ref('')
const submitting = ref(false)
const riskAck = ref(false)

/* ---------- 面交时间：日期 + 时间段双下拉，零输入 ---------- */
const meetupDate = ref('')  // 'YYYY-MM-DD'
const meetupSlot = ref('18:00')

const WEEK_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

const dateOptions = computed(() => {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() + i)
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    const weekday = WEEK_NAMES[d.getDay()]
    const prefix = i === 0 ? '今天' : i === 1 ? '明天' : i === 2 ? '后天' : weekday
    return {
      value: `${d.getFullYear()}-${mm}-${dd}`,
      label: i <= 2 ? `${prefix} ${mm}/${dd} ${weekday}` : `${prefix} ${mm}/${dd}`
    }
  })
})

// 08:00–21:30 半小时粒度
const timeSlots = computed(() => {
  const slots = []
  for (let h = 8; h <= 21; h++) {
    const hh = String(h).padStart(2, '0')
    slots.push(`${hh}:00`, `${hh}:30`)
  }
  return slots
})

const composeMeetupTime = () => {
  const d = dateOptions.value.find(item => item.value === meetupDate.value)
  return d ? `${d.label} ${meetupSlot.value}` : ''
}

// 常见面交地点快捷芯片（一键填入，仍可自由输入补充）
const commonSpots = ['图书馆', '教学楼', '食堂', '宿舍楼下', '校门口', '快递驿站']

const canSubmit = computed(() => {
  if (!riskAck.value) return false
  if (deliveryMode.value === 'meetup') {
    return Boolean(meetupPlace.value.trim())
  }
  return Boolean(selectedAddressId.value)
})

// 获取地址列表
const fetchAddresses = async () => {
  try {
    const response = await getMyAddresses()
    if (response.success) {
      addresses.value = response.data
      
      // 默认选择默认地址
      const defaultAddr = addresses.value.find(addr => addr.is_default)
      if (defaultAddr) {
        selectedAddressId.value = defaultAddr.id
        selectedAddress.value = defaultAddr
      }
    }
  } catch (error) {
    console.error('获取地址列表失败:', error)
  }
}

// 省市区拼接：直辖市省=市时只显示一次，避免「北京市北京市朝阳区」
const formatAddressRegion = (addr) => {
  const parts = [addr.province, addr.city, addr.district]
    .map((part) => String(part || '').trim())
    .filter((part, index, list) => part && list.indexOf(part) === index)
  return parts.join(' ')
}

// 格式化地址显示（完整）
const formatAddress = (addr) => {
  return `${formatAddressRegion(addr)} ${addr.detail} (${addr.name} ${addr.phone})`
}

// 格式化地址显示（简短，用于下拉框）
const formatAddressShort = (addr) => {
  return `${addr.name} - ${formatAddressRegion(addr).replace(/\s+/g, '')}`
}

// 地址变更
const handleAddressChange = () => {
  selectedAddress.value = addresses.value.find(addr => addr.id === selectedAddressId.value)
}

// 跳转到地址管理
const goToAddressManagement = () => {
  handleClose()
  router.push('/profile?tab=addresses')
}

// 重置时间选择为默认档（明天 18:00）
const resetMeetupTime = () => {
  meetupDate.value = dateOptions.value[1]?.value ?? dateOptions.value[0]?.value ?? ''
  meetupSlot.value = '18:00'
}

// 提交订单
const handleSubmit = () => {
  if (deliveryMode.value === 'meetup' && !meetupPlace.value.trim()) {
    toast.warning('请填写面交地点')
    return
  }
  if (deliveryMode.value === 'shipping' && !selectedAddressId.value) {
    toast.warning('请选择收货地址')
    return
  }
  if (!riskAck.value) {
    toast.warning('请先阅读并勾选确认线下交易风险提示')
    return
  }

  submitting.value = true

  emit('submit', {
    delivery_mode: deliveryMode.value,
    meetup_place: deliveryMode.value === 'meetup' ? meetupPlace.value.trim() : null,
    meetup_time: deliveryMode.value === 'meetup' ? composeMeetupTime() : null,
    address_id: deliveryMode.value === 'shipping' ? selectedAddressId.value : null,
    address_detail: deliveryMode.value === 'shipping' ? selectedAddress.value : null,
    remark: remark.value
  })

  // 重置状态会在父组件关闭对话框时自动执行
}

// 关闭对话框
const handleClose = () => {
  emit('close')
  // 重置表单
  setTimeout(() => {
    deliveryMode.value = 'meetup'
    selectedAddressId.value = null
    selectedAddress.value = null
    meetupPlace.value = ''
    resetMeetupTime()
    remark.value = ''
    riskAck.value = false
    submitting.value = false
  }, 300)
}

// 监听visible变化
watch(() => props.visible, (newVal) => {
  if (newVal) {
    deliveryMode.value = 'meetup'
    submitting.value = false
    riskAck.value = false
    resetMeetupTime()
    fetchAddresses()
  }
})

onMounted(() => {
  if (props.visible) {
    resetMeetupTime()
    fetchAddresses()
  }
})
</script>

<style scoped>
.co {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.co-product {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  background: var(--cream-1);
  border-radius: 18px;
}

.co-thumb {
  width: 68px;
  height: 68px;
  flex: 0 0 auto;
  overflow: hidden;
  background: var(--cream-2);
  border-radius: 13px;
}

.co-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }

.co-product-main { min-width: 0; }

.co-product-main h3 {
  margin: 0;
  color: var(--ink);
  font-size: 15px;
  font-weight: 650;
  line-height: 1.4;
  letter-spacing: -0.01em;
}

.co-product-main p {
  margin: 5px 0 0;
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 19px;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.03em;
}

.co-section {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.co-label {
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
}

.co-fields { gap: 16px; }

.co-field { display: flex; flex-direction: column; gap: 9px; }

.co-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.co-count {
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 10px;
}

.co-segment {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  background: var(--cream-1);
  border-radius: var(--radius-full);
}

.co-segment button {
  height: 38px;
  padding: 0 14px;
  background: transparent;
  border: 0;
  border-radius: var(--radius-full);
  color: var(--text-3);
  font-family: var(--font-body);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.22s var(--fish-ease), color 0.22s var(--fish-ease), box-shadow 0.22s var(--fish-ease);
}

.co-segment button.active {
  background: var(--card);
  color: var(--ink);
  box-shadow: var(--shadow-sm);
}

.co-chips { display: flex; flex-wrap: wrap; gap: 7px; }

.co-chips button {
  height: 32px;
  padding: 0 13px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.2s var(--fish-ease), background-color 0.2s var(--fish-ease), color 0.2s var(--fish-ease);
}

.co-chips button:hover { border-color: var(--line-strong); color: var(--ink); }

.co-chips button.active {
  background: var(--cream-3);
  border-color: color-mix(in srgb, var(--primary) 32%, transparent);
  color: var(--primary-2);
  font-weight: 600;
}

.co-input,
.co-select,
.co-textarea {
  width: 100%;
  padding: 0 14px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 13px;
  transition: border-color 0.22s var(--fish-ease), box-shadow 0.22s var(--fish-ease);
}

.co-input,
.co-select { height: 44px; }

.co-select {
  appearance: none;
  padding-right: 36px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23717171' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 14px center;
  cursor: pointer;
}

.co-textarea {
  min-height: 88px;
  padding: 12px 14px;
  line-height: 1.6;
  resize: vertical;
}

.co-input::placeholder,
.co-textarea::placeholder { color: var(--text-4); }

.co-input:focus,
.co-select:focus,
.co-textarea:focus {
  outline: none;
  border-color: var(--ink);
  box-shadow: 0 0 0 3px var(--cream-2);
}

.co-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 0.75fr);
  gap: 10px;
}

.co-address {
  padding: 13px 15px;
  background: var(--cream-1);
  border-radius: 14px;
}

.co-address-top {
  display: flex;
  align-items: baseline;
  gap: 9px;
}

.co-address-top strong {
  color: var(--ink);
  font-size: 13px;
  font-weight: 650;
}

.co-address-top span {
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 11px;
}

.co-address p {
  margin: 5px 0 0;
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.6;
}

.co-empty {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 15px;
  background: var(--cream-1);
  border-radius: 14px;
}

.co-empty p { margin: 0; color: var(--text-3); font-size: 12.5px; }

.co-text-btn {
  padding: 0;
  background: transparent;
  border: 0;
  color: var(--primary-2);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.co-text-btn:hover { color: var(--primary); text-decoration: underline; text-underline-offset: 3px; }

/* 线下交易风险告知 */
.co-risk {
  padding: 12px 14px;
  border: 1.5px solid color-mix(in srgb, var(--warn-text) 45%, var(--line));
  border-radius: 14px;
  background: color-mix(in srgb, var(--warn-text) 7%, var(--card));
}

.co-risk strong {
  display: block;
  margin-bottom: 6px;
  color: var(--warn-text);
  font-size: 12.5px;
}

.co-risk ul {
  margin: 0 0 9px;
  padding-left: 17px;
  color: var(--text-2);
  font-size: 11.5px;
  line-height: 1.7;
}

.co-risk-check {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  cursor: pointer;
  color: var(--ink);
  font-size: 12px;
  line-height: 1.55;
}

.co-risk-check input { margin-top: 2px; accent-color: var(--primary-2); }

@media (max-width: 640px) {
  .co { gap: 18px; }
  .co-product { padding: 12px 14px; border-radius: 16px; }
  .co-thumb { width: 60px; height: 60px; border-radius: 12px; }
  .co-product-main h3 { font-size: 14px; }
  .co-grid { grid-template-columns: 1fr; }
  .co-segment button { height: 36px; }
  .co-input,
  .co-select,
  .co-textarea { font-size: 16px; }
}
</style>
