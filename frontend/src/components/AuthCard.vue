<template>
  <div class="auth-container">
    <div class="auth-box" :class="modeClass">
      <!-- 人机验证弹窗 -->
      <CaptchaVerify
        :visible="showCaptcha"
        :type="captchaType"
        title="安全验证"
        @success="handleCaptchaSuccess"
        @close="showCaptcha = false"
      />

      <!-- 表单容器 -->
      <div class="forms-wrapper">
        <!-- 登录表单 -->
        <div class="form-panel login-panel">
          <h2>欢迎回来</h2>
          
          <!-- 错误提示 -->
          <div v-if="errorMessage && isLogin" class="message error-message">
            {{ errorMessage }}
          </div>
          <!-- 成功提示 -->
          <div v-if="successMessage && isLogin" class="message success-message">
            {{ successMessage }}
          </div>
          
          <form @submit.prevent="onLogin" novalidate>
            <div class="input-group">
              <input 
                v-model="loginForm.loginId" 
                type="text" 
                autocomplete="username"
                autocapitalize="off"
                spellcheck="false"
                aria-label="邮箱或用户名"
                placeholder="邮箱或用户名" 
                :disabled="loading"
                required 
              />
            </div>
            <div class="input-group">
              <div class="password-field">
                <input
                  v-model="loginForm.password"
                  :type="showPwd.login ? 'text' : 'password'"
                  autocomplete="current-password"
                  aria-label="密码"
                  placeholder="密码"
                  :disabled="loading"
                  required
                />
                <button
                  type="button"
                  class="pwd-toggle"
                  :aria-label="showPwd.login ? '隐藏密码' : '显示密码'"
                  :aria-pressed="showPwd.login"
                  @click="showPwd.login = !showPwd.login"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <template v-if="showPwd.login">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path>
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>
                      <line x1="1" y1="1" x2="23" y2="23"></line>
                    </template>
                    <template v-else>
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                      <circle cx="12" cy="12" r="3"></circle>
                    </template>
                  </svg>
                </button>
              </div>
            </div>
            <button type="submit" class="submit-btn" :disabled="loading">
              {{ loading ? '登录中...' : '登录' }}
            </button>
          </form>
          <div class="footer-links">
            <p class="switch-text">
              <template v-if="featureStore.isEnabled('registration')">还没有账号？<a @click="showRegister">立即注册</a></template>
              <template v-else>注册暂未开放</template>
            </p>
            <p class="forgot-password">
              <a @click="showReset">忘记密码?</a>
            </p>
            <p class="feedback-link">
              <router-link to="/feedback">账号申诉 / 联系平台</router-link>
            </p>
          </div>
        </div>

        <!-- 注册表单 -->
        <div class="form-panel register-panel">
          <h2>创建账号</h2>
          
          <!-- 错误提示 -->
          <div v-if="errorMessage && !isLogin" class="message error-message">
            {{ errorMessage }}
          </div>
          <!-- 成功提示 -->
          <div v-if="successMessage && !isLogin" class="message success-message">
            {{ successMessage }}
          </div>
          
          <form @submit.prevent="onRegister" novalidate>
            <div class="input-group">
              <input 
                v-model="regForm.username" 
                type="text" 
                autocomplete="nickname"
                autocapitalize="off"
                spellcheck="false"
                aria-label="用户名，3-20位字母、数字、下划线或中文"
                placeholder="用户名 (3-20位字母/数字/下划线/中文)" 
                minlength="3"
                maxlength="20"
                :disabled="loading"
                required 
              />
            </div>
            <div class="input-group">
              <input 
                v-model="regForm.email" 
                type="email" 
                autocomplete="email"
                autocapitalize="off"
                spellcheck="false"
                aria-label="真实邮箱"
                placeholder="真实邮箱（需接收验证码）" 
                :disabled="loading"
                required 
              />
            </div>
            <div class="input-group">
              <div class="password-field">
                <input
                  v-model="regForm.password"
                  :type="showPwd.reg ? 'text' : 'password'"
                  autocomplete="new-password"
                  aria-label="密码，至少六位"
                  placeholder="密码 (至少6位)"
                  :disabled="loading"
                  required
                />
                <button
                  type="button"
                  class="pwd-toggle"
                  :aria-label="showPwd.reg ? '隐藏密码' : '显示密码'"
                  :aria-pressed="showPwd.reg"
                  @click="showPwd.reg = !showPwd.reg"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <template v-if="showPwd.reg">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path>
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>
                      <line x1="1" y1="1" x2="23" y2="23"></line>
                    </template>
                    <template v-else>
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                      <circle cx="12" cy="12" r="3"></circle>
                    </template>
                  </svg>
                </button>
              </div>
            </div>
            <div v-if="requireEmailVerification" class="input-group">
              <EmailCodeInput
                v-model="regForm.code"
                :email="regForm.email"
                type="register"
                placeholder="请输入邮箱收到的 6 位验证码"
                :disabled="loading"
                :send-code="handleSendRegisterCode"
              />
            </div>
            <button type="submit" class="submit-btn" :disabled="loading">
              {{ loading ? '注册中...' : '注册' }}
            </button>
          </form>
          <p class="agreement-line">
            注册即表示已阅读并同意<a @click="agreementOpen = true">《用户协议》</a>
          </p>
          <div class="footer-links">
            <p class="switch-text">
              已有账号？<a @click="showLogin">立即登录</a>
            </p>
          </div>
        </div>

        <!-- 找回密码表单 -->
        <div class="form-panel reset-panel">
          <h2>找回密码</h2>
          
          <!-- 错误提示 -->
          <div v-if="errorMessage && isReset" class="message error-message">
            {{ errorMessage }}
          </div>
          <!-- 成功提示 -->
          <div v-if="successMessage && isReset" class="message success-message">
            {{ successMessage }}
          </div>
          
          <form @submit.prevent="onResetPassword" novalidate>
            <div class="input-group">
              <input 
                v-model="resetForm.email" 
                type="email" 
                autocomplete="email"
                autocapitalize="off"
                spellcheck="false"
                aria-label="注册邮箱"
                placeholder="请输入注册时的邮箱" 
                :disabled="loading"
                required 
              />
            </div>
            <div class="input-group">
              <EmailCodeInput
                v-model="resetForm.code"
                :email="resetForm.email"
                type="reset-password"
                placeholder="请输入6位验证码"
                :disabled="loading"
                :send-code="handleSendResetCode"
              />
            </div>
            <div class="input-group">
              <div class="password-field">
                <input
                  v-model="resetForm.newPassword"
                  :type="showPwd.new ? 'text' : 'password'"
                  autocomplete="new-password"
                  aria-label="新密码，至少六位"
                  placeholder="请输入新密码 (至少6位)"
                  :disabled="loading"
                  required
                />
                <button
                  type="button"
                  class="pwd-toggle"
                  :aria-label="showPwd.new ? '隐藏密码' : '显示密码'"
                  :aria-pressed="showPwd.new"
                  @click="showPwd.new = !showPwd.new"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <template v-if="showPwd.new">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path>
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>
                      <line x1="1" y1="1" x2="23" y2="23"></line>
                    </template>
                    <template v-else>
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                      <circle cx="12" cy="12" r="3"></circle>
                    </template>
                  </svg>
                </button>
              </div>
            </div>
            <div class="input-group">
              <div class="password-field">
                <input
                  v-model="resetForm.confirmPassword"
                  :type="showPwd.confirm ? 'text' : 'password'"
                  autocomplete="new-password"
                  aria-label="再次输入新密码"
                  placeholder="请再次输入新密码"
                  :disabled="loading"
                  required
                />
                <button
                  type="button"
                  class="pwd-toggle"
                  :aria-label="showPwd.confirm ? '隐藏密码' : '显示密码'"
                  :aria-pressed="showPwd.confirm"
                  @click="showPwd.confirm = !showPwd.confirm"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <template v-if="showPwd.confirm">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path>
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path>
                      <line x1="1" y1="1" x2="23" y2="23"></line>
                    </template>
                    <template v-else>
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                      <circle cx="12" cy="12" r="3"></circle>
                    </template>
                  </svg>
                </button>
              </div>
            </div>
            <button type="submit" class="submit-btn" :disabled="loading">
              {{ loading ? '重置中...' : '重置密码' }}
            </button>
          </form>
          <p class="switch-text">
            <a @click="showLogin">← 返回登录</a>
          </p>
        </div>
      </div>

      <!-- 滑动覆盖面板（图片卡片） - 仅在登录/注册模式显示 -->
      <div class="overlay-container" v-if="!isReset">
        <div class="overlay" :style="overlayStyle">
          <div class="overlay-panel overlay-left">
            <div class="overlay-content">
              <h2>已有账号？</h2>
              <button class="ghost-btn" @click="showLogin">去登录</button>
            </div>
          </div>
          <div class="overlay-panel overlay-right">
            <div class="overlay-content">
              <h2>第一次来？</h2>
              <button class="ghost-btn" @click="showRegister">创建账号</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <Teleport to="body">
    <Transition name="agreement">
      <div v-if="agreementOpen" class="agreement-mask" @click.self="agreementOpen = false">
        <section class="agreement-dialog" role="dialog" aria-modal="true" aria-labelledby="agreement-title">
          <header class="agreement-head">
            <h3 id="agreement-title">用户协议要点</h3>
            <button type="button" class="agreement-close" aria-label="关闭用户协议" @click="agreementOpen = false">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </header>
          <div class="agreement-body">
            <div v-for="item in agreementItems" :key="item.title" class="agreement-item">
              <h4>{{ item.title }}</h4>
              <p>{{ item.text }}</p>
            </div>
          </div>
          <footer class="agreement-foot">
            <button type="button" class="agreement-ok" @click="agreementOpen = false">我已了解</button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { useAuthCard } from '@/composables/useAuthCard'
import { useFeatureStore } from '@/stores/feature'
import CaptchaVerify from './CaptchaVerify.vue'
import EmailCodeInput from './EmailCodeInput.vue'

// 密码可见性开关（4 个密码框独立控制）
const showPwd = reactive({ login: false, reg: false, new: false, confirm: false })

const agreementOpen = ref(false)
const featureStore = useFeatureStore()
const agreementItems = [
  {
    title: '平台定位',
    text: '校园易物是校园二手交易的信息中介与证据留存工具，不托管交易资金、不提供担保支付、不承诺代为追回款项。交易由双方自行约定面交或邮寄，请优先同校面交、先验货后付款，勿提前转账或支付押金。',
  },
  {
    title: '交易凭证与证据导出',
    text: '订单详情可上传转账截图、面交照片等凭证（每单最多 6 张，只增不删），并记录上传人与时间。发生争议时可导出证据包 PDF，用于向学校保卫处或警方线下举证；平台不承诺追回资金。',
  },
  {
    title: '纠纷裁决效力',
    text: '发生争议时可申请平台介入，双方补充举证，管理员依据凭证作出裁决。裁决后设 7 天申诉期，期满无异议自动结案；纠纷未结期间商品冻结、订单不可完成、涉事账号暂缓注销。',
  },
  {
    title: '信用公示与隐私边界',
    text: '裁决义务超期未履行会影响信用等级，履行确认或申诉复核通过可回升。商品页与主页仅公示纠纷状态、裁决摘要及近 180 天已裁决纠纷数，不公开纠纷原文、凭证图片与对方身份。',
  },
]

const { 
  mode,
  isLogin,
  isReset,
  requireEmailVerification,
  loginForm, 
  regForm,
  resetForm,
  errorMessage, 
  successMessage, 
  loading,
  showCaptcha,
  captchaType,
  showRegister, 
  showLogin,
  showReset,
  onLogin, 
  onRegister,
  onResetPassword,
  handleSendResetCode,
  handleSendRegisterCode,
  handleCaptchaSuccess
} = useAuthCard()

// 动态class
const modeClass = computed(() => {
  if (mode.value === 'register') return 'register-mode'
  if (mode.value === 'reset') return 'reset-mode'
  return ''
})

// Provide CSS variable for background image to avoid CSS url() resolution in stylesheet
const overlayStyle = { '--auth-login-image': "url('/images/login.png')" }
</script>

<style scoped>
.auth-container {
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
}

/* 纸卡：墨线 + 柔lift，唯一的舞台 */
.auth-container .auth-box {
  position: relative;
  width: 100%;
  min-height: 640px;
  overflow: hidden;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
}


.forms-wrapper {
  position: absolute;
  inset: 0;
  display: flex;
}

.form-panel {
  position: absolute;
  top: 0;
  width: 50%;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 28px 48px;
  /* visibility 参与过渡：离屏面板不可 Tab 聚焦；切走时等位移结束再隐藏，切入时立即可见 */
  transition: left 0.5s var(--fish-ease), opacity 0.4s var(--fish-ease), visibility 0.5s;
}

.login-panel { left: 0; visibility: visible; }
.register-panel { left: 100%; opacity: 0; visibility: hidden; }

.auth-box.register-mode .login-panel { left: -100%; opacity: 0; visibility: hidden; }
.auth-box.register-mode .register-panel { left: 50%; opacity: 1; visibility: visible; }

h2 {
  margin: 0 0 26px;
  color: var(--ink);
  font-family: var(--font-serif);
  font-size: 34px;
  font-weight: 600;
  letter-spacing: 0;
  line-height: 1.22;
}

.subtitle { display: none; }

form { width: 100%; }

.input-group { margin-bottom: 14px; }

input {
  width: 100%;
  min-height: 46px;
  padding: 11px 13px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 3px;
  color: var(--ink);
  font-size: 15px;
  font-family: inherit;
  transition: border-color 0.26s var(--fish-ease),
              box-shadow 0.26s var(--fish-ease),
              background-color 0.26s var(--fish-ease);
}

input::placeholder { color: var(--text-4); }

input:focus {
  outline: none;
  background: var(--card);
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--primary-3);
}

input:disabled {
  background: var(--cream-2);
  color: var(--text-3);
  cursor: not-allowed;
}

/* 密码框 + 眼睛开关 */
.password-field { position: relative; }

.password-field input { padding-right: 46px; }

.pwd-toggle {
  position: absolute;
  top: 50%;
  right: 6px;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  background: none;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-3);
  transform: translateY(-50%);
  cursor: pointer;
  transition: color 0.18s var(--fish-ease), background-color 0.18s var(--fish-ease);
}

.pwd-toggle:hover { color: var(--ink); background: var(--cream-2); }

.pwd-toggle svg { width: 18px; height: 18px; }

.submit-btn {
  width: 100%;
  min-height: 46px;
  margin-top: 8px;
  padding: 11px;
  background: var(--ink);
  border: 1px solid var(--ink);
  border-radius: 3px;
  color: var(--card);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.01em;
  cursor: pointer;
  transition: background-color 0.18s var(--fish-ease);
}

.submit-btn:hover:not(:disabled) {
  background: var(--primary-2);
  border-color: var(--primary);
}

.submit-btn:active:not(:disabled) {
  transform: translateY(1px);
}

.submit-btn:disabled {
  opacity: 0.55;
  box-shadow: none;
  cursor: not-allowed;
}

/* 提示：实线语义色，不做渐变 */
.message {
  margin-bottom: 14px;
  padding: 10px 14px;
  border: 1px solid var(--line-strong);
  border-radius: 4px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.5;
  animation: messageIn 0.22s var(--fish-ease) both;
}

@keyframes messageIn {
  from { opacity: 0; transform: translateY(-6px); }
  to { opacity: 1; transform: translateY(0); }
}

.error-message {
  background: var(--danger-bg);
  border-color: var(--danger);
  color: var(--danger);
}

.success-message {
  background: var(--success-bg);
  border-color: var(--success);
  color: var(--success);
}

.agreement-line {
  margin: 16px 0 0;
  color: var(--text-4);
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
}

.agreement-line a {
  color: var(--primary-2);
  font-weight: 600;
  cursor: pointer;
}

.agreement-line a:hover { border-bottom: 1px solid var(--primary-2); }

/* 用户协议弹窗：复用主题令牌，不引入新色值 */
.agreement-mask {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgb(18 18 18 / 46%);
}

.agreement-dialog {
  display: flex;
  flex-direction: column;
  width: min(560px, 100%);
  max-height: min(80vh, 680px);
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  overflow: hidden;
}

.agreement-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px;
  border-bottom: 1px solid var(--line);
}

.agreement-head h3 {
  margin: 0;
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 18px;
  font-weight: 700;
}

.agreement-close {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  background: none;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-3);
  cursor: pointer;
  transition: color 0.18s var(--fish-ease), background-color 0.18s var(--fish-ease);
}

.agreement-close:hover { color: var(--ink); background: var(--cream-2); }
.agreement-close svg { width: 18px; height: 18px; }

.agreement-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 8px 24px 20px;
}

.agreement-item { padding-top: 18px; }

.agreement-item h4 {
  margin: 0 0 6px;
  color: var(--ink);
  font-size: 14px;
  font-weight: 700;
}

.agreement-item p {
  margin: 0;
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.7;
}

.agreement-foot {
  display: flex;
  justify-content: flex-end;
  padding: 14px 24px;
  border-top: 1px solid var(--line);
}

.agreement-ok {
  min-height: 42px;
  padding: 9px 26px;
  background: var(--ink);
  border: 1px solid var(--ink);
  border-radius: 3px;
  color: var(--card);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.18s var(--fish-ease);
}

.agreement-ok:hover { background: var(--primary-2); border-color: var(--primary); }

.agreement-enter-active, .agreement-leave-active { transition: opacity 0.2s var(--fish-ease); }
.agreement-enter-from, .agreement-leave-to { opacity: 0; }
.agreement-enter-active .agreement-dialog, .agreement-leave-active .agreement-dialog { transition: transform 0.24s var(--fish-ease); }
.agreement-enter-from .agreement-dialog, .agreement-leave-to .agreement-dialog { transform: translateY(12px); }

.footer-links { margin-top: 18px; }

.switch-text {
  margin: 0 0 10px;
  color: var(--text-3);
  font-size: 13px;
  text-align: center;
}

.forgot-password {
  margin: 0;
  font-size: 12px;
  text-align: center;
}

.forgot-password a,
.back-to-login a {
  color: var(--text-3);
  font-weight: 700;
  cursor: pointer;
  text-decoration: none;
  transition: color 0.2s var(--fish-ease);
}

.feedback-link {
  margin: 10px 0 0;
  font-size: 12px;
  text-align: center;
}
.feedback-link a {
  color: var(--text-3);
  text-decoration: none;
}
.feedback-link a:hover { color: var(--ink); text-decoration: underline; }

.switch-text a {
  color: var(--primary-2);
  font-weight: 800;
  cursor: pointer;
  text-decoration: none;
  transition: color 0.2s var(--fish-ease);
}

.switch-text a:hover,
.forgot-password a:hover,
.back-to-login a:hover {
  color: var(--ink);
  border-bottom: 2px solid var(--primary-2);
}

/* 覆盖面板：深色品牌面，只有单色大图形 */
.overlay-container {
  position: absolute;
  top: 0;
  left: 50%;
  width: 50%;
  height: 100%;
  overflow: hidden;
  z-index: 100;
  border-left: 1px solid var(--line);
  transition: left 0.5s var(--fish-ease);
}

.auth-box.register-mode .overlay-container { left: 0; border-left: none; border-right: 1px solid var(--line); }

.overlay {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--cream-1);
  overflow: hidden;
}

.overlay-panel {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  text-align: left;
  color: var(--on-panel);
  transition: opacity 0.4s var(--fish-ease), visibility 0.4s;
}

.overlay-left { opacity: 0; pointer-events: none; visibility: hidden; }
.overlay-right { opacity: 1; visibility: visible; }

.auth-box.register-mode .overlay-left { opacity: 1; pointer-events: auto; visibility: visible; }
.auth-box.register-mode .overlay-right { opacity: 0; pointer-events: none; visibility: hidden; }

.overlay-content {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 22px;
  padding: 40px;
}

.overlay-content h2 {
  margin: 0;
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 30px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.44px;
}

.ghost-btn {
  min-height: 42px;
  padding: 9px 26px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.26s var(--fish-ease),
              border-color 0.26s var(--fish-ease),
              color 0.26s var(--fish-ease);
}

.ghost-btn:hover {
  background: var(--primary-2);
  border-color: var(--primary);
  color: var(--on-primary);
}

.ghost-btn:active { transform: translateY(2px); }

/* 找回密码：单栏居中 */
.reset-panel { left: 100%; opacity: 0; width: 50%; visibility: hidden; }

.auth-box.reset-mode .reset-panel { left: 25%; opacity: 1; visibility: visible; }
.auth-box.reset-mode .login-panel { left: -100%; opacity: 0; visibility: hidden; }
.auth-box.reset-mode .register-panel { left: 100%; opacity: 0; visibility: hidden; }

@media (min-width: 769px) {
  .auth-box.reset-mode .reset-panel {
    left: 50%;
    transform: translateX(-50%);
  }
}

.back-to-login {
  margin-top: 18px;
  font-size: 13px;
  text-align: center;
}

/* 手机：单栏，覆盖面板隐藏 */
@media (max-width: 767px) {
  .auth-container { max-width: 100%; }

  .auth-container .auth-box {
    min-height: 500px;
    border-radius: 3px;
  }

  .auth-container .auth-box.register-mode {
    min-height: 635px;
  }

  .overlay-container { display: none; }

  .form-panel {
    width: 100%;
    padding: 26px 28px;
  }

  .login-panel { left: 0; opacity: 1; }
  .register-panel { left: 100%; opacity: 0; }
  .auth-box.register-mode .register-panel { left: 0; opacity: 1; }
  .auth-box.register-mode .login-panel { left: -100%; opacity: 0; }

  .reset-panel { left: 100%; opacity: 0; width: 100%; }
  .auth-box.reset-mode .reset-panel { left: 0; opacity: 1; transform: none; }
  .auth-box.reset-mode .login-panel { left: -100%; opacity: 0; }

  h2 { font-size: 25px; margin-bottom: 20px; }
}

@media (max-width: 480px) {
  .auth-container .auth-box {
    min-height: 480px;
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-soft);
  }
  .auth-container .auth-box.register-mode {
    min-height: 615px;
  }
  .form-panel { padding: 22px 20px; }
  h2 { font-size: 22px; }
  input { min-height: 44px; padding: 10px 12px; font-size: 14px; }
  .input-group { margin-bottom: 12px; }
  .submit-btn { min-height: 44px; font-size: 14px; }
}

/* iPad 竖屏 */
@media (min-width: 481px) and (max-width: 1024px) and (orientation: portrait) {
  .auth-container { max-width: 760px; }
  .auth-box { min-height: 620px; }
  .form-panel { padding: 0 40px; }
  .reset-panel { left: 100%; width: 100%; }
  .auth-box.reset-mode .reset-panel {
    left: 50%;
    transform: translateX(-50%);
    width: 80%;
    max-width: 620px;
  }
  .overlay-container { left: 50%; width: 50%; }
  .auth-box.register-mode .overlay-container { left: 0; }
}
</style>
