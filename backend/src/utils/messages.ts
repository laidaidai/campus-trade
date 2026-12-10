/**
 * 面向用户的接口提示语字典
 *
 * 统一为中文文案，避免各控制器里散落硬编码导致中英文混用。
 * 状态码由业务层决定，这里只负责文案。
 */
export const MSG = {
  // 通用
  INTERNAL_ERROR: '服务器内部错误',
  ROUTE_NOT_FOUND: '接口不存在',
  MALFORMED_JSON: '请求体格式错误，请检查 JSON 格式',
  USER_NOT_FOUND: '用户不存在',
  INVALID_USER_ID: '无效的用户ID',

  // 认证与账号
  TOKEN_REQUIRED: '请先登录',
  TOKEN_INVALID: '登录状态无效或已过期，请重新登录',
  LOGIN_ID_REQUIRED: '请输入用户名或邮箱，以及密码',
  LOGIN_FAILED: '用户名/邮箱/手机号或密码错误',
  LOGIN_SUCCESS: '登录成功',
  REGISTER_SUCCESS: '注册成功',
  VERIFY_PARAMS_REQUIRED: '邮箱、验证码和类型不能为空',
  VERIFY_SUCCESS: '验证码校验成功',
  RESET_PARAMS_REQUIRED: '邮箱、验证码和新密码不能为空',
  CODE_INVALID: '验证码无效或已过期',
  PASSWORD_TOO_SHORT: '密码长度至少为 6 位',
  RESET_SUCCESS: '密码重置成功',
  PROFILE_UPDATED: '资料更新成功',
  NO_CHANGES: '没有需要更新的内容',
  CURRENT_PASSWORD_REQUIRED: '请输入当前密码和新密码',
  NEW_PASSWORD_TOO_SHORT: '新密码长度至少为 6 位',
  CURRENT_PASSWORD_WRONG: '当前密码不正确',
  PASSWORD_UPDATE_FAILED: '更新密码失败',
  PASSWORD_UPDATED: '密码修改成功',

  // 实时消息
  MESSAGE_SEND_FAILED: '消息发送失败',
} as const;

/**
 * 图片消息的内容必须指向站内上传目录（/uploads/...），
 * 避免把任意外链当作聊天图片写进库里。
 */
export const isChatImagePath = (content: string): boolean =>
  /^\/uploads\/[A-Za-z0-9_\-/]+\.(jpe?g|png|gif|webp)$/i.test(content);
