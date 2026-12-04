<template>
  <BaseDialog
    :visible="visible"
    title="更换头像"
    kicker="个人资料"
    size="sm"
    @close="close"
  >
    <div class="picker-body">
      <div class="avatar-current">
        <span class="avatar-current-img">
          <img :src="currentAvatarUrl" :alt="`${username} 的当前头像`" />
        </span>
        <span class="avatar-current-copy">
          <em>当前头像</em>
          <strong>{{ username }}</strong>
        </span>
      </div>

      <input
        ref="fileInput"
        class="file-input"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        aria-label="选择头像图片"
        @change="onFileChange"
      />

      <div v-if="uploadedSrc" class="avatar-preview">
        <span class="avatar-preview-img">
          <img :src="uploadedSrc" alt="新头像预览" />
        </span>
        <span class="avatar-preview-copy">
          <em>新头像预览</em>
          <strong>{{ uploadState || '已选择图片' }}</strong>
        </span>
        <span class="avatar-preview-actions">
          <button type="button" class="text-btn" @click="pickFile">重新选择</button>
          <button type="button" class="text-btn muted" @click="clearUpload">取消</button>
        </span>
      </div>

      <button v-else type="button" class="upload-row" @click="pickFile">
        <span class="upload-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 16V4"></path>
            <path d="M7 9l5-5 5 5"></path>
            <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"></path>
          </svg>
        </span>
        <span class="upload-copy">
          <strong>上传你自己的照片</strong>
          <em>JPG / PNG / WebP，不超过 10MB</em>
        </span>
      </button>
      <p v-if="!uploadedSrc" class="picker-hint">只能使用你上传的图片</p>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" @click="close">取消</button>
      <button type="button" class="btn btn-primary" :disabled="!canSave || saving" @click="save">
        {{ saving ? '保存中…' : '保存头像' }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import BaseDialog from '@/components/ui/BaseDialog.vue'
import { useUserStore } from '@/stores/user'
import { resolveAvatar } from '@/utils/avatar'
import { getImageUrl } from '@/config'
import { uploadSingleImage } from '@/api/upload'
import { showToast } from '@/utils/toast'

const userStore = useUserStore()

const visible = ref(false)
const uploadedSrc = ref('')
const saving = ref(false)
const uploadState = ref('')
const fileInput = ref(null)

const username = computed(() => userStore.userInfo?.username || '我')
const currentAvatarUrl = computed(() => {
  const avatar = userStore.userInfo?.avatar
  return avatar ? getImageUrl(avatar) : resolveAvatar('', username.value)
})
const canSave = computed(() => Boolean(uploadedSrc.value))

const open = () => {
  clearUpload()
  visible.value = true
}

const close = () => {
  visible.value = false
}

const pickFile = () => {
  fileInput.value?.click()
}

const clearUpload = () => {
  uploadedSrc.value = ''
  uploadState.value = ''
  if (fileInput.value) fileInput.value.value = ''
}

const onFileChange = async (event) => {
  const file = event.target.files?.[0]
  if (!file) return
  if (file.size > 10 * 1024 * 1024) {
    uploadState.value = '图片超过 10MB，请换一张'
    event.target.value = ''
    return
  }
  uploadState.value = '读取中…'
  try {
    uploadedSrc.value = await readAsDataUrl(file)
    uploadState.value = file.name
  } catch (err) {
    uploadState.value = '图片读取失败，请换一张'
  }
}

const readAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

const save = async () => {
  if (saving.value || !uploadedSrc.value) return
  saving.value = true
  try {
    const ext = (uploadedSrc.value.match(/^data:image\/(\w+)/) || [])[1] || 'png'
    const bin = atob(uploadedSrc.value.split(',')[1] || '')
    const buf = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i += 1) buf[i] = bin.charCodeAt(i)
    const file = new File([buf], `avatar.${ext === 'jpeg' ? 'jpg' : ext}`, { type: `image/${ext}` })
    const uploadRes = await uploadSingleImage(file, 'avatars')
    const url = uploadRes?.data?.url || uploadRes?.url
    if (!url) throw new Error('上传未返回地址')
    const result = await userStore.updateProfile({ avatar: url })
    if (!result.success) throw new Error(result.message || '保存失败')

    uploadState.value = ''
    visible.value = false
    showToast('头像已更新', 'success')
  } catch (err) {
    uploadState.value = err?.message || '保存失败，请重试'
  } finally {
    saving.value = false
  }
}

const onOpenEvent = () => open()

onMounted(() => window.addEventListener('open-avatar-picker', onOpenEvent))
onBeforeUnmount(() => window.removeEventListener('open-avatar-picker', onOpenEvent))

defineExpose({ open, close })
</script>

<style scoped>
.picker-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 2px;
}

.file-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.avatar-current,
.avatar-preview {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  background: var(--cream-1);
  border-radius: 18px;
}

.avatar-current-img,
.avatar-preview-img {
  width: 62px;
  height: 62px;
  flex: 0 0 auto;
  overflow: hidden;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 50%;
}

.avatar-current-img img,
.avatar-preview-img img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.avatar-current-copy,
.avatar-preview-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.avatar-current-copy em,
.avatar-preview-copy em {
  color: var(--text-4);
  font-family: var(--font-mono);
  font-size: 10px;
  font-style: normal;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.avatar-current-copy strong,
.avatar-preview-copy strong {
  overflow: hidden;
  color: var(--ink);
  font-size: 15px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.avatar-preview {
  background: var(--card);
  border: 1px solid var(--line);
}

.avatar-preview-img {
  border-color: var(--ink);
}

.avatar-preview-copy {
  flex: 1;
}

.avatar-preview-copy strong {
  font-size: 13px;
  font-weight: 600;
}

.avatar-preview-actions {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 5px;
  align-items: flex-end;
}

.text-btn {
  padding: 0;
  background: none;
  border: 0;
  color: var(--primary);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.text-btn.muted {
  color: var(--text-4);
}

.upload-row {
  display: flex;
  align-items: center;
  gap: 13px;
  width: 100%;
  padding: 16px;
  background: var(--cream-1);
  border: 1px dashed var(--line-strong);
  border-radius: 18px;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.2s var(--fish-ease), background-color 0.2s var(--fish-ease);
}

.upload-row:hover {
  background: var(--cream-2);
  border-color: var(--ink);
}

.upload-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  flex: 0 0 auto;
  background: var(--card);
  border-radius: 13px;
  color: var(--text-2);
}

.upload-icon svg {
  width: 19px;
  height: 19px;
}

.upload-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.upload-copy strong {
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 650;
}

.upload-copy em {
  color: var(--text-4);
  font-size: 11.5px;
  font-style: normal;
}

.picker-hint {
  margin: 0;
  padding: 0 2px;
  color: var(--text-4);
  font-size: 11.5px;
  line-height: 1.55;
}
</style>
