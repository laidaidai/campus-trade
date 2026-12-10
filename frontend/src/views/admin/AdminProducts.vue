<template>
  <section class="page-enter">
    <header class="page-head">
      <div>
        <h1>商品管理</h1>
        <p class="page-sub">维护商品在售状态、类目归属与违规下架处置。</p>
      </div>
      <form class="head-tools is-filter" @submit.prevent="reload(1)">
        <label class="filter-field">
          <span>商品状态</span>
          <AdminSelect v-model="statusFilter" class="filter-select" aria-label="状态筛选" @change="reload(1)">
            <option value="all">全部状态</option>
            <option value="available">在售</option>
            <option value="reserved">预留</option>
            <option value="sold">已售</option>
            <option value="removed">已下架</option>
            <option value="frozen">纠纷冻结</option>
            <option value="hidden">已被隐藏</option>
          </AdminSelect>
        </label>
        <label class="filter-field">
          <span>商品类目</span>
          <AdminSelect v-model="categoryFilter" class="filter-select" aria-label="类目筛选" @change="reload(1)">
            <option value="all">全部类目</option>
            <option v-for="c in categories" :key="c.id" :value="c.name">{{ c.name }}</option>
          </AdminSelect>
        </label>
        <label class="filter-field is-grow">
          <span>关键词</span>
          <AdminInput
            v-model="search"
            type="search"
            class="search-input"
            placeholder="商品标题 / 卖家"
            aria-label="搜索商品"
          />
        </label>
        <div class="filter-actions"><AdminButton type="submit" class="btn-primary">查询</AdminButton></div>
      </form>
    </header>

    <div class="table-wrap">
      <AdminTableBar label="商品列表" :total="total" />
      <table class="admin-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>商品</th>
            <th>价格</th>
            <th>分类</th>
            <th>状态</th>
            <th>卖家</th>
            <th>浏览</th>
            <th>发布时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in items" :key="p.id">
            <td class="mono">{{ p.id }}</td>
            <td>
              <div class="prod-cell">
                <img :src="thumbOf(p)" alt="" class="thumb" loading="lazy" />
                <router-link :to="`/product/${p.id}`" class="prod-title" :title="p.title">
                  {{ p.title }}
                </router-link>
              </div>
            </td>
            <td class="mono">¥{{ formatPrice(p.price) }}</td>
            <td class="muted">
              <span class="tag-cell">
                <IslandIcon :name="categoryIconOf(p.category)" :size="18" />
                <span>{{ p.category }}</span>
              </span>
            </td>
            <td>
              <span class="chip">
                <i class="dot" :class="PRODUCT_DOT[p.status]" />
                {{ PRODUCT_LABEL[p.status] || p.status }}
              </span>
              <span v-if="p.admin_hidden" class="hide-flag" :title="p.admin_hidden_reason || ''">已隐藏</span>
            </td>
            <td class="muted">{{ p.seller_name }}</td>
            <td class="mono">{{ p.view_count }}</td>
            <td class="muted">{{ formatDate(p.created_at) }}</td>
            <td>
              <div class="op-cell">
                <AdminButton type="button" class="op-btn" @click="openDetail(p)">详情</AdminButton>
                <AdminRowMenu>
                  <AdminButton
                    v-if="p.status === 'available'"
                    type="button"
                    role="menuitem"
                    class="row-menu-item danger"
                    @click="setStatus(p, 'removed')"
                  >下架</AdminButton>
                  <AdminButton
                    v-else-if="p.status === 'removed'"
                    type="button"
                    role="menuitem"
                    class="row-menu-item"
                    @click="setStatus(p, 'available')"
                  >恢复上架</AdminButton>
                  <AdminButton
                    v-if="!p.admin_hidden && p.status !== 'removed'"
                    type="button"
                    role="menuitem"
                    class="row-menu-item danger"
                    @click="hideProduct(p)"
                  >违规隐藏</AdminButton>
                  <AdminButton
                    v-else-if="p.admin_hidden"
                    type="button"
                    role="menuitem"
                    class="row-menu-item"
                    @click="showProduct(p)"
                  >取消隐藏</AdminButton>
                </AdminRowMenu>
              </div>
            </td>
          </tr>
          <tr v-if="!items.length && !loading">
            <td colspan="9" class="empty">没有匹配的商品</td>
          </tr>
        </tbody>
      </table>
    </div>

    <footer class="table-foot">
      <span class="muted">共 {{ total }} 件商品</span>
      <div class="pager">
        <AdminButton type="button" class="btn-ghost" :disabled="page <= 1" @click="reload(page - 1)">上一页</AdminButton>
        <span class="mono">{{ page }} / {{ totalPages }}</span>
        <AdminButton type="button" class="btn-ghost" :disabled="page >= totalPages" @click="reload(page + 1)">下一页</AdminButton>
      </div>
    </footer>

    <!-- 商品详情居中双栏弹窗 -->
    <AdminDrawer
      :open="!!detail"
      size="lg"
      :title="detail ? `商品 #${detail.id}` : '商品详情'"
      @close="detail = null"
    >
      <template v-if="detail" #header-badge>
        <span
          class="modal-badge"
          :class="detail.status === 'removed' ? 'modal-badge--danger' : detail.status === 'available' ? 'modal-badge--ok' : 'modal-badge--neutral'"
        >
          {{ PRODUCT_LABEL[detail.status] || detail.status }}
        </span>
        <span v-if="detail.admin_hidden" class="modal-badge modal-badge--danger">已隐藏</span>
      </template>

      <template v-if="detail" #header-extra>
        <span class="modal-price">¥{{ formatPrice(detail.price) }}</span>
      </template>

      <template v-if="detail">
        <div class="modal-split modal-split--equal">
          <div>
            <div class="drawer-sec" v-if="detailImages.length">
              <h3>商品图片（{{ detailImages.length }} 张）</h3>
              <div class="detail-imgs">
                <img v-for="(img, i) in detailImages" :key="i" :src="getImageUrl(img)" alt="" loading="lazy" />
              </div>
            </div>

            <div class="drawer-sec" v-if="detail.description">
              <h3>商品描述</h3>
              <div class="modal-soft-card">
                <p class="desc-text">{{ detail.description }}</p>
              </div>
            </div>
          </div>

          <div class="drawer-sec">
            <h3>基本信息</h3>
            <div class="kv"><span class="k">标题</span><span class="v plain">{{ detail.title }}</span></div>
            <div class="kv"><span class="k">成色</span><span class="v plain"><IslandIcon :name="conditionIconOf(detail.condition)" :size="18" class="tag-ico" />{{ CONDITION_LABEL[detail.condition] || detail.condition }}</span></div>
            <div class="kv"><span class="k">分类</span><span class="v plain"><IslandIcon :name="categoryIconOf(detail.category)" :size="18" class="tag-ico" />{{ detail.category }}</span></div>
            <div class="kv"><span class="k">浏览 / 收藏</span><span class="v mono">{{ detail.view_count }} / {{ detail.favorite_count }}</span></div>
            <div class="kv"><span class="k">卖家</span><span class="v plain">{{ detail.seller_name }}（{{ sellerStatusText(detail.seller_status) }}）</span></div>
            <div class="kv"><span class="k">发布时间</span><span class="v plain mono">{{ formatFull(detail.created_at) }}</span></div>
            <div v-if="detail.admin_hidden" class="kv"><span class="k">对外可见</span><span class="v plain">已隐藏（{{ detail.admin_hidden_reason || '管理员处理' }}）</span></div>
          </div>
        </div>
      </template>

      <template v-if="detail" #footer>
        <router-link :to="`/product/${detail.id}`" class="op-btn op-link">打开前台商品页</router-link>
        <div class="modal-foot-actions">
          <AdminButton type="button" class="btn-ghost" @click="warnSeller(detail)">发系统提醒给卖家</AdminButton>
          <AdminButton
            v-if="!detail.admin_hidden && detail.status !== 'removed'"
            type="button"
            class="btn-ghost"
            @click="hideProduct(detail)"
          >违规隐藏</AdminButton>
          <AdminButton v-else-if="detail.admin_hidden" type="button" class="btn-ghost" @click="showProduct(detail)">取消隐藏</AdminButton>
          <AdminButton type="button" class="btn-ghost" @click="detail = null">关闭</AdminButton>
        </div>
      </template>
    </AdminDrawer>
  </section>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { listProducts, getProductDetail, setProductStatus, setProductHidden, listCategories, notifyUser } from '@/api/admin'
import { showConfirm, showConfirmForm } from '@/utils/dialog'
import toast from '@/utils/toast'
import { formatPrice } from '@/utils/price'
import { getImageUrl } from '@/config'
import AdminDrawer from './AdminDrawer.vue'
import AdminTableBar from './AdminTableBar.vue'
import AdminRowMenu from './AdminRowMenu.vue'
import IslandIcon from '@/components/island/IslandIcon.vue'
import { categoryIconOf, conditionIconOf } from '@/config/productTags'
import AdminButton from '@/components/admin/AdminButton.vue'
import AdminInput from '@/components/admin/AdminInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'

const items = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const search = ref('')
const statusFilter = ref('all')
const categoryFilter = ref('all')
const categories = ref([])
const loading = ref(false)
const detail = ref(null)

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))

const PRODUCT_LABEL = { available: '在售', reserved: '预留', sold: '已售', removed: '已下架', frozen: '纠纷冻结' }
const PRODUCT_DOT = { available: 'dot--green', reserved: 'dot--amber', sold: 'dot--gray', removed: 'dot--red', frozen: 'dot--red' }
const CONDITION_LABEL = { new: '全新', 'like-new': '几乎全新', good: '轻微使用痕迹', fair: '明显使用痕迹', poor: '较旧' }
/* 卖家状态三态：注销号的商品对外已隐藏，详情里不能笼统写成「正常」 */
const sellerStatusText = (s) => (s === 'banned' ? '已封禁' : s === 'deactivated' ? '已注销' : '正常')

const detailImages = computed(() => (Array.isArray(detail.value?.images) ? detail.value.images : []))

const thumbOf = (p) => {
  const imgs = Array.isArray(p.images) ? p.images : []
  return imgs.length ? getImageUrl(imgs[0]) : ''
}

const formatDate = (d) => {
  if (!d) return '-'
  const date = new Date(d)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const formatFull = (d) => (d ? new Date(d).toLocaleString('zh-CN', { hour12: false }) : '-')

const reload = async (p = page.value) => {
  loading.value = true
  try {
    const data = await listProducts({
      search: search.value.trim(),
      status: statusFilter.value,
      category: categoryFilter.value,
      page: p,
      pageSize
    })
    items.value = data.items || []
    total.value = data.total || 0
    page.value = data.page || p
  } catch (error) {
    console.error('获取商品列表失败:', error)
  } finally {
    loading.value = false
  }
}

const openDetail = async (p) => {
  try {
    detail.value = await getProductDetail(p.id)
  } catch (error) {
    console.error('获取商品详情失败:', error)
  }
}

const warnSeller = async (p) => {
  if (!p?.seller_id) return
  const ok = await showConfirm({
    title: '发送商品规范提醒',
    message: `确定向卖家「${p.seller_name}」发送关于商品「${p.title}」的系统消息提醒吗？`,
    type: 'warning',
    confirmText: '发送提醒',
    cancelText: '取消'
  })
  if (!ok) return
  try {
    await notifyUser(p.seller_id, {
      category: 'product_issue',
      severity: 'warning',
      title: `商品「${String(p.title || '').slice(0, 30)}」信息需要核对修改`,
      content: `您好：管理员核查到您发布的闲置商品「${p.title}」在标题、描述、价格或图片方面存在待完善之处，请及时前往「我的发布」核对修改，以免影响正常展示。`,
      actionUrl: '/profile?tab=products',
      actionLabel: '查看我的发布'
    })
    toast.success(`已向卖家「${p.seller_name}」发送系统消息`)
  } catch (error) {
    toast.error(error?.response?.data?.error || '发送提醒失败')
  }
}

const setStatus = async (p, status) => {
  const removing = status === 'removed'
  let reason = ''
  if (removing) {
    const res = await showConfirmForm({
      title: '下架商品并通知卖家',
      message: `下架后「${p.title}」将不再对全站展示，并向卖家「${p.seller_name}」发送含所选原因的下架通知。`,
      type: 'danger',
      confirmText: '下架并通知',
      cancelText: '取消',
      fields: [
        {
          name: 'reason',
          label: '下架原因',
          type: 'chips',
          required: true,
          options: ['信息不规范', '图片与实物不符', '价格虚高', '重复发布', '违规禁售', '站外导流', '其他']
        },
        {
          name: 'note',
          label: '补充说明（可选，随通知发送给卖家）',
          type: 'textarea',
          maxlength: 200,
          placeholder: '补充具体问题，便于卖家针对性整改'
        }
      ]
    })
    if (!res.ok) return
    reason = res.values.note
      ? `${res.values.reason}：${res.values.note}`
      : res.values.reason
  } else {
    const ok = await showConfirm({
      title: '恢复上架并通知卖家',
      message: `恢复后「${p.title}」重新对全站可见，并通知卖家。确定恢复？`,
      type: 'warning',
      confirmText: '恢复',
      cancelText: '取消'
    })
    if (!ok) return
  }
  try {
    await setProductStatus(p.id, status, {
      reason,
      notifyUser: true
    })
    toast.success(removing ? '商品已下架并已发送系统消息通知卖家' : '商品已恢复上架并通知卖家')
    await reload()
  } catch (error) {
    toast.error(error?.response?.data?.error || '更新商品状态失败')
  }
}

/* 违规隐藏：只影响对外可见性，不动交易态，因此已售/预留也能处理 */
const hideProduct = async (p) => {
  const res = await showConfirmForm({
    title: '隐藏商品并通知卖家',
    message: `隐藏后「${p.title}」不再出现在首页、搜索、收藏与足迹中，但保留交易态与订单、纠纷记录；卖家「${p.seller_name}」会收到含原因的系统消息。`,
    type: 'danger',
    confirmText: '隐藏并通知',
    cancelText: '取消',
    fields: [
      {
        name: 'reason',
        label: '隐藏原因',
        type: 'chips',
        required: true,
        options: ['违规禁售物品', '站外导流', '虚假信息', '侵权内容', '骚扰或辱骂', '其他']
      },
      {
        name: 'note',
        label: '补充说明（可选，随通知发送给卖家）',
        type: 'textarea',
        maxlength: 200,
        placeholder: '补充具体问题，便于卖家申诉与整改'
      }
    ]
  })
  if (!res.ok) return
  const reason = res.values.note ? `${res.values.reason}：${res.values.note}` : res.values.reason
  try {
    await setProductHidden(p.id, true, { reason, notifyUser: true })
    toast.success('商品已隐藏并已通知卖家')
    await reload()
    if (detail.value?.id === p.id) await openDetail(p)
  } catch (error) {
    toast.error(error?.response?.data?.error || '隐藏商品失败')
  }
}

const showProduct = async (p) => {
  const ok = await showConfirm({
    title: '取消隐藏并通知卖家',
    message: `取消隐藏后「${p.title}」重新对外展示，并通知卖家。确定继续？`,
    type: 'warning',
    confirmText: '取消隐藏',
    cancelText: '保持隐藏'
  })
  if (!ok) return
  try {
    await setProductHidden(p.id, false, { notifyUser: true })
    toast.success('商品已恢复公开展示')
    await reload()
    if (detail.value?.id === p.id) await openDetail(p)
  } catch (error) {
    toast.error(error?.response?.data?.error || '取消隐藏失败')
  }
}

const onRefresh = () => reload(1)

onMounted(() => {
  window.addEventListener('admin:refresh', onRefresh)
  reload(1)
  listCategories()
    .then((data) => { categories.value = data.items || [] })
    .catch(() => {})
})

onBeforeUnmount(() => window.removeEventListener('admin:refresh', onRefresh))
</script>

<style scoped>
/* 已隐藏：实心砖红底＋米白字，和浅色交易态胶囊一眼分开 */
.hide-flag {
  display: inline-flex;
  align-items: center;
  margin-left: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.2px;
  color: #fff6e8;
  background: #c94444;
}
/* 商品标签图标：分类列 / 详情抽屉共用一套预设（config/productTags.js） */
.tag-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}
.tag-cell :deep(.island-icon),
.tag-ico {
  flex: none;
}
.tag-ico {
  margin-right: 6px;
  vertical-align: -4px;
}
/* 深色后台里图标描边会糊，垫一层奶油底板 */
[data-admin-theme='dark'] .tag-cell :deep(.island-icon),
[data-admin-theme='dark'] .tag-ico {
  padding: 1.5px;
  border-radius: 6px;
  background: #f8f0dc;
}
.detail-imgs {
  display: flex;
  gap: 8px;
  min-width: 0;
  overflow-x: auto;
  padding-bottom: 4px;
}

.detail-imgs img {
  width: 120px;
  height: 120px;
  object-fit: cover;
  border-radius: 8px;
  flex: none;
  background: var(--cream-2);
}

.desc-text {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--text-1, var(--ink));
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
