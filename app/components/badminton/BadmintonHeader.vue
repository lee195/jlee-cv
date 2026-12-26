<template>
  <header class="bm-header">
    <div class="bm-container bm-header-inner">
      <div class="bm-brand">
        <div class="bm-logo" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="22" height="22" fill="none">
            <path d="M10 6L14 20M16 5V19.5M22 6L18 20" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            <path d="M9.5 11C13.5 12.8 18.5 12.8 22.5 11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            <path d="M12.5 20H19.5V22.5C19.5 24.7 17.9 26.5 16 26.5C14.1 26.5 12.5 24.7 12.5 22.5V20Z" fill="currentColor" />
          </svg>
        </div>
        <div class="bm-brand-text">
          <h1>Badminton</h1>
          <div class="bm-status-row">
            <span class="bm-pill" :class="{ 'bm-pill-offline': !isOnline }">
              <span class="bm-dot" />
              {{ isOnline ? 'On-device only' : 'Offline mode' }}
            </span>
          </div>
        </div>
      </div>

      <div class="bm-header-actions">
        <!-- Session Switcher -->
        <div ref="switcherRef" class="bm-switcher">
          <button
            type="button"
            class="bm-btn bm-btn-secondary bm-switcher-trigger"
            :aria-expanded="switcherOpen"
            aria-haspopup="listbox"
            @click="switcherOpen = !switcherOpen"
          >
            <span class="bm-switcher-label">{{ activeLabel }}</span>
            <span v-if="totalUnpaidCountAcrossSessions > 0" class="bm-count-badge">
              {{ totalUnpaidCountAcrossSessions }}
            </span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>

          <div v-if="switcherOpen" class="bm-popover" role="listbox" aria-label="Sessions">
            <div class="bm-popover-head">
              <span>Sessions ({{ sessionSummaries.length }})</span>
              <div class="bm-popover-head-actions">
                <button type="button" class="bm-link-btn" @click="onNextWeek">
                  + Next week
                </button>
                <button type="button" class="bm-link-btn" @click="onNewSession">
                  + Blank
                </button>
              </div>
            </div>

            <div class="bm-session-list">
              <div
                v-for="item in sessionSummaries"
                :key="item.session.id"
                class="bm-session-item"
                :class="{ active: item.session.id === activeSession.id }"
              >
                <button
                  type="button"
                  class="bm-session-select"
                  @click="onSelectSession(item.session.id)"
                >
                  <span class="bm-session-title">
                    {{ item.session.title.trim() || item.session.date }}
                  </span>
                  <span class="bm-session-meta">
                    {{ item.session.date }} · {{ item.finances.playerCount }}p
                    <template v-if="item.finances.unpaidCount > 0">
                      · {{ item.finances.unpaidCount }} unpaid
                    </template>
                    <template v-else-if="item.finances.playerCount > 0">
                      · All paid
                    </template>
                  </span>
                </button>

                <button
                  v-if="sessionSummaries.length > 1"
                  type="button"
                  class="bm-icon-del"
                  :aria-label="`Delete session ${item.session.date}`"
                  @click.stop="onDeleteSession(item.session.id)"
                >
                  ×
                </button>
              </div>
            </div>
          </div>
        </div>

        <button
          v-if="updateAvailable"
          type="button"
          class="bm-btn bm-btn-accent bm-btn-sm"
          @click="$emit('apply-update')"
        >
          Update
        </button>

        <button
          v-if="canInstall"
          type="button"
          class="bm-btn bm-btn-accent bm-btn-sm bm-install-btn"
          aria-label="Install Badminton app"
          @click="$emit('install')"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>Install</span>
        </button>

        <button
          type="button"
          class="bm-btn bm-btn-secondary bm-btn-icon"
          :aria-label="isDark ? 'Switch to light theme' : 'Switch to dark theme'"
          @click="toggleTheme"
        >
          <svg v-if="isDark" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="12" cy="12" r="5" />
            <line x1="12" y1="1" x2="12" y2="3" />
            <line x1="12" y1="21" x2="12" y2="23" />
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
            <line x1="1" y1="12" x2="3" y2="12" />
            <line x1="21" y1="12" x2="23" y2="12" />
            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
          </svg>
          <svg v-else width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        </button>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useBadmintonStore } from '~/composables/useBadmintonStore'
import { useTheme } from '~/composables/useTheme'

defineProps<{
  isOnline: boolean
  canInstall: boolean
  updateAvailable: boolean
}>()

defineEmits<{
  install: []
  'apply-update': []
}>()

const {
  activeSession,
  sessionSummaries,
  totalUnpaidCountAcrossSessions,
  selectSession,
  createSession,
  duplicateActiveForNextWeek,
  deleteSession
} = useBadmintonStore()

const switcherOpen = ref(false)
const switcherRef = ref<HTMLElement | null>(null)
const { isDark, toggleTheme } = useTheme()

const activeLabel = computed(() => {
  const title = activeSession.value.title.trim()
  return title || activeSession.value.date || 'Session'
})

function onSelectSession(id: string) {
  selectSession(id)
  switcherOpen.value = false
}

function onNewSession() {
  createSession()
  switcherOpen.value = false
}

function onNextWeek() {
  duplicateActiveForNextWeek()
  switcherOpen.value = false
}

function onDeleteSession(id: string) {
  deleteSession(id)
}

function onDocumentClick(event: MouseEvent) {
  if (!switcherOpen.value) return
  const target = event.target as Node | null
  if (switcherRef.value && target && !switcherRef.value.contains(target)) {
    switcherOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
})

onUnmounted(() => {
  document.removeEventListener('click', onDocumentClick)
})
</script>

<style scoped>
.bm-header {
  position: sticky;
  top: 0;
  z-index: 60;
  background: var(--bg-header);
  border-bottom: 1px solid var(--border-color);
  padding: calc(0.7rem + env(safe-area-inset-top, 0px)) 0 0.7rem;
}

.bm-header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.bm-brand {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  min-width: 0;
}

.bm-logo {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: var(--cta-bg);
  color: var(--cta-text);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.bm-brand-text h1 {
  font-size: 1.05rem;
  line-height: 1.15;
  font-weight: 700;
}

.bm-status-row {
  display: flex;
  align-items: center;
  margin-top: 0.1rem;
}

.bm-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--status-success);
}

.bm-pill-offline {
  color: var(--accent);
}

.bm-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.bm-header-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.bm-switcher {
  position: relative;
}

.bm-switcher-trigger {
  padding: 0.45rem 0.7rem;
  font-size: 0.85rem;
  max-width: 185px;
}

.bm-switcher-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bm-count-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0 0.32rem;
  border-radius: var(--radius-full);
  background: var(--accent);
  color: var(--text-inverse);
  font-size: 0.72rem;
  font-weight: 700;
  font-family: var(--font-mono);
}

.bm-popover {
  position: absolute;
  right: 0;
  top: calc(100% + 0.5rem);
  width: min(320px, 88vw);
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);
  padding: 0.75rem;
  z-index: 80;
}

.bm-popover-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding-bottom: 0.6rem;
  border-bottom: 1px solid var(--border-color);
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--text-muted);
}

.bm-popover-head-actions {
  display: flex;
  gap: 0.6rem;
}

.bm-link-btn {
  background: none;
  border: none;
  color: var(--accent);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  padding: 0;
}

.bm-link-btn:hover {
  text-decoration: underline;
}

.bm-session-list {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin-top: 0.6rem;
  max-height: 280px;
  overflow-y: auto;
}

.bm-session-item {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: var(--bg-card);
}

.bm-session-item.active {
  border-color: var(--accent);
  background: var(--bg-card-hover);
}

.bm-session-select {
  flex: 1;
  min-width: 0;
  text-align: left;
  background: none;
  border: none;
  color: var(--text-primary);
  padding: 0.55rem 0.65rem;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.bm-session-title {
  font-size: 0.88rem;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bm-session-meta {
  font-size: 0.76rem;
  color: var(--text-muted);
  font-family: var(--font-mono);
}

.bm-icon-del {
  background: none;
  border: none;
  color: var(--text-muted);
  font-size: 1.15rem;
  line-height: 1;
  padding: 0.45rem 0.6rem;
  cursor: pointer;
  border-radius: var(--radius-sm);
}

.bm-icon-del:hover {
  color: var(--status-danger);
}

@media (max-width: 480px) {
  .bm-header-inner {
    gap: 0.45rem;
  }

  .bm-brand {
    gap: 0.45rem;
  }

  .bm-logo {
    width: 34px;
    height: 34px;
  }

  .bm-brand-text h1 {
    font-size: 0.96rem;
  }

  .bm-header-actions {
    gap: 0.35rem;
  }

  .bm-switcher-trigger {
    max-width: 112px;
    padding: 0.42rem 0.55rem;
    font-size: 0.8rem;
  }

  .bm-install-btn {
    padding: 0.42rem 0.6rem;
    font-size: 0.78rem;
  }
}
</style>
