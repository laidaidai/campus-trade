import api from './request'

/* 管理后台接口：全部需要管理员（后端 requireAdmin 校验，前端守卫只做体验层拦截） */

export const getStats = () => api.get('/admin/stats')

/* ===== 用户 ===== */
export const listUsers = (params = {}) => api.get('/admin/users', { params })
export const createUser = (payload) => api.post('/admin/users', payload)
export const updateUser = (id, payload) => api.put(`/admin/users/${id}`, payload)
export const deleteUser = (id) => api.delete(`/admin/users/${id}`)
export const getUserDetail = (id) => api.get(`/admin/users/${id}`)
export const setUserStatus = (id, status, reason = '', durationHours = null) =>
  api.patch(`/admin/users/${id}/status`, { status, reason, durationHours })
export const setUserRestriction = (id, payload) => api.put(`/admin/users/${id}/restrictions`, payload)
export const clearUserRestriction = (id, type) => api.delete(`/admin/users/${id}/restrictions/${type}`)
export const setUserRole = (id, role) => api.patch(`/admin/users/${id}/role`, { role })
export const resetUserPassword = (id, payload = {}) => api.post(`/admin/users/${id}/reset-password`, payload)
export const resetUserAvatar = (id, payload = {}) => api.post(`/admin/users/${id}/reset-avatar`, payload)
export const notifyUser = (id, payload) => api.post(`/admin/users/${id}/notify`, payload)

/* ===== 商品 ===== */
export const listProducts = (params = {}) => api.get('/admin/products', { params })
export const getProductDetail = (id) => api.get(`/admin/products/${id}`)
export const setProductStatus = (id, status, payload = {}) => api.patch(`/admin/products/${id}/status`, { status, ...payload })
export const setProductHidden = (id, hidden, payload = {}) => api.patch(`/admin/products/${id}/hidden`, { hidden, ...payload })

/* ===== 订单（主状态只读，管理员可维护纠纷标记与备注，支持联动通知） ===== */
export const listOrders = (params = {}) => api.get('/admin/orders', { params })
export const getOrderDetail = (id) => api.get(`/admin/orders/${id}`)
export const getOrderNote = (id) => api.get(`/admin/orders/${id}/note`)
export const saveOrderNote = (id, payload) => api.put(`/admin/orders/${id}/note`, payload)

/* ===== 订单纠纷 ===== */
export const listDisputes = (params = {}) => api.get('/admin/disputes', { params })
export const getDisputeDetail = (id) => api.get(`/admin/disputes/${id}`)
export const updateDispute = (id, payload) => api.put(`/admin/disputes/${id}`, payload)

/* ===== 类目 ===== */
export const listCategories = () => api.get('/admin/categories')
export const createCategory = (payload) => api.post('/admin/categories', payload)
export const updateCategory = (id, payload) => api.patch(`/admin/categories/${id}`, payload)
export const deleteCategory = (id) => api.delete(`/admin/categories/${id}`)

/* ===== 评价 ===== */
export const listReviews = (params = {}) => api.get('/admin/reviews', { params })
export const getReviewSummary = () => api.get('/admin/reviews/summary')
export const deleteReview = (id, reason = '') => api.delete(`/admin/reviews/${id}`, { data: { reason } })
export const warnReview = (id, reason = '') => api.post(`/admin/reviews/${id}/warn`, { reason })

/* ===== 系统消息与全站公告 ===== */
export const listNotifications = (params = {}) => api.get('/admin/notifications', { params })
export const createNotification = (payload) => api.post('/admin/notifications', payload)
export const deleteNotification = (id) => api.delete(`/admin/notifications/${id}`)
export const getPhoneRiskSummary = () => api.get('/admin/notifications/phone-risk')
export const sweepPhoneCompliance = () => api.post('/admin/notifications/sweep-phone')

/* ===== 平台安全与统一密码设置 ===== */
export const getSecuritySettings = () => api.get('/admin/settings/security')
export const saveSecuritySettings = (payload) => api.put('/admin/settings/security', payload)

/* ===== 平台功能开关与未回复提醒 ===== */
export const getFeatureSettings = () => api.get('/admin/settings/features')
export const saveFeatureSettings = (flags) => api.put('/admin/settings/features', { flags })
export const getReminderSettings = () => api.get('/admin/settings/reminders')
export const saveReminderSettings = (payload) => api.put('/admin/settings/reminders', payload)
export const runReminderSweep = () => api.post('/admin/settings/reminders/run')

/* ===== 用户反馈工单 ===== */
export const listFeedback = (params = {}) => api.get('/admin/feedback', { params })
export const getFeedbackStats = () => api.get('/admin/feedback/stats')
export const getFeedbackDetail = (id) => api.get(`/admin/feedback/${id}`)
export const replyFeedback = (id, content) => api.post(`/admin/feedback/${id}/reply`, { content })
export const closeFeedback = (id, note = '') => api.post(`/admin/feedback/${id}/close`, { note })
export const setFeedbackPriority = (id, priority) => api.patch(`/admin/feedback/${id}/priority`, { priority })

/* ===== 消息监管（只读） ===== */
export const listConversations = (params = {}) => api.get('/admin/conversations', { params })
export const getConversationMessages = (id) => api.get(`/admin/conversations/${id}/messages`)

/* ===== 文件 ===== */
export const listFiles = (params = {}) => api.get('/admin/files', { params })
export const deleteFile = (id) => api.delete(`/admin/files/${id}`)

/* ===== 操作日志 ===== */
export const listLogs = (params = {}) => api.get('/admin/logs', { params })
export const getLogDetail = (id) => api.get(`/admin/logs/${id}`)
export const revertLog = (id) => api.post(`/admin/logs/${id}/revert`)

/* ===== AI 引擎设置（热生效） ===== */
export const getAiSettings = () => api.get('/admin/ai/settings')
export const saveAiSettings = (payload) => api.put('/admin/ai/settings', payload)
export const testAiConnection = (payload = {}) => api.post('/admin/ai/test', payload)

/* ===== 全量导出 CSV（后端生成，带 BOM） ===== */
export const exportCsv = async (type, filename) => {
  const res = await api.get(`/admin/export/${type}`, { responseType: 'blob' })
  const blob = res instanceof Blob ? res : new Blob([res], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

// ===== 用户信用分级 =====
export const getUserTrust = (id) => api.get(`/admin/users/${id}/trust`)
export const setUserTrust = (id, payload) => api.put(`/admin/users/${id}/trust`, payload)
export const listTrustAppeals = (params = {}) => api.get('/admin/trust/appeals', { params })
export const reviewTrustAppeal = (id, payload) => api.put(`/admin/trust/appeals/${id}`, payload)
export const handleDisputeFulfillment = (id, action) => api.put(`/admin/disputes/${id}/fulfillment`, { action })
