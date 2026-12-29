import { isParentMessage, parentTarget } from './hostOrigin'

const TOKEN_KEY = 'system-admin-token'
const REFRESH_TOKEN_KEY = 'system-admin-refresh-token'

export type RuntimeMode = 'embedded' | 'standalone'

/** 是否在 iframe 中运行 */
export function isInIframe(): boolean {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

export function getRuntimeMode(): RuntimeMode {
  return isInIframe() ? 'embedded' : 'standalone'
}

// Embedded sessions belong to a single iframe. Only standalone mode uses
// its own persisted login, which must not be read or overwritten by the host.
const embedded = isInIframe()
let sessionRevision = 0
export function getSessionRevision() {
  return sessionRevision
}
let access: string | null = null
let refresh: string | null = null
const initWaiters = new Set<(ready: boolean) => void>()

// The first protected navigation can start before the bridge mounts.
export function waitForEmbeddedToken(): Promise<boolean> {
  if (!embedded || access) return Promise.resolve(!!getToken())
  return new Promise((resolve) => initWaiters.add(resolve))
}

function settleInit(ready: boolean) {
  for (const resolve of initWaiters) resolve(ready)
  initWaiters.clear()
}

export function getToken(): string | null {
  return embedded ? access : localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string) {
  if (embedded) {
    access = token
    settleInit(!!access)
  } else localStorage.setItem(TOKEN_KEY, token)
}

export function removeToken() {
  sessionRevision++
  if (embedded) {
    access = null
    settleInit(false)
  } else localStorage.removeItem(TOKEN_KEY)
}

export function getRefreshToken(): string | null {
  return embedded ? refresh : localStorage.getItem(REFRESH_TOKEN_KEY)
}

export function setRefreshToken(token: string) {
  if (embedded) refresh = token
  else localStorage.setItem(REFRESH_TOKEN_KEY, token)
}

export function removeRefreshToken() {
  if (embedded) refresh = null
  else localStorage.removeItem(REFRESH_TOKEN_KEY)
}

export function removeAllTokens() {
  removeToken()
  removeRefreshToken()
}

/**
 * 通过 postMessage 请求主框架刷新 token
 */
export function requestParentTokenRefresh(): Promise<{
  accessToken: string
} | null> {
  const timeout = Number(import.meta.env.VITE_IFRAME_REFRESH_TIMEOUT) || 3000

  return new Promise((resolve) => {
    let settled = false

    const onMessage = (event: MessageEvent) => {
      if (!isParentMessage(event)) return

      const { type, payload } = event.data || {}
      if (type === 'DESTROY') finish(null)
      if (type === 'TOKEN_UPDATE' && typeof payload?.token === 'string' && payload.token.trim()) {
        finish({ accessToken: payload.token.trim() })
      }
    }

    function finish(result: { accessToken: string } | null) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      resolve(result)
    }

    const timer = setTimeout(() => finish(null), timeout)
    window.addEventListener('message', onMessage)
    window.parent.postMessage(
      { type: 'TOKEN_REFRESH_REQUEST', id: `token-refresh-request-${Date.now()}` },
      parentTarget(),
    )
  })
}
