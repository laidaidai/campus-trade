import './assets/main.css'
import './assets/theme.css'
import './assets/form-controls.css'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './style.css'
import './assets/mobile-app.css'
// 手机适配补丁：输入框 16px、可点 44、最小字号 12（只在 ≤767 生效）
import './assets/mobile-fit.css'
import { useUserStore } from './stores/user'
import { lazyLoad } from './directives/lazyLoad'
import { reveal } from './directives/reveal'
import { installGlobalImageFallback } from './utils/imageFallback'

// 通用字体
const meta = document.createElement('meta')
meta.name = 'naive-ui-style'
document.head.appendChild(meta)

// 全局图片兜底：所有 <img> 失效时统一回退默认封面 / 默认头像（覆盖后台管理）
installGlobalImageFallback()

const pinia = createPinia()
const app = createApp(App)

app.use(pinia)
app.use(router)

// 注册全局指令
app.directive('lazy-load', lazyLoad)
app.directive('reveal', reveal)

// 初始化用户状态 - 验证用户登录状态
const userStore = useUserStore()
if (userStore.token) {
  // 有 token，验证用户状态
  userStore.validateUser().then(result => {
    if (!result.success) {
      console.log('应用启动时用户验证失败:', result.error)
      // 验证失败，清除无效数据
      userStore.logout()
    }
  }).catch(error => {
    console.error('用户验证过程中出错:', error)
    userStore.logout()
  })
}

// 等首次路由导航（含异步守卫）完成后再挂载：
// 否则直接访问 /admin/x 时 route.path 仍是 '/' 的初始态，App.vue 的
// isAdminPage 判断为 false → 用户端顶栏/首页先渲染一帧，守卫放行后才切后台，出现「闪一下用户端」。
// 极端情况兜底：守卫若因网络异常迟迟不返回，不能让页面永久白屏
const mountWhenReady = () => app.mount('#app')
Promise.race([
  router.isReady(),
  new Promise((resolve) => setTimeout(resolve, 4000)),
]).then(mountWhenReady)
