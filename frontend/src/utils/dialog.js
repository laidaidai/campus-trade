import { createApp, h, ref } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import ConfirmFormDialog from '@/components/ConfirmFormDialog.vue'

/**
 * 显示确认对话框
 * @param {Object} options - 配置选项
 * @param {string} options.title - 标题
 * @param {string} options.message - 消息内容
 * @param {string} options.type - 类型: info, warning, danger, success
 * @param {string} options.confirmText - 确认按钮文字
 * @param {string} options.cancelText - 取消按钮文字
 * @param {boolean} options.showCancel - 是否显示取消按钮
 * @returns {Promise<boolean>} - 返回用户是否确认
 */
export function showConfirm(options = {}) {
  return new Promise((resolve) => {
    const {
      title = '提示',
      message = '',
      type = 'warning',
      confirmText = '确定',
      cancelText = '取消',
      showCancel = true,
      closeOnClickOverlay = true
    } = options

    // 创建挂载点
    const mountNode = document.createElement('div')
    document.body.appendChild(mountNode)

    // 独立 createApp 不会继承 AdminLayout 的 provide，这里补上后台主题，
    // 否则确认弹窗会退回前台浅色令牌，与后台视觉割裂。
    const adminTheme = ref(document.documentElement.dataset.adminTheme || '')

    // 清理函数
    const cleanup = () => {
      app.unmount()
      document.body.removeChild(mountNode)
    }

    let dialogRef = null

    // 创建组件实例
    const app = createApp({
      setup() {
        dialogRef = ref(null)
        return { dialogRef }
      },
      render() {
        return h(ConfirmDialog, {
          ref: 'dialogRef',
          title,
          message,
          type,
          confirmText,
          cancelText,
          showCancel,
          closeOnClickOverlay,
          onConfirm: () => {
            resolve(true)
            cleanup()
          },
          onCancel: () => {
            resolve(false)
            cleanup()
          },
          onClose: () => {
            resolve(false)
            cleanup()
          }
        })
      },
      mounted() {
        // 挂载后显示对话框
        if (this.$refs.dialogRef) {
          this.$refs.dialogRef.show()
        }
      }
    })

    app.provide('adminTheme', adminTheme)

    // 挂载组件
    app.mount(mountNode)
  })
}

/**
 * 带表单的确认对话框（原因 chips / 补充说明等）
 * @param {Object} options
 * @param {Array<{name:string,label:string,type:'chips'|'text'|'textarea',options?:string[],required?:boolean,maxlength?:number,placeholder?:string,defaultValue?:string}>} options.fields
 * @returns {Promise<{ok:boolean, values:Object|null}>}
 */
export function showConfirmForm(options = {}) {
  return new Promise((resolve) => {
    const {
      title = '请确认',
      message = '',
      type = 'warning',
      confirmText = '确定',
      cancelText = '取消',
      size = 'sm',
      fields = []
    } = options

    const mountNode = document.createElement('div')
    document.body.appendChild(mountNode)
    const adminTheme = ref(document.documentElement.dataset.adminTheme || '')

    const cleanup = () => {
      app.unmount()
      document.body.removeChild(mountNode)
    }

    let dialogRef = null
    const app = createApp({
      setup() {
        dialogRef = ref(null)
        return { dialogRef }
      },
      render() {
        return h(ConfirmFormDialog, {
          ref: 'dialogRef',
          title,
          message,
          type,
          confirmText,
          cancelText,
          size,
          fields,
          onConfirm: (values) => {
            resolve({ ok: true, values })
            cleanup()
          },
          onCancel: () => {
            resolve({ ok: false, values: null })
            cleanup()
          },
          onClose: () => {
            resolve({ ok: false, values: null })
            cleanup()
          }
        })
      },
      mounted() {
        if (this.$refs.dialogRef) this.$refs.dialogRef.show()
      }
    })

    app.provide('adminTheme', adminTheme)
    app.mount(mountNode)
  })
}

/**
 * 显示警告对话框
 */
export function showAlert(message, title = '提示', type = 'info') {
  return showConfirm({
    title,
    message,
    type,
    showCancel: false,
    confirmText: '知道了'
  })
}

/**
 * 显示删除确认对话框
 */
export function showDeleteConfirm(message = '确定要删除吗？此操作无法撤销') {
  return showConfirm({
    title: '确认删除',
    message,
    type: 'danger',
    confirmText: '删除',
    cancelText: '取消'
  })
}

/**
 * 显示退出确认对话框
 */
export function showLogoutConfirm(message = '确定要退出登录吗？') {
  return showConfirm({
    title: '退出登录',
    message,
    type: 'warning',
    confirmText: '退出',
    cancelText: '取消'
  })
}

export default {
  showConfirm,
  showAlert,
  showDeleteConfirm,
  showLogoutConfirm
}
