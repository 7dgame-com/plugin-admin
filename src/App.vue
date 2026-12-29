<template>
  <router-view v-if="isPublicRoute || !inIframe" />
  <template v-else>
    <div v-if="canRenderProtectedRoute" :inert="loading || !!failedRoute" :aria-busy="loading">
      <router-view :key="user?.id ?? user?.username" />
    </div>
    <div
      v-if="!canRenderProtectedRoute || loading || failedRoute"
      class="session-state"
      role="status"
      aria-live="polite"
    >
      <template v-if="initTimedOut || failed || failedRoute">
        <p>
          {{
            $t(
              initTimedOut
                ? 'pluginSession.timeout'
                : failed
                  ? 'pluginSession.failed'
                  : 'pluginSession.pageFailed',
            )
          }}
        </p>
        <button type="button" @click="retry">{{ $t('pluginSession.retry') }}</button>
      </template>
      <p v-else-if="accessDenied && !loading">{{ $t('pluginSession.denied') }}</p>
      <template v-else>
        <div class="spinner" aria-hidden="true"></div>
        <p>{{ $t('pluginSession.connecting') }}</p>
      </template>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { pendingSessionRoute } from './router'
import { isInIframe, getToken, setToken, removeAllTokens } from './utils/token'
import { usePluginMessageBridge } from './composables/usePluginMessageBridge'
import { useAuthSession } from './composables/useAuthSession'
import { usePageFailure } from './composables/usePageFailure'
import { notifyHostPluginUrlChanged } from './utils/hostEvents'
import { setThemeFromConfig } from './composables/useTheme'

const route = useRoute()
const router = useRouter()
const inIframe = isInIframe()
const hasToken = ref(false)
const { user, loading, loaded, failed, fetchSession, resetSession, isRootUser, hasManagerAccess } =
  useAuthSession()
const { failedRoute, retryPage } = usePageFailure()
const isPublicRoute = computed(() => route.meta.public === true)
const accessDenied = computed(
  () =>
    loaded.value &&
    ((route.meta.requiresRoot && !isRootUser.value) ||
      (route.meta.requiresManager && !hasManagerAccess.value)),
)
const canRenderProtectedRoute = computed(
  () => hasToken.value && loaded.value && !!route.matched.length && !accessDenied.value,
)

function applyToken(token: string) {
  if (!inIframe || (getToken() === token && !failed.value)) return
  const initial = !hasToken.value
  setToken(token)
  hasToken.value = true
  // The router owns first verification. Recheck later credentials without a navigation.
  if (!initial && !pendingSessionRoute) void fetchSession(true).catch(() => undefined)
  if (pendingSessionRoute) retry()
}

const { initTimedOut } = usePluginMessageBridge({
  onInit: ({ token, config }) => {
    setThemeFromConfig(config)
    applyToken(token)
  },
  onConnected: () => {
    // Initial navigation may commit before the host accepts iframe events.
    if (route.matched.length && !route.meta.public) notifyHostPluginUrlChanged(route.fullPath)
  },
  onTokenUpdate: applyToken,
  onDestroy: () => {
    removeAllTokens()
    resetSession()
    hasToken.value = false
  },
})

function retry() {
  if (initTimedOut.value) window.location.reload()
  else if (pendingSessionRoute) void router.replace(pendingSessionRoute).catch(() => undefined)
  else if (failed.value) void fetchSession(true).catch(() => undefined)
  else retryPage()
}
</script>
