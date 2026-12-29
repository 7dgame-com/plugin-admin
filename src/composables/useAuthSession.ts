import { retryTransientRead } from '../api/retryRead'
import { computed, readonly, ref } from 'vue'
import { verifyToken } from '../api'

type OrganizationSummary = {
  id: number
  name: string
  title: string
}

export type AuthSessionUser = {
  id?: number
  userId?: number
  username: string
  nickname?: string
  roles: string[]
  organizations?: OrganizationSummary[]
}

const user = ref<AuthSessionUser | null>(null)
const loaded = ref(false)
const loading = ref(false)
const failed = ref(false)
let revision = 0
let loadingPromise: Promise<void> | null = null

const isRootUser = computed(() => Array.isArray(user.value?.roles) && user.value.roles.includes('root'))
const isManagerUser = computed(() => Array.isArray(user.value?.roles) && user.value.roles.includes('manager'))
const hasManagerAccess = computed(() => isRootUser.value || isManagerUser.value)

export function useAuthSession() {
  function resetSession() {
    ++revision
    loadingPromise = null
    loading.value = false
    loaded.value = false
    failed.value = false
    user.value = null
  }

  async function verify(request: number) {
    try {
      const response = await retryTransientRead(verifyToken, () => request === revision)
      if (request !== revision) return
      const payload = (response.data as { data?: AuthSessionUser }).data ?? (response.data as AuthSessionUser)

      const code = (response.data as { code?: unknown }).code
      if ((code !== undefined && code !== 0) || !Number.isSafeInteger(payload.id) || (payload.id ?? 0) < 1) {
        throw new Error('Invalid verified session')
      }
      user.value = {
        ...payload,
        roles: Array.isArray(payload?.roles) ? payload.roles : [],
      }
      loaded.value = true
    } catch (error) {
      if (request !== revision) return
      user.value = null
      loaded.value = false
      failed.value = true
      throw error
    }
  }

  async function fetchSession(force = false) {
    if (!force && loadingPromise) return loadingPromise
    if (!force && loaded.value) return

    // A previous response or cleanup must never change a newer verification.
    const request = ++revision
    loading.value = true
    failed.value = false
    const pending = verify(request)
    loadingPromise = pending
    try {
      await pending
    } finally {
      if (request === revision) {
        loading.value = false
        loadingPromise = null
      }
    }
  }

  return {
    user: readonly(user),
    loaded: readonly(loaded),
    loading: readonly(loading),
    failed: readonly(failed),
    resetSession,
    isRootUser,
    isManagerUser,
    hasManagerAccess,
    fetchSession,
  }
}
