import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { useAuthSession } from '../composables/useAuthSession'
import { notifyHostPluginUrlChanged } from '../utils/hostEvents'
import { getRuntimeMode, getToken, waitForEmbeddedToken } from '../utils/token'

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    public?: boolean
    requiresRoot?: boolean
    requiresManager?: boolean
  }
}

export const shouldRegisterDiagnostics = (isProduction: boolean) => !isProduction
const developmentRoutes: RouteRecordRaw[] = []
if (!import.meta.env.PROD) {
  developmentRoutes.push({
    path: '/api-diagnostics',
    name: 'ApiDiagnostics',
    component: () => import('../views/ApiDiagnostics.vue'),
    meta: { title: 'API 诊断', public: true }
  })
}

export const appRoutes: RouteRecordRaw[] = [
    {
      path: '/login',
      name: 'Login',
      component: () => import('../views/LoginView.vue'),
      meta: { title: '登录', public: true }
    },
    {
      path: '/not-allowed',
      name: 'NotAllowed',
      component: () => import('../views/NotAllowed.vue'),
      meta: { title: '禁止访问', public: true }
    },
    ...developmentRoutes,
    {
      path: '/',
      component: () => import('../layout/AppLayout.vue'),
      redirect: '/plugins',
      children: [
        {
          path: 'plugins',
          name: 'PluginList',
          component: () => import('../views/PluginList.vue'),
          meta: { title: '插件注册管理', requiresRoot: true }
        },
        {
          path: 'organizations',
          name: 'OrganizationList',
          component: () => import('../views/OrganizationList.vue'),
          meta: { title: '组织管理', requiresRoot: true }
        },
      ]
    }
  ]

const router = createRouter({
  history: createWebHistory(),
  routes: appRoutes,
})

export let pendingSessionRoute = ''

export async function permissionGuard(
  to: { meta: { public?: boolean; requiresRoot?: boolean; requiresManager?: boolean }; fullPath: string },
  _from: { name?: string | symbol | null | undefined }
): Promise<boolean | string | { name: string; query: { redirect?: string; reason?: string } }> {
  pendingSessionRoute = ''
  if (to.meta.public) return true

  if (getRuntimeMode() === 'standalone' && !getToken()) {
    return {
      name: 'Login',
      query: { redirect: to.fullPath }
    }
  }

  if (!to.meta.requiresRoot && !to.meta.requiresManager) return true
  if (getRuntimeMode() === 'embedded' && !getToken() && !(await waitForEmbeddedToken())) return false

  try {
    const { fetchSession, isRootUser, hasManagerAccess } = useAuthSession()
    await fetchSession()
    if (to.meta.requiresRoot && isRootUser.value) {
      return true
    }
    if (to.meta.requiresManager && hasManagerAccess.value) {
      return true
    }
    return {
      name: 'NotAllowed',
      query: { reason: to.meta.requiresRoot ? 'root' : 'manager' }
    }
  } catch {
    if (getRuntimeMode() === 'standalone') {
      return {
        name: 'Login',
        query: { redirect: to.fullPath }
      }
    }
    // Preserve the deep link on a transient verification failure.
    pendingSessionRoute = to.fullPath
    return false
  }
}

router.beforeEach(permissionGuard)

router.afterEach((to, _from, failure) => {
  if (failure) return
  notifyHostPluginUrlChanged(to.fullPath)
})

export default router
