import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getPublicFlags } from '@/api/system'

const DEFAULT_FLAGS = {
  registration: true,
  publish: true,
  trade: true,
  chat: true,
  review: true,
  feedback: true,
  ai: true
}

export const useFeatureStore = defineStore('feature', () => {
  const flags = ref({ ...DEFAULT_FLAGS })
  const loaded = ref(false)
  let pending = null

  const load = async (force = false) => {
    if (loaded.value && !force) return flags.value
    if (pending && !force) return pending
    pending = getPublicFlags()
      .then((res) => {
        flags.value = { ...DEFAULT_FLAGS, ...(res?.flags || {}) }
        loaded.value = true
        return flags.value
      })
      .catch(() => {
        flags.value = { ...DEFAULT_FLAGS }
        loaded.value = true
        return flags.value
      })
      .finally(() => {
        pending = null
      })
    return pending
  }

  const isEnabled = (key) => (flags.value[key] === undefined ? true : !!flags.value[key])

  const apply = (next) => {
    flags.value = { ...DEFAULT_FLAGS, ...(next || {}) }
    loaded.value = true
  }

  return { flags, loaded, load, isEnabled, apply }
})
