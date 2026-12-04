import { createRouter, createWebHistory } from 'vue-router';
import { useUserStore } from '@/stores/user';
import Home from '@/views/Home.vue';
import AuthView from '@/views/AuthView.vue';

const routes = [
    { 
      path: '/', 
      name: 'Home', 
      component: Home,
      meta: { depth: 1 }
    },
    {
      path: '/auth',
      name: 'Auth',
      component: AuthView,
      meta: { depth: 1, public: true }
    },
    {
      // 旧的重置密码独立页已并入 /auth 的「找回密码」面板，
      // 保留这个路径做重定向，避免收藏的旧链接打到空白页
      path: '/reset-password',
      redirect: { path: '/auth', query: { mode: 'reset' } }
    },
    {
      path: '/publish',
      name: 'Publish',
      component: () => import('@/views/Publish.vue'),
      meta: { depth: 1, requiresAuth: true }
    },
    {
      path: '/messages',
      name: 'Messages',
      component: () => import('@/views/Messages.vue'),
      meta: { depth: 1, requiresAuth: true }
    },
    {
      // 兼容旧链接与系统消息里可能出现的 /notifications 路径
      path: '/notifications',
      redirect: { path: '/messages', query: { tab: 'system' } }
    },
    {
      path: '/profile',
      name: 'Profile',
      component: () => import('@/views/Profile.vue'),
      meta: { depth: 1, requiresAuth: true }
    },
    {
      path: '/favorites',
      name: 'Favorites',
      component: () => import('@/views/Favorites.vue'),
      meta: { depth: 1, requiresAuth: true }
    },
    {
      path: '/feedback',
      name: 'Feedback',
      component: () => import('@/views/Feedback.vue'),
      meta: { depth: 1, public: true }
    },
    {
      path: '/product/:id',
      name: 'ProductDetail',
      component: () => import('@/views/ProductDetail.vue'),
      meta: { depth: 2 }
    },
    {
      path: '/search',
      name: 'Search',
      component: () => import('@/views/Search.vue'),
      meta: { depth: 2 }
    },
    {
      path: '/user/:id',
      name: 'UserHomepage',
      component: () => import('@/views/UserHomepage.vue'),
      meta: { depth: 2 }
    },
    {
      // 管理后台：requiresAuth + admin 双层守卫；接口层还有 requireAdmin 兜底
      path: '/admin',
      component: () => import('@/views/admin/AdminLayout.vue'),
      meta: { depth: 1, requiresAuth: true, admin: true },
      children: [
        { path: '', name: 'AdminDashboard', component: () => import('@/views/admin/AdminDashboard.vue') },
        { path: 'users', name: 'AdminUsers', component: () => import('@/views/admin/AdminUsers.vue') },
        { path: 'products', name: 'AdminProducts', component: () => import('@/views/admin/AdminProducts.vue') },
        { path: 'orders', name: 'AdminOrders', component: () => import('@/views/admin/AdminOrders.vue') },
        { path: 'disputes', name: 'AdminDisputes', component: () => import('@/views/admin/AdminDisputes.vue') },
        { path: 'trust', name: 'AdminTrust', component: () => import('@/views/admin/AdminTrust.vue') },
        { path: 'categories', name: 'AdminCategories', component: () => import('@/views/admin/AdminCategories.vue') },
        { path: 'reviews', name: 'AdminReviews', component: () => import('@/views/admin/AdminReviews.vue') },
        { path: 'notifications', name: 'AdminNotifications', component: () => import('@/views/admin/AdminNotifications.vue') },
        { path: 'feedback', name: 'AdminFeedback', component: () => import('@/views/admin/AdminFeedback.vue') },
        { path: 'settings', name: 'AdminSettings', component: () => import('@/views/admin/AdminSettings.vue') },
        { path: 'messages', name: 'AdminMessages', component: () => import('@/views/admin/AdminMessages.vue') },
        { path: 'files', name: 'AdminFiles', component: () => import('@/views/admin/AdminFiles.vue') },
        { path: 'logs', name: 'AdminLogs', component: () => import('@/views/admin/AdminLogs.vue') },
        { path: 'ai', name: 'AdminAiSettings', component: () => import('@/views/admin/AdminAiSettings.vue') }
      ]
    },
    {
      // 未匹配路径给出明确的 404 提示，而不是静默重定向回首页
      path: '/:pathMatch(.*)*',
      name: 'NotFound',
      component: () => import('@/views/NotFound.vue'),
      meta: { depth: 1, public: true }
    },
];

const router = createRouter({
    history: createWebHistory(),
    routes,
    scrollBehavior(to, from, savedPosition) {
      // 如果有保存的位置（浏览器前进/后退）
      if (savedPosition) {
        return savedPosition;
      }
      
      // 所有页面切换都滚动到顶部，使用平滑滚动
      return { top: 0, behavior: 'smooth' };
    }
});

// 路由守卫 - 检查登录状态
router.beforeEach(async (to, from, next) => {
  const userStore = useUserStore();
  
  // 管理后台路由：先验证登录，再验证角色。角色只认服务端 profile 返回值，
  // 本地缓存的 userInfo 可能是旧登录留下的（没有 role 字段），缺 role 时强制刷新一次
  if (to.matched.some((r) => r.meta.admin)) {
    const validation = await userStore.validateUser();

    if (!validation.success) {
      console.log('用户验证失败:', validation.error);
      userStore.logout();
      next({ name: 'Auth', query: { redirect: to.fullPath } });
      return;
    }

    // 角色可能刚被升降级：本地缓存为普通管理员时也刷新一次，确保 super_admin 权限即时生效
    if (userStore.userInfo?.role !== 'super_admin') {
      await userStore.fetchProfile();
    }

    if (!['admin', 'super_admin'].includes(userStore.userInfo?.role)) {
      next({ path: '/' });
      return;
    }

    next();
    return;
  }

  // 如果目标路由需要认证
  if (to.meta.requiresAuth) {
    // 验证用户状态
    const validation = await userStore.validateUser();
    
    if (!validation.success) {
      console.log('用户验证失败:', validation.error);
      // 清除无效的认证数据
      userStore.logout();
      // 跳登录页并携带回跳地址，登录成功后回到原页面
      next({ name: 'Auth', query: { redirect: to.fullPath } });
      return;
    }
    
    // 用户验证成功，继续导航
    next();
  } else if (to.name === 'Auth') {
    // 访问登录页时，检查是否已登录
    const validation = await userStore.validateUser();
    if (validation.success) {
      // 已登录用户访问登录页：优先回跳 redirect 目标，否则回首页
      const redirect = typeof to.query.redirect === 'string' && to.query.redirect.startsWith('/') ? to.query.redirect : '/';
      next(redirect);
    } else {
      next();
    }
  } else {
    // 公开页面，直接导航
    next();
  }
});

export default router;
