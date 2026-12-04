import api from './request'

/**
 * 创建订单
 */
export const createOrder = (data) => {
  return api.post('/orders', data)
}

/**
 * 获取订单详情
 */
export const getOrderById = (orderId) => {
  return api.get(`/orders/${orderId}`)
}

/**
 * 获取我的订单列表
 * @param {string} role - 'buyer' 或 'seller'
 */
export const getMyOrders = (role = 'buyer') => {
  return api.get('/orders/my', { params: { role } })
}

/**
 * 更新订单状态
 */
export const updateOrderStatus = (orderId, status) => {
  return api.patch(`/orders/${orderId}/status`, { status })
}

/**
 * 取消订单
 */
export const cancelOrder = (orderId) => {
  return api.patch(`/orders/${orderId}/cancel`)
}

/**
 * 买家确认线下交易风险提示（完成交易前必须确认一次）
 */
export const ackOrderRisk = (orderId) => {
  return api.post(`/orders/${orderId}/risk-ack`)
}

/**
 * 完成后评价对方
 */
export const createReview = (orderId, data) => {
  return api.post(`/orders/${orderId}/review`, data)
}


/**
 * 申请平台介入
 */
export const createDispute = (orderId, data) => {
  return api.post(`/orders/${orderId}/disputes`, data)
}

/**
 * 在纠纷中补充说明
 */
export const sendDisputeMessage = (orderId, disputeId, content, attachments = []) => {
  return api.post(`/orders/${orderId}/disputes/${disputeId}/messages`, { content, attachments })
}

/**
 * 撤销纠纷（仅发起人）
 */
export const cancelDispute = (orderId, disputeId) => {
  return api.patch(`/orders/${orderId}/disputes/${disputeId}/cancel`)
}

/**
 * 裁决履行：义务方标记已线下履行
 */
export const claimDisputeFulfillment = (orderId, disputeId) => {
  return api.post(`/orders/${orderId}/disputes/${disputeId}/fulfillment/claim`)
}

/**
 * 裁决履行：对方确认履行完成（触发对方信用回升）
 */
export const confirmDisputeFulfillment = (orderId, disputeId) => {
  return api.post(`/orders/${orderId}/disputes/${disputeId}/fulfillment/confirm`)
}

/**
 * 上传交易凭证（双方均可，每单最多6张，只增不删）
 */
export const addOrderEvidence = (orderId, data) => {
  return api.post(`/orders/${orderId}/evidence`, data)
}

/**
 * 下载证据包 PDF（携带登录态，返回 Blob）
 */
export const downloadEvidencePack = (orderId) => {
  return api.get(`/orders/${orderId}/evidence-pack`, {
    responseType: 'blob',
    timeout: 60000
  })
}
