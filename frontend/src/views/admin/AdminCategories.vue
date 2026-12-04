<template>
  <section class="page-enter">
    <header class="page-head">
      <div>
        <h1>类目管理</h1>
        <p class="page-sub">维护商品分类、展示排序与在售商品数量。</p>
      </div>
      <button type="button" class="btn-primary" @click="openCreate">新建类目</button>
    </header>

    <div class="table-wrap">
      <AdminTableBar label="类目列表" :total="items.length" />
      <table class="admin-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>名称</th>
            <th>图标</th>
            <th>排序</th>
            <th>在售商品</th>
            <th>创建时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in items" :key="c.id">
            <td class="mono">{{ c.id }}</td>
            <td class="cell-name">{{ c.name }}</td>
            <td class="muted">{{ c.icon || '—' }}</td>
            <td class="mono">{{ c.sort_order }}</td>
            <td class="mono">{{ c.available_count ?? c.product_count }}</td>
            <td class="muted">{{ formatDate(c.created_at) }}</td>
            <td>
              <div class="op-cell">
                <button type="button" class="op-btn" @click="openEdit(c)">编辑</button>
                <AdminRowMenu>
                  <button type="button" role="menuitem" class="row-menu-item danger" @click="remove(c)">删除</button>
                </AdminRowMenu>
              </div>
            </td>
          </tr>
          <tr v-if="!items.length && !loading">
            <td colspan="7" class="empty">暂无类目</td>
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
          <input id="cat-name" v-model="form.name" type="text" maxlength="20" required />
        </div>
        <div class="form-row">
          <label for="cat-icon">图标（emoji 或关键词，可留空）</label>
          <input id="cat-icon" v-model="form.icon" type="text" maxlength="12" placeholder="如 📱" />
          <div class="emoji-presets" role="group" aria-label="常用图标">
            <button
              v-for="e in EMOJI_PRESETS"
              :key="e"
              type="button"
              class="emoji-chip"
              :class="{ active: form.icon === e }"
              :aria-pressed="form.icon === e"
              @click="form.icon = e"
            >{{ e }}</button>
          </div>
        </div>
        <div class="form-row">
          <label for="cat-sort">排序（数字越小越靠前）</label>
          <input id="cat-sort" v-model.number="form.sort_order" type="number" step="1" />
        </div>
        <p v-if="formError" class="form-error">{{ formError }}</p>
      </form>

      <template #footer>
        <div class="modal-foot-actions">
          <button type="button" class="btn-ghost" @click="editing = false">取消</button>
          <button type="submit" form="cat-edit-form" class="btn-primary" :disabled="saving" title="保存后同步前台分类筛选项">
            {{ saving ? '保存中…' : '保存' }}
          </button>
        </div>
      </template>
    </AdminDrawer>
  </section>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { listCategories, createCategory, updateCategory, deleteCategory } from '@/api/admin'
import { showConfirm } from '@/utils/dialog'
import AdminDrawer from './AdminDrawer.vue'
import AdminTableBar from './AdminTableBar.vue'
import AdminRowMenu from './AdminRowMenu.vue'

const items = ref([])
const loading = ref(false)
const editing = ref(false)
const saving = ref(false)
const formError = ref('')
const EMOJI_PRESETS = ['📱', '💻', '📚', '🚲', '👕', '🎧', '🏠', '🍳', '🎮', '⚽', '🧴', '🎸']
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
/* 图标框会输入 emoji，显式补齐彩色 emoji 字体回退，避免显示成豆腐块 */
#cat-icon {
  font-family: 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', var(--font-body, sans-serif);
}

.emoji-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.emoji-chip {
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border: 1px solid var(--ad-line);
  border-radius: 9px;
  background: var(--ad-surface-soft);
  font-size: 16px;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease;
}

.emoji-chip:hover {
  border-color: var(--ad-line-strong);
}

.emoji-chip.active {
  border-color: var(--ad-accent);
  background: var(--ad-accent-soft);
}
</style>
