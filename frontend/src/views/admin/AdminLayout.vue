<template>
  <div ref="shellEl" class="admin-shell" :class="{ 'is-collapsed': collapsed }" :style="accentVars" :data-admin-theme="theme">
    <!-- 左侧导航：230px 白色侧栏，支持折叠到图标轨 -->
    <aside class="admin-sidebar" aria-label="管理后台导航">
      <router-link to="/admin" class="side-brand" :title="'校园交易 · 运营后台'">
        <span class="brand-mark" aria-hidden="true">易</span>
        <span class="brand-word">
          <b>校园交易</b>
          <span>运营后台</span>
        </span>
      </router-link>

      <nav class="side-nav" aria-label="后台菜单">
        <template v-for="group in navGroups" :key="group.label">
          <p class="side-label">{{ group.label }}</p>
          <router-link
            v-for="item in group.items"
            :key="item.to"
            :to="item.to"
            class="side-item"
            :class="{ active: isActive(item) }"
            :title="item.label"
          >
            <span class="side-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path :d="item.icon" />
              </svg>
            </span>
            <span class="side-text">{{ item.label }}</span>
          </router-link>
        </template>
      </nav>

      <div class="side-bottom">
        <router-link to="/" class="side-return" :title="'回到主站'">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 11.5 12 4l9 7.5M5 10v10h14V10" />
          </svg>
          <span>回到主站</span>
        </router-link>
        <div class="side-account">
          <span class="side-avatar" aria-hidden="true">{{ adminInitial }}</span>
          <span class="side-account-text">
            <b>{{ adminName }}</b>
            <span>{{ roleLabel }}</span>
          </span>
        </div>
      </div>
    </aside>

    <div class="admin-body">
      <header class="admin-topbar">
        <div class="topbar-left">
          <button type="button" class="topbar-btn nav-toggle" aria-label="打开后台导航" title="打开后台导航" @click="toggleMenu">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <button type="button" class="topbar-btn" aria-label="刷新当前页" title="刷新当前页" @click="refreshPage">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" />
            </svg>
          </button>
          <button type="button" class="topbar-btn topbar-grid-btn" aria-label="快捷入口" title="快捷入口" @click="toggleQuick">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="4" y="4" width="6" height="6" rx="1.2" /><rect x="14" y="4" width="6" height="6" rx="1.2" /><rect x="4" y="14" width="6" height="6" rx="1.2" /><rect x="14" y="14" width="6" height="6" rx="1.2" />
            </svg>
          </button>
          <nav class="topbar-crumb" aria-label="面包屑">
            <router-link to="/admin">运营后台</router-link>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m9 18 6-6-6-6" />
            </svg>
            <b>{{ currentNavLabel }}</b>
            <span v-if="pageSub" class="crumb-sub" :title="pageSub">{{ pageSub }}</span>
          </nav>
        </div>

        <div class="topbar-actions">
          <div ref="searchBox" class="topbar-search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
            </svg>
            <input
              ref="searchInput"
              v-model.trim="searchQuery"
              type="search"
              placeholder="搜索菜单"
              aria-label="搜索后台菜单"
              @focus="searchFocused = true"
              @keydown.down.prevent="moveSearch(1)"
              @keydown.up.prevent="moveSearch(-1)"
              @keydown.enter.prevent="openSearchResult()"
              @keydown.esc="closeSearch"
            />
            <kbd>⌘ K</kbd>
            <div v-if="searchFocused && searchQuery" class="search-pop">
              <button
                v-for="(item, idx) in searchResults"
                :key="item.to"
                type="button"
                class="search-row"
                :class="{ active: idx === searchIndex }"
                @mousedown.prevent="goSearch(item)"
              >
                <span class="search-row-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path :d="item.icon" /></svg>
                </span>
                <span>{{ item.label }}</span>
                <small>{{ item.group }}</small>
              </button>
              <p v-if="!searchResults.length" class="search-empty">没有匹配的菜单</p>
            </div>
          </div>

          <button
            v-if="exporter"
            type="button"
            class="topbar-btn"
            :class="{ busy: exporting }"
            :aria-label="'导出' + exporter.label + ' CSV'"
            :title="'导出' + exporter.label + ' CSV'"
            :disabled="exporting"
            @click="doExport"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
            </svg>
          </button>
          <router-link to="/admin/notifications" class="topbar-btn" aria-label="系统消息与公告" title="系统消息与公告">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
          </router-link>
          <button type="button" class="topbar-btn" :aria-label="isFullscreen ? '退出全屏' : '全屏'" :title="isFullscreen ? '退出全屏' : '全屏'" @click="toggleFullscreen">
            <svg v-if="!isFullscreen" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" />
            </svg>
            <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 8V5a2 2 0 0 1 2-2h3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M21 16v3a2 2 0 0 1-2 2h-3" />
            </svg>
          </button>
          <button
            type="button"
            class="topbar-btn"
            :class="{ 'is-active': themeOpen }"
            aria-label="主题与界面设置"
            title="主题与界面设置"
            @click="openTheme"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
          </button>
          <button type="button" class="topbar-btn" :aria-label="theme === 'dark' ? '切换到浅色模式' : '切换到夜间模式'" :title="theme === 'dark' ? '切换到浅色模式' : '切换到夜间模式'" @click="toggleTheme">
            <svg v-if="theme === 'dark'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
            <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          </button>

          <div ref="accountBox" class="account">
            <button type="button" class="account-trigger" :aria-expanded="accountOpen" aria-label="账号菜单" @click="accountOpen = !accountOpen; quickOpen = false">
              <span class="account-avatar" aria-hidden="true">{{ adminInitial }}</span>
              <span class="account-meta">
                <b>{{ adminName }}</b>
                <small>{{ roleLabel }}</small>
              </span>
              <svg class="account-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m7 10 5 5 5-5" />
              </svg>
            </button>
            <div v-if="accountOpen" class="account-pop">
              <div class="account-pop-head">
                <span class="account-avatar account-avatar--lg" aria-hidden="true">{{ adminInitial }}</span>
                <div><b>{{ adminName }}</b><small>{{ roleLabel }} · 校园交易运营后台</small></div>
              </div>
              <router-link to="/admin/settings" class="account-row" @click="accountOpen = false">系统设置</router-link>
              <router-link to="/admin/logs" class="account-row" @click="accountOpen = false">操作日志</router-link>
              <router-link to="/" class="account-row" @click="accountOpen = false">回到主站</router-link>
              <button type="button" class="account-row is-danger" @click="logout">退出登录</button>
            </div>
          </div>
        </div>

        <!-- 快捷入口 -->
        <div v-if="quickOpen" class="quick-pop">
          <div class="quick-head"><b>快捷入口</b><button type="button" aria-label="关闭快捷入口" @click="quickOpen = false">×</button></div>
          <div class="quick-grid">
            <router-link v-for="item in quickLinks" :key="item.to" :to="item.to" class="quick-item" @click="quickOpen = false">
              <span class="quick-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path :d="item.icon" /></svg>
              </span>
              <span>{{ item.label }}</span>
            </router-link>
          </div>
        </div>
      </header>

      <!-- 工作页签 -->
      <div v-if="showTabs" class="work-tabs" aria-label="已打开页面">
        <button
          v-for="tab in workTabs"
          :key="tab.path"
          type="button"
          class="work-tab"
          :class="{ active: route.path === tab.path }"
          @click="router.push(tab.path)"
        >
          <span class="work-tab-dot" aria-hidden="true"></span>
          <span>{{ tab.label }}</span>
          <span v-if="tab.closable" class="work-tab-close" title="关闭页签" @click.stop="closeTab(tab)">×</span>
        </button>
        <span class="work-tabs-spacer"></span>
        <button type="button" class="work-tabs-more" aria-label="关闭其他页签" title="关闭其他页签" @click="closeOtherTabs">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h10" />
          </svg>
        </button>
      </div>

      <main ref="mainEl" class="admin-main">
        <router-view />
      </main>
    </div>

    <!-- 窄屏导航面板 -->
    <transition name="sheet">
      <div v-if="mobileMenuOpen" id="admin-mobile-sheet" class="admin-sheet">
        <button type="button" class="sheet-scrim" aria-label="关闭菜单" @click="mobileMenuOpen = false"></button>
        <div class="sheet-panel" role="dialog" aria-label="管理后台导航">
          <div class="sheet-head">
            <router-link to="/admin" class="sheet-brand" @click="mobileMenuOpen = false">
              <span class="brand-mark" aria-hidden="true">易</span>
              <span><b>校园交易</b><small>运营后台</small></span>
            </router-link>
            <button type="button" class="sheet-close" aria-label="关闭菜单" @click="mobileMenuOpen = false">×</button>
          </div>
          <nav class="sheet-grid">
            <template v-for="group in navGroups" :key="group.label">
              <p class="sheet-group-label">{{ group.label }}</p>
              <router-link
                v-for="item in group.items"
                :key="item.to"
                :to="item.to"
                class="sheet-item"
                :class="{ active: isActive(item) }"
                @click="mobileMenuOpen = false"
              >
                <span class="sheet-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path :d="item.icon" /></svg>
                </span>
                <span>{{ item.label }}</span>
              </router-link>
            </template>
          </nav>
          <div class="sheet-quick">
            <button type="button" class="sheet-quick-btn" @click="refreshPage(); mobileMenuOpen = false">刷新</button>
            <router-link to="/" class="sheet-quick-btn" @click="mobileMenuOpen = false">回到主站</router-link>
          </div>
        </div>
      </div>
    </transition>

    <!-- 主题与界面设置面板 -->
    <transition name="theme-sheet">
      <div v-if="themeOpen" class="theme-layer">
        <button type="button" class="theme-scrim" aria-label="关闭主题设置" @click="themeOpen = false"></button>
        <aside class="theme-panel" role="dialog" aria-modal="true" aria-label="主题与界面设置">
          <header class="theme-head">
            <div>
              <b>主题设置</b>
              <span>实时预览，自动保存到本机</span>
            </div>
            <button type="button" class="theme-close" aria-label="关闭主题设置" @click="themeOpen = false">×</button>
          </header>

          <div class="theme-body">
            <section class="tp-section">
              <div class="tp-section-head"><b>界面模式</b><span>{{ theme === 'dark' ? '深色' : '浅色' }}</span></div>
              <div class="tp-mode-grid">
                <button type="button" class="tp-mode" :class="{ active: theme === 'light' }" @click="setTheme('light')">
                  <span class="tp-mode-preview is-light" aria-hidden="true">
                    <i class="tp-mini-side"></i>
                    <i class="tp-mini-main"><em></em><em></em></i>
                  </span>
                  <b>浅色</b>
                </button>
                <button type="button" class="tp-mode" :class="{ active: theme === 'dark' }" @click="setTheme('dark')">
                  <span class="tp-mode-preview is-dark" aria-hidden="true">
                    <i class="tp-mini-side"></i>
                    <i class="tp-mini-main"><em></em><em></em></i>
                  </span>
                  <b>深色</b>
                </button>
              </div>
            </section>

            <section class="tp-section">
              <div class="tp-section-head"><b>主题色</b><span>{{ accentPreset.label }}</span></div>
              <div class="tp-swatches" role="radiogroup" aria-label="主题色">
                <button
                  v-for="item in ACCENTS"
                  :key="item.id"
                  type="button"
                  class="tp-swatch"
                  :class="{ active: accentKey === item.id }"
                  :style="{ '--swatch': item.swatch }"
                  role="radio"
                  :aria-checked="accentKey === item.id"
                  :aria-label="item.label"
                  :title="item.label"
                  @click="setAccent(item.id)"
                >
                  <svg v-if="accentKey === item.id" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>
                </button>
              </div>
              <p class="tp-accent-note">强调色同步到按钮、选中态与图表主序列；状态色保持不变。</p>
            </section>

            <section class="tp-section tp-switch-row">
              <div>
                <b>工作页签</b>
                <span>显示已打开页面的快捷切换条</span>
              </div>
              <button
                type="button"
                class="tp-switch"
                :class="{ on: showTabs }"
                role="switch"
                :aria-checked="showTabs"
                aria-label="显示工作页签"
                @click="showTabs = !showTabs; persistAppearance()"
              >
                <i></i>
              </button>
            </section>
          </div>

          <footer class="theme-foot">
            <button type="button" class="tp-reset" @click="resetAppearance">恢复默认</button>
            <span>设置仅保存在当前浏览器</span>
          </footer>
        </aside>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { ref, computed, provide, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { exportCsv } from '@/api/admin'
import { useUserStore } from '@/stores/user'
import toast from '@/utils/toast'

const THEME_KEY = 'campus_admin_theme'
const COLLAPSE_KEY = 'campus_admin_collapsed'
const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const shellEl = ref(null)
const mainEl = ref(null)

/* ---------- 主题：单一靛蓝 + 昼夜双模 ---------- */
const APPEARANCE_KEY = 'campus_admin_appearance'
const ACCENT_KEY = 'campus_admin_accent'
const ACCENTS = [
  { id: 'indigo', label: '靛蓝', swatch: '#6366f1', light: { main: '#6366f1', alt: '#818cf8', ink: '#4f46e5', soft: 10, line: 22 }, dark: { main: '#8b7bff', alt: '#a99cff', ink: '#b7acff', soft: 16, line: 34 } },
  { id: 'blue', label: '海蓝', swatch: '#2563eb', light: { main: '#2563eb', alt: '#60a5fa', ink: '#1d4ed8', soft: 10, line: 22 }, dark: { main: '#5b9dff', alt: '#8cc0ff', ink: '#b6d5ff', soft: 16, line: 34 } },
  { id: 'cyan', label: '天青', swatch: '#0e7490', light: { main: '#0e7490', alt: '#22d3ee', ink: '#0e7490', soft: 10, line: 24 }, dark: { main: '#35d6c4', alt: '#6be8dc', ink: '#9ff4ea', soft: 16, line: 34 } },
  { id: 'emerald', label: '青绿', swatch: '#047857', light: { main: '#047857', alt: '#34d399', ink: '#047857', soft: 10, line: 24 }, dark: { main: '#3ddc97', alt: '#74eeb8', ink: '#a6f6d1', soft: 16, line: 34 } },
  { id: 'amber', label: '琥珀', swatch: '#b45309', light: { main: '#b45309', alt: '#f59e0b', ink: '#b45309', soft: 12, line: 26 }, dark: { main: '#ffc24d', alt: '#ffdb8f', ink: '#ffe6b5', soft: 18, line: 38 } },
  { id: 'rose', label: '玫红', swatch: '#be123c', light: { main: '#be123c', alt: '#fb7185', ink: '#be123c', soft: 10, line: 24 }, dark: { main: '#ff6b8a', alt: '#ff9db5', ink: '#ffbfd0', soft: 16, line: 36 } }
]
const loadSavedTheme = () => {
  try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light' } catch { return 'light' }
}
const loadTabs = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(APPEARANCE_KEY) || '{}')
    return saved.tabs !== false
  } catch { return true }
}
const loadAccent = () => {
  try {
    const saved = localStorage.getItem(ACCENT_KEY)
    return ACCENTS.some((a) => a.id === saved) ? saved : 'indigo'
  } catch { return 'indigo' }
}
const theme = ref(loadSavedTheme())
const accentKey = ref(loadAccent())
const accentPreset = computed(() => ACCENTS.find((a) => a.id === accentKey.value) || ACCENTS[0])
const accentVars = computed(() => {
  const mode = theme.value === 'dark' ? 'dark' : 'light'
  const tone = accentPreset.value[mode]
  return {
    '--campus-accent': tone.main,
    '--campus-accent-2': tone.alt,
    '--campus-accent-soft': `color-mix(in srgb, ${tone.main} ${tone.soft}%, transparent)`,
    '--campus-accent-line': `color-mix(in srgb, ${tone.main} ${tone.line}%, transparent)`,
    '--campus-accent-ink': tone.ink,
    '--campus-accent-grad': `linear-gradient(135deg, ${tone.main} 0%, ${tone.alt} 100%)`,
    '--campus-accent-on': mode === 'dark' ? '#0b0e15' : '#ffffff'
  }
})
const themeOpen = ref(false)
const showTabs = ref(loadTabs())
provide('adminTheme', theme)

const persistAppearance = () => {
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ tabs: showTabs.value }))
  } catch { /* ignore */ }
}

const setTheme = (value) => {
  theme.value = value === 'dark' ? 'dark' : 'light'
  try { localStorage.setItem(THEME_KEY, theme.value) } catch { /* ignore */ }
}
const setAccent = (id) => {
  if (!ACCENTS.some((a) => a.id === id)) return
  accentKey.value = id
  try { localStorage.setItem(ACCENT_KEY, id) } catch { /* ignore */ }
}
const syncAccentVars = () => {
  const vars = accentVars.value
  Object.entries(vars).forEach(([key, value]) => document.documentElement.style.setProperty(key, value))
}
watch([theme, accentKey], syncAccentVars, { immediate: true })
watch(theme, (value) => {
  document.documentElement.dataset.adminTheme = value
}, { immediate: true })

const toggleTheme = () => setTheme(theme.value === 'dark' ? 'light' : 'dark')
const openTheme = () => { themeOpen.value = true }
watch(showTabs, persistAppearance)

const resetAppearance = () => {
  showTabs.value = true
  setAccent('indigo')
  setTheme('light')
  toast.success('已恢复默认外观')
}

/* ---------- 侧栏折叠 ---------- */
const collapsed = ref(false)
try { collapsed.value = localStorage.getItem(COLLAPSE_KEY) === '1' } catch { /* ignore */ }
const toggleCollapsed = () => {
  collapsed.value = !collapsed.value
  try { localStorage.setItem(COLLAPSE_KEY, collapsed.value ? '1' : '0') } catch { /* ignore */ }
}
const toggleMenu = () => {
  if (window.matchMedia('(max-width: 760px)').matches) mobileMenuOpen.value = true
  else toggleCollapsed()
}

/* ---------- 管理员 ---------- */
const adminName = ref('管理员')
const adminRole = ref('admin')
const adminInitial = computed(() => (adminName.value || 'A').slice(0, 1).toUpperCase())
const roleLabel = computed(() => (adminRole.value === 'super_admin' ? '超级管理员' : '管理员'))
provide('adminName', adminName)

/* ---------- 全屏 ---------- */
const isFullscreen = ref(false)
const syncFullscreen = () => { isFullscreen.value = !!document.fullscreenElement }
const toggleFullscreen = async () => {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
    else await document.exitFullscreen()
  } catch { /* 浏览器不支持时静默 */ }
}

/* ---------- 账号菜单 / 快捷入口 / 搜索 ---------- */
const accountBox = ref(null)
const searchBox = ref(null)
const searchInput = ref(null)
const accountOpen = ref(false)
const quickOpen = ref(false)
const searchFocused = ref(false)
const searchQuery = ref('')
const searchIndex = ref(0)

const closeSearch = () => { searchFocused.value = false; searchQuery.value = '' }
const toggleQuick = () => { quickOpen.value = !quickOpen.value; accountOpen.value = false }

const onDocumentClick = (e) => {
  if (accountBox.value && !accountBox.value.contains(e.target)) accountOpen.value = false
  if (searchBox.value && !searchBox.value.contains(e.target)) closeSearch()
  if (!e.target.closest?.('.quick-pop') && !e.target.closest?.('.topbar-grid-btn')) quickOpen.value = false
}

const onKeydown = (e) => {
  if (e.key === 'Escape') {
    mobileMenuOpen.value = false
    accountOpen.value = false
    quickOpen.value = false
    themeOpen.value = false
    closeSearch()
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    searchInput.value?.focus()
    searchFocused.value = true
  }
}

/* ---------- 移动端菜单 ---------- */
const mobileMenuOpen = ref(false)
watch(() => route.fullPath, () => {
  mobileMenuOpen.value = false
  accountOpen.value = false
  quickOpen.value = false
  nextTick(() => { if (mainEl.value) mainEl.value.scrollTop = 0 })
})

/* ---------- 导航 ---------- */
const primaryNav = [
  { to: '/admin', label: '工作台', exact: true, icon: 'M4 20h16M4 20V9m5 11V4m5 16v-7m5 7V7' },
  { to: '/admin/users', label: '用户管理', icon: 'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm12 10v-2a4 4 0 0 0-3-3.9M15 3.1a4 4 0 0 1 0 7.8' },
  { to: '/admin/products', label: '商品管理', icon: 'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4H6ZM3 6h18M16 10a4 4 0 0 1-8 0' },
  { to: '/admin/orders', label: '订单管理', icon: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6ZM14 2v6h6M8 13h8M8 17h5' },
  { to: '/admin/disputes', label: '纠纷处理', icon: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10ZM12 8v5M12 16h.01' },
  { to: '/admin/trust', label: '信用申诉', icon: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10ZM9 12l2 2 4-4' },
  { to: '/admin/reviews', label: '评价治理', icon: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2Z' },
  { to: '/admin/messages', label: '消息监管', icon: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z' },
  { to: '/admin/feedback', label: '用户反馈', icon: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z' }
]

const secondaryNav = [
  { to: '/admin/categories', label: '类目管理', icon: 'M20.59 13.41 12 22l-9-9V4a1 1 0 0 1 1-1h9l8.59 8.59a2 2 0 0 1 0 2.82ZM7.5 7.5h.01' },
  { to: '/admin/notifications', label: '公告通知', icon: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0' },
  { to: '/admin/files', label: '文件管理', icon: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2v11ZM8.5 13.5l2.5 3 3.5-4.5 3.5 4.5' },
  { to: '/admin/ai', label: 'AI 引擎', icon: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Z' },
  { to: '/admin/settings', label: '系统设置', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z' },
  { to: '/admin/logs', label: '操作日志', icon: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01' }
]

const navGroups = [
  { label: '运营工作台', items: primaryNav },
  { label: '配置与审计', items: secondaryNav }
]

const navItems = [...primaryNav, ...secondaryNav]
const isActive = (item) => (item.exact ? route.path === item.to : route.path.startsWith(item.to))
const currentNavLabel = computed(() => navItems.find((it) => isActive(it))?.label || '控制台')
/* 页内的标题与说明在电脑端移到顶栏面包屑里显示，靠这个 ref 承接当前页的说明文字 */
const pageSub = ref('')

const quickLinks = [
  { label: '用户管理', to: '/admin/users', icon: primaryNav[1].icon },
  { label: '商品审核', to: '/admin/products', icon: primaryNav[2].icon },
  { label: '订单查询', to: '/admin/orders', icon: primaryNav[3].icon },
  { label: '纠纷处理', to: '/admin/disputes', icon: primaryNav[4].icon },
  { label: '用户反馈', to: '/admin/feedback', icon: primaryNav[8].icon },
  { label: '公告通知', to: '/admin/notifications', icon: secondaryNav[1].icon },
  { label: '操作日志', to: '/admin/logs', icon: secondaryNav[5].icon },
  { label: '系统设置', to: '/admin/settings', icon: secondaryNav[4].icon }
]

const searchResults = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return []
  return navItems.filter((item) => item.label.toLowerCase().includes(q)).slice(0, 8)
})
watch(searchResults, () => { searchIndex.value = 0 })
const moveSearch = (step) => {
  if (!searchResults.value.length) return
  searchIndex.value = (searchIndex.value + step + searchResults.value.length) % searchResults.value.length
}
const openSearchResult = () => {
  const item = searchResults.value[searchIndex.value]
  if (item) goSearch(item)
}
const goSearch = (item) => {
  router.push(item.to)
  closeSearch()
}

/* ---------- 工作页签 ---------- */
const workTabs = ref([{ path: '/admin', label: '工作台', closable: false }])
const ensureTab = (path) => {
  const found = navItems.find((it) => (it.exact ? path === it.to : path.startsWith(it.to)))
  if (!found) return
  if (!workTabs.value.some((tab) => tab.path === found.to)) {
    workTabs.value.push({ path: found.to, label: found.label, closable: found.to !== '/admin' })
  }
}
watch(() => route.path, (path) => ensureTab(path), { immediate: true })
const closeTab = (tab) => {
  const idx = workTabs.value.findIndex((item) => item.path === tab.path)
  if (idx < 0) return
  workTabs.value.splice(idx, 1)
  if (route.path === tab.path) {
    const nextTab = workTabs.value[Math.max(0, idx - 1)] || workTabs.value[0]
    router.push(nextTab ? nextTab.path : '/admin')
  }
}
const closeOtherTabs = () => {
  workTabs.value = workTabs.value.filter((tab) => !tab.closable || tab.path === route.path)
}

/* ---------- 刷新 / 导出 ---------- */
const refreshPage = () => window.dispatchEvent(new CustomEvent('admin:refresh'))
const exporters = {
  '/admin/users': { type: 'users', label: '用户' },
  '/admin/products': { type: 'products', label: '商品' },
  '/admin/orders': { type: 'orders', label: '订单' },
  '/admin/reviews': { type: 'reviews', label: '评价' }
}
const exporter = computed(() => exporters[route.path])
const exporting = ref(false)
const doExport = async () => {
  const exp = exporter.value
  if (!exp || exporting.value) return
  exporting.value = true
  try {
    await exportCsv(exp.type, `${exp.type}-${new Date().toISOString().slice(0, 10)}.csv`)
    toast.success(`已导出${exp.label} CSV`)
  } catch {
    toast.error(`导出${exp.label}失败，请稍后重试`)
  } finally {
    exporting.value = false
  }
}

/* ---------- 退出 ---------- */
const logout = () => {
  accountOpen.value = false
  userStore.logout()
  router.push('/login')
}

onMounted(() => {
  try {
    const info = JSON.parse(localStorage.getItem('userInfo') || '{}')
    if (info.username) adminName.value = info.username
    adminRole.value = info.role || 'admin'
  } catch { /* ignore */ }
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', syncFullscreen)
  nextTick(() => ensureTab(route.path))
  delete document.documentElement.dataset.adminDensity

  // 表格卡片化的列名：首屏补一次，之后跟着内容变化补（只在列表重渲染时才写）
  nextTick(() => { stampTableLabels(); syncPageSub() })
  labelObserver = new MutationObserver(() => { stampTableLabels(); syncPageSub() })
  if (mainEl.value) labelObserver.observe(mainEl.value, { childList: true, subtree: true })
})

/* 手机端把宽表格变成卡片：把表头文字落到每个单元格的 data-label 上，
   由 admin-mobile-fit.css 的 td::before 显示。内容只有一份，不复制 DOM。
   表格是接口异步渲染的，所以除了首次，还要跟着 tbody 的变化补写。 */
let labelObserver = null
const syncPageSub = () => {
  const el = (mainEl.value || document).querySelector('.page-head .page-sub')
  pageSub.value = el ? el.textContent.trim() : ''
}
const stampTableLabels = () => {
  const root = mainEl.value || document
  root.querySelectorAll('table.admin-table').forEach((table) => {
    const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent.trim())
    if (!heads.length) return
    table.querySelectorAll('tbody tr').forEach((row) => {
      let i = 0
      for (const cell of row.children) {
        if (cell.tagName !== 'TD') continue
        if (!cell.hasAttribute('data-label')) cell.dataset.label = heads[i] || ''
        i += 1
      }
    })
  })
}

onBeforeUnmount(() => {
  if (labelObserver) labelObserver.disconnect()
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', syncFullscreen)
  delete document.documentElement.dataset.adminTheme
  ;['--campus-accent', '--campus-accent-2', '--campus-accent-soft', '--campus-accent-line', '--campus-accent-ink', '--campus-accent-grad', '--campus-accent-on']
    .forEach((key) => document.documentElement.style.removeProperty(key))
})
</script>

<style src="./admin.css"></style>
<style src="./art-admin.css"></style>
<style src="./glass-admin.css"></style>

<style scoped>
/* ============ 侧栏：230px 白色，折叠 64px ============ */
.admin-shell {
  --ad-sidebar-w: 230px;
  min-height: 100vh;
  display: grid;
  grid-template-columns: var(--ad-sidebar-w) minmax(0, 1fr);
  background: #f7f8fa;
  color: var(--ad-ink);
  font-family: var(--mg-sans);
  transition: grid-template-columns .22s var(--mg-ease-out), background-color .2s ease;
}
.admin-shell.is-collapsed { --ad-sidebar-w: 64px; }

.admin-sidebar {
  position: sticky;
  top: 0;
  z-index: 60;
  height: 100vh;
  display: flex;
  flex-direction: column;
  padding: 0 8px 12px;
  background: #fff;
  border-right: 1px solid #e6eaeb;
  box-shadow: none;
  overflow: hidden;
  transition: padding .2s var(--mg-ease-out);
}
.is-collapsed .admin-sidebar { padding: 0 6px 12px; }

.side-brand {
  height: 60px;
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  color: #323251;
  text-decoration: none;
  white-space: nowrap;
}
.is-collapsed .side-brand { padding: 0; justify-content: center; }

.brand-mark {
  width: 30px;
  height: 30px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 8px;
  /* 跟随后台主题色选择器：accentVars 注入 --campus-accent-grad，logo 与按钮/选中态同步变色 */
  background: var(--campus-accent-grad, var(--ad-brand-grad, linear-gradient(135deg, #5d87ff 0%, #7da2ff 100%)));
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  box-shadow: 0 4px 10px var(--campus-accent-line, rgb(93 135 255 / .22));
}
.brand-word { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.brand-word b { font-size: 15px; font-weight: 600; line-height: 1.15; letter-spacing: .01em; }
.brand-word span { font-size: 10px; color: #949eb7; letter-spacing: .04em; }
.is-collapsed .brand-word { display: none; }

.side-nav {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 2px 0 0;
  scrollbar-width: thin;
}
.side-label {
  margin: 12px 10px 6px;
  font-size: 11px;
  color: #949eb7;
  line-height: 1;
  white-space: nowrap;
}
.is-collapsed .side-label { margin: 10px 0 6px; text-align: center; font-size: 0; height: 1px; overflow: hidden; }

.side-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  height: 42px;
  padding: 0 10px;
  margin-bottom: 2px;
  border-radius: 8px;
  color: #4d5875;
  font-size: 13px;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color .16s ease, color .16s ease;
}
.side-item:hover { background: #f5f7fa; color: #323251; }
.side-item.active { background: var(--ad-accent-soft, #edf2ff); color: var(--ad-accent, #5d87ff); font-weight: 500; }
.is-collapsed .side-item { justify-content: center; padding: 0; gap: 0; }
.is-collapsed .side-text { display: none; }
.is-collapsed .side-item.active::before {
  content: "";
  position: absolute;
  left: 0;
  width: 2px;
  height: 18px;
  border-radius: 2px;
  background: var(--ad-accent, #5d87ff);
}
.side-icon { display: grid; place-items: center; width: 18px; height: 18px; flex: none; opacity: .92; }
.side-icon svg { width: 17px; height: 17px; }

.side-bottom { flex: none; padding-top: 8px; border-top: 1px solid #eef1f4; }
.side-return {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 0 10px;
  color: #7987a1;
  font-size: 12px;
  text-decoration: none;
  border-radius: 8px;
}
.side-return:hover { background: #f5f7fa; color: #323251; }
.side-return svg { width: 15px; height: 15px; }
.is-collapsed .side-return { justify-content: center; padding: 0; }
.is-collapsed .side-return span { display: none; }

.side-account {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-top: 6px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #f9fafb;
  overflow: hidden;
}
.is-collapsed .side-account { padding: 6px 0; justify-content: center; background: transparent; }
.side-avatar {
  width: 26px;
  height: 26px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 7px;
  background: var(--ad-accent-soft, #edf2ff);
  color: var(--ad-accent, #5d87ff);
  font-size: 12px;
  font-weight: 600;
}
.side-account-text { display: flex; flex-direction: column; min-width: 0; gap: 1px; }
.side-account-text b { overflow: hidden; text-overflow: ellipsis; font-size: 12px; font-weight: 600; color: #323251; }
.side-account-text span { font-size: 10px; color: #949eb7; }
.is-collapsed .side-account-text { display: none; }

/* ============ 主区 ============ */
.admin-body { min-width: 0; display: flex; flex-direction: column; min-height: 100vh; }

.admin-topbar {
  position: sticky;
  top: 0;
  z-index: 50;
  height: 60px;
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 18px;
  background: #fff;
  border-bottom: 1px solid #eef1f4;
}
.topbar-left { display: flex; align-items: center; gap: 2px; min-width: 0; }
.topbar-btn {
  width: 34px;
  height: 34px;
  flex: none;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #5f6b85;
  cursor: pointer;
  transition: background-color .16s ease, color .16s ease;
}
.topbar-btn:hover { background: #f5f7fa; color: #323251; }
.topbar-btn:disabled { opacity: .4; cursor: not-allowed; }
.topbar-btn svg { width: 17px; height: 17px; }
.topbar-btn.busy svg { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.topbar-crumb {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin-left: 10px;
  font-size: 13px;
  white-space: nowrap;
}
.topbar-crumb a { color: #949eb7; text-decoration: none; }
.topbar-crumb a:hover { color: var(--ad-accent, #5d87ff); }
.topbar-crumb svg { width: 13px; height: 13px; color: #c0c6d4; }
.topbar-crumb b { color: #323251; font-weight: 500; overflow: hidden; text-overflow: ellipsis; }
.topbar-crumb b { flex: none; }
.topbar-crumb .crumb-sub {
  flex: 0 1 auto;
  min-width: 0;
  max-width: min(26vw, 380px);
  font-size: 12.5px;
  color: var(--ad-ink-3, #6b7280);
  overflow: hidden;
  text-overflow: ellipsis;
}
.topbar-crumb .crumb-sub::before { content: '·'; margin: 0 8px 0 2px; color: var(--ad-ink-4, #a2a9b8); }
@media (max-width: 1359px) { .topbar-crumb .crumb-sub { display: none; } }

.topbar-actions { display: flex; align-items: center; gap: 4px; margin-left: auto; }

.topbar-search {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  width: 188px;
  height: 32px;
  margin-right: 6px;
  padding: 0 8px;
  border: 1px solid #e6eaeb;
  border-radius: 7px;
  background: #f9fafb;
  color: #949eb7;
  transition: border-color .16s ease, background-color .16s ease;
}
.topbar-search:focus-within { border-color: var(--ad-accent, #5d87ff); background: #fff; }
.topbar-search > svg { width: 15px; height: 15px; flex: none; }
.topbar-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: #323251;
  font-size: 12px;
}
.topbar-search input::placeholder { color: #949eb7; }
.topbar-search kbd {
  flex: none;
  padding: 1px 5px;
  border: 1px solid #e6eaeb;
  border-radius: 4px;
  background: #fff;
  color: #949eb7;
  font-family: var(--mg-sans);
  font-size: 10px;
}

.search-pop {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  width: 280px;
  padding: 6px;
  border: 1px solid #e6eaeb;
  border-radius: 9px;
  background: #fff;
  box-shadow: 0 12px 32px rgb(50 50 81 / .12);
  z-index: 80;
}
.search-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 38px;
  padding: 0 9px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #4d5875;
  text-align: left;
  font-size: 12px;
  cursor: pointer;
}
.search-row:hover, .search-row.active { background: var(--ad-accent-soft, #edf2ff); color: var(--ad-accent, #5d87ff); }
.search-row-icon { display: grid; place-items: center; width: 16px; height: 16px; }
.search-row-icon svg { width: 15px; height: 15px; }
.search-row small { margin-left: auto; color: #949eb7; font-size: 10px; }
.search-empty { margin: 6px 8px 10px; color: #949eb7; font-size: 12px; }

.quick-pop {
  position: absolute;
  top: 54px;
  left: 92px;
  width: 300px;
  padding: 12px;
  border: 1px solid #e6eaeb;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 16px 40px rgb(50 50 81 / .13);
  z-index: 80;
}
.quick-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; font-size: 12px; color: #323251; }
.quick-head button { border: 0; background: transparent; color: #949eb7; font-size: 16px; cursor: pointer; }
.quick-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
.quick-item { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 9px; border-radius: 6px; color: #5f6b85; font-size: 12px; text-decoration: none; }
.quick-item:hover { background: #f5f7fa; color: var(--ad-accent, #5d87ff); }
.quick-icon { display: grid; place-items: center; width: 16px; height: 16px; color: #7987a1; }
.quick-icon svg { width: 15px; height: 15px; }

.account { position: relative; margin-left: 4px; }
.account-trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 0 6px 0 3px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  cursor: pointer;
}
.account-trigger:hover { background: #f5f7fa; }
.account-avatar { width: 28px; height: 28px; display: grid; place-items: center; border-radius: 7px; background: var(--ad-accent-soft, #edf2ff); color: var(--ad-accent, #5d87ff); font-size: 12px; font-weight: 600; }
.account-avatar--lg { width: 36px; height: 36px; font-size: 14px; }
.account-meta { display: flex; flex-direction: column; min-width: 0; text-align: left; }
.account-meta b { font-size: 12px; font-weight: 500; color: #323251; max-width: 96px; overflow: hidden; text-overflow: ellipsis; }
.account-meta small { font-size: 10px; color: #949eb7; }
.account-caret { width: 13px; height: 13px; color: #949eb7; transition: transform .16s ease; }
.account-trigger[aria-expanded='true'] .account-caret { transform: rotate(180deg); }

.account-pop {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  width: 210px;
  padding: 6px;
  border: 1px solid #e6eaeb;
  border-radius: 9px;
  background: #fff;
  box-shadow: 0 16px 40px rgb(50 50 81 / .13);
  z-index: 80;
}
.account-pop-head { display: flex; align-items: center; gap: 9px; padding: 8px; margin-bottom: 4px; border-bottom: 1px solid #eef1f4; }
.account-pop-head div { display: flex; flex-direction: column; gap: 1px; }
.account-pop-head b { font-size: 12px; color: #323251; }
.account-pop-head small { font-size: 10px; color: #949eb7; }
.account-row {
  display: flex;
  align-items: center;
  width: 100%;
  height: 34px;
  padding: 0 9px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #5f6b85;
  font-size: 12px;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}
.account-row:hover { background: #f5f7fa; color: #323251; }
.account-row.is-danger { color: #f56c6c; }

/* ============ 工作页签 ============ */
.work-tabs {
  height: 42px;
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 18px;
  background: #fff;
  border-bottom: 1px solid #eef1f4;
  overflow-x: auto;
  scrollbar-width: none;
}
.work-tabs::-webkit-scrollbar { display: none; }
.work-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: #7987a1;
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
}
.work-tab:hover { background: #f5f7fa; color: #323251; }
.work-tab.active { background: var(--ad-accent-soft, #edf2ff); border-color: var(--ad-accent-line, #dbe5ff); color: var(--ad-accent, #5d87ff); }
.work-tab-dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; opacity: .45; }
.work-tab.active .work-tab-dot { opacity: 1; }
.work-tab-close { margin-left: 1px; color: #949eb7; font-size: 12px; line-height: 1; }
.work-tab-close:hover { color: #f56c6c; }
.work-tabs-spacer { flex: 1; }
.work-tabs-more { width: 28px; height: 26px; display: grid; place-items: center; border: 0; border-radius: 5px; background: transparent; color: #949eb7; cursor: pointer; }
.work-tabs-more:hover { background: #f5f7fa; color: var(--ad-accent, #5d87ff); }
.work-tabs-more svg { width: 14px; height: 14px; }

/* ============ 内容区 ============ */
.admin-main {
  flex: 1;
  width: 100%;
  max-width: 1600px;
  margin: 0 auto;
  padding: 16px 20px 32px;
}

/* ============ 深色 ============ */
:global(.admin-shell[data-admin-theme='dark']) { background: #070707; }
:global(.admin-shell[data-admin-theme='dark'] .admin-sidebar) { background: #111112; border-right-color: #232328; }
:global(.admin-shell[data-admin-theme='dark'] .side-brand),
:global(.admin-shell[data-admin-theme='dark'] .brand-word b),
:global(.admin-shell[data-admin-theme='dark'] .topbar-crumb b),
:global(.admin-shell[data-admin-theme='dark'] .account-meta b),
:global(.admin-shell[data-admin-theme='dark'] .side-account-text b) { color: #e3e3e8; }
:global(.admin-shell[data-admin-theme='dark'] .side-item) { color: #ababba; }
:global(.admin-shell[data-admin-theme='dark'] .side-item:hover) { background: #1e1e23; color: #e3e3e8; }
:global(.admin-shell[data-admin-theme='dark'] .side-item.active) { background: var(--ad-accent-soft); color: var(--ad-accent-ink); }
:global(.admin-shell[data-admin-theme='dark'] .side-bottom) { border-top-color: #232328; }
:global(.admin-shell[data-admin-theme='dark'] .side-account) { background: #161618; }
:global(.admin-shell[data-admin-theme='dark'] .side-avatar) { background: var(--ad-accent-soft); color: var(--ad-accent-ink); }
:global(.admin-shell[data-admin-theme='dark'] .admin-topbar) { background: #111112; border-bottom-color: #232328; }
:global(.admin-shell[data-admin-theme='dark'] .topbar-btn) { color: #ababba; }
:global(.admin-shell[data-admin-theme='dark'] .topbar-btn:hover) { background: #1e1e23; color: #e3e3e8; }
:global(.admin-shell[data-admin-theme='dark'] .topbar-search) { background: #161618; border-color: #2a2a30; }
:global(.admin-shell[data-admin-theme='dark'] .topbar-search kbd) { background: #1e1e23; border-color: #2a2a30; color: #8f8fa3; }
:global(.admin-shell[data-admin-theme='dark'] .work-tabs) { background: #111112; border-bottom-color: #232328; }
:global(.admin-shell[data-admin-theme='dark'] .work-tab) { color: #8f8fa3; }
:global(.admin-shell[data-admin-theme='dark'] .work-tab:hover) { background: #1e1e23; color: #e3e3e8; }
:global(.admin-shell[data-admin-theme='dark'] .work-tab.active) { background: var(--ad-accent-soft); border-color: var(--ad-accent-line); color: var(--ad-accent-ink); }
:global(.admin-shell[data-admin-theme='dark'] .search-pop),
:global(.admin-shell[data-admin-theme='dark'] .quick-pop),
:global(.admin-shell[data-admin-theme='dark'] .account-pop) { background: #161618; border-color: #2a2a30; box-shadow: 0 16px 40px rgb(0 0 0 / .45); }
:global(.admin-shell[data-admin-theme='dark'] .search-row),
:global(.admin-shell[data-admin-theme='dark'] .quick-item),
:global(.admin-shell[data-admin-theme='dark'] .account-row) { color: #ababba; }
:global(.admin-shell[data-admin-theme='dark'] .search-row:hover),
:global(.admin-shell[data-admin-theme='dark'] .search-row.active),
:global(.admin-shell[data-admin-theme='dark'] .quick-item:hover),
:global(.admin-shell[data-admin-theme='dark'] .account-row:hover) { background: #1e1e23; color: var(--ad-accent-ink); }

/* ============ 响应式 ============ */
@media (max-width: 1180px) {
  .admin-shell { --ad-sidebar-w: 210px; }
  .topbar-search { width: 160px; }
}
@media (max-width: 900px) {
  .admin-shell { --ad-sidebar-w: 64px; grid-template-columns: 64px minmax(0, 1fr); }
  .side-brand { padding: 0; justify-content: center; }
  .brand-word { display: none; }
  .side-label { font-size: 0; height: 1px; overflow: hidden; margin: 10px 0 6px; }
  .side-item { justify-content: center; padding: 0; }
  .side-text, .side-badge { display: none; }
  .side-return { justify-content: center; padding: 0; }
  .side-return span { display: none; }
  .side-account { justify-content: center; padding: 6px 0; background: transparent; }
  .side-account-text { display: none; }
  .topbar-crumb { display: none; }
  .topbar-search { display: none; }
  .account-meta { display: none; }
  .admin-main { padding: 12px 14px 28px; }
  .work-tabs { padding: 0 12px; }
}
@media (max-width: 640px) {
  .admin-shell { --ad-sidebar-w: 0px; grid-template-columns: minmax(0, 1fr); }
  .admin-sidebar { display: none; }
  .topbar-grid-btn { display: none; }
  .topbar-actions { gap: 0; }
  .topbar-btn { width: 32px; height: 32px; }
  .work-tabs { height: 38px; }
  .admin-main { padding: 10px 12px 24px; }
}

/* 移动菜单 */
.admin-sheet { position: fixed; inset: 0; z-index: 120; }
.sheet-scrim { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: rgb(15 18 30 / .42); backdrop-filter: blur(2px); }
.sheet-panel { position: absolute; top: 0; left: 0; bottom: 0; width: min(300px, 86vw); display: flex; flex-direction: column; background: #fff; box-shadow: 8px 0 32px rgb(0 0 0 / .16); }
.sheet-head { display: flex; align-items: center; justify-content: space-between; height: 60px; padding: 0 16px; border-bottom: 1px solid #eef1f4; }
.sheet-brand { display: flex; align-items: center; gap: 9px; color: #323251; text-decoration: none; }
.sheet-brand span:last-child { display: flex; flex-direction: column; }
.sheet-brand b { font-size: 14px; }
.sheet-brand small { font-size: 10px; color: #949eb7; }
.sheet-close { border: 0; background: transparent; color: #7987a1; font-size: 20px; cursor: pointer; }
.sheet-grid { flex: 1; overflow-y: auto; padding: 8px 10px; }
.sheet-group-label { margin: 10px 8px 6px; font-size: 11px; color: #949eb7; }
.sheet-item { display: flex; align-items: center; gap: 10px; height: 42px; padding: 0 10px; border-radius: 8px; color: #4d5875; font-size: 13px; text-decoration: none; }
.sheet-item.active { background: var(--ad-accent-soft, #edf2ff); color: var(--ad-accent, #5d87ff); }
.sheet-icon { display: grid; place-items: center; width: 18px; height: 18px; }
.sheet-icon svg { width: 17px; height: 17px; }
.sheet-quick { display: flex; gap: 8px; padding: 12px 16px 20px; border-top: 1px solid #eef1f4; }
.sheet-quick-btn { flex: 1; height: 34px; display: grid; place-items: center; border: 1px solid #e6eaeb; border-radius: 6px; background: #fff; color: #5f6b85; font-size: 12px; text-decoration: none; }

.sheet-enter-active, .sheet-leave-active { transition: opacity .2s ease; }
.sheet-enter-active .sheet-panel, .sheet-leave-active .sheet-panel { transition: transform .24s var(--mg-ease-out); }
.sheet-enter-from, .sheet-leave-to { opacity: 0; }
.sheet-enter-from .sheet-panel, .sheet-leave-to .sheet-panel { transform: translateX(-100%); }

/* ============ 主题设置面板 ============ */
.topbar-btn.is-active { background: var(--ad-accent-soft); color: var(--ad-accent-ink); }

.theme-layer { position: fixed; inset: 0; z-index: 130; display: flex; justify-content: flex-end; }
.theme-scrim { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: var(--ad-backdrop); cursor: default; }
.theme-panel {
  position: relative;
  z-index: 1;
  width: min(368px, 92vw);
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--ad-surface);
  border-left: 1px solid var(--ad-line);
  box-shadow: -18px 0 48px rgb(20 20 40 / .12);
}
.theme-head { flex: none; display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 22px 22px 18px; }
.theme-head div { display: flex; flex-direction: column; gap: 4px; }
.theme-head b { color: var(--ad-ink); font-size: 16px; font-weight: 600; }
.theme-head span { color: var(--ad-ink-3); font-size: 12px; }
.theme-close { width: 28px; height: 28px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--ad-ink-3); font-size: 20px; line-height: 1; cursor: pointer; }
.theme-close:hover { background: var(--ad-hover); color: var(--ad-ink); }
.theme-body { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 22px 24px; }
.tp-section { padding: 18px 0; border-bottom: 1px solid var(--ad-line-soft); }
.tp-section:last-child { border-bottom: 0; }
.tp-section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 13px; }
.tp-section-head b, .tp-switch-row b { color: var(--ad-ink); font-size: 13px; font-weight: 600; }
.tp-section-head span { color: var(--ad-ink-3); font-size: 11px; }
.tp-mode-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.tp-mode { padding: 8px; border: 1px solid var(--ad-line); border-radius: 9px; background: var(--ad-surface); text-align: left; cursor: pointer; transition: border-color .16s ease, box-shadow .16s ease; }
.tp-mode:hover { border-color: var(--ad-accent-line); }
.tp-mode.active { border-color: var(--ad-accent); box-shadow: 0 0 0 2px var(--ad-accent-soft); }
.tp-mode-preview { position: relative; display: flex; height: 58px; overflow: hidden; border-radius: 6px; border: 1px solid var(--ad-line-soft); }
.tp-mode-preview.is-light { background: #f7f8fa; }
.tp-mode-preview.is-dark { background: #101013; border-color: #2a2a30; }
.tp-mini-side { width: 30%; height: 100%; background: #fff; border-right: 1px solid #eef1f4; }
.tp-mode-preview.is-dark .tp-mini-side { background: #18181b; border-right-color: #292930; }
.tp-mini-main { flex: 1; padding: 7px; display: flex; flex-direction: column; gap: 5px; }
.tp-mini-main em { display: block; width: 100%; height: 12px; border-radius: 3px; background: #fff; border: 1px solid #eef1f4; }
.tp-mode-preview.is-dark .tp-mini-main em { background: #1c1c20; border-color: #2a2a30; }
.tp-mini-main em:first-child { height: 16px; }
.tp-mode b { display: block; margin-top: 7px; padding-left: 2px; color: var(--ad-ink-2); font-size: 12px; font-weight: 500; }
.tp-mode.active b { color: var(--ad-accent-ink); }
.tp-swatches { display: flex; align-items: center; gap: 13px; }
.tp-swatch { position: relative; width: 28px; height: 28px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 50%; background: var(--swatch); color: #fff; cursor: pointer; transition: transform .15s ease, box-shadow .15s ease; }
.tp-swatch:hover { transform: translateY(-1px); }
.tp-swatch.active { box-shadow: 0 0 0 3px var(--ad-surface), 0 0 0 5px var(--swatch); }
.tp-swatch svg { width: 14px; height: 14px; }
.tp-seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 3px; border-radius: 7px; background: var(--ad-surface-2); }
.tp-seg button { height: 31px; border: 0; border-radius: 5px; background: transparent; color: var(--ad-ink-2); font-size: 12px; cursor: pointer; transition: background-color .16s ease, color .16s ease; }
.tp-seg button:hover { color: var(--ad-ink); }
.tp-seg button.active { background: var(--ad-surface); color: var(--ad-accent-ink); box-shadow: 0 1px 3px rgb(20 20 40 / .08); }
.tp-switch-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.tp-switch-row > div { display: flex; flex-direction: column; gap: 4px; }
.tp-switch-row span { color: var(--ad-ink-3); font-size: 11px; }
.tp-switch { width: 40px; height: 22px; flex: none; padding: 2px; border: 0; border-radius: 999px; background: var(--ad-line-strong); cursor: pointer; transition: background-color .18s ease; }
.tp-switch i { display: block; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgb(0 0 0 / .16); transition: transform .18s var(--mg-ease-out); }
.tp-switch.on { background: var(--ad-accent); }
.tp-switch.on i { transform: translateX(18px); }
.theme-foot { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 15px 22px 20px; border-top: 1px solid var(--ad-line-soft); }
.tp-reset { height: 32px; padding: 0 13px; border: 1px solid var(--ad-line); border-radius: 6px; background: var(--ad-surface); color: var(--ad-ink-2); font-size: 12px; cursor: pointer; }
.tp-reset:hover { border-color: var(--ad-accent-line); color: var(--ad-accent-ink); }
.theme-foot span { color: var(--ad-ink-3); font-size: 11px; }
.theme-sheet-enter-active, .theme-sheet-leave-active { transition: opacity .2s ease; }
.theme-sheet-enter-active .theme-panel, .theme-sheet-leave-active .theme-panel { transition: transform .26s var(--mg-ease-out); }
.theme-sheet-enter-from, .theme-sheet-leave-to { opacity: 0; }
.theme-sheet-enter-from .theme-panel, .theme-sheet-leave-to .theme-panel { transform: translateX(100%); }
@media (max-width: 640px) {
  .theme-panel { width: 100%; box-shadow: none; }
  .theme-head { padding: 18px 16px 14px; }
  .theme-body { padding: 2px 16px 20px; }
  .theme-foot { padding: 13px 16px 18px; }
}

/* ============================================================
   GLASS SPEC FINAL — 暗色侧栏 / 玻璃顶栏 / 昼夜同构
   ============================================================ */
.admin-shell {
  --ad-sidebar-w: 240px;
  position: relative;
  isolation: isolate;
  background: var(--ad-canvas);
  font-family: var(--mg-sans);
}
.admin-shell::before {
  content: "" !important;
  opacity: 1;
  display: block !important;
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background: var(--ad-canvas);
}
.admin-shell[data-admin-theme='dark']::before {
  background:
    radial-gradient(58% 54% at 74% 12%, rgb(124 92 255 / .34), transparent 72%),
    radial-gradient(44% 48% at 18% 78%, rgb(53 214 196 / .18), transparent 72%),
    radial-gradient(50% 52% at 50% 104%, rgb(76 110 255 / .20), transparent 72%),
    var(--ad-canvas);
}
.admin-shell[data-admin-theme='dark']::after {
  content: "";
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  opacity: .05;
  background-image: radial-gradient(rgb(255 255 255 / .35) .5px, transparent .6px);
  background-size: 3px 3px;
}
.admin-body { position: relative; z-index: 1; background: transparent; }

/* 侧栏：两种模式都是深色 rail */
.admin-sidebar {
  background: #111827;
  border-right: 1px solid rgb(255 255 255 / .07);
  padding: 0 10px 12px;
}
.admin-shell[data-admin-theme='dark'] .admin-sidebar { background: #0a0d14; }
.is-collapsed .admin-sidebar { padding: 0 6px 12px; }
.side-brand { height: 64px; color: #f1f3f9; }
.brand-mark { border-radius: 8px; box-shadow: none; font-family: var(--mg-sans); }
.brand-word b { color: #f1f3f9; }
.brand-word span { color: rgb(241 243 249 / .42); }
.side-label {
  margin: 20px 10px 6px;
  padding-top: 14px;
  border-top: 1px solid rgb(255 255 255 / .08);
  color: rgb(241 243 249 / .42);
  font-size: 10px;
  letter-spacing: .08em;
  text-transform: uppercase;
}
.side-label:first-of-type { margin-top: 8px; padding-top: 0; border-top: 0; }
.side-item {
  height: 40px;
  border-radius: 8px;
  color: rgb(241 243 249 / .70);
  font-size: 13px;
}
.side-item:hover { background: rgb(255 255 255 / .06); color: #fff; }
.side-item.active {
  background: rgb(255 255 255 / .10);
  color: #fff;
  font-weight: 500;
  box-shadow: inset 2px 0 0 var(--ad-accent);
}
.side-bottom { border-top-color: rgb(255 255 255 / .08); }
.side-return { color: rgb(241 243 249 / .52); }
.side-return:hover { background: rgb(255 255 255 / .06); color: #fff; }
.side-account { background: rgb(255 255 255 / .05); }
.side-account-text b { color: #f1f3f9; }
.side-account-text span { color: rgb(241 243 249 / .42); }
.side-avatar { background: var(--ad-accent-soft); color: var(--ad-accent-ink); }

/* 顶栏：浅色毛白，夜间玻璃黑 */
.admin-topbar {
  height: 64px;
  padding: 0 24px;
  background: var(--ad-topbar);
  border-bottom: 1px solid var(--ad-topbar-line);
  backdrop-filter: blur(14px) saturate(140%);
  -webkit-backdrop-filter: blur(14px) saturate(140%);
}
.admin-shell[data-admin-theme='dark'] .admin-topbar {
  background: var(--ad-topbar);
  border-bottom-color: var(--ad-topbar-line);
}
.admin-shell[data-admin-theme='dark'] .topbar-btn { color: rgb(241 243 249 / .60); }
.admin-shell[data-admin-theme='dark'] .topbar-btn:hover { background: rgb(255 255 255 / .06); color: #f1f3f9; }
.admin-shell[data-admin-theme='dark'] .topbar-crumb a { color: rgb(241 243 249 / .42); }
.admin-shell[data-admin-theme='dark'] .topbar-crumb b { color: #f1f3f9; }
.admin-shell[data-admin-theme='dark'] .topbar-crumb svg { color: rgb(241 243 249 / .30); }
.admin-shell[data-admin-theme='dark'] .topbar-search {
  background: rgb(255 255 255 / .06);
  border-color: rgb(255 255 255 / .10);
}
.admin-shell[data-admin-theme='dark'] .topbar-search input { color: #f1f3f9; }
.admin-shell[data-admin-theme='dark'] .topbar-search input::placeholder { color: rgb(241 243 249 / .42); }
.admin-shell[data-admin-theme='dark'] .topbar-search kbd {
  background: rgb(255 255 255 / .08);
  border-color: rgb(255 255 255 / .12);
  color: rgb(241 243 249 / .55);
}
.admin-shell[data-admin-theme='dark'] .account-meta b { color: #f1f3f9; }
.admin-shell[data-admin-theme='dark'] .account-meta small { color: rgb(241 243 249 / .42); }
.admin-shell[data-admin-theme='dark'] .account-avatar { background: var(--ad-accent-soft); color: var(--ad-accent-ink); }
.admin-shell[data-admin-theme='dark'] .account-trigger:hover { background: rgb(255 255 255 / .06); }
.admin-shell[data-admin-theme='dark'] .account-caret { color: rgb(241 243 249 / .52); }
.admin-shell[data-admin-theme='dark'] .search-pop,
.admin-shell[data-admin-theme='dark'] .quick-pop,
.admin-shell[data-admin-theme='dark'] .account-pop {
  background: rgb(12 14 22 / .94);
  border-color: rgb(255 255 255 / .10);
  backdrop-filter: blur(24px) saturate(150%);
  -webkit-backdrop-filter: blur(24px) saturate(150%);
  box-shadow: 0 20px 40px -28px rgb(0 0 0 / .9);
}

/* 页签：浅色画布上的紧凑切换条 */
.work-tabs {
  height: 40px;
  padding: 0 24px;
  background: var(--ad-canvas);
  border-bottom: 1px solid var(--ad-line);
}
.admin-shell[data-admin-theme='dark'] .work-tabs { background: transparent; border-bottom-color: var(--ad-line); }
.work-tab { height: 26px; border-radius: 8px; color: var(--ad-ink-3); font-size: 11px; }
.work-tab:hover { background: var(--ad-hover); color: var(--ad-ink-2); }
.work-tab.active { background: var(--ad-accent-soft); border-color: var(--ad-accent-line); color: var(--ad-accent-ink); }

/* 内容区：1600 / 24 */
.admin-main { max-width: 1600px; padding: 24px 24px 40px; }

/* 浅色态顶栏文字 */
.topbar-crumb b { color: var(--ad-ink); }
.topbar-crumb a { color: var(--ad-ink-3); }
.account-meta b { color: var(--ad-ink); }
.account-meta small { color: var(--ad-ink-3); }

/* 响应式：1024 收 64 图标栏，760 隐藏 */
@media (max-width: 1280px) {
  .admin-shell { --ad-sidebar-w: 220px; }
  .admin-main { padding: 20px 20px 36px; }
}
@media (max-width: 1024px) {
  .admin-shell { --ad-sidebar-w: 64px; grid-template-columns: 64px minmax(0, 1fr); }
  .side-brand { padding: 0; justify-content: center; }
  .brand-word { display: none; }
  .side-label { font-size: 0; height: 1px; overflow: hidden; margin: 12px 0 8px; padding-top: 0; border-top: 0; }
  .side-item { justify-content: center; padding: 0; gap: 0; }
  .side-text, .side-badge { display: none; }
  .side-return { justify-content: center; padding: 0; }
  .side-return span { display: none; }
  .side-account { justify-content: center; padding: 6px 0; background: transparent; }
  .side-account-text { display: none; }
}
@media (max-width: 900px) {
  .topbar-crumb { display: none; }
  .topbar-search { display: none; }
  .account-meta { display: none; }
}
@media (max-width: 760px) {
  .admin-shell { --ad-sidebar-w: 0px; grid-template-columns: minmax(0, 1fr); }
  .admin-sidebar { display: none; }
  .admin-main { padding: 16px 14px 32px; }
  .admin-topbar { height: 58px; padding: 0 12px; }
  .work-tabs { padding: 0 12px; }
}

/* 移动导航：延续深色 rail */
.admin-sheet .sheet-panel {
  background: #111827;
  color: #f1f3f9;
  backdrop-filter: none;
}
.admin-shell[data-admin-theme='dark'] .admin-sheet .sheet-panel { background: #0a0d14; }
.sheet-head { border-bottom-color: rgb(255 255 255 / .08); }
.sheet-brand { color: #f1f3f9; }
.sheet-brand b { color: #f1f3f9; }
.sheet-brand small { color: rgb(241 243 249 / .42); }
.sheet-close { color: rgb(241 243 249 / .55); }
.sheet-group-label { color: rgb(241 243 249 / .42); }
.sheet-item { color: rgb(241 243 249 / .70); }
.sheet-item:hover { background: rgb(255 255 255 / .06); color: #fff; }
.sheet-item.active { background: rgb(255 255 255 / .10); color: #fff; }
.sheet-quick { border-top-color: rgb(255 255 255 / .08); }
.sheet-quick-btn { background: rgb(255 255 255 / .06); border-color: rgb(255 255 255 / .10); color: rgb(241 243 249 / .70); }
.admin-sheet .sheet-quick-btn:hover { color: #fff; }

/* 761–1024 已是固定图标栏，收起按钮无意义 */
@media (min-width: 761px) and (max-width: 1024px) {
  .admin-topbar .nav-toggle { display: none; }
}

@media (max-width: 760px) {
  .admin-topbar .topbar-btn { width: 36px; height: 36px; }
}

.tp-accent-note {
  margin: 12px 0 0;
  color: var(--ad-ink-3);
  font-size: 11px;
  line-height: 1.55;
}

/* 侧栏与右侧内容各自独立滚动：滚侧栏不再带动页面 */
.admin-shell {
  height: 100vh;
  height: 100dvh;
  min-height: 0;
  overflow: hidden;
}
.admin-sidebar {
  position: relative;
  height: 100%;
}
.side-nav { overscroll-behavior: contain; }
.admin-body {
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
.admin-main {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}
</style>

<!-- 手机适配补丁：写在最末，保证盖过上面 scoped 里的尺寸规则 -->
<style src="./admin-mobile-fit.css"></style>
