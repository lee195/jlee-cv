<template>
  <div class="badminton-app">
    <BadmintonHeader
      :is-online="isOnline"
      :can-install="canInstall"
      :update-available="updateAvailable"
      @install="triggerInstall"
      @apply-update="applyUpdate"
    />

    <main class="bm-container bm-main">
      <!-- Desktop / Tablet Segmented Navigation -->
      <nav class="bm-desktop-tabs" aria-label="Workspace sections">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          class="bm-tab-btn"
          :class="{ active: activeTab === tab.id }"
          :aria-current="activeTab === tab.id ? 'page' : undefined"
          @click="activeTab = tab.id"
        >
          <BadmintonTabIcon :tab="tab.id" class="bm-tab-icon" />
          <span>{{ tab.label }}</span>
          <span
            v-if="tab.badge"
            class="bm-tab-badge"
            :class="{ 'bm-tab-badge-warn': tab.badgeTone === 'warn' }"
          >
            {{ tab.badge }}
          </span>
        </button>
      </nav>

      <!-- Storage Error Banner -->
      <div v-if="storageError" class="bm-error-banner" role="alert">
        Unable to save changes locally: {{ storageError }}
      </div>

      <!-- Active View -->
      <SessionPlayersPanel
        v-if="activeTab === 'players'"
        @copy="handleCopy"
      />
      <SessionFinancesPanel
        v-else-if="activeTab === 'finances'"
        @go-players="activeTab = 'players'"
      />
      <MessagesPanel
        v-else-if="activeTab === 'messages'"
        @copy="handleCopy"
        @go-organizer="activeTab = 'organizer'"
      />
      <OrganizerSettingsPanel
        v-else
        :can-install="canInstall"
        :has-native-prompt="hasNativePrompt"
        :is-in-app-browser="isInAppBrowser"
        @notify="showToast"
        @install="triggerInstall"
      />
    </main>

    <!-- Mobile Bottom Tab Bar -->
    <nav class="bm-mobile-nav" aria-label="Mobile workspace sections">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        class="bm-mobile-tab"
        :class="{ active: activeTab === tab.id }"
        :aria-current="activeTab === tab.id ? 'page' : undefined"
        @click="activeTab = tab.id"
      >
        <span class="bm-mobile-icon-wrap">
          <BadmintonTabIcon :tab="tab.id" class="bm-tab-icon" />
          <span
            v-if="tab.badge"
            class="bm-mobile-badge"
            :class="{ 'bm-mobile-badge-warn': tab.badgeTone === 'warn' }"
          >
            {{ tab.badge }}
          </span>
        </span>
        <span class="bm-mobile-tab-label">{{ tab.shortLabel }}</span>
      </button>
    </nav>

    <!-- Install Guide Modal (mobile fallback when native prompt is unavailable) -->
    <InstallPwaModal
      :is-open="installGuideOpen"
      :platform="platform"
      @close="closeInstallGuide"
      @copy-link="handleCopyPageLink"
    />

    <!-- Toast Notification -->
    <div v-if="toastMessage" class="bm-toast" role="status" aria-live="polite">
      {{ toastMessage }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import BadmintonHeader from '~/components/badminton/BadmintonHeader.vue'
import BadmintonTabIcon from '~/components/badminton/BadmintonTabIcon.vue'
import InstallPwaModal from '~/components/badminton/InstallPwaModal.vue'
import MessagesPanel from '~/components/badminton/MessagesPanel.vue'
import OrganizerSettingsPanel from '~/components/badminton/OrganizerSettingsPanel.vue'
import SessionFinancesPanel from '~/components/badminton/SessionFinancesPanel.vue'
import SessionPlayersPanel from '~/components/badminton/SessionPlayersPanel.vue'
import { useBadmintonPwa } from '~/composables/useBadmintonPwa'
import { useBadmintonStore } from '~/composables/useBadmintonStore'

type BadmintonTab = 'players' | 'finances' | 'messages' | 'organizer'

useHead({
  title: 'Badminton Session Organizer',
  meta: [
    { key: 'viewport', name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
    { name: 'description', content: 'Local-only, offline-ready PWA for organizing badminton sessions, player attendance, cost splitting, and booking messages.' },
    { name: 'robots', content: 'noindex, nofollow' },
    { name: 'theme-color', content: '#FAFAFA', media: '(prefers-color-scheme: light)' },
    { name: 'theme-color', content: '#0C0C0E', media: '(prefers-color-scheme: dark)' },
    { name: 'mobile-web-app-capable', content: 'yes' },
    { name: 'apple-mobile-web-app-capable', content: 'yes' },
    { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' },
    { name: 'apple-mobile-web-app-title', content: 'Badminton' }
  ],
  link: [
    { rel: 'manifest', href: '/badminton/manifest.webmanifest', crossorigin: 'use-credentials' },
    { key: 'site-favicon', rel: 'icon', type: 'image/svg+xml', href: '/badminton/icon.svg' },
    { rel: 'apple-touch-icon', href: '/badminton/icon-192.png' }
  ],
  script: [
    {
      key: 'badminton-early-install-prompt',
      innerHTML:
        "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__badmintonDeferredInstallPrompt=e;});"
    }
  ]
})

const { finances, storageError } = useBadmintonStore()
const {
  isOnline,
  canInstall,
  hasNativePrompt,
  isInAppBrowser,
  platform,
  installGuideOpen,
  updateAvailable,
  triggerInstall,
  closeInstallGuide,
  applyUpdate
} = useBadmintonPwa()

const activeTab = ref<BadmintonTab>('players')
const toastMessage = ref('')
let toastTimer: ReturnType<typeof setTimeout> | null = null

const tabs = computed(() => [
  {
    id: 'players' as const,
    label: 'Session & Players',
    shortLabel: 'Session',
    badge: finances.value.playerCount > 0 ? String(finances.value.playerCount) : '',
    badgeTone: 'accent' as const
  },
  {
    id: 'finances' as const,
    label: 'Finances',
    shortLabel: 'Finances',
    badge: finances.value.unpaidCount > 0 ? `${finances.value.unpaidCount}` : '',
    badgeTone: 'warn' as const
  },
  {
    id: 'messages' as const,
    label: 'Messages',
    shortLabel: 'Messages',
    badge: '',
    badgeTone: 'accent' as const
  },
  {
    id: 'organizer' as const,
    label: 'Organizer & Data',
    shortLabel: 'Organizer',
    badge: '',
    badgeTone: 'accent' as const
  }
])

function showToast(message: string) {
  toastMessage.value = message
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastMessage.value = ''
  }, 2400)
}

async function handleCopy(text: string, label: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
    } else {
      const helper = document.createElement('textarea')
      helper.value = text
      helper.setAttribute('readonly', '')
      helper.style.position = 'fixed'
      helper.style.opacity = '0'
      document.body.appendChild(helper)
      helper.select()
      document.execCommand('copy')
      document.body.removeChild(helper)
    }
    showToast(`${label} copied!`)
  } catch {
    showToast('Copy failed — please select text manually.')
  }
}

function handleCopyPageLink() {
  if (typeof window === 'undefined') return
  handleCopy(window.location.href, 'App link')
}

onUnmounted(() => {
  if (toastTimer) clearTimeout(toastTimer)
})
</script>

<style>
.badminton-app {
  /* Native system + Korean-friendly font stack — zero third-party font fetches */
  --font-heading: -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Segoe UI', Roboto, sans-serif;
  --font-body: -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Segoe UI', Roboto, Arial, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;

  min-height: 100vh;
  display: flex;
  flex-direction: column;
  font-family: var(--font-body);
}

.bm-container {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
  padding: 0 1rem;
}

.bm-main {
  flex: 1;
  padding-top: 1.1rem;
  padding-bottom: 5.5rem;
}

.bm-stack {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.bm-card {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  padding: 1.1rem;
  box-shadow: var(--shadow-sm);
}

.bm-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.9rem;
}

.bm-card-head h2 {
  font-size: 1.05rem;
  font-weight: 700;
}

.bm-hint {
  font-size: 0.82rem;
  color: var(--text-muted);
  margin-top: 0.15rem;
}

.bm-mono {
  font-family: var(--font-mono);
}

.bm-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

.bm-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.bm-field-span {
  grid-column: 1 / -1;
}

.bm-input {
  width: 100%;
  padding: 0.6rem 0.75rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-secondary);
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.92rem;
}

.bm-input:focus {
  outline: none;
  border-color: var(--accent);
}

.bm-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0.58rem 0.95rem;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  font-family: var(--font-heading);
  font-weight: 600;
  font-size: 0.88rem;
  cursor: pointer;
  text-decoration: none;
  transition: border-color var(--transition-fast), background var(--transition-fast), opacity var(--transition-fast);
}

.bm-btn-primary {
  background: var(--cta-bg);
  color: var(--cta-text);
}

.bm-btn-primary:hover {
  background: var(--cta-hover);
}

.bm-btn-secondary {
  background: var(--bg-card);
  color: var(--text-primary);
  border-color: var(--border-color);
}

.bm-btn-secondary:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.bm-btn-accent {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: var(--border-accent);
}

.bm-btn-danger {
  background: var(--status-danger-bg);
  color: #ffffff;
}

.bm-btn-danger-ghost {
  background: transparent;
  color: var(--status-danger);
  border-color: var(--status-danger-border);
}

.bm-btn-danger-ghost:hover {
  background: var(--status-danger-soft);
}

.bm-btn-sm {
  padding: 0.42rem 0.72rem;
  font-size: 0.82rem;
}

.bm-btn-xs {
  padding: 0.3rem 0.55rem;
  font-size: 0.76rem;
}

.bm-btn-icon {
  width: 38px;
  height: 38px;
  padding: 0;
  border-radius: var(--radius-full);
}

.bm-desktop-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.45rem;
  margin-bottom: 1rem;
  padding: 0.35rem;
  border-radius: var(--radius-md);
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
}

.bm-tab-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0.56rem 0.6rem;
  border-radius: var(--radius-sm);
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-family: var(--font-heading);
  font-size: 0.86rem;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.bm-tab-btn:hover {
  color: var(--text-primary);
}

.bm-tab-btn.active {
  background: var(--bg-card);
  color: var(--accent);
  box-shadow: var(--shadow-sm);
}

.bm-tab-icon {
  flex-shrink: 0;
}

.bm-tab-btn.active .bm-tab-icon,
.bm-mobile-tab.active .bm-tab-icon {
  stroke-width: 2.3;
}

.bm-tab-badge {
  font-family: var(--font-mono);
  font-size: 0.72rem;
  line-height: 1.25;
  padding: 0.08rem 0.42rem;
  border-radius: var(--radius-full);
  background: var(--accent-soft);
  color: var(--accent);
  flex-shrink: 0;
}

.bm-tab-badge-warn {
  background: var(--status-warn-soft);
  color: var(--status-warn);
  border: 1px solid var(--status-warn-border);
}

.bm-error-banner {
  padding: 0.75rem 0.9rem;
  margin-bottom: 1rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--status-danger-border);
  background: var(--status-danger-soft);
  color: var(--status-danger);
  font-size: 0.86rem;
  font-weight: 600;
}

.bm-mobile-nav {
  display: none;
}

.bm-toast {
  position: fixed;
  left: 50%;
  bottom: 5rem;
  transform: translateX(-50%);
  z-index: 100;
  padding: 0.55rem 1rem;
  border-radius: var(--radius-full);
  background: var(--text-primary);
  color: var(--text-inverse);
  font-size: 0.86rem;
  font-weight: 700;
  box-shadow: var(--shadow-md);
  white-space: nowrap;
}

@media (max-width: 740px) {
  .bm-tab-btn {
    padding: 0.52rem 0.4rem;
    gap: 0.3rem;
    font-size: 0.8rem;
  }
}

@media (max-width: 640px) {
  .bm-desktop-tabs {
    display: none;
  }

  .bm-form-grid {
    grid-template-columns: 1fr;
  }

  .bm-mobile-nav {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 70;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.25rem;
    background: var(--bg-header);
    border-top: 1px solid var(--border-color);
    padding: 0.4rem 0.4rem calc(0.4rem + env(safe-area-inset-bottom, 0px));
  }

  .bm-mobile-tab {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.2rem;
    position: relative;
    padding: 0.45rem 0.2rem 0.38rem;
    border: none;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-muted);
    font-family: var(--font-heading);
    font-size: 0.72rem;
    font-weight: 700;
    line-height: 1.15;
    min-width: 0;
    cursor: pointer;
    transition: background var(--transition-fast), color var(--transition-fast);
  }

  .bm-mobile-tab.active {
    color: var(--accent);
    background: var(--accent-soft);
  }

  .bm-mobile-icon-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 20px;
  }

  .bm-mobile-tab-label {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }

  .bm-mobile-badge {
    position: absolute;
    top: -4px;
    left: 14px;
    min-width: 16px;
    height: 16px;
    padding: 0 0.28rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-family: var(--font-mono);
    font-size: 0.62rem;
    font-weight: 700;
    line-height: 1;
    border-radius: var(--radius-full);
    background: var(--accent);
    color: var(--text-inverse);
    border: 1.5px solid var(--bg-header);
  }

  .bm-mobile-tab.active .bm-mobile-badge {
    border-color: var(--accent-soft);
  }

  .bm-mobile-badge-warn {
    background: var(--status-warn);
    color: var(--text-inverse);
  }
}
</style>
