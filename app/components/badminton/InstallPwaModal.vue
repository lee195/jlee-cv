<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="bm-modal-overlay"
      @click.self="$emit('close')"
      @keydown="onKeydown"
    >
      <div
        ref="dialogBox"
        class="bm-modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bm-install-modal-title"
        tabindex="-1"
      >
        <div class="bm-modal-head">
          <div>
            <h2 id="bm-install-modal-title">{{ title }}</h2>
            <p class="bm-modal-sub">{{ subtitle }}</p>
          </div>
          <button
            type="button"
            class="bm-modal-close"
            aria-label="Close install instructions"
            @click="$emit('close')"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div v-if="isInApp" class="bm-pwa-callout" role="note">
          In-app browsers (KakaoTalk, WhatsApp, Instagram, etc.) block installing apps directly.
          Open this page in {{ platform === 'in-app-ios' ? 'Safari' : 'Chrome' }} first.
        </div>

        <!-- iOS Safari Steps -->
        <ol v-if="platform === 'ios-safari'" class="bm-install-steps">
          <li class="bm-install-step">
            <span class="bm-step-num">1</span>
            <div class="bm-step-body">
              Tap the
              <span class="bm-inline-chip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                  <polyline points="16 6 12 2 8 6" />
                  <line x1="12" y1="2" x2="12" y2="15" />
                </svg>
                Share
              </span>
              button in Safari's toolbar.
            </div>
          </li>
          <li class="bm-install-step">
            <span class="bm-step-num">2</span>
            <div class="bm-step-body">
              Scroll down and tap
              <span class="bm-inline-chip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="3" />
                  <line x1="12" y1="8" x2="12" y2="16" />
                  <line x1="8" y1="12" x2="16" y2="12" />
                </svg>
                Add to Home Screen
              </span>
            </div>
          </li>
          <li class="bm-install-step">
            <span class="bm-step-num">3</span>
            <div class="bm-step-body">
              Tap <strong>Add</strong> in the top-right corner to finish.
            </div>
          </li>
        </ol>

        <!-- iOS Other Browser (Chrome / Firefox / Edge on iOS) -->
        <ol v-else-if="platform === 'ios-other'" class="bm-install-steps">
          <li class="bm-install-step">
            <span class="bm-step-num">1</span>
            <div class="bm-step-body">
              Tap the
              <span class="bm-inline-chip">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                  <polyline points="16 6 12 2 8 6" />
                  <line x1="12" y1="2" x2="12" y2="15" />
                </svg>
                Share
              </span>
              icon in the address bar, then choose <strong>Add to Home Screen</strong>.
            </div>
          </li>
          <li class="bm-install-step">
            <span class="bm-step-num">2</span>
            <div class="bm-step-body">
              If that option isn't shown, copy the link below and open it in <strong>Safari</strong>.
            </div>
          </li>
        </ol>

        <!-- In-App Browsers (iOS & Android) -->
        <ol v-else-if="isInApp" class="bm-install-steps">
          <li class="bm-install-step">
            <span class="bm-step-num">1</span>
            <div class="bm-step-body">
              Tap the menu (<span class="bm-inline-chip">{{ platform === 'in-app-ios' ? '⋯' : '⋮' }}</span>) and choose
              <strong>Open in {{ platform === 'in-app-ios' ? 'Safari' : 'Chrome' }}</strong> — or copy the link below.
            </div>
          </li>
          <li class="bm-install-step">
            <span class="bm-step-num">2</span>
            <div class="bm-step-body">
              Once opened there, tap
              <template v-if="platform === 'in-app-ios'">
                <strong>Share → Add to Home Screen</strong>.
              </template>
              <template v-else>
                <strong>Install</strong> in the header (or <strong>⋮ → Install app</strong>).
              </template>
            </div>
          </li>
        </ol>

        <!-- Android Firefox / Waterfox -->
        <ol v-else-if="platform === 'android-firefox'" class="bm-install-steps">
          <li class="bm-install-step">
            <span class="bm-step-num">1</span>
            <div class="bm-step-body">
              Tap the browser menu (<span class="bm-inline-chip">⋮</span>).
            </div>
          </li>
          <li class="bm-install-step">
            <span class="bm-step-num">2</span>
            <div class="bm-step-body">
              Tap <strong>Add app to Home screen</strong> (or <strong>Install</strong>) and confirm.
            </div>
          </li>
        </ol>

        <!-- Android Chrome / Other Mobile Fallback -->
        <ol v-else class="bm-install-steps">
          <li class="bm-install-step">
            <span class="bm-step-num">1</span>
            <div class="bm-step-body">
              Tap the browser menu (<span class="bm-inline-chip">⋮</span>) in the top-right corner.
            </div>
          </li>
          <li class="bm-install-step">
            <span class="bm-step-num">2</span>
            <div class="bm-step-body">
              Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong> → <strong>Install</strong>).
            </div>
          </li>
          <li class="bm-install-step">
            <span class="bm-step-num">3</span>
            <div class="bm-step-body">
              Confirm <strong>Install</strong> to add it to your home screen.
            </div>
          </li>
        </ol>

        <p v-if="platform === 'android-firefox'" class="bm-pwa-tip">
          Tip: If the menu only shows <strong>Add to Home screen</strong> (without "app"), reload once in a regular tab — plain shortcuts open in the browser instead of standalone app view.
        </p>

        <p v-else-if="showPrivateTabTip" class="bm-pwa-tip">
          Tip: Private or Incognito tabs may hide the install option — open in a regular browser tab if needed.
        </p>

        <div class="bm-modal-actions">
          <button
            v-if="showCopyLink"
            type="button"
            class="bm-btn bm-btn-primary"
            @click="$emit('copy-link')"
          >
            Copy app link
          </button>
          <button
            type="button"
            class="bm-btn bm-btn-secondary"
            @click="$emit('close')"
          >
            Got it
          </button>
        </div>

        <p class="bm-modal-footnote">
          Works offline from your home screen · All data stays on this device.
        </p>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useDialog } from '~/composables/useDialog'
import { isInAppPwaPlatform, type PwaInstallPlatform } from '~/utils/badminton/pwa'

const props = defineProps<{
  isOpen: boolean
  platform: PwaInstallPlatform
}>()

const emit = defineEmits<{
  close: []
  'copy-link': []
}>()

const dialogBox = ref<HTMLElement | null>(null)
const { onKeydown } = useDialog(dialogBox, () => props.isOpen, () => emit('close'))

const isInApp = computed(() => isInAppPwaPlatform(props.platform))
const showCopyLink = computed(() => isInApp.value || props.platform === 'ios-other')
const showPrivateTabTip = computed(
  () => props.platform === 'android-chrome' || props.platform === 'android-other'
)

const title = computed(() => {
  if (isInApp.value) return 'Open in Browser to Install'
  if (props.platform === 'ios-safari' || props.platform === 'ios-other') return 'Add to Home Screen'
  return 'Install Badminton App'
})

const subtitle = computed(() => {
  switch (props.platform) {
    case 'ios-safari':
      return 'Install Badminton Organizer on your iPhone or iPad via Safari.'
    case 'ios-other':
      return 'Add Badminton Organizer to your iOS home screen.'
    case 'in-app-ios':
      return 'Switch to Safari to add this app to your home screen.'
    case 'in-app-android':
      return 'Switch to Chrome to install this app on your phone.'
    case 'android-firefox':
      return 'Install Badminton Organizer as a home screen web app.'
    default:
      return 'Add Badminton Organizer to your phone home screen.'
  }
})
</script>

<style scoped>
.bm-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

.bm-modal-sheet {
  width: 100%;
  max-width: 440px;
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);
  padding: 1.25rem;
  outline: none;
}

.bm-modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.bm-modal-head h2 {
  font-size: 1.1rem;
  font-weight: 700;
  line-height: 1.25;
}

.bm-modal-sub {
  margin-top: 0.2rem;
  font-size: 0.84rem;
  color: var(--text-muted);
}

.bm-modal-close {
  flex-shrink: 0;
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-card);
  color: var(--text-secondary);
  cursor: pointer;
}

.bm-modal-close:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.bm-pwa-callout {
  padding: 0.7rem 0.85rem;
  margin-bottom: 1rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--status-warn-border);
  background: var(--status-warn-soft);
  color: var(--status-warn);
  font-size: 0.84rem;
  line-height: 1.45;
}

.bm-install-steps {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  margin: 0;
  padding: 0;
}

.bm-install-step {
  display: flex;
  align-items: flex-start;
  gap: 0.7rem;
  padding: 0.7rem 0.8rem;
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  border: 1px solid var(--border-color);
}

.bm-step-num {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  border-radius: var(--radius-full);
  background: var(--accent-soft);
  border: 1px solid var(--border-accent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  font-weight: 700;
  display: grid;
  place-items: center;
  margin-top: 0.05rem;
}

.bm-step-body {
  font-size: 0.88rem;
  color: var(--text-secondary);
  line-height: 1.45;
}

.bm-inline-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.1rem 0.45rem;
  margin: 0 0.12rem;
  border-radius: 6px;
  border: 1px solid var(--border-accent);
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.82rem;
  font-weight: 700;
  vertical-align: -1px;
}

.bm-pwa-tip {
  margin-top: 0.75rem;
  font-size: 0.79rem;
  color: var(--text-muted);
  line-height: 1.4;
}

.bm-modal-actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 0.55rem;
  margin-top: 1.1rem;
}

.bm-modal-footnote {
  margin-top: 0.9rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--border-color);
  font-size: 0.78rem;
  color: var(--text-muted);
  text-align: center;
}

@media (max-width: 640px) {
  .bm-modal-overlay {
    align-items: flex-end;
    padding: 0;
  }

  .bm-modal-sheet {
    max-width: none;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    border-left: none;
    border-right: none;
    border-bottom: none;
    padding: 1.25rem 1.1rem calc(1.25rem + env(safe-area-inset-bottom, 0px));
  }

  .bm-modal-actions {
    flex-direction: column-reverse;
  }

  .bm-modal-actions .bm-btn {
    width: 100%;
  }
}
</style>
