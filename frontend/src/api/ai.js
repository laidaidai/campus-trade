import request from './request'

/**
 * 获取 AI 助手状态（未配置 AI_API_KEY 时 enabled=false，前端不渲染入口）
 */
export const getAiStatus = () => request.get('/ai/status')

/**
 * 通用 SSE 解析器：fetch + ReadableStream 逐块解析 `data: {...}` 帧
 * （浏览器端 axios 不支持读取流式响应体，必须用 fetch）
 */
const parseSseStream = async (response, onEvent) => {
  if (!response.body) {
    throw new Error('当前浏览器不支持流式响应')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })

      // SSE 以空行分隔事件
      const blocks = buffer.split('\n\n')
      buffer = blocks.pop() || ''

      for (const block of blocks) {
        for (const line of block.split('\n')) {
          const trimmed = line.trim()
          // 跳过心跳注释行 ": ping"
          if (!trimmed.startsWith('data:')) continue

          const payload = trimmed.slice(5).trim()
          if (!payload) continue

          try {
            onEvent(JSON.parse(payload))
          } catch {
            /* 忽略坏帧 */
          }
        }
      }
    }
  } finally {
    reader.cancel().catch(() => {})
  }
}

const ssePost = async (path, body, onEvent, signal) => {
  const token = localStorage.getItem('token')

  const response = await fetch(`${import.meta.env.VITE_API_URL || '/api'}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    signal,
  })

  // 非 200：后端返回的是 JSON 错误（如 429 限流、401 未登录）
  if (!response.ok) {
    let msg = 'AI 助手暂时不可用'
    try {
      const data = await response.json()
      msg = data.message || data.error || msg
    } catch {
      /* 忽略解析失败 */
    }
    throw new Error(msg)
  }

  await parseSseStream(response, onEvent)
}

/**
 * 流式对话
 *
 * @param {Object}   params
 * @param {string}   params.message  用户消息
 * @param {Array}    params.history  历史消息 [{role, content}]
 * @param {Function} params.onEvent  每收到一个事件回调
 * @param {AbortSignal} params.signal 中断信号
 */
export const chatStream = ({ message, history = [], onEvent, signal }) =>
  ssePost('/ai/chat', { message, history }, onEvent, signal)

/**
 * 基于已有商品描述流式优化表述（SSE 逐字推送，发布页用）
 *
 * @param {Object}   params
 * @param {string}   params.description 卖家已写的商品描述（必填）
 * @param {string}   params.title       商品标题（可选参考）
 * @param {string}   params.category    分类名（可选参考）
 * @param {string}   params.condition   成色 key（可选参考）
 * @param {Function} params.onEvent     事件回调 delta / done / error
 * @param {AbortSignal} params.signal   中断信号
 */
export const describeStream = ({ description, title = '', category = '', condition = '', onEvent, signal }) =>
  ssePost('/ai/describe/stream', { description, title, category, condition }, onEvent, signal)

/**
 * 基于已有商品描述优化表述（非流式，保留为降级通道）
 */
export const generateDescription = (data) => request.post('/ai/describe', data)
