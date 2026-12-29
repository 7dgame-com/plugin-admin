import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockError = vi.fn()
const mockGetToken = vi.fn()
const waitForEmbeddedToken = vi.fn()
const mockGetRuntimeMode = vi.fn()
const mockFetchSession = vi.fn()
const authState = {
  loaded: { value: true },
  loading: { value: false },
  isRootUser: { value: true },
  isManagerUser: { value: false },
  hasManagerAccess: { value: true },
}

vi.mock('element-plus', () => ({
  ElMessage: {
    error: (...args: unknown[]) => mockError(...args),
  },
}))

vi.mock('../utils/token', () => ({
  getToken: () => mockGetToken(),
  waitForEmbeddedToken: () => waitForEmbeddedToken(),
  getRuntimeMode: () => mockGetRuntimeMode(),
}))

vi.mock('../composables/useAuthSession', () => ({
  useAuthSession: () => ({
    loaded: authState.loaded,
    loading: authState.loading,
    isRootUser: authState.isRootUser,
    isManagerUser: authState.isManagerUser,
    hasManagerAccess: authState.hasManagerAccess,
    fetchSession: mockFetchSession,
  }),
}))

vi.mock('../views/LoginView.vue', () => ({ default: { template: '<div>LoginView</div>' } }))
vi.mock('../views/NotAllowed.vue', () => ({ default: { template: '<div>NotAllowed</div>' } }))
vi.mock('../views/ApiDiagnostics.vue', () => ({ default: { template: '<div>ApiDiagnostics</div>' } }))
vi.mock('../layout/AppLayout.vue', () => ({ default: { template: '<div><router-view /></div>' } }))
vi.mock('../views/PluginList.vue', () => ({ default: { template: '<div>PluginList</div>' } }))
vi.mock('../views/OrganizationList.vue', () => ({ default: { template: '<div>OrganizationList</div>' } }))

import router, { shouldRegisterDiagnostics } from '../router/index'

describe('router auth guards', () => {
  beforeEach(async () => {
    mockError.mockReset()
    mockGetToken.mockReset()
    waitForEmbeddedToken.mockReset().mockResolvedValue(true)
    mockGetRuntimeMode.mockReset()
    mockFetchSession.mockReset()
    mockGetToken.mockReturnValue('token')
    mockGetRuntimeMode.mockReturnValue('standalone')
    authState.loaded.value = true
    authState.loading.value = false
    authState.isRootUser.value = true
    authState.isManagerUser.value = false
    authState.hasManagerAccess.value = true
    await router.push('/api-diagnostics')
    await router.isReady()
  })

  it('allows /login as a public route', async () => {
    await router.push('/login')
    expect(router.currentRoute.value.name).toBe('Login')
  })

  it('does not register diagnostics in Production', () => {
    expect(shouldRegisterDiagnostics(true)).toBe(false)
  })

  it('redirects standalone unauthenticated requests to /login with a redirect query', async () => {
    mockGetToken.mockReturnValue(null)

    await router.push('/plugins')

    expect(router.currentRoute.value.name).toBe('Login')
    expect(router.currentRoute.value.query.redirect).toBe('/plugins')
  })

  it('does not force embedded unauthenticated requests onto /login', async () => {
    mockGetToken.mockReturnValue(null)
    mockGetRuntimeMode.mockReturnValue('embedded')

    await router.push('/plugins')

    expect(router.currentRoute.value.path).toBe('/plugins')
  })

  it('does not start session verification before the host supplies INIT', async () => {
    mockGetToken.mockReturnValue(null)
    mockGetRuntimeMode.mockReturnValue('embedded')
    let resume!: (ready: boolean) => void
    waitForEmbeddedToken.mockReturnValueOnce(
      new Promise((resolve) => {
        resume = resolve
      }),
    )
    const { permissionGuard } = await import('../router/index')
    const guard = permissionGuard({ meta: { requiresRoot: true }, fullPath: '/plugins' }, {})
    expect(mockFetchSession).not.toHaveBeenCalled()
    resume(true)
    expect(await guard).toBe(true)
    expect(mockFetchSession).toHaveBeenCalledOnce()
  })

  it('preserves a protected deep link for retry after transient verification errors', async () => {
    mockGetRuntimeMode.mockReturnValue('embedded')
    mockFetchSession.mockRejectedValueOnce(new Error('offline'))
    const routes = await import('../router/index')
    const to = { meta: { requiresRoot: true }, fullPath: '/organizations?tab=members' }
    expect(await routes.permissionGuard(to, {})).toBe(false)
    expect(routes.pendingSessionRoute).toBe(to.fullPath)
    expect(await routes.permissionGuard(to, {})).toBe(true)
    expect(routes.pendingSessionRoute).toBe('')
  })

  it('waits for the auth session before allowing a root-only route', async () => {
    authState.loaded.value = false
    authState.isRootUser.value = false
    mockFetchSession.mockImplementation(async () => {
      authState.loaded.value = true
      authState.isRootUser.value = true
    })

    await router.push('/login')
    await router.push('/plugins')

    expect(mockFetchSession).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.name).toBe('PluginList')
  })

  it('uses plugin registry as the default root destination', async () => {
    await router.push('/')

    expect(router.currentRoute.value.path).toBe('/plugins')
    expect(router.currentRoute.value.name).toBe('PluginList')
  })

  it('does not register the obsolete permission configuration route', () => {
    const routePaths = router.getRoutes().map((route) => route.path)
    const routeNames = router.getRoutes().map((route) => route.name)

    expect(routePaths).not.toContain('/permissions')
    expect(routeNames).not.toContain('PermissionList')
  })

  it('sends plugin-url-changed events after route changes', async () => {
    const postMessageSpy = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined)

    await router.push('/organizations?tab=members#top')

    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'EVENT',
        payload: {
          event: 'plugin-url-changed',
          pluginUrl: '/organizations?tab=members#top',
        },
      }),
      '*',
    )
  })
})

describe('router organization migration', () => {
  beforeEach(() => {
    mockError.mockReset()
    mockGetToken.mockReturnValue('token')
    mockGetRuntimeMode.mockReturnValue('standalone')
    authState.loaded.value = true
    authState.isRootUser.value = true
    authState.isManagerUser.value = false
    authState.hasManagerAccess.value = true
    mockFetchSession.mockReset()
  })

  it('registers the organization management route and removes the legacy menu-group route', () => {
    const routePaths = router.getRoutes().map((route) => route.path)

    expect(routePaths).toContain('/organizations')
    expect(routePaths).not.toContain('/menu-groups')
  })

  it('protects the organization route with root-only access', async () => {
    authState.isRootUser.value = false

    const { permissionGuard } = await import('../router/index')
    const result = await permissionGuard(
      { meta: { requiresRoot: true }, fullPath: '/organizations' },
      { name: 'PluginList' },
    )

    expect(mockFetchSession).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ name: 'NotAllowed', query: { reason: 'root' } })
  })

  it('redirects first-load navigation to the root-only denied page when the user is not root', async () => {
    authState.loaded.value = false
    authState.isRootUser.value = false
    mockFetchSession.mockResolvedValue(undefined)

    const { permissionGuard } = await import('../router/index')
    const result = await permissionGuard(
      { meta: { requiresRoot: true }, fullPath: '/organizations' },
      { name: undefined },
    )

    expect(mockFetchSession).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ name: 'NotAllowed', query: { reason: 'root' } })
  })

  it('allows manager-only routes for manager users', async () => {
    authState.isRootUser.value = false
    authState.isManagerUser.value = true
    authState.hasManagerAccess.value = true

    const { permissionGuard } = await import('../router/index')
    const result = await permissionGuard(
      { meta: { requiresManager: true }, fullPath: '/future-manager-page' },
      { name: 'PluginList' },
    )

    expect(mockFetchSession).toHaveBeenCalledTimes(1)
    expect(result).toBe(true)
  })

  it('redirects manager-only routes when the user lacks manager access', async () => {
    authState.isRootUser.value = false
    authState.isManagerUser.value = false
    authState.hasManagerAccess.value = false

    const { permissionGuard } = await import('../router/index')
    const result = await permissionGuard(
      { meta: { requiresManager: true }, fullPath: '/future-manager-page' },
      { name: 'PluginList' },
    )

    expect(mockFetchSession).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ name: 'NotAllowed', query: { reason: 'manager' } })
  })

  it('does not tell the host about a cancelled navigation', async () => {
    const post = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined)
    post.mockClear()
    const remove = router.beforeEach(() => false)
    try {
      const failure = await router.push('/api-diagnostics?tab=cancelled')
      expect(failure).toBeTruthy()
      expect(post).not.toHaveBeenCalledWith(
        expect.objectContaining({ payload: expect.objectContaining({ event: 'plugin-url-changed' }) }),
        expect.anything(),
      )
    } finally {
      remove()
      post.mockRestore()
    }
  })
})
