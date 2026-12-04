import api from './request'

/* 用户侧反馈工单：登录用户按账号，访客凭邮件中的 token 访问 */
export const createFeedback = (payload) => api.post('/feedback', payload)
export const listMyFeedback = () => api.get('/feedback/mine')
export const getFeedbackTicket = (id, token = '') =>
  api.get(`/feedback/${id}`, { params: token ? { token } : {} })
export const addFeedbackMessage = (id, content, token = '') =>
  api.post(`/feedback/${id}/messages`, { content }, { params: token ? { token } : {} })
