<template>
  <Teleport to="body">
    <transition name="palette-fade">
      <div v-if="visible" class="palette-mask" @click.self="close">
        <div class="palette-box" role="dialog" aria-modal="true" aria-label="快捷命令面板">
          <div class="palette-input-row">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7"></circle>
              <line x1="20" y1="20" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              ref="inputEl"
              v-model="keyword"
              class="palette-input"
              type="text"
              placeholder="搜商品，或输入命令：发布 / 收藏 / 消息 / 头像…"
              aria-label="搜索商品或输入命令"
              @keydown.down.prevent="move(1)"
              @keydown.up.prevent="move(-1)"
              @keydown.enter.prevent="choose(activeIndex)"
              @keydown.esc.prevent="close"
            />
            <kbd class="palette-kbd">ESC</kbd>
          </div>

          <div class="palette-list" ref="listEl">
            <template v-if="filteredItems.length">
              <button
                v-for="(item, i) in filteredItems"
                :key="item.key"
                type="button"
                :class="['palette-item', { active: i === activeIndex }]"
                :data-index="i"
                @mouseenter="activeIndex = i"
                @click="choose(i)"
              >
                <span class="palette-item-icon" aria-hidden="true"><Icon :name="item.icon" /></span>
                <span class="palette-item-label">{{ item.label }}</span>
                <span v-if="item.hint" class="palette-item-hint">{{ item.hint }}</span>
              </button>
            </template>
            <p v-else class="palette-empty">没有匹配的结果</p>
          </div>

          <footer class="palette-foot">
            <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
            <span><kbd>↵</kbd> 打开</span>
          </footer>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { getProducts } from '@/api/product'
import Icon from '@/components/Icon.vue'

const router = useRouter()
const userStore = useUserStore()

const visible = ref(false)
const keyword = ref('')
const activeIndex = ref(0)
const inputEl = ref(null)
const listEl = ref(null)
const products = ref([])
let openSeq = 0

/* 命令集：功能全部藏在这里，需要时一键直达 */
const commands = computed(() => {
  const list = [
    { key: 'publish', icon: 'plus', label: '发布闲置', hint: '上架一件好物', run: () => router.push('/publish') },
    { key: 'favorites', icon: 'heart', label: '我的收藏', hint: '看过的、想要的', run: () => router.push('/favorites') },
    { key: 'messages', icon: 'message', label: '我的消息', hint: '私聊与系统通知', run: () => router.push('/messages') },
    { key: 'profile', icon: 'user', label: '个人中心', hint: '订单 / 发布 / 地址', run: () => router.push('/profile') },
    { key: 'search', icon: 'search', label: '浏览全部商品', run: () => router.push('/search') },
    { key: 'home', icon: 'home', label: '回到首页', run: () => router.push('/') },
    { key: 'assistant', icon: 'star', label: '问问校园助手', run: () => window.dispatchEvent(new CustomEvent('open-ai-assistant')) }
  ]
  if (!userStore.isLoggedIn) {
    return list.filter((i) => ['search', 'home', 'assistant'].includes(i.key))
  }
  return list
})

const categories = [
  { key: 'cat-electronics', icon: 'all', label: '分类：电子产品', run: () => router.push({ path: '/search', query: { q: '电子产品' } }) },
  { key: 'cat-books', icon: 'all', label: '分类：图书教材', run: () => router.push({ path: '/search', query: { q: '图书教材' } }) },
  { key: 'cat-daily', icon: 'all', label: '分类：生活用品', run: () => router.push({ path: '/search', query: { q: '生活用品' } }) },
  { key: 'cat-sports', icon: 'all', label: '分类：运动户外', run: () => router.push({ path: '/search', query: { q: '运动户外' } }) },
  { key: 'cat-other', icon: 'all', label: '分类：其他闲置', run: () => router.push('/search') }
]

/* 商品结果：打开面板时拉一次在售列表，输入时本地过滤 */
const productItems = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return []
  return products.value
    .filter((p) => String(p.title || '').toLowerCase().includes(kw))
    .slice(0, 6)
    .map((p) => ({
      key: `p-${p.id}`,
      icon: 'tag',
      label: p.title,
      hint: p.price !== undefined ? `¥${p.price}` : '',
      run: () => router.push(`/product/${p.id}`)
    }))
})

const filteredItems = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  const cmds = commands.value.filter((c) => !kw || c.label.toLowerCase().includes(kw) || (c.hint || '').toLowerCase().includes(kw))
  const cats = kw ? [] : categories
  return [...cmds, ...cats, ...productItems.value]
})

const move = (delta) => {
  const total = filteredItems.value.length
  if (!total) return
  activeIndex.value = (activeIndex.value + delta + total) % total
  nextTick(() => {
    const el = listEl.value?.querySelector(`[data-index="${activeIndex.value}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  })
}

const choose = (index) => {
  const item = filteredItems.value[index]
  if (!item) return
  close()
  item.run()
}

const open = async () => {
  const seq = ++openSeq
  visible.value = true
  keyword.value = ''
  activeIndex.value = 0
  await nextTick()
  inputEl.value?.focus()
  if (!products.value.length) {
    try {
      const res = await getProducts({ status: 'available', limit: 60 })
      if (seq !== openSeq) return
      products.value = Array.isArray(res?.data) ? res.data : (res?.data?.products || res?.products || [])
    } catch (err) {
      products.value = []
    }
  }
}

const close = () => {
  visible.value = false
}

const onKeydown = (e) => {
  if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault()
    visible.value ? close() : open()
    return
  }
  const target = e.target
  const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
  if (!typing && e.key === '/' && !visible.value) {
    e.preventDefault()
    open()
  }
}

const onOpenEvent = () => open()

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('open-quick-palette', onOpenEvent)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('open-quick-palette', onOpenEvent)
})

defineExpose({ open, close })
</script>

<style scoped>
.palette-mask {
  position: fixed;
  inset: 0;
  z-index: 1900;
  display: flex;
  justify-content: center;
  padding: 12vh 20px 20px;
  background: rgb(18 18 18 / 46%);
  backdrop-filter: blur(10px) saturate(118%);
  -webkit-backdrop-filter: blur(10px) saturate(118%);
}

.palette-box {
  width: 100%;
  max-width: 620px;
  max-height: 66vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--card);
  border-radius: 24px;
  box-shadow:
    0 40px 90px -30px rgb(0 0 0 / 38%),
    0 12px 30px -12px rgb(0 0 0 / 16%);
}

.palette-input-row {
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 18px 20px;
}

.palette-input-row svg {
  width: 19px;
  height: 19px;
  color: var(--text-3);
  flex-shrink: 0;
}

.palette-input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 15px;
}

.palette-input::placeholder { color: var(--text-4); }

.palette-kbd,
.palette-foot kbd {
  display: inline-grid;
  place-items: center;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  background: var(--cream-1);
  border-radius: 6px;
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.02em;
}

.palette-list {
  flex: 1;
  overflow-y: auto;
  padding: 0 10px 10px;
  scrollbar-width: thin;
  scrollbar-color: var(--cream-4) transparent;
}

.palette-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 11px 12px;
  border: 0;
  border-radius: 13px;
  background: transparent;
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 13.5px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.16s var(--fish-ease);
}

.palette-item.active { background: var(--cream-1); }

.palette-item-icon {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  flex: 0 0 auto;
  background: var(--cream-1);
  border-radius: 10px;
  color: var(--text-2);
  transition: background-color 0.16s var(--fish-ease), color 0.16s var(--fish-ease);
}

.palette-item-icon :deep(svg) { width: 15px; height: 15px; }

.palette-item.active .palette-item-icon { background: var(--card); color: var(--primary-2); }

.palette-item-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.palette-item-hint {
  flex-shrink: 0;
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 11px;
}

.palette-item.active .palette-item-hint { color: var(--text-3); }

.palette-empty {
  margin: 0;
  padding: 32px 0;
  text-align: center;
  color: var(--text-3);
  font-size: 13px;
}

.palette-foot {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 20px;
  background: var(--cream-1);
  color: var(--text-3);
  font-size: 10.5px;
}

.palette-foot kbd { background: var(--card); }

.palette-fade-enter-active,
.palette-fade-leave-active { transition: opacity 0.18s var(--fish-ease); }
.palette-fade-enter-from,
.palette-fade-leave-to { opacity: 0; }

@media (max-width: 767px) {
  .palette-mask { padding: 8vh 12px 12px; }
  .palette-box { max-width: none; max-height: 72vh; border-radius: 22px; }
  .palette-input-row { padding: 16px 16px; }
  .palette-foot { padding: 11px 16px; }
}
</style>
