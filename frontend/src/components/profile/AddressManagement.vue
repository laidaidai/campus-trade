<template>
  <div class="address-management">
    <!-- 地址墙工具条 -->
    <div v-if="!loading" class="addr-tools">
      <span v-if="addresses.length" class="addr-count">{{ addresses.length }} 个收货地址</span>
      <div class="addr-tools-right">
        <button v-if="addresses.length > 1" type="button" class="addr-tidy" @click="relayoutWall">重新铺开</button>
        <button type="button" class="btn btn-primary btn-add-address" @click="showAddDialog">
          添加新地址
        </button>
      </div>
    </div>

    <!-- 加载中 -->
    <div v-if="loading" class="loading-state">
      <div class="spinner"></div>
      <p>加载中...</p>
    </div>

    <!-- 空状态 -->
    <div v-else-if="addresses.length === 0" class="empty-state">
      <div class="empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
          <path d="M20 10c0 5-8 11-8 11s-8-6-8-11a8 8 0 0 1 16 0z"></path>
          <circle cx="12" cy="10" r="2.6"></circle>
        </svg>
      </div>
      <p>还没有收货地址</p>
      <small>新增后，下单时可以直接选用。</small>
    </div>

    <!-- 地址墙：纸片式堆叠，一次性落定后可拖动重排 -->
    <NoteWall
      v-else
      ref="wallRef"
      :items="addresses"
      :storage-key="wallStorageKey"
      :card-w="300"
      :card-h="176"
      :min-height="wallMinHeight"
      :draggable="wallDraggable"
      aria-label="收货地址墙"
    >
      <template #default="{ item: address, index }">
        <div :class="['addr-card', { 'is-default': address.is_default }]">
          <div class="addr-head">
            <span class="addr-name">{{ address.name }}</span>
            <span class="addr-phone">{{ address.phone }}</span>
            <span v-if="address.is_default" class="addr-badge">默认</span>
            <span class="addr-index" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
          </div>
          <p class="addr-region">{{ address.province }} {{ address.city }} {{ address.district }}</p>
          <p class="addr-street">{{ address.detail }}</p>
          <div class="addr-actions">
            <button
              v-if="!address.is_default"
              class="btn-action"
              @pointerdown.stop
              @click="setAsDefault(address.id)"
            >
              设为默认
            </button>
            <button class="btn-action" @pointerdown.stop @click="editAddress(address)">编辑</button>
            <button class="btn-action btn-delete" @pointerdown.stop @click="confirmDelete(address.id)">删除</button>
          </div>
        </div>
      </template>
    </NoteWall>

    <!-- 添加/编辑地址对话框 -->
    <BaseDialog
      :visible="showDialog"
      :title="editingAddress ? '编辑地址' : '添加地址'"
      kicker="收货地址"
      size="md"
      @close="closeDialog"
    >
          <form id="address-form" @submit.prevent="submitAddress" class="address-form">
            <div class="addr-grid">
              <div class="addr-field">
                <label for="addr-name">收货人 *</label>
                <input
                  id="addr-name"
                  v-model="form.name"
                  type="text"
                  placeholder="姓名"
                  autocomplete="name"
                  required
                />
              </div>
              <div class="addr-field">
                <label for="addr-phone">联系电话 *</label>
                <input
                  id="addr-phone"
                  v-model="form.phone"
                  type="tel"
                  placeholder="手机号"
                  autocomplete="tel"
                  required
                />
              </div>
            </div>

            <div class="addr-region">
              <div class="addr-field">
                <label for="addr-province">省份 *</label>
                <select
                  id="addr-province"
                  v-model="regionCode.province"
                  class="form-region-select"
                  @change="onProvinceChange"
                  required
                >
                  <option value="">选择省份</option>
                  <option v-for="p in regionData" :key="p.value" :value="p.value">{{ p.label }}</option>
                </select>
              </div>
              <div class="addr-field">
                <label for="addr-city">城市 *</label>
                <select
                  id="addr-city"
                  v-model="regionCode.city"
                  class="form-region-select"
                  :disabled="!regionCode.province"
                  @change="onCityChange"
                  required
                >
                  <option value="">选择城市</option>
                  <option v-for="c in cityOptions" :key="c.value" :value="c.value">{{ cityLabel(c.label) }}</option>
                </select>
              </div>
              <div class="addr-field">
                <label for="addr-district">区县 *</label>
                <select
                  id="addr-district"
                  v-model="regionCode.district"
                  class="form-region-select"
                  :disabled="!regionCode.city"
                  required
                >
                  <option value="">选择区县</option>
                  <option v-for="d in districtOptions" :key="d.value" :value="d.value">{{ d.label }}</option>
                </select>
              </div>
            </div>

            <div class="addr-field">
              <label for="addr-detail">详细地址 *</label>
              <textarea
                id="addr-detail"
                v-model="form.detail"
                placeholder="街道、楼栋、门牌号"
                rows="3"
                autocomplete="street-address"
                required
              ></textarea>
            </div>

            <label class="addr-default" for="addr-default">
              <span>设为默认地址</span>
              <input id="addr-default" v-model="form.is_default" type="checkbox" />
              <i aria-hidden="true"></i>
            </label>
          </form>
          <template #footer>
            <button type="button" class="btn btn-secondary" @click="closeDialog">
              取消
            </button>
            <button type="submit" form="address-form" class="btn btn-primary">
              {{ editingAddress ? '保存' : '添加' }}
            </button>
          </template>
    </BaseDialog>
  </div>
</template>

<script setup>
import BaseDialog from '@/components/ui/BaseDialog.vue'
import NoteWall from '@/components/ui/NoteWall.vue'
import { ref, computed, onMounted } from 'vue'
import { useUserStore } from '@/stores/user'
import { regionData } from 'element-china-area-data'
import {
  getAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress
} from '@/api/address'
import toast from '@/utils/toast'
import { showDeleteConfirm } from '@/utils/dialog'

const userStore = useUserStore()
const loading = ref(false)
const addresses = ref([])
const wallRef = ref(null)
const wallDraggable = !window.matchMedia('(max-width: 767px)').matches
// 桌面地址墙铺满内容区高度，避免去底后仍被旧 200px 边界限制拖动
const wallMinHeight = ref(
  window.matchMedia('(max-width: 767px)').matches
    ? 200
    : Math.max(360, window.innerHeight - 300)
)

const wallStorageKey = computed(() => `address-wall-v1:${userStore.userInfo?.id || 'me'}`)
const relayoutWall = () => wallRef.value?.relayout()

const showDialog = ref(false)
const editingAddress = ref(null)

const form = ref({
  name: '',
  phone: '',
  province: '',
  city: '',
  district: '',
  detail: '',
  is_default: false
})

/* ---------- 省市区级联选择（能选的不手填） ---------- */
// 直辖市的「市辖区」层级没有信息量，展示与落库时都归一为省名
const cityLabel = (label) => (label === '市辖区' || label === '县') ? '' : label

const regionCode = ref({ province: '', city: '', district: '' })

const cityOptions = computed(() =>
  regionData.find(p => p.value === regionCode.value.province)?.children ?? []
)

const districtOptions = computed(() =>
  cityOptions.value.find(c => c.value === regionCode.value.city)?.children ?? []
)

const regionLabels = computed(() => ({
  province: regionData.find(p => p.value === regionCode.value.province)?.label ?? '',
  // 市辖区/县 → 用省名填充，如「北京市 北京市 朝阳区」压缩为「北京市 朝阳区」由调用方拼接
  city: (() => {
    const c = cityOptions.value.find(c => c.value === regionCode.value.city)
    if (!c) return ''
    return c.label === '市辖区' || c.label === '县'
      ? regionData.find(p => p.value === regionCode.value.province)?.label ?? ''
      : c.label
  })(),
  district: districtOptions.value.find(d => d.value === regionCode.value.district)?.label ?? ''
}))

const onProvinceChange = () => {
  regionCode.value.city = ''
  regionCode.value.district = ''
}

const onCityChange = () => {
  regionCode.value.district = ''
}

// 编辑时把已存的中文名回映射为选择码
const syncRegionFromForm = () => {
  const p = regionData.find(item => item.label === form.value.province)
  regionCode.value.province = p?.value ?? ''
  const c = cityOptions.value.find(item =>
    item.label === form.value.city || (item.label === '市辖区' && form.value.city === (p?.label ?? ''))
  )
  regionCode.value.city = c?.value ?? ''
  const d = districtOptions.value.find(item => item.label === form.value.district)
  regionCode.value.district = d?.value ?? ''
}

// 获取地址列表
const fetchAddresses = async () => {
  try {
    loading.value = true
    const response = await getAddresses()
    addresses.value = response.data || []
  } catch (error) {
    console.error('获取地址列表失败:', error)
    addresses.value = []
  } finally {
    loading.value = false
  }
}

// 显示添加对话框
const showAddDialog = () => {
  editingAddress.value = null
  resetForm()
  showDialog.value = true
}

// 编辑地址
const editAddress = (address) => {
  editingAddress.value = address
  form.value = {
    name: address.name,
    phone: address.phone,
    province: address.province,
    city: address.city,
    district: address.district,
    detail: address.detail,
    is_default: address.is_default
  }
  syncRegionFromForm()
  showDialog.value = true
}

// 提交地址
const submitAddress = async () => {
  // 区县级联未选全时前端拦截（select 的 required 依赖原生校验，这里兜底）
  if (!regionLabels.value.province || !regionLabels.value.city || !regionLabels.value.district) {
    toast.warning('请选择省、市、区县')
    return
  }

  // 选择码转中文标签落库，保持后端字段语义不变
  const payload = {
    ...form.value,
    province: regionLabels.value.province,
    city: regionLabels.value.city,
    district: regionLabels.value.district
  }

  try {
    if (editingAddress.value) {
      await updateAddress(editingAddress.value.id, payload)
      toast.success('地址更新成功')
    } else {
      await createAddress(payload)
      toast.success('地址添加成功')
    }
    closeDialog()
    await fetchAddresses()
  } catch (error) {
    console.error('操作失败:', error)
    toast.error(error.response?.data?.error || '操作失败')
  }
}

// 设为默认地址
const setAsDefault = async (addressId) => {
  try {
    await setDefaultAddress(addressId)
    await fetchAddresses()
    toast.success('已设为默认地址')
  } catch (error) {
    console.error('设置默认地址失败:', error)
    toast.error('操作失败')
  }
}

// 删除地址
const confirmDelete = async (addressId) => {
  const confirmed = await showDeleteConfirm('确定要删除这个地址吗？删除后需要重新添加。')
  
  if (!confirmed) return

  try {
    await deleteAddress(addressId)
    await fetchAddresses()
    toast.success('地址删除成功')
  } catch (error) {
    console.error('删除失败:', error)
    toast.error('删除失败')
  }
}

// 关闭对话框
const closeDialog = () => {
  showDialog.value = false
  editingAddress.value = null
  resetForm()
}

// 重置表单
const resetForm = () => {
  form.value = {
    name: '',
    phone: '',
    province: '',
    city: '',
    district: '',
    detail: '',
    is_default: false
  }
  regionCode.value = { province: '', city: '', district: '' }
}

onMounted(() => {
  fetchAddresses()
})
</script>

<style scoped>
.address-management {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.address-management :deep(.nw-wall) {
  background: transparent;
}

/* 新增：主操作 */
.btn-add-address {
  align-self: flex-start;
}

.btn-add-address .icon {
  font-size: 16px;
  font-weight: 600;
  line-height: 1;
}

.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 44px 16px;
  color: var(--text-3);
  font-size: 13px;
}

.spinner {
  width: 28px;
  height: 28px;
  border: 3px solid var(--line-2);
  border-top-color: var(--primary);
  border-radius: 999px;
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* 空态 */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 58px 16px 50px;
  background: transparent;
  border: 0;
  text-align: center;
}

.empty-icon {
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  margin-bottom: 2px;
  color: var(--primary-2);
}

.empty-icon svg { width: 30px; height: 30px; }

.empty-state p {
  margin: 0;
  color: var(--ink);
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 600;
}

.empty-state small {
  color: var(--text-3);
  font-size: 12px;
}

/* 地址列表 */
/* 地址墙工具条 */
.addr-tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.addr-count { color: var(--text-3); font-size: 12px; }

.addr-tools-right { display: flex; align-items: center; gap: 10px; margin-left: auto; }

.addr-tidy {
  min-height: 36px;
  padding: 0 14px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.2s var(--fish-ease), color 0.2s var(--fish-ease);
}

.addr-tidy:hover { border-color: var(--ink); color: var(--ink); }

.btn-add-address {
  align-self: center;
  min-height: 36px;
  padding: 0 16px;
  font-size: 12.5px;
}

/* 地址墙卡片内容：纸片内部只排姓名、地址与操作 */
.addr-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  height: 100%;
  min-height: 0;
}

.addr-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

.addr-name { color: var(--ink); font-family: var(--font-display); font-size: 17px; font-weight: 700; letter-spacing: -0.01em; }

.addr-index {
  margin-left: auto;
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.addr-phone {
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.addr-badge {
  padding: 2px 8px;
  border-radius: var(--radius-full);
  background: var(--card);
  color: var(--primary-2);
  font-size: 10px;
  font-weight: 700;
}

.addr-region {
  margin: 0;
  color: var(--text-3);
  font-size: 11.5px;
  line-height: 1.5;
}

.addr-street {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  margin: 2px 0 0;
  overflow: hidden;
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.6;
  word-break: break-word;
}

.addr-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: auto;
  padding-top: 2px;
}

.btn-action {
  min-height: 28px;
  padding: 0 10px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.2s var(--fish-ease), color 0.2s var(--fish-ease), background-color 0.2s var(--fish-ease);
}

.btn-action:hover {
  border-color: var(--edge);
  color: var(--ink);
}

.btn-delete:hover {
  background: var(--danger);
  border-color: var(--danger);
  color: var(--on-primary);
}

/* 地址表单 */
.address-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-top: 2px;
}

.addr-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.addr-region {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.addr-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.addr-field label {
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
}

.addr-field input,
.addr-field textarea,
.addr-field select {
  width: 100%;
  height: 44px;
  padding: 0 13px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 13px;
  transition: border-color 0.22s var(--fish-ease), box-shadow 0.22s var(--fish-ease);
}

.addr-field select {
  appearance: none;
  padding-right: 32px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23717171' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 12px center;
  cursor: pointer;
}

.addr-field select:disabled { opacity: 0.5; cursor: not-allowed; }

.addr-field textarea {
  height: auto;
  min-height: 86px;
  padding: 12px 13px;
  line-height: 1.6;
  resize: vertical;
}

.addr-field input::placeholder,
.addr-field textarea::placeholder { color: var(--text-4); }

.addr-field input:focus,
.addr-field textarea:focus,
.addr-field select:focus {
  outline: none;
  border-color: var(--ink);
  box-shadow: 0 0 0 3px var(--cream-2);
}

.addr-default {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 13px 15px;
  background: var(--cream-1);
  border-radius: 14px;
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.addr-default input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.addr-default i {
  position: relative;
  width: 40px;
  height: 24px;
  flex: 0 0 auto;
  background: var(--cream-4);
  border-radius: var(--radius-full);
  transition: background-color 0.22s var(--fish-ease);
}

.addr-default i::after {
  content: "";
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  background: var(--card);
  border-radius: 50%;
  box-shadow: 0 1px 3px rgb(0 0 0 / 18%);
  transition: transform 0.24s var(--ease-out-expo);
}

.addr-default input:checked + i { background: var(--ink); }
.addr-default input:checked + i::after { transform: translateX(16px); }
.addr-default input:focus-visible + i { box-shadow: 0 0 0 3px var(--cream-2); }

@media (max-width: 640px) {
  .addr-grid { grid-template-columns: 1fr; }
  .addr-region { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .addr-field select { padding-left: 10px; padding-right: 26px; background-position: right 9px center; }
  .addr-field input,
  .addr-field select,
  .addr-field textarea { font-size: 16px; }
}
</style>
