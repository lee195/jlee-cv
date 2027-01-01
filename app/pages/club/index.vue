<template>
  <div class="club-app">
    <ClubHeader
      title="Badminton Club"
      subtitle="Session signups"
      :user-label="participant?.displayName || ''"
      :show-sign-out="Boolean(participant)"
      :signing-out="signingOut"
      @sign-out="handleSignOut"
    />

    <!-- Loading Auth State -->
    <main v-if="loadingAuth" class="club-auth-wrap">
      <div class="club-auth-card">
        <p class="club-muted">Checking session…</p>
      </div>
    </main>

    <!-- Signed-out Gate (Google OAuth Allowlist) -->
    <main v-else-if="!participant" class="club-auth-wrap">
      <section class="club-auth-card" aria-label="Sign in">
        <div>
          <h2 class="club-auth-title">Sign in to join sessions</h2>
          <p class="club-auth-desc">
            This club page is private to invited group members. Sign in with the Google account
            your organiser added to the club list.
          </p>
        </div>

        <div v-if="authErrorMessage" class="club-banner club-banner-error" role="alert">
          {{ authErrorMessage }}
        </div>

        <a href="/api/club/auth/google" class="club-btn club-btn-primary club-btn-full">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.35-1.46 3.96-5.27 3.96-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 3.78 14.69 2.85 12.17 2.85 7.11 2.85 3 6.96 3 12.17s4.11 9.32 9.17 9.32c5.3 0 8.82-3.72 8.82-8.96 0-.6-.06-1.06-.14-1.43z"
            />
          </svg>
          <span>Sign in with Google</span>
        </a>
      </section>
    </main>

    <!-- Authenticated Participant Dashboard -->
    <main v-else class="club-container club-main">
      <div class="club-row-between">
        <div>
          <h2 class="club-card-title">Hi {{ participant.displayName }}</h2>
          <p class="club-muted">Tap a session below to join, leave, or adjust guests.</p>
        </div>
        <button
          type="button"
          class="club-btn club-btn-sm"
          :disabled="loadingSessions"
          @click="loadSessions"
        >
          {{ loadingSessions ? 'Refreshing…' : 'Refresh' }}
        </button>
      </div>

      <div v-if="pageError" class="club-banner club-banner-error" role="alert">
        {{ pageError }}
      </div>

      <div v-if="loadingSessions && sessions.length === 0" class="club-card">
        <p class="club-muted">Loading sessions…</p>
      </div>

      <div v-else-if="sessions.length === 0" class="club-card">
        <p class="club-muted">No sessions are open right now. Check back soon!</p>
      </div>

      <template v-else>
        <section v-if="activeSessions.length > 0" class="club-stack" aria-label="Upcoming sessions">
          <h3 class="club-section-heading">Upcoming &amp; Open</h3>
          <ClubSessionCard
            v-for="session in activeSessions"
            :key="session.id"
            :session="session"
            :busy="busySessionId === session.id"
            @signup="handleSignup"
            @leave="handleLeave"
          />
        </section>

        <section v-if="archivedSessions.length > 0" class="club-stack" aria-label="Past sessions">
          <h3 class="club-section-heading">Finalized &amp; Past</h3>
          <ClubSessionCard
            v-for="session in archivedSessions"
            :key="session.id"
            :session="session"
            :busy="busySessionId === session.id"
            @signup="handleSignup"
            @leave="handleLeave"
          />
        </section>
      </template>
    </main>

    <div v-if="toastMessage" class="club-toast" role="status" aria-live="polite">
      {{ toastMessage }}
    </div>
  </div>
</template>

<script setup lang="ts">
import '~/assets/css/club.css'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import ClubHeader from '~/components/club/ClubHeader.vue'
import ClubSessionCard from '~/components/club/ClubSessionCard.vue'
import type { ClubSessionParticipantDto } from '../../../shared/types/club'

interface ParticipantIdentity {
  memberId: string
  email: string
  displayName: string
}

useHead({
  title: 'Badminton Club — Signups',
  meta: [
    { key: 'viewport', name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
    { name: 'robots', content: 'noindex, nofollow' }
  ]
})

const route = useRoute()
const loadingAuth = ref(true)
const loadingSessions = ref(false)
const signingOut = ref(false)
const busySessionId = ref<string | null>(null)
const participant = ref<ParticipantIdentity | null>(null)
const sessions = ref<ClubSessionParticipantDto[]>([])
const pageError = ref('')
const toastMessage = ref('')
let toastTimer: ReturnType<typeof setTimeout> | null = null

const authErrorMessage = computed(() => {
  const code = typeof route.query.error === 'string' ? route.query.error : ''
  switch (code) {
    case 'not_invited':
      return "Your Google account isn't on the club allowlist yet — ask the organiser to add your email."
    case 'unverified_email':
      return 'Your Google account email must be verified before signing in.'
    case 'account_mismatch':
      return 'This email is bound to a different Google account. Please contact the organiser.'
    case 'service_unavailable':
      return 'Club signups are temporarily unavailable. Please try again shortly.'
    case 'oauth_failed':
      return 'Google sign-in was cancelled or failed. Please try again.'
    default:
      return ''
  }
})

const activeSessions = computed(() =>
  sessions.value
    .filter((s) => s.status === 'open' || s.status === 'locked')
    .sort((a, b) => a.date.localeCompare(b.date))
)

const archivedSessions = computed(() =>
  sessions.value.filter((s) => s.status === 'finalized' || s.status === 'cancelled')
)

function showToast(msg: string) {
  toastMessage.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastMessage.value = ''
  }, 2600)
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const e = err as { data?: { statusMessage?: string; message?: string }; statusMessage?: string; message?: string }
    return e.data?.statusMessage || e.data?.message || e.statusMessage || e.message || fallback
  }
  return fallback
}

async function loadSessions() {
  if (!participant.value) return
  loadingSessions.value = true
  pageError.value = ''
  try {
    sessions.value = await $fetch<ClubSessionParticipantDto[]>('/api/club/sessions')
  } catch (err) {
    pageError.value = extractErrorMessage(err, 'Failed to load sessions.')
  } finally {
    loadingSessions.value = false
  }
}

async function checkSession() {
  loadingAuth.value = true
  try {
    const res = await $fetch<{ participant: ParticipantIdentity | null; organizer: boolean }>(
      '/api/club/auth/session'
    )
    participant.value = res.participant
    if (res.participant) {
      await loadSessions()
    }
  } catch {
    participant.value = null
  } finally {
    loadingAuth.value = false
  }
}

function replaceSession(updated: ClubSessionParticipantDto) {
  const idx = sessions.value.findIndex((s) => s.id === updated.id)
  if (idx >= 0) {
    sessions.value[idx] = updated
  } else {
    sessions.value.unshift(updated)
  }
}

async function handleSignup(sessionId: string, guestCount: number) {
  busySessionId.value = sessionId
  pageError.value = ''
  try {
    const updated = await $fetch<ClubSessionParticipantDto>(`/api/club/sessions/${sessionId}/signup`, {
      method: 'POST',
      body: { guestCount }
    })
    replaceSession(updated)
    if (updated.mySignup?.state === 'waitlisted') {
      showToast(`Added to waitlist (#${updated.mySignup.waitlistPosition ?? '?'})`)
    } else {
      showToast(guestCount > 0 ? `Confirmed (+${guestCount} guest${guestCount > 1 ? 's' : ''})` : 'Confirmed!')
    }
  } catch (err) {
    pageError.value = extractErrorMessage(err, 'Could not update your signup.')
  } finally {
    busySessionId.value = null
  }
}

async function handleLeave(sessionId: string) {
  busySessionId.value = sessionId
  pageError.value = ''
  try {
    const updated = await $fetch<ClubSessionParticipantDto>(`/api/club/sessions/${sessionId}/signup`, {
      method: 'DELETE'
    })
    replaceSession(updated)
    showToast('Removed from session')
  } catch (err) {
    pageError.value = extractErrorMessage(err, 'Could not leave session.')
  } finally {
    busySessionId.value = null
  }
}

async function handleSignOut() {
  signingOut.value = true
  try {
    await $fetch('/api/club/auth/logout', { method: 'POST' })
    participant.value = null
    sessions.value = []
  } finally {
    signingOut.value = false
  }
}

onMounted(() => {
  void checkSession()
})

onUnmounted(() => {
  if (toastTimer) clearTimeout(toastTimer)
})
</script>

<style scoped>
.club-section-heading {
  font-size: 0.78rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
}
</style>
