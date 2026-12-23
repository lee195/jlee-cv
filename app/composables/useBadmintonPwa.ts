import { onMounted, onUnmounted, ref } from 'vue'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export function useBadmintonPwa() {
  const isOnline = ref(true)
  const isStandalone = ref(false)
  const canInstall = ref(false)
  const updateAvailable = ref(false)
  const swReady = ref(false)

  let deferredPrompt: BeforeInstallPromptEvent | null = null
  let waitingWorker: ServiceWorker | null = null

  function handleOnline() {
    isOnline.value = true
  }

  function handleOffline() {
    isOnline.value = false
  }

  function handleBeforeInstallPrompt(event: Event) {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    canInstall.value = true
  }

  function handleAppInstalled() {
    deferredPrompt = null
    canInstall.value = false
    isStandalone.value = true
  }

  async function promptInstall() {
    if (!deferredPrompt) return
    await deferredPrompt.prompt()
    const choice = await deferredPrompt.userChoice
    if (choice.outcome === 'accepted') {
      canInstall.value = false
      deferredPrompt = null
    }
  }

  function applyUpdate() {
    if (!waitingWorker) return
    waitingWorker.postMessage({ type: 'SKIP_WAITING' })
  }

  onMounted(async () => {
    if (typeof window === 'undefined') return

    isOnline.value = navigator.onLine
    isStandalone.value =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true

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

        navigator.serviceWorker.addEventListener('controllerchange', () => {
          window.location.reload()
        })
      } catch {
        // Service Worker registration can fail on non-HTTPS origins or restricted contexts
      }
    }
  })

  onUnmounted(() => {
    if (typeof window === 'undefined') return
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('offline', handleOffline)
    window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.removeEventListener('appinstalled', handleAppInstalled)
  })

  return {
    isOnline,
    isStandalone,
    canInstall,
    updateAvailable,
    swReady,
    promptInstall,
    applyUpdate
  }
}
