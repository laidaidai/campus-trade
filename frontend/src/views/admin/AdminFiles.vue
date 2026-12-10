<template>
  <section class="page-enter">
    <header class="page-head">
      <div>
        <h1>文件管理</h1>
        <p class="page-sub">查看平台上传文件、文件类型与存储占用。</p>
      </div>
      <form class="head-tools is-filter" @submit.prevent="reload(1)">
        <label class="filter-field">
          <span>文件类型</span>
          <AdminSelect v-model="typeFilter" class="filter-select" aria-label="类型筛选" @change="reload(1)">
            <option value="all">全部类型</option>
            <option v-for="t in typeStats" :key="t.type" :value="t.type">
              {{ typeLabel(t.type) }}（{{ t.count }}）
            </option>
          </AdminSelect>
        </label>
        <div class="filter-actions"><AdminButton type="submit" class="btn-primary">查询</AdminButton></div>
      </form>
    </header>

    <div class="table-wrap">
      <AdminTableBar label="文件列表" :total="total" />
      <table class="admin-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>文件名</th>
            <th>类型</th>
            <th>上传者</th>
            <th>上传时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="f in items" :key="f.id">
            <td class="mono">{{ f.id }}</td>
            <td>
              <div class="file-cell">
                <img
                  v-if="isImage(f.filename)"
                  :src="fileUrl(f)"
                  alt=""
                  class="thumb"
                  loading="lazy"
                  @error="(e) => (e.target.style.opacity = 0.3)"
                />
                <span class="file-name mono" :title="f.filename">{{ shortName(f.filename) }}</span>
              </div>
            </td>
            <td><span class="tag">{{ typeLabel(f.upload_type) }}</span></td>
            <td class="muted">{{ f.uploader_name || `#${f.user_id}` }}</td>
            <td class="muted">{{ formatDate(f.created_at) }}</td>
            <td>
              <div class="op-cell">
                <a :href="fileUrl(f)" target="_blank" rel="noopener" class="op-btn op-link">查看</a>
                <AdminRowMenu>
                  <AdminButton type="button" role="menuitem" class="row-menu-item danger" @click="remove(f)">删除</AdminButton>
                </AdminRowMenu>
              </div>
            </td>
          </tr>
          <tr v-if="!items.length && !loading">
            <td colspan="6" class="empty">没有匹配的文件</td>
          </tr>
        </tbody>
      </table>
    </div>

    <footer class="table-foot">
      <span class="muted">共 {{ total }} 个文件</span>
      <div class="pager">
        <AdminButton type="button" class="btn-ghost" :disabled="page <= 1" @click="reload(page - 1)">上一页</AdminButton>
        <span class="mono">{{ page }} / {{ totalPages }}</span>
        <AdminButton type="button" class="btn-ghost" :disabled="page >= totalPages" @click="reload(page + 1)">下一页</AdminButton>
      </div>
    </footer>
  </section>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { listFiles, deleteFile } from '@/api/admin'
import { showConfirm } from '@/utils/dialog'
import AdminRowMenu from './AdminRowMenu.vue'
import AdminTableBar from './AdminTableBar.vue'
import AdminButton from '@/components/admin/AdminButton.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'

const items = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const typeFilter = ref('all')
const typeStats = ref([])
const loading = ref(false)

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))

const isImage = (name) => /\.(png|jpe?g|gif|webp|avif)$/i.test(name || '')
const fileUrl = (f) => `/uploads/${f.upload_type}/${f.filename}`

// 目录 key 是英文存储路径，列表里换成管理员可读的中文归类
const TYPE_LABELS = {
  products: '商品图片',
  avatars: '用户头像',
  chat: '聊天图片',
  incoming: '暂存目录'
}
const typeLabel = (type) => TYPE_LABELS[type] || type || '其他'

// 上传文件名是随机 hash，完整展示没有信息量，截断后靠 title 看全名
const shortName = (name) => {
  if (!name) return '-'
  const dot = name.lastIndexOf('.')
  const ext = dot > -1 ? name.slice(dot) : ''
  const base = dot > -1 ? name.slice(0, dot) : name
  return base.length <= 10 ? name : `${base.slice(0, 8)}…${ext.replace(/^\./, '')}`
}

const formatDate = (d) => {
  if (!d) return '-'
  const date = new Date(d)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const reload = async (p = page.value) => {
  loading.value = true
  try {
    const data = await listFiles({ upload_type: typeFilter.value, page: p, pageSize })
    items.value = data.items || []
    total.value = data.total || 0
    page.value = data.page || p
    typeStats.value = data.typeStats || []
  } catch (error) {
    console.error('获取文件列表失败:', error)
  } finally {
    loading.value = false
  }
}

const remove = async (f) => {
  const ok = await showConfirm({
    title: '删除文件',
    message: `将删除 ${f.upload_type}/${f.filename}（磁盘文件 + 记录）。若该图片正被商品或头像引用，对应位置会失效。确定删除？`,
    type: 'danger',
    confirmText: '删除',
    cancelText: '取消'
  })
  if (!ok) return
  try {
    await deleteFile(f.id)
    await reload()
  } catch (error) {
    console.error('删除文件失败:', error)
  }
}

const onRefresh = () => reload(1)

onMounted(() => {
  window.addEventListener('admin:refresh', onRefresh)
  reload(1)
})

onBeforeUnmount(() => window.removeEventListener('admin:refresh', onRefresh))
</script>

<style scoped>
.file-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.file-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 320px;
}
</style>
