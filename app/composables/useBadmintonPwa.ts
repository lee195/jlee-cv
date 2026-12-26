import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
  detectPwaPlatform,
  isInAppPwaPlatform,
  resolveInstallAction,
  type PwaInstallPlatform
} from '~/utils/badminton/pwa'

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

declare global {
  interface Window {
    __badmintonDeferredInstallPrompt?: BeforeInstallPromptEvent | null
  }
}

export function useBadmintonPwa() {
  const isOnline = ref(true)
  const isStandalone = ref(false)
  const hasNativePrompt = ref(false)
  const platform = ref<PwaInstallPlatform>('desktop')
  const installGuideOpen = ref(false)
  const updateAvailable = ref(false)
  const swReady = ref(false)

  const installAction = computed(() =>
    resolveInstallAction({
      isStandalone: isStandalone.value,
      hasNativePrompt: hasNativePrompt.value,
      platform: platform.value
    })
  )

  const canInstall = computed(() => installAction.value !== 'hidden')
  const isInAppBrowser = computed(() => isInAppPwaPlatform(platform.value))

  let deferredPrompt: BeforeInstallPromptEvent | null = null
  let waitingWorker: ServiceWorker | null = null
  let standaloneMedia: MediaQueryList | null = null
  let minimalUiMedia: MediaQueryList | null = null
  let hadController = false
  let reloadingForUpdate = false
  let controllerListenerAttached = false

  function handleControllerChange() {
    // Only reload when an existing service worker controller is being replaced (an app update),
    // never on a first-time visit when clients.claim() attaches the initial controller.
    if (!hadController || reloadingForUpdate) return
    reloadingForUpdate = true
    window.location.reload()
  }

  function updateStandaloneStatus() {
    if (typeof window === 'undefined') return
    const nav = window.navigator as Navigator & { standalone?: boolean }
    isStandalone.value =
      Boolean(standaloneMedia?.matches) ||
      Boolean(minimalUiMedia?.matches) ||
      nav.standalone === true
    if (isStandalone.value) {
      installGuideOpen.value = false
    }
  }

  function handleOnline() {
    isOnline.value = true
  }

  function handleOffline() {
    isOnline.value = false
  }

  function captureDeferredPrompt(event: BeforeInstallPromptEvent) {
    deferredPrompt = event
    hasNativePrompt.value = true
  }

  function handleBeforeInstallPrompt(event: Event) {
    event.preventDefault()
    const promptEvent = event as BeforeInstallPromptEvent
    if (typeof window !== 'undefined') {
      window.__badmintonDeferredInstallPrompt = promptEvent
    }
    captureDeferredPrompt(promptEvent)
  }

  function handleAppInstalled() {
    deferredPrompt = null
    hasNativePrompt.value = false
    isStandalone.value = true
    installGuideOpen.value = false
    if (typeof window !== 'undefined') {
      window.__badmintonDeferredInstallPrompt = null
    }
  }

  async function triggerInstall() {
    if (deferredPrompt) {
      const promptEvent = deferredPrompt
      deferredPrompt = null
      hasNativePrompt.value = false
      if (typeof window !== 'undefined') {
        window.__badmintonDeferredInstallPrompt = null
      }

      try {
        await promptEvent.prompt()
        const choice = await promptEvent.userChoice
        if (choice.outcome === 'accepted') {
          installGuideOpen.value = false
        }
      } catch {
        if (installAction.value === 'guide') {
          installGuideOpen.value = true
        }
      }
      return
    }

    if (installAction.value === 'guide') {
      installGuideOpen.value = true
    }
  }

  function closeInstallGuide() {
    installGuideOpen.value = false
  }

  function applyUpdate() {
    if (!waitingWorker) return
    hadController = true
    waitingWorker.postMessage({ type: 'SKIP_WAITING' })
  }

  onMounted(async () => {
    if (typeof window === 'undefined') return

    isOnline.value = navigator.onLine
    platform.value = detectPwaPlatform(navigator.userAgent, navigator.maxTouchPoints || 0)

    standaloneMedia = window.matchMedia('(display-mode: standalone)')
    minimalUiMedia = window.matchMedia('(display-mode: minimal-ui)')
    updateStandaloneStatus()

    standaloneMedia.addEventListener?.('change', updateStandaloneStatus)
    minimalUiMedia.addEventListener?.('change', updateStandaloneStatus)

    if (window.__badmintonDeferredInstallPrompt) {
      captureDeferredPrompt(window.__badmintonDeferredInstallPrompt)
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)

    if ('serviceWorker' in navigator) {
      if (import.meta.dev) {
        try {
          const registrations = await navigator.serviceWorker.getRegistrations()
          for (const reg of registrations) {
            if (reg.scope.includes('/badminton')) {
              await reg.unregister()
            }
          }
        } catch {
          // Ignore cleanup failure in dev
        }
        return
      }

      try {
        hadController = Boolean(navigator.serviceWorker.controller)
        navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange)
        controllerListenerAttached = true

        const registration = await navigator.serviceWorker.register('/badminton/sw.js', {
          scope: '/badminton'
        })
        swReady.value = true

        if (registration.waiting) {
          waitingWorker = registration.waiting
          updateAvailable.value = true
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing
          if (!installing) return
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              waitingWorker = installing
              updateAvailable.value = true
            }
          })
        })
      } catch {
        // Service Worker registration can fail on non-HTTPS origins or restricted contexts
      }
    }
  })

  onUnmounted(() => {
    if (typeof window === 'undefined') return
    standaloneMedia?.removeEventListener?.('change', updateStandaloneStatus)
    minimalUiMedia?.removeEventListener?.('change', updateStandaloneStatus)
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('offline', handleOffline)
    window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.removeEventListener('appinstalled', handleAppInstalled)
    if (controllerListenerAttached && 'serviceWorker' in navigator) {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange)
      controllerListenerAttached = false
    }
  })

  return {
    isOnline,
    isStandalone,
    hasNativePrompt,
    platform,
    installAction,
    canInstall,
    isInAppBrowser,
    installGuideOpen,
    updateAvailable,
    swReady,
    triggerInstall,
    promptInstall: triggerInstall,
    closeInstallGuide,
    applyUpdate
  }
}
