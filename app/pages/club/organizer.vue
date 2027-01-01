<template>
  <div class="club-app">
    <ClubHeader
      title="Badminton Club — Organiser"
      subtitle="Session, roster & allowlist console"
      :user-label="isAuthenticated ? 'Organiser' : ''"
      :show-sign-out="isAuthenticated"
      :signing-out="signingOut"
      @sign-out="handleSignOut"
    >
      <template #actions>
        <NuxtLink v-if="isAuthenticated" to="/club" class="club-btn club-btn-sm">
          Participant view
        </NuxtLink>
      </template>
    </ClubHeader>

    <!-- Loading Auth State -->
    <main v-if="loadingAuth" class="club-auth-wrap">
      <div class="club-auth-card">
        <p class="club-muted">Checking organiser session…</p>
      </div>
    </main>

    <!-- Passphrase Unlock Gate (Option A) -->
    <main v-else-if="!isAuthenticated" class="club-auth-wrap">
      <section class="club-auth-card" aria-label="Organiser unlock">
        <div>
          <h2 class="club-auth-title">Organiser Unlock</h2>
          <p class="club-auth-desc">
            Enter the club organiser passphrase to manage sessions, rosters, finances, and the
            participant allowlist.
          </p>
        </div>

        <div v-if="authError" class="club-banner club-banner-error" role="alert">
          {{ authError }}
        </div>

        <form class="club-stack" @submit.prevent="handleUnlock">
          <label class="club-field">
            <span class="club-label">Passphrase</span>
            <input
              v-model="passphrase"
              class="club-input"
              type="password"
              autocomplete="current-password"
              placeholder="Enter passphrase"
              required
              maxlength="256"
            />
          </label>
          <button
            type="submit"
            class="club-btn club-btn-primary club-btn-full"
            :disabled="unlocking || !passphrase"
          >
            {{ unlocking ? 'Verifying…' : 'Unlock Console' }}
          </button>
        </form>
      </section>
    </main>

    <!-- Authenticated 5-Tab Organiser Console -->
    <main v-else class="club-container club-main">
      <!-- Desktop Segmented Tabs -->
      <nav class="club-desktop-tabs" aria-label="Organiser sections">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          class="club-tab-btn"
          :class="{ active: activeTab === tab.id }"
          :aria-current="activeTab === tab.id ? 'page' : undefined"
          @click="activeTab = tab.id"
        >
          <span>{{ tab.label }}</span>
          <span
            v-if="tab.badge"
            class="club-tab-badge"
            :class="{ 'club-tab-badge-warn': tab.badgeTone === 'warn' }"
          >
            {{ tab.badge }}
          </span>
        </button>
      </nav>

      <div v-if="pageError" class="club-banner club-banner-error" role="alert">
        {{ pageError }}
      </div>

      <div v-if="loadingData && !bootstrapped" class="club-card">
        <p class="club-muted">Loading club data…</p>
      </div>

      <template v-else>
        <ClubOrganizerSessionsPanel
          v-if="activeTab === 'sessions'"
          :sessions="sessions"
          :active-session="activeSession"
          :members="members"
          :busy="busy"
          @select-session="activeSessionId = $event"
          @create-session="handleCreateSession()"
          @duplicate-session="handleDuplicateSession"
          @patch-session="handlePatchSession"
          @delete-session="handleDeleteSession"
          @add-signup="handleAddSignup"
          @patch-signup="handlePatchSignup"
          @delete-signup="handleDeleteSignup"
        />

        <ClubOrganizerFinancesPanel
          v-else-if="activeTab === 'finances'"
          :session="activeSession"
          :busy="busy"
          @patch-session="handlePatchSession"
          @patch-signup="handlePatchSignup"
        />

        <ClubOrganizerMessagesPanel
          v-else-if="activeTab === 'messages'"
          :session="activeSession"
          @copy="handleCopy"
          @go-settings="activeTab = 'settings'"
        />

        <ClubOrganizerMembersPanel
          v-else-if="activeTab === 'members'"
          :members="members"
          :busy="busy"
          @create-member="handleCreateMember"
          @patch-member="handlePatchMember"
          @delete-member="handleDeleteMember"
        />

        <ClubOrganizerSettingsPanel
          v-else
          :settings="settings"
          :busy="busy"
          @patch-settings="handlePatchSettings"
          @notify="showToast"
        />
      </template>
    </main>

    <!-- Mobile Bottom Tab Bar -->
    <nav v-if="isAuthenticated" class="club-mobile-nav" aria-label="Mobile organiser sections">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        class="club-mobile-tab"
        :class="{ active: activeTab === tab.id }"
        :aria-current="activeTab === tab.id ? 'page' : undefined"
        @click="activeTab = tab.id"
      >
        <span>{{ tab.shortLabel }}</span>
        <span
          v-if="tab.badge"
          class="club-tab-badge"
          :class="{ 'club-tab-badge-warn': tab.badgeTone === 'warn' }"
        >
          {{ tab.badge }}
        </span>
      </button>
    </nav>

    <div v-if="toastMessage" class="club-toast" role="status" aria-live="polite">
      {{ toastMessage }}
    </div>
  </div>
</template>

<script setup lang="ts">
import '~/assets/css/club.css'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import ClubHeader from '~/components/club/ClubHeader.vue'
import ClubOrganizerFinancesPanel from '~/components/club/ClubOrganizerFinancesPanel.vue'
import ClubOrganizerMembersPanel from '~/components/club/ClubOrganizerMembersPanel.vue'
import ClubOrganizerMessagesPanel from '~/components/club/ClubOrganizerMessagesPanel.vue'
import ClubOrganizerSessionsPanel from '~/components/club/ClubOrganizerSessionsPanel.vue'
import ClubOrganizerSettingsPanel from '~/components/club/ClubOrganizerSettingsPanel.vue'
import type {
  ClubMemberDto,
  ClubOrganizerBootstrapDto,
  ClubSessionOrganiserDto,
  ClubSettingsDto
} from '../../../shared/types/club'

type OrganizerTab = 'sessions' | 'finances' | 'messages' | 'members' | 'settings'

useHead({
  title: 'Badminton Club — Organiser',
  meta: [
    { key: 'viewport', name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
    { name: 'robots', content: 'noindex, nofollow' }
  ]
})

const loadingAuth = ref(true)
const isAuthenticated = ref(false)
const unlocking = ref(false)
const signingOut = ref(false)
const passphrase = ref('')
const authError = ref('')

const loadingData = ref(false)
const bootstrapped = ref(false)
const busy = ref(false)
const pageError = ref('')
const activeTab = ref<OrganizerTab>('sessions')

const settings = ref<ClubSettingsDto | null>(null)
const members = ref<ClubMemberDto[]>([])
const sessions = ref<ClubSessionOrganiserDto[]>([])
const activeSessionId = ref<string | null>(null)

const toastMessage = ref('')
let toastTimer: ReturnType<typeof setTimeout> | null = null

const activeSession = computed<ClubSessionOrganiserDto | null>(() => {
  if (sessions.value.length === 0) return null
  return sessions.value.find((s) => s.id === activeSessionId.value) ?? sessions.value[0] ?? null
})

const tabs = computed(() => [
  {
    id: 'sessions' as const,
    label: 'Sessions & Roster',
    shortLabel: 'Sessions',
    badge: activeSession.value ? String(activeSession.value.finances.confirmedSlots) : '',
    badgeTone: 'accent' as const
  },
  {
    id: 'finances' as const,
    label: 'Finances',
    shortLabel: 'Finances',
    badge:
      activeSession.value && activeSession.value.finances.unpaidCount > 0
        ? String(activeSession.value.finances.unpaidCount)
        : '',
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
    id: 'members' as const,
    label: 'Members',
    shortLabel: 'Members',
    badge: String(members.value.filter((m) => m.active).length),
    badgeTone: 'accent' as const
  },
  {
    id: 'settings' as const,
    label: 'Settings',
    shortLabel: 'Settings',
    badge: '',
    badgeTone: 'accent' as const
  }
])

function showToast(msg: string) {
  toastMessage.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastMessage.value = ''
  }, 2600)
}

function extractError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const e = err as { data?: { statusMessage?: string; message?: string }; statusMessage?: string; message?: string }
    return e.data?.statusMessage || e.data?.message || e.statusMessage || e.message || fallback
  }
  return fallback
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

async function loadBootstrap() {
  loadingData.value = true
  pageError.value = ''
  try {
    const data = await $fetch<ClubOrganizerBootstrapDto>('/api/club/organizer/bootstrap')
    settings.value = data.settings
    members.value = data.members
    sessions.value = data.sessions
    if (!activeSessionId.value || !data.sessions.some((s) => s.id === activeSessionId.value)) {
      activeSessionId.value = data.sessions[0]?.id ?? null
    }
    bootstrapped.value = true
  } catch (err) {
    pageError.value = extractError(err, 'Failed to load organiser data.')
  } finally {
    loadingData.value = false
  }
}

async function checkSession() {
  loadingAuth.value = true
  try {
    const res = await $fetch<{ organizer: boolean }>('/api/club/auth/session')
    isAuthenticated.value = res.organizer
    if (res.organizer) {
      await loadBootstrap()
    }
  } catch {
    isAuthenticated.value = false
  } finally {
    loadingAuth.value = false
  }
}

async function handleUnlock() {
  unlocking.value = true
  authError.value = ''
  try {
    await $fetch('/api/club/auth/organizer/login', {
      method: 'POST',
      body: { passphrase: passphrase.value }
    })
    passphrase.value = ''
    isAuthenticated.value = true
    await loadBootstrap()
  } catch (err) {
    authError.value = extractError(err, 'Invalid passphrase.')
  } finally {
    unlocking.value = false
  }
}

async function handleSignOut() {
  signingOut.value = true
  try {
    await $fetch('/api/club/auth/organizer/logout', { method: 'POST' })
    isAuthenticated.value = false
    bootstrapped.value = false
    sessions.value = []
    members.value = []
    settings.value = null
  } finally {
    signingOut.value = false
  }
}

function upsertSession(updated: ClubSessionOrganiserDto) {
  const idx = sessions.value.findIndex((s) => s.id === updated.id)
  if (idx >= 0) sessions.value[idx] = updated
  else sessions.value.unshift(updated)
}

async function handleCreateSession() {
  busy.value = true
  pageError.value = ''
  try {
    const created = await $fetch<ClubSessionOrganiserDto>('/api/club/organizer/sessions', {
      method: 'POST',
      body: {}
    })
    upsertSession(created)
    activeSessionId.value = created.id
    showToast('New draft session created')
  } catch (err) {
    pageError.value = extractError(err, 'Failed to create session.')
  } finally {
    busy.value = false
  }
}

async function handleDuplicateSession(sourceId: string) {
  busy.value = true
  pageError.value = ''
  try {
    const created = await $fetch<ClubSessionOrganiserDto>('/api/club/organizer/sessions', {
      method: 'POST',
      body: { duplicateFromSessionId: sourceId, dateOffsetDays: 7, copyConfirmedPlayers: false }
    })
    upsertSession(created)
    activeSessionId.value = created.id
    showToast('Duplicated session for +7 days')
  } catch (err) {
    pageError.value = extractError(err, 'Failed to duplicate session.')
  } finally {
    busy.value = false
  }
}

async function handlePatchSession(id: string, patch: Record<string, unknown>) {
  busy.value = true
  pageError.value = ''
  try {
    const updated = await $fetch<ClubSessionOrganiserDto>(`/api/club/organizer/sessions/${id}`, {
      method: 'PATCH',
      body: patch
    })
    upsertSession(updated)
    showToast('Session updated')
  } catch (err) {
    pageError.value = extractError(err, 'Failed to update session.')
  } finally {
    busy.value = false
  }
}

async function handleDeleteSession(id: string) {
  busy.value = true
  pageError.value = ''
  try {
    await $fetch(`/api/club/organizer/sessions/${id}`, { method: 'DELETE' })
    sessions.value = sessions.value.filter((s) => s.id !== id)
    if (activeSessionId.value === id) {
      activeSessionId.value = sessions.value[0]?.id ?? null
    }
    showToast('Session deleted')
  } catch (err) {
    pageError.value = extractError(err, 'Failed to delete session.')
  } finally {
    busy.value = false
  }
}

async function handleAddSignup(sessionId: string, payload: Record<string, unknown>) {
  busy.value = true
  pageError.value = ''
  try {
    const updated = await $fetch<ClubSessionOrganiserDto>(
      `/api/club/organizer/sessions/${sessionId}/signups`,
      { method: 'POST', body: payload }
    )
    upsertSession(updated)
    showToast('Player added')
  } catch (err) {
    pageError.value = extractError(err, 'Failed to add player.')
  } finally {
    busy.value = false
  }
}

async function handlePatchSignup(
  sessionId: string,
  signupId: string,
  patch: Record<string, unknown>
) {
  busy.value = true
  pageError.value = ''
  try {
    const updated = await $fetch<ClubSessionOrganiserDto>(
      `/api/club/organizer/sessions/${sessionId}/signups/${signupId}`,
      { method: 'PATCH', body: patch }
    )
    upsertSession(updated)
  } catch (err) {
    pageError.value = extractError(err, 'Failed to update player.')
  } finally {
    busy.value = false
  }
}

async function handleDeleteSignup(sessionId: string, signupId: string) {
  busy.value = true
  pageError.value = ''
  try {
    const updated = await $fetch<ClubSessionOrganiserDto>(
      `/api/club/organizer/sessions/${sessionId}/signups/${signupId}`,
      { method: 'DELETE' }
    )
    upsertSession(updated)
    showToast('Player removed')
  } catch (err) {
    pageError.value = extractError(err, 'Failed to remove player.')
  } finally {
    busy.value = false
  }
}

async function handleCreateMember(payload: { email: string; displayName: string }) {
  busy.value = true
  pageError.value = ''
  try {
    const created = await $fetch<ClubMemberDto>('/api/club/organizer/members', {
      method: 'POST',
      body: payload
    })
    members.value.push(created)
    members.value.sort((a, b) => a.displayName.localeCompare(b.displayName))
    showToast(`${created.displayName} added to allowlist`)
  } catch (err) {
    pageError.value = extractError(err, 'Failed to add member.')
  } finally {
    busy.value = false
  }
}

async function handlePatchMember(
  id: string,
  patch: { email?: string; displayName?: string; active?: boolean }
) {
  busy.value = true
  pageError.value = ''
  try {
    const updated = await $fetch<ClubMemberDto>(`/api/club/organizer/members/${id}`, {
      method: 'PATCH',
      body: patch
    })
    const idx = members.value.findIndex((m) => m.id === id)
    if (idx >= 0) members.value[idx] = updated
    showToast('Member updated')
  } catch (err) {
    pageError.value = extractError(err, 'Failed to update member.')
  } finally {
    busy.value = false
  }
}

async function handleDeleteMember(id: string) {
  busy.value = true
  pageError.value = ''
  try {
    await $fetch(`/api/club/organizer/members/${id}`, { method: 'DELETE' })
    members.value = members.value.filter((m) => m.id !== id)
    showToast('Member removed')
  } catch (err) {
    pageError.value = extractError(err, 'Failed to delete member.')
  } finally {
    busy.value = false
  }
}

async function handlePatchSettings(patch: Record<string, unknown>) {
  busy.value = true
  pageError.value = ''
  try {
    settings.value = await $fetch<ClubSettingsDto>('/api/club/organizer/settings', {
      method: 'PATCH',
      body: patch
    })
    await loadBootstrap()
    showToast('Club defaults saved')
  } catch (err) {
    pageError.value = extractError(err, 'Failed to save club defaults.')
  } finally {
    busy.value = false
  }
}

onMounted(() => {
  void checkSession()
})

onUnmounted(() => {
  if (toastTimer) clearTimeout(toastTimer)
})
</script>
