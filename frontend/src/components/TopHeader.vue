<template>
  <header class="site-header" :class="{ 'is-compact': compact }">
    <div class="header-inner">
      <router-link to="/" class="brand" aria-label="校园交易首页">
        <svg class="brand-icon" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path d="M6 15.2 16 6l10 9.2V26a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-10.8Z" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>
          <path d="M12.5 28v-8h7v8" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>
        </svg>
        <span class="brand-name">校园交易</span>
      </router-link>

      <div class="header-actions">
        <template v-if="!isLoggedIn">
          <router-link to="/favorites" class="nav-link">收藏</router-link>
        </template>
        <router-link
          to="/search"
          class="round-btn search-btn"
          active-class="is-active"
          title="搜索校园闲置"
          aria-label="搜索校园闲置"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7"></circle>
            <line x1="20" y1="20" x2="16.65" y2="16.65"></line>
          </svg>
        </router-link>
        <router-link
          to="/messages"
          class="round-btn message-btn"
          active-class="is-active"
          title="我的消息"
          aria-label="我的消息"
        >
          <Icon name="message" />
          <span v-if="isLoggedIn && unreadCount > 0" class="msg-badge" aria-label="未读消息">
            {{ unreadCount > 99 ? '99+' : unreadCount }}
          </span>
        </router-link>

        <router-link v-if="isLoggedIn" to="/publish" class="publish-cta">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          <span>发布闲置</span>
        </router-link>

        <div v-if="isLoggedIn" ref="menuRoot" class="avatar-menu">
          <button type="button" class="user-chip" :title="username" aria-haspopup="menu" :aria-expanded="menuOpen" @click="toggleMenu">
            <img :src="avatarSrc" :alt="username" class="header-avatar" />
            <svg class="menu-chevron" :class="{ open: menuOpen }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </button>

          <transition name="menu-pop">
            <div v-if="menuOpen" class="menu-panel" role="menu" aria-label="账户菜单">
              <div class="menu-user">
                <img :src="avatarSrc" alt="" class="menu-avatar" />
                <div class="menu-user-copy">
                  <p class="menu-name">{{ username }}</p>
                </div>
              </div>
              <router-link to="/profile" class="menu-item" role="menuitem" @click="closeMenu">
                <span class="menu-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></svg>
                </span>个人中心
              </router-link>
              <router-link v-if="isAdmin" to="/admin" class="menu-item" role="menuitem" @click="closeMenu">
                <span class="menu-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v5c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10V6l8-3Z"/></svg>
                </span>管理后台
              </router-link>
              <div class="menu-divider" aria-hidden="true"></div>
              <button type="button" class="menu-item menu-logout" role="menuitem" @click="handleLogout">
                <span class="menu-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h9"/></svg>
                </span>退出登录
              </button>
            </div>
          </transition>
        </div>

        <router-link v-else to="/auth" class="login-link">登录</router-link>
      </div>
    </div>
  </header>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import Icon from './Icon.vue'
import { useUserStore } from '@/stores/user'
import { resolveAvatar } from '@/utils/avatar'
import { showLogoutConfirm } from '@/utils/dialog'
import { getUnreadCount } from '@/api/message'
import socketService from '@/utils/socket'

const userStore = useUserStore()

const isLoggedIn = computed(() => userStore.isLoggedIn)
const userInfo = computed(() => userStore.userInfo || {})
const username = computed(() => userInfo.value.username || '同学')
const avatarSrc = computed(() => resolveAvatar(userInfo.value.avatar, username.value))
const isAdmin = computed(() => ['admin', 'super_admin'].includes(userInfo.value?.role))

const unreadCount = ref(0)

const fetchUnreadCount = async () => {
  if (!userStore.isLoggedIn) {
    unreadCount.value = 0
    return
  }
  try {
    const res = await getUnreadCount()
    const count = res?.count ?? res?.data?.count ?? 0
    unreadCount.value = Number(count) || 0
  } catch {
    /* 静默降级 */
  }
}

const handleUnreadUpdate = (data) => {
  if (typeof data?.count === 'number') {
    unreadCount.value = data.count
  }
}

watch(isLoggedIn, (logged) => {
  if (logged) fetchUnreadCount()
  else unreadCount.value = 0
})

// 头像下拉菜单：把个人功能收进菜单，顶栏保持简洁
const router = useRouter()
const route = useRoute()
const menuOpen = ref(false)
const menuRoot = ref(null)

const toggleMenu = () => { menuOpen.value = !menuOpen.value }
const closeMenu = () => { menuOpen.value = false }

const handleLogout = async () => {
  closeMenu()
  const confirmed = await showLogoutConfirm('确定要退出登录吗？')
  if (confirmed) {
    userStore.logout()
    router.push({ path: '/auth', query: { redirect: route.fullPath } })
  }
}

const onDocClick = (e) => {
  if (menuOpen.value && menuRoot.value && !menuRoot.value.contains(e.target)) closeMenu()
}
const onEscKey = (e) => { if (e.key === 'Escape') closeMenu() }

/* ---------- L2 #13 滚动方向感知 header：下滚收紧、上滚/顶部恢复 ----------
   结合功能：长列表扫读时 header 收窄不占视觉重量，往回滚时完整导航立刻可及 */
const compact = ref(false)
let lastY = 0
let ticking = false

// 同步顶栏实时高度到根 CSS 变量，供首页分类栏等吸顶条无缝贴合顶栏底边
const syncHeaderHeight = () => {
  const h = window.innerWidth < 768 || compact.value ? '60px' : '80px'
  document.documentElement.style.setProperty('--header-height', h)
}

watch(compact, syncHeaderHeight)

const onScroll = () => {
  if (ticking) return
  ticking = true
  requestAnimationFrame(() => {
    const y = window.scrollY
    // 顶部永远展开；向下滚过 80px 收紧；向上滚立刻恢复
    if (y < 80) compact.value = false
    else if (y > lastY + 4) compact.value = true
    else if (y < lastY - 4) compact.value = false
    lastY = y
    ticking = false
  })
}

onMounted(() => {
  syncHeaderHeight()
  fetchUnreadCount()
  socketService.on('unread_count_updated', handleUnreadUpdate)
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onEscKey)
  router.afterEach(closeMenu)
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', syncHeaderHeight, { passive: true })
})
onBeforeUnmount(() => {
  socketService.off('unread_count_updated', handleUnreadUpdate)
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onEscKey)
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', syncHeaderHeight)
  document.documentElement.style.removeProperty('--header-height')
})
</script>

<style scoped>
.site-header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 1100;
  height: calc(80px + env(safe-area-inset-top, 0px));
  padding-top: env(safe-area-inset-top, 0px);
  background: var(--bg);
  border-bottom: 1px solid var(--line);
  transition: height 0.22s var(--fish-ease), box-shadow var(--motion-std) var(--fish-ease);
}

/* 收紧态：高度收窄 + 阴影浮起，扫读时不占视觉重量 */
.site-header.is-compact {
  height: calc(60px + env(safe-area-inset-top, 0px));
  box-shadow: var(--shadow-md);
}

@media (prefers-reduced-motion: reduce) {
  .site-header {
    transition: none;
  }
}

.header-inner {
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0 var(--shell-pad);
  display: flex;
  align-items: center;
  gap: 32px;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  flex-shrink: 0;
  color: var(--primary-2);
}

.brand-icon {
  width: 30px;
  height: 30px;
}

.brand-name {
  color: var(--primary-2);
  font-family: var(--font-body);
  font-size: 21px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.44px;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  margin-left: auto;
}

.nav-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 12px;
  border-radius: var(--radius-full);
  color: var(--ink);
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  transition: background-color 0.16s var(--fish-ease);
}

.nav-link:hover {
  background: var(--cream-2);
}

.round-btn {
  position: relative;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ink);
  cursor: pointer;
  transition: background-color 0.16s var(--fish-ease), color 0.16s var(--fish-ease);
}

.round-btn:hover {
  background: var(--cream-2);
}

.round-btn.is-active {
  background: var(--primary-3);
  color: var(--primary-2);
}

.round-btn svg,
.round-btn :deep(svg) {
  width: 18px;
  height: 18px;
}

.msg-badge {
  position: absolute;
  top: 5px;
  right: 4px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--primary-2);
  color: var(--on-primary);
  border: 1.5px solid var(--bg);
  font-size: 10px;
  font-weight: 700;
  line-height: 13px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.publish-cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 44px;
  padding: 0 16px;
  background: var(--primary-2);
  border-radius: var(--radius-full);
  color: var(--on-primary);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  transition: background-color 0.16s var(--fish-ease);
}

.publish-cta svg {
  width: 16px;
  height: 16px;
}

.publish-cta:hover {
  background: color-mix(in srgb, var(--primary-2) 86%, black);
}

.user-chip {
  display: flex;
  align-items: center;
  min-height: 44px;
  min-width: 44px;
  padding: 0 4px;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.header-avatar {
  width: 36px;
  height: 36px;
  object-fit: cover;
  border-radius: 50%;
  background: var(--cream-2);
  border: 1px solid var(--line);
  transition: box-shadow 0.18s var(--fish-ease);
}

.user-chip:hover .header-avatar {
  box-shadow: 0 0 0 2px var(--primary-3);
}

.menu-chevron {
  width: 14px;
  height: 14px;
  margin-left: 3px;
  color: var(--text-3);
  transition: transform 0.18s var(--fish-ease);
}

.menu-chevron.open {
  transform: rotate(180deg);
}

/* ---------- 头像下拉菜单 ---------- */
.avatar-menu {
  position: relative;
}

.menu-panel {
  position: absolute;
  top: calc(100% + 12px);
  right: 0;
  min-width: 216px;
  padding: 8px;
  background: var(--card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  z-index: 1200;
}

.menu-user {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  margin-bottom: 6px;
  border-bottom: 1px solid var(--line-2);
}

.menu-avatar {
  width: 42px;
  height: 42px;
  object-fit: cover;
  border-radius: 50%;
  background: var(--cream-2);
}

.menu-user-copy {
  min-width: 0;
}

.menu-name {
  margin: 0;
  color: var(--ink);
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.menu-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 14px;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 0.15s var(--fish-ease), color 0.15s var(--fish-ease);
}

.menu-item:hover {
  background: var(--cream-1);
  color: var(--ink);
}

.menu-icon {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  color: var(--text-2);
}

.menu-icon svg {
  width: 17px;
  height: 17px;
}

.menu-logout {
  color: var(--danger);
}

.menu-logout:hover {
  background: var(--danger-bg);
  color: var(--danger);
}

.menu-logout .menu-icon {
  color: var(--danger);
}

.menu-divider {
  height: 1px;
  margin: 6px 4px;
  background: var(--line-2);
}

.menu-pop-enter-active,
.menu-pop-leave-active {
  transition: opacity 0.16s var(--fish-ease), transform 0.16s var(--fish-ease);
}

.menu-pop-enter-from,
.menu-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.98);
}

.login-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 18px;
  border-radius: var(--radius-full);
  background: var(--ink);
  color: var(--card);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  transition: background-color 0.16s var(--fish-ease);
}

.login-link:hover {
  background: var(--primary-2);
}

@media (max-width: 1128px) {
  .header-inner { gap: 20px; }
  .nav-link { display: none; }
}

@media (max-width: 767px) {
  .site-header { height: calc(60px + env(safe-area-inset-top, 0px)); padding-top: env(safe-area-inset-top, 0px); }
  .header-inner { gap: 12px; }
  .brand-name { display: none; }
  .brand-icon { width: 28px; height: 28px; }
  /* 品牌链接触控目标补足 44px（图标虽小，点击区不小于拇指标准） */
  .brand { min-height: 44px; padding: 0 8px; }
  .round-btn { width: 44px; height: 44px; }
  .publish-cta { display: none; }
  .header-avatar { width: 36px; height: 36px; }
  .user-chip { min-height: 44px; min-width: 44px; padding: 0 4px; }
  .login-link { min-height: 44px; padding: 0 14px; font-size: 12px; }
}
</style>
