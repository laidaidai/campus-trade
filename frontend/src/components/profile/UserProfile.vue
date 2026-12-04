<template>
  <div class="user-profile">
    <div v-if="mustChangePassword" class="compliance-banner is-warning" role="alert">
      <strong>您的登录密码已被重置为初始密码</strong>，请在下方尽快修改。
    </div>

    <form @submit.prevent="handleSubmit" class="profile-form">
      <!-- 基本信息 -->
      <div class="form-section">
        <label class="section-label">基本信息</label>
        
        <div class="form-group">
          <label>用户名</label>
          <input 
            v-model="form.username" 
            type="text" 
            placeholder="请输入用户名"
            required
          />
        </div>

        <div class="form-group">
          <label>邮箱 <span class="label-note">不可修改</span></label>
          <input 
            v-model="form.email" 
            type="email" 
            placeholder="请输入邮箱"
            required
            disabled
          />
        </div>

        <div class="form-group">
          <label>
            手机号
            <span v-if="!userStore.userInfo?.phone && !['admin', 'super_admin'].includes(userStore.userInfo?.role)" class="label-urgent">待绑定</span>
            <span v-else class="label-note" title="一个手机号只能绑定一个账号">一人一号</span>
          </label>
          <input 
            v-model="form.phone" 
            type="tel"
            inputmode="numeric"
            maxlength="16"
            :class="{
              'is-invalid': phoneLiveStatus.state === 'error',
              'is-valid': phoneLiveStatus.state === 'ok'
            }"
            placeholder="请输入 11 位中国大陆手机号"
          />
          <span
            v-if="phoneLiveStatus.text"
            class="phone-check-hint"
            :class="`is-${phoneLiveStatus.state}`"
          >
            {{ phoneLiveStatus.text }}
          </span>
        </div>
      </div>

      <!-- 密码修改 -->
      <div class="form-section">
        <label class="section-label">修改密码</label>
        
        <div class="form-group">
          <label>当前密码</label>
          <div class="password-field">
            <input 
              v-model="passwordForm.currentPassword" 
              :type="showPwd.current ? 'text' : 'password'" 
              autocomplete="current-password"
              placeholder="请输入当前密码"
            />
            <button
              type="button"
              class="pwd-toggle"
              :aria-label="showPwd.current ? '隐藏密码' : '显示密码'"
              @click="showPwd.current = !showPwd.current"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <template v-if="showPwd.current">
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

        <div class="form-group">
          <label>新密码</label>
          <div class="password-field">
            <input 
              v-model="passwordForm.newPassword" 
              :type="showPwd.next ? 'text' : 'password'" 
              autocomplete="new-password"
              placeholder="请输入新密码"
            />
            <button
              type="button"
              class="pwd-toggle"
              :aria-label="showPwd.next ? '隐藏密码' : '显示密码'"
              @click="showPwd.next = !showPwd.next"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <template v-if="showPwd.next">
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

        <div class="form-group">
          <label>确认新密码</label>
          <div class="password-field">
            <input 
              v-model="passwordForm.confirmPassword" 
              :type="showPwd.confirm ? 'text' : 'password'" 
              autocomplete="new-password"
              placeholder="请再次输入新密码"
            />
            <button
              type="button"
              class="pwd-toggle"
              :aria-label="showPwd.confirm ? '隐藏密码' : '显示密码'"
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
      </div>

      <!-- 提交按钮 -->
      <div class="form-actions">
        <button type="submit" class="btn-submit" :disabled="submitting">
          {{ submitting ? '保存中...' : '保存修改' }}
        </button>
      </div>
    </form>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useUserStore } from '@/stores/user'
import { changePassword } from '@/api/user'
import { validateCnPhone } from '@/utils/deviceAndPhone'
import toast from '@/utils/toast'

const userStore = useUserStore()
const submitting = ref(false)

const mustChangePassword = computed(() => Boolean(userStore.userInfo?.must_change_password))

// 个人中心手机号实时准确性检测反馈（工信部有效实号段 + 防连号/顺子/低熵/占位号）
const phoneLiveStatus = computed(() => {
  const raw = String(form.value.phone || '').trim()
  const isAlreadyBound = Boolean(userStore.userInfo?.phone)
  if (!raw) {
    if (isAlreadyBound) {
      return { state: 'error', text: '已绑定的手机号不可清空，如需更换请直接填写新号码' }
    }
    return { state: 'idle', text: '' }
  }
  const check = validateCnPhone(raw)
  if (!check.valid) {
    return { state: 'error', text: check.message }
  }
  return { state: 'ok', text: `✓ 手机号 ${check.normalized} 校验通过` }
})

// 三个密码框各自的可见性
const showPwd = ref({ current: false, next: false, confirm: false })

const form = ref({
  username: '',
  email: '',
  phone: ''
})

const passwordForm = ref({
  currentPassword: '',
  newPassword: '',
  confirmPassword: ''
})

// 初始化表单
const initForm = () => {
  const userInfo = userStore.userInfo
  if (userInfo) {
    form.value = {
      username: userInfo.username || '',
      email: userInfo.email || '',
      phone: userInfo.phone || ''
    }
  }
}

// 提交表单
const handleSubmit = async () => {
  try {
    submitting.value = true

    // 验证密码
    if (passwordForm.value.newPassword) {
      if (!passwordForm.value.currentPassword) {
        toast.warning('请输入当前密码')
        return
      }
      if (passwordForm.value.newPassword !== passwordForm.value.confirmPassword) {
        toast.warning('两次输入的新密码不一致')
        return
      }
      if (passwordForm.value.newPassword.length < 6) {
        toast.warning('密码长度不能少于6位')
        return
      }
    }

    // 校验手机号（若填写或已绑定不可清空）
    const cleanPhoneInput = String(form.value.phone || '').trim()
    if (cleanPhoneInput) {
      const phoneCheck = validateCnPhone(cleanPhoneInput)
      if (!phoneCheck.valid) {
        toast.warning(phoneCheck.message)
        return
      }
      form.value.phone = phoneCheck.normalized
    } else if (userStore.userInfo?.phone) {
      toast.warning('已绑定的手机号不可清空，如需更换请直接填写新手机号')
      return
    }

    // 1) 若填写了新密码，先调用修改密码接口
    if (passwordForm.value.newPassword) {
      try {
        await changePassword({
          current_password: passwordForm.value.currentPassword,
          new_password: passwordForm.value.newPassword
        })
        toast.success('密码修改成功')
      } catch (error) {
        toast.error(error.response?.data?.error || '修改密码失败')
        return
      }
    }

    const wasUnbound = !userStore.userInfo?.phone && !['admin', 'super_admin'].includes(userStore.userInfo?.role)

    // 2) 更新基本资料
    const result = await userStore.updateProfile({
      username: form.value.username,
      phone: form.value.phone
    })

    if (!result.success) {
      toast.error(result.message || '保存失败')
      return
    }

    await userStore.fetchProfile().catch(() => {})
    toast.success(wasUnbound && form.value.phone ? '手机号绑定成功' : '保存成功!')
    
    // 清空密码表单
    passwordForm.value = {
      currentPassword: '',
      newPassword: '',
      confirmPassword: ''
    }
  } catch (error) {
    console.error('保存失败:', error)
    toast.error(error.response?.data?.error || '保存失败')
  } finally {
    submitting.value = false
  }
}

// 监听 userStore.userInfo 的变化，自动更新表单
watch(() => userStore.userInfo, (newUserInfo) => {
  if (newUserInfo) {
    form.value = {
      username: newUserInfo.username || '',
      email: newUserInfo.email || '',
      phone: newUserInfo.phone || ''
    }
  }
}, { deep: true, immediate: true })

onMounted(() => {
  initForm()
})
</script>

<style scoped>
.user-profile {
  width: 100%;
}

.compliance-banner {
  margin-bottom: 16px;
  padding: 10px 14px;
  border-radius: var(--radius-md);
  border: 1px solid var(--line);
  font-size: 13px;
  line-height: 1.5;
}

.compliance-banner.is-warning {
  background: #fff7e6;
  border-color: #d9822b;
  color: #8c4a08;
}

.label-urgent {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--danger-bg);
  color: var(--danger);
  font-size: 11px;
  font-weight: 700;
}

.form-group input.is-invalid {
  border-color: var(--danger);
}

.form-group input.is-valid {
  border-color: var(--success, #237804);
}

.phone-check-hint {
  font-size: 12px;
  line-height: 1.5;
  margin-top: 2px;
}

.phone-check-hint.is-tip {
  color: var(--text-3);
}

.phone-check-hint.is-error {
  color: var(--danger, #c13515);
  font-weight: 600;
}

.phone-check-hint.is-ok {
  color: var(--success, #237804);
  font-weight: 600;
}

.profile-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: start;
  gap: 26px 44px;
}

.form-section {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.section-label {
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0;
}

.section-hint {
  margin: -4px 0 0;
  color: var(--text-4);
  font-size: 12px;
}


.btn-upload:hover {
  background: var(--primary-2);
  border-color: var(--primary);
}

/* 输入 */
.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-group label {
  color: var(--ink);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0;
}

.label-note {
  margin-left: 5px;
  color: var(--text-4);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0;
}

.form-group input {
  width: 100%;
  min-height: 46px;
  padding: 11px 14px;
  background: var(--cream-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  color: var(--ink);
  font-size: 14px;
  font-family: inherit;
  transition: border-color 0.26s var(--fish-ease),
              box-shadow 0.26s var(--fish-ease),
              background-color 0.26s var(--fish-ease);
}

.form-group input::placeholder { color: var(--text-4); }

.form-group input:focus {
  outline: none;
  background: var(--card);
  border-color: var(--ink);
  box-shadow: 0 0 0 3px var(--cream-1);
}

.form-group input:disabled {
  background: var(--cream-2);
  color: var(--text-3);
  cursor: not-allowed;
}

/* 密码框 + 可见性开关 */
.password-field {
  position: relative;
  display: flex;
  align-items: center;
}

.password-field input {
  padding-right: 44px;
}

.pwd-toggle {
  position: absolute;
  top: 50%;
  right: 7px;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  background: none;
  border: 0;
  border-radius: 50%;
  color: var(--text-3);
  cursor: pointer;
  transform: translateY(-50%);
  transition: color 0.2s var(--fish-ease), background-color 0.2s var(--fish-ease);
}

.pwd-toggle:hover {
  background: var(--cream-2);
  color: var(--ink);
}

.pwd-toggle svg {
  width: 17px;
  height: 17px;
}

.form-hint {
  color: var(--text-4);
  font-size: 11px;
}

.form-actions {
  grid-column: 1 / -1;
  display: flex;
  justify-content: flex-end;
  padding-top: 20px;
  border-top: 1px solid var(--line);
}

.btn-submit {
  min-width: 160px;
  min-height: 46px;
  padding: 10px 28px;
  background: var(--primary);
  border: 0;
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-primary);
  color: var(--on-primary);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.2s var(--fish-ease),
              transform 0.2s var(--fish-ease),
              box-shadow 0.2s var(--fish-ease);
}

.btn-submit:hover:not(:disabled) {
  background: var(--primary-2);
  transform: translateY(-1px);
  box-shadow: var(--shadow-primary-hover);
}

.btn-submit:active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: var(--shadow-soft);
}

.btn-submit:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

@media (max-width: 1080px) {
  .profile-form { grid-template-columns: minmax(0, 1fr); gap: 26px; }
}

@media (max-width: 640px) {
  .form-actions { justify-content: stretch; }
  .btn-submit { width: 100%; }
}
</style>
