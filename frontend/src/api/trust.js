import api from './request'

/**
 * 本人信用记录（等级 + 事件流水 + 申诉状态）
 */
export const getMyTrust = () => api.get('/trust/me')

/**
 * 信用申诉（restricted/dishonest，一次机会）
 */
export const submitTrustAppeal = (data) => api.post('/trust/appeal', data)
