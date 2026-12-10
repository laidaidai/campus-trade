<template>
  <section class="page-enter">
    <header class="page-head">
      <div>
        <h1>类目管理</h1>
        <p class="page-sub">维护商品分类、展示排序与在售商品数量。</p>
      </div>
    </header>

    <div class="table-wrap">
      <AdminTableBar label="类目列表" :total="items.length">
        <template #actions>
          <AdminButton type="button" class="btn-primary atb-primary" @click="openCreate">新建类目</AdminButton>
        </template>
      </AdminTableBar>
      <table class="admin-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>名称</th>
            <th>图标</th>
            <th>排序</th>
            <th>状态</th>
            <th>在售商品</th>
            <th>创建时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in items" :key="c.id">
            <td class="mono">{{ c.id }}</td>
            <td class="cell-name">{{ c.name }}</td>
            <td>
              <span v-if="iconOf(c)" class="cat-icon"><IslandIcon :name="iconOf(c)" :size="22" /></span>
              <span v-else class="muted">{{ c.icon || '—' }}</span>
            </td>
            <td class="mono">{{ c.sort_order }}</td>
            <td>
              <span class="chip">
                <i class="dot" :class="c.is_active ? 'dot--green' : 'dot--gray'" />
                {{ c.is_active ? '启用' : '已停用' }}
              </span>
            </td>
            <td class="mono">{{ c.available_count ?? c.product_count }}</td>
            <td class="muted">{{ formatDate(c.created_at) }}</td>
            <td>
              <div class="op-cell">
                <AdminButton type="button" class="op-btn" @click="openEdit(c)">编辑</AdminButton>
                <AdminRowMenu>
                  <AdminButton
                    v-if="c.is_active"
                    type="button"
                    role="menuitem"
                    class="row-menu-item"
                    @click="toggleActive(c, false)"
                  >停用</AdminButton>
                  <AdminButton
                    v-else
                    type="button"
                    role="menuitem"
                    class="row-menu-item"
                    @click="toggleActive(c, true)"
                  >重新启用</AdminButton>
                  <AdminButton type="button" role="menuitem" class="row-menu-item danger" @click="remove(c)">删除</AdminButton>
                </AdminRowMenu>
              </div>
            </td>
          </tr>
          <tr v-if="!items.length && !loading">
            <td colspan="8" class="empty">暂无类目</td>
          </tr>
        </tbody>
      </table>
    </div>

    <footer class="table-foot">
      <span class="muted">共 {{ items.length }} 个类目</span>
    </footer>

    <!-- 新建 / 编辑居中弹窗 -->
    <AdminDrawer
      :open="editing"
      size="sm"
      :title="form.id ? `编辑类目 · ${form.name}` : '新建类目'"
      @close="editing = false"
    >
      <form id="cat-edit-form" @submit.prevent="submitForm">
        <div class="form-row">
          <label for="cat-name">类目名称（1-20 字，不可与现有重复）</label>
          <AdminInput id="cat-name" v-model="form.name" type="text" maxlength="20" required />
        </div>
        <div class="form-row">
          <label>图标（可选，前台分类筛选用同名图标）</label>
          <div class="icon-picker" role="group" aria-label="类目图标">
            <AdminButton
              v-for="item in ICON_OPTIONS"
              :key="item.key"
              type="button"
              class="icon-chip"
              :class="{ active: form.icon === item.key }"
              :aria-pressed="form.icon === item.key"
              :title="item.label"
              :aria-label="item.label"
              @click="form.icon = form.icon === item.key ? '' : item.key"
            >
              <IslandIcon :name="item.key" :size="22" />
            </AdminButton>
          </div>
        </div>
        <div class="form-row">
          <label for="cat-sort">排序（数字越小越靠前）</label>
          <AdminInput id="cat-sort" v-model.number="form.sort_order" type="number" step="1" />
        </div>
        <p v-if="formError" class="form-error">{{ formError }}</p>
      </form>

      <template #footer>
        <div class="modal-foot-actions">
          <AdminButton type="button" class="btn-ghost" @click="editing = false">取消</AdminButton>
          <AdminButton type="submit" form="cat-edit-form" class="btn-primary" :disabled="saving" title="保存后同步前台分类筛选项">
            {{ saving ? '保存中…' : '保存' }}
          </AdminButton>
        </div>
      </template>
    </AdminDrawer>
  </section>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { listCategories, createCategory, updateCategory, deleteCategory } from '@/api/admin'
import { showConfirm } from '@/utils/dialog'
import toast from '@/utils/toast'
import AdminDrawer from './AdminDrawer.vue'
import AdminTableBar from './AdminTableBar.vue'
import AdminRowMenu from './AdminRowMenu.vue'
import IslandIcon from '@/components/island/IslandIcon.vue'
import { CATEGORY_PRESETS, categoryIconOf } from '@/config/productTags'
import AdminButton from '@/components/admin/AdminButton.vue'
import AdminInput from '@/components/admin/AdminInput.vue'

const items = ref([])
const loading = ref(false)
const editing = ref(false)
const saving = ref(false)
const formError = ref('')
/* 图标取自商品标签预设（config/productTags.js），新增类目从同一份预设里挑，老数据 emoji 按类目名兜底 */
const ICON_OPTIONS = CATEGORY_PRESETS
const iconOf = (c) => categoryIconOf(c?.name, c?.icon)

const form = ref({ id: null, name: '', icon: '', sort_order: 0 })

const formatDate = (d) => (d ? String(d).slice(0, 10) : '-')

const reload = async () => {
  loading.value = true
  try {
    const data = await listCategories()
    items.value = data.items || []
  } catch (error) {
    console.error('获取类目失败:', error)
  } finally {
    loading.value = false
  }
}

const openCreate = () => {
  form.value = { id: null, name: '', icon: '', sort_order: 0 }
  formError.value = ''
  editing.value = true
}

const openEdit = (c) => {
  form.value = { id: c.id, name: c.name, icon: c.icon || '', sort_order: c.sort_order || 0 }
  formError.value = ''
  editing.value = true
}

const submitForm = async () => {
  formError.value = ''
  saving.value = true
  try {
    if (form.value.id) {
      await updateCategory(form.value.id, {
        name: form.value.name.trim(),
        icon: form.value.icon.trim(),
        sort_order: form.value.sort_order
      })
    } else {
      await createCategory({
        name: form.value.name.trim(),
        icon: form.value.icon.trim(),
        sort_order: form.value.sort_order
      })
    }
    editing.value = false
    await reload()
  } catch (error) {
    formError.value = error?.response?.data?.error || error?.message || '保存失败'
  } finally {
    saving.value = false
  }
}

/* 停用不删除：历史商品仍保留该类目，只是前台发布页与筛选不再出现 */
const toggleActive = async (c, nextActive) => {
  const available = Number(c.available_count ?? 0)
  const ok = await showConfirm({
    title: nextActive ? '重新启用类目' : '停用类目',
    message: nextActive
      ? `启用后「${c.name}」重新出现在前台发布页与分类筛选中。确定启用？`
      : available > 0
        ? `「${c.name}」下还有 ${available} 件在售商品：停用后该类目不再出现在发布页与筛选里，这些商品仍在全站展示，但买家无法按该类目筛选，卖家也无法再选它发布。确定停用？`
        : `停用后「${c.name}」不再出现在前台发布页与分类筛选中，已有商品保留该类目标签。确定停用？`,
    type: nextActive ? 'warning' : 'danger',
    confirmText: nextActive ? '启用' : '停用',
    cancelText: '取消'
  })
  if (!ok) return
  try {
    await updateCategory(c.id, { is_active: nextActive ? 1 : 0 })
    toast.success(nextActive ? `类目「${c.name}」已启用` : `类目「${c.name}」已停用`)
    await reload()
  } catch (error) {
    toast.error(error?.response?.data?.error || '更新类目状态失败')
  }
}

const remove = async (c) => {
  const ok = await showConfirm({
    title: '删除类目',
    message: c.product_count > 0
      ? `「${c.name}」下仍有 ${c.product_count} 个商品（含已售），删除会被拒绝。仍要尝试？`
      : `确定删除类目「${c.name}」？删除后前台对应筛选项消失。`,
    type: 'danger',
    confirmText: '删除',
    cancelText: '取消'
  })
  if (!ok) return
  try {
    await deleteCategory(c.id)
    await reload()
  } catch (error) {
    const msg = error?.response?.data?.error || '删除失败'
    showConfirm({ title: '无法删除', message: msg, type: 'warning', confirmText: '知道了', cancelText: '关闭' }).catch(() => {})
  }
}

const onRefresh = () => reload()

onMounted(() => {
  window.addEventListener('admin:refresh', onRefresh)
  reload()
})

onBeforeUnmount(() => window.removeEventListener('admin:refresh', onRefresh))
</script>

<style scoped>
.cat-icon {
  display: inline-grid;
  place-items: center;
}

.icon-picker {
  display: grid;
  grid-template-columns: repeat(5, 44px);
  gap: 8px;
}

.icon-chip {
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border: 1px solid var(--ad-line);
  border-radius: 10px;
  background: var(--ad-surface-soft);
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease, transform 0.16s ease;
}

[data-admin-theme='dark'] .icon-chip :deep(.island-icon) {
  padding: 3px;
  border-radius: 8px;
  background: #f8f0dc;
}

.icon-chip:hover {
  border-color: var(--ad-line-strong);
  transform: translateY(-1px);
}

.icon-chip.active {
  border-color: var(--ad-accent);
  background: var(--ad-accent-soft);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--ad-accent) 18%, transparent);
}
</style>
