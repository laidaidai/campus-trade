<template>
  <div class="page">
    <div class="profile-shell">
      <!-- 左：身份 + 导航 -->
      <aside class="identity-rail">
        <div class="identity-card">
          <button
            type="button"
            class="avatar-edit"
            title="更换头像"
            aria-label="更换头像"
            @click="openAvatarPicker"
          >
            <img :src="userAvatar" :alt="userStore.userInfo?.username" class="user-avatar" />
            <span class="avatar-hint" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
              </svg>
              更换
            </span>
          </button>
          <div class="identity-copy">
            <h1 class="username">{{ userStore.userInfo?.username || '用户' }}</h1>
            <p class="user-email">{{ userStore.userInfo?.email }}</p>
          </div>
        </div>

        <nav class="rail-nav" aria-label="个人中心功能">
          <button
            v-for="item in navItems"
            :key="item.key"
            type="button"
            :class="['rail-item', { active: activeMenu === item.key }]"
            @click="selectMenu(item.key)"
          >
            <Icon :name="item.icon" class="rail-icon" aria-hidden="true" />
            <span class="rail-label">{{ item.label }}</span>
            <span v-if="item.count !== undefined" class="rail-count">{{ item.count }}</span>
          </button>
        </nav>

        <router-link to="/feedback" class="rail-feedback">
          <Icon name="message" class="rail-icon" aria-hidden="true" />
          意见反馈
        </router-link>

        <button type="button" class="rail-logout" @click="handleLogout">
          <Icon name="logout" class="rail-icon" aria-hidden="true" />
          退出登录
        </button>
      </aside>

      <!-- 右：内容 -->
      <main class="profile-content">
        <header class="content-head">
          <h2 class="content-title">{{ activeLabel }}</h2>
        </header>
        <div ref="contentBodyRef" class="content-body">
          <UserRestrictionBanner />
          <MyProducts v-if="activeMenu === 'myProducts'" />
          <MyFavorites v-else-if="activeMenu === 'favorites'" />
          <MyOrders
            v-else-if="activeMenu === 'orders'"
            :default-tab="(route.query.tab && String(route.query.tab) === 'sold') ? 'sold' : 'bought'"
          />
          <MyReviews v-else-if="activeMenu === 'reviews'" />
          <MyTrust v-else-if="activeMenu === 'trust'" />
          <ViewHistory v-else-if="activeMenu === 'history'" />
          <AddressManagement v-else-if="activeMenu === 'addresses'" />
          <UserProfile v-else-if="activeMenu === 'profile'" />
        </div>
      </main>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useUserStore } from '@/stores/user'
import Icon from '@/components/Icon.vue'
import UserRestrictionBanner from '@/components/UserRestrictionBanner.vue'
import { resolveAvatar } from '@/utils/avatar'
import { showLogoutConfirm } from '@/utils/dialog'
import MyProducts from '@/components/profile/MyProducts.vue'
import ViewHistory from '@/components/profile/ViewHistory.vue'
import AddressManagement from '@/components/profile/AddressManagement.vue'
import UserProfile from '@/components/profile/UserProfile.vue'
import MyOrders from '@/components/profile/MyOrders.vue'
import MyReviews from '@/components/profile/MyReviews.vue'
import MyFavorites from '@/components/profile/MyFavorites.vue'
import MyTrust from '@/components/profile/MyTrust.vue'

const router = useRouter()
const route = useRoute()
const userStore = useUserStore()

const MENU_KEYS = ['myProducts', 'favorites', 'orders', 'reviews', 'trust', 'history', 'addresses', 'profile']
const TAB_TO_MENU = {
  addresses: 'addresses',
  address: 'addresses',
  profile: 'profile',
  history: 'history',
  favorites: 'favorites',
  sold: 'orders',
  bought: 'orders',
  orders: 'orders',
  trust: 'trust',
  myProducts: 'myProducts'
}

const resolveMenu = () => {
  const menu = route.query.menu ? String(route.query.menu) : ''
  if (MENU_KEYS.includes(menu)) return menu
  const tab = route.query.tab ? String(route.query.tab) : ''
  return TAB_TO_MENU[tab] || 'myProducts'
}

const activeMenu = ref(resolveMenu())
const contentBodyRef = ref(null)

const selectMenu = (key) => {
  if (!MENU_KEYS.includes(key)) return
  activeMenu.value = key
  if (contentBodyRef.value) {
    contentBodyRef.value.scrollTop = 0
  }
  if (String(route.query.menu || '') !== key) {
    router.replace({ query: { ...route.query, menu: key } })
  }
}

// 支持 /profile?tab=addresses 这类入口在页面已打开时也能切换
watch(
  () => [route.query.menu, route.query.tab],
  () => {
    activeMenu.value = resolveMenu()
    if (contentBodyRef.value) {
      contentBodyRef.value.scrollTop = 0
    }
  }
)

// 全站唯一的头像更换入口：个人中心身份卡上的头像
const openAvatarPicker = () => window.dispatchEvent(new CustomEvent('open-avatar-picker'))

const handleLogout = async () => {
  const confirmed = await showLogoutConfirm('确定要退出登录吗？')
  if (confirmed) {
    userStore.logout()
    router.push({ path: '/auth', query: { redirect: route.fullPath } })
  }
}

const menuItems = ref([
  { key: 'myProducts', label: '我的发布', icon: 'box' },
  { key: 'favorites', label: '我的收藏', icon: 'heart' },
  { key: 'orders', label: '我的订单', icon: 'shopping-bag' },
  { key: 'reviews', label: '收到的评价', icon: 'star' },
  { key: 'trust', label: '信用记录', icon: 'shield' },
  { key: 'history', label: '浏览历史', icon: 'eye' },
  { key: 'addresses', label: '地址管理', icon: 'map-pin' },
  { key: 'profile', label: '个人资料', icon: 'settings' }
])

const navItems = computed(() => menuItems.value)

const activeLabel = computed(() => {
  const hit = menuItems.value.find((item) => item.key === activeMenu.value)
  return hit ? hit.label : '个人中心'
})

const userAvatar = computed(() => {
  const info = userStore.userInfo
  return resolveAvatar(info?.avatar, info?.username)
})
</script>

<style scoped>
.page { background: var(--bg); }

.profile-shell {
  --panel-h: clamp(580px, calc(100vh - 136px), 760px);
  width: 100%;
  max-width: none;
  margin: 0;
  padding: 24px var(--shell-pad) 32px;
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 26px;
  align-items: stretch;
}

/* ---------- 左：身份 + 导航 ---------- */
.identity-rail {
  height: var(--panel-h);
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 22px 18px 18px;
  background: var(--card);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow);
  overflow: hidden;
  animation: railIn 0.5s var(--ease-out-expo) backwards;
}

@keyframes railIn {
  from { opacity: 0; transform: translateX(-10px); }
  to { opacity: 1; transform: translateX(0); }
}

.identity-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding-bottom: 20px;
}

.avatar-edit {
  position: relative;
  width: 96px;
  height: 96px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-full);
  background: var(--cream-1);
  cursor: pointer;
  overflow: hidden;
}

.user-avatar {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: var(--radius-full);
  transition: transform 0.4s var(--ease-out-expo);
}

.avatar-edit:hover .user-avatar { transform: scale(1.04); }

.avatar-hint {
  position: absolute;
  inset: auto 0 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 6px 0 7px;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.62));
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  opacity: 0;
  transform: translateY(6px);
  transition: opacity 0.24s var(--fish-ease), transform 0.24s var(--fish-ease);
}

.avatar-hint svg { width: 12px; height: 12px; }

.avatar-edit:hover .avatar-hint,
.avatar-edit:focus-visible .avatar-hint { opacity: 1; transform: translateY(0); }

.identity-copy { min-width: 0; text-align: center; }

.username {
  margin: 0 0 3px;
  color: var(--ink);
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-email {
  margin: 0;
  color: var(--text-4);
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rail-nav {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  scrollbar-width: none;
}

.rail-nav::-webkit-scrollbar { display: none; }

.rail-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 42px;
  padding: 0 12px;
  background: transparent;
  border: 0;
  border-radius: var(--radius-full);
  color: var(--text-2);
  font-size: 13.5px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.22s var(--fish-ease), color 0.22s var(--fish-ease);
}

.rail-icon { width: 17px; height: 17px; flex-shrink: 0; opacity: 0.7; }
.rail-item.active .rail-icon { opacity: 1; color: var(--ink); }
.rail-label { flex: 1; min-width: 0; }
.rail-count { color: var(--text-4); font-family: var(--font-mono); font-size: 11px; }

.rail-item:hover { background: var(--cream-1); color: var(--ink); }

.rail-item.active {
  background: var(--cream-2);
  color: var(--ink);
  font-weight: 600;
}



.rail-logout {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 38px;
  margin-top: auto;
  padding: 0 12px;
  background: transparent;
  border: 0;
  border-radius: var(--radius-full);
  color: var(--text-4);
  font-size: 12.5px;
  cursor: pointer;
  transition: background-color 0.22s var(--fish-ease), color 0.22s var(--fish-ease);
}

.rail-logout:hover { background: var(--danger-bg); color: var(--danger); }

.rail-feedback {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 38px;
  margin-top: 8px;
  padding: 0 12px;
  border-radius: var(--radius-full);
  color: var(--text-4);
  font-size: 12.5px;
  text-decoration: none;
  transition: background-color 0.22s var(--fish-ease), color 0.22s var(--fish-ease);
}
.rail-feedback:hover { background: var(--cream-1); color: var(--ink); }

/* ---------- 右：内容（与左侧栏严格等高，超出内部滚动） ---------- */
.content-head {
  flex-shrink: 0;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 2px 2px 14px;
}

.content-title {
  margin: 0;
  color: var(--ink);
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.profile-content {
  height: var(--panel-h);
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 24px 26px 20px;
  background: var(--card);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow);
  overflow: hidden;
  animation: contentIn 0.5s var(--ease-out-expo) 0.06s backwards;
}

.content-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 2px 6px 14px 2px;
  scrollbar-width: thin;
  scrollbar-color: var(--line-strong) transparent;
}

.content-body::-webkit-scrollbar {
  width: 6px;
}

.content-body::-webkit-scrollbar-track {
  background: transparent;
}

.content-body::-webkit-scrollbar-thumb {
  background: var(--line-strong);
  border-radius: 999px;
}

.content-body::-webkit-scrollbar-thumb:hover {
  background: var(--text-4);
}

@keyframes contentIn {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: translateY(0); }
}

/* 子页栅格铺满内容区 */
.profile-content :deep(.products-grid) {
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 18px;
}

.profile-content :deep(.history-grid) {
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
}

/* ---------- 平板 ---------- */
@media (max-width: 1080px) {
  .profile-shell {
    --panel-h: clamp(540px, calc(100vh - 120px), 720px);
    grid-template-columns: 250px minmax(0, 1fr);
    gap: 18px;
    padding: 18px var(--shell-pad) 28px;
  }
  .identity-rail { padding: 18px 12px 14px; }
  .avatar-edit { width: 82px; height: 82px; }
  .profile-content { padding: 18px 18px 16px; }
}

/* ---------- 手机：身份横排 + 导航横滑 ---------- */
@media (max-width: 767px) {
  .profile-shell {
    display: block;
    padding: 12px 14px calc(88px + env(safe-area-inset-bottom, 0px));
  }

  .identity-rail {
    position: static;
    height: auto;
    overflow: visible;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    padding: 16px 14px 14px;
    border-radius: var(--radius-lg);
  }

  .identity-card {
    grid-column: 1 / -1;
    flex-direction: row;
    align-items: center;
    gap: 14px;
    padding-bottom: 14px;
    text-align: left;
  }

  .avatar-edit { width: 66px; height: 66px; }
  .avatar-hint { font-size: 10px; padding: 4px 0 5px; }
  .identity-copy { text-align: left; }
  .username { font-size: 18px; }
  .user-email { font-size: 11.5px; }

  /* 8 个入口全部铺开：横向滑动的单行会让人以为后面没有功能 */
  .rail-nav {
    grid-column: 1 / -1;
    flex: none;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    overflow: visible;
    padding-bottom: 0;
  }

  .rail-item {
    width: 100%;
    min-height: 44px;
    padding: 0 10px;
    background: var(--cream-1);
    font-size: 12px;
    gap: 6px;
  }

  .rail-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .rail-item.active { background: var(--ink); color: var(--card); }

  .rail-icon { width: 15px; height: 15px; }

  /* 8 项按 3 列排会剩一行两个，倒数第二项占两格把空位补平 */
  .rail-item:nth-last-child(2) { grid-column: span 2; }

  /* 意见反馈与退出登录同处一行，退出登录在手机上不再消失 */
  .rail-feedback,
  .rail-logout {
    display: flex;
    min-height: 44px;
    margin-top: 0;
    padding: 0 12px;
    background: var(--cream-1);
    font-size: 12px;
    gap: 6px;
  }

  .rail-feedback { grid-column: 1 / 3; }
  .rail-logout { grid-column: 3 / 4; }

  .rail-feedback .rail-icon,
  .rail-logout .rail-icon { width: 15px; height: 15px; }

  .content-head {
    display: block;
    padding: 0 0 10px;
  }

  .content-title { font-size: 17px; }

  .profile-content {
    height: auto;
    overflow: visible;
    margin-top: 12px;
    padding: 16px 14px 18px;
    border-radius: var(--radius-lg);
  }

  .content-body {
    overflow: visible;
    padding: 0;
  }
}

/* 320px 级别的窄屏：3 列会把「收到的评价」压成省略号 */
@media (max-width: 349px) {
  .identity-rail { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .rail-nav { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .rail-item:nth-last-child(2) { grid-column: auto; }
  .rail-feedback { grid-column: 1 / -1; }
  .rail-logout { grid-column: 1 / -1; }
}

@media (prefers-reduced-motion: reduce) {
  .identity-rail, .profile-content { animation: none !important; }
  .user-avatar, .avatar-hint, .rail-item { transition: none !important; }
}
</style>
