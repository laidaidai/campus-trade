import axios from 'axios'

// 创建 axios 实例
const api = axios.create({
  // 默认走前端容器的反向代理，Docker生产为 /api
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 15000,  // 15秒超时，对于注册来说应该足够
  headers: {
    'Content-Type': 'application/json'
  }
})

// 请求拦截器
api.interceptors.request.use(
  (config) => {
    // 从 localStorage 获取 token
    const token = localStorage.getItem('token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// 响应拦截器
api.interceptors.response.use(
  (response) => {
    return response.data
  },
  (error) => {
    if (error.response) {
      // 处理不同的错误状态码
      switch (error.response.status) {
        case 401:
          // 未授权(token 无效/过期)：清除登录态并带回跳参数去登录页
          localStorage.removeItem('token')
          localStorage.removeItem('userInfo')
          if (window.location.pathname !== '/auth') {
            const back = encodeURIComponent(window.location.pathname + window.location.search)
            window.location.href = `/auth?redirect=${back}`
          }
          break
        case 403:
          // 403 是权限不足，登录态本身有效——绝不能清除 token 强制登出，
          // 否则"无权操作"会被误当成"登录过期"，把用户踢回登录页
          console.error('没有权限执行该操作:', error.response.data?.message)
          break
        case 404:
          console.error('请求的资源不存在')
          break
        case 500:
          console.error('服务器错误')
          break
        default:
          // 400/409/422 等业务校验失败由调用方弹提示（如「类目名称已存在」），
          // 属预期结果，不再打印成控制台 error 干扰排查
          break
      }
    } else if (error.code === 'ECONNABORTED') {
      // 请求超时
      console.error('请求超时，请检查网络连接或稍后重试')
    } else if (error.request) {
      // 请求已发出但没有收到响应
      console.error('网络连接失败，请检查后端服务是否启动')
    } else {
      // 其他错误
      console.error('请求配置错误:', error.message)
    }
    return Promise.reject(error)
  }
)

export default api
