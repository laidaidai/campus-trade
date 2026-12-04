import api from './request'

/* 公共系统信息：功能开关，无需登录 */
export const getPublicFlags = () => api.get('/system/flags')
