<template>
  <div class="club-stack">
    <!-- Session Switcher & Actions -->
    <section class="club-card">
      <div class="club-row-between">
        <div class="club-row" style="flex: 1; min-width: 220px">
          <select
            class="club-select"
            aria-label="Select session"
            :value="activeSession?.id || ''"
            @change="$emit('select-session', ($event.target as HTMLSelectElement).value)"
          >
            <option v-if="sessions.length === 0" value="">No sessions yet</option>
            <option v-for="s in sessions" :key="s.id" :value="s.id">
              {{ s.date }} · {{ s.title || s.venueName || 'Session' }} [{{ s.status }}] ({{ s.finances.confirmedSlots }})
            </option>
          </select>
        </div>

        <div class="club-row">
          <button type="button" class="club-btn club-btn-primary club-btn-sm" :disabled="busy" @click="$emit('create-session')">
            + New Session
          </button>
          <button
            v-if="activeSession"
            type="button"
            class="club-btn club-btn-sm"
            :disabled="busy"
            @click="$emit('duplicate-session', activeSession.id)"
          >
            Duplicate +7d
          </button>
          <button
            v-if="activeSession"
            type="button"
            class="club-btn club-btn-danger club-btn-sm"
            :disabled="busy"
            @click="confirmDeleteSession"
          >
            Delete
          </button>
        </div>
      </div>
    </section>

    <section v-if="!activeSession" class="club-card">
      <p class="club-muted">Create your first session above to open signups for the club.</p>
    </section>

    <template v-else>
      <!-- Session Details & Status Pipeline -->
      <section class="club-card club-stack">
        <div class="club-card-header" style="margin-bottom: 0">
          <div>
            <h2 class="club-card-title">Session Settings &amp; Status</h2>
            <p class="club-card-subtitle">
              {{ activeSession.finances.confirmedSlots }} confirmed spot(s) · {{ activeSession.finances.courtCount }} court(s)
              <template v-if="activeSession.finances.waitlistedSlots > 0">
                · {{ activeSession.finances.waitlistedSlots }} waitlisted
              </template>
            </p>
          </div>
          <div class="club-status-pills" role="group" aria-label="Session status">
            <button
              v-for="st in STATUSES"
              :key="st"
              type="button"
              class="club-status-btn"
              :class="{ active: activeSession.status === st }"
              :disabled="busy"
              @click="savePatch({ status: st })"
            >
              {{ st }}
            </button>
          </div>
        </div>

        <form class="club-stack" @submit.prevent="saveForm">
          <div class="club-grid-2">
            <label class="club-field">
              <span class="club-label">Title (optional)</span>
              <input v-model="form.title" class="club-input" type="text" placeholder="Friday Badminton" maxlength="120" />
            </label>
            <label class="club-field">
              <span class="club-label">Venue name</span>
              <input v-model="form.venueName" class="club-input" type="text" placeholder="Sportcenter Nord" maxlength="120" />
            </label>
          </div>

          <div class="club-grid-3">
            <label class="club-field">
              <span class="club-label">Date</span>
              <input v-model="form.date" class="club-input" type="date" required />
            </label>
            <label class="club-field">
              <span class="club-label">Start time</span>
              <input v-model="form.startTime" class="club-input" type="time" required />
            </label>
            <label class="club-field">
              <span class="club-label">End time</span>
              <input v-model="form.endTime" class="club-input" type="time" required />
            </label>
          </div>

          <div class="club-grid-3">
            <label class="club-field">
              <span class="club-label">Signup cutoff (local time)</span>
              <input v-model="form.signupCutoffLocal" class="club-input" type="datetime-local" />
            </label>
            <label class="club-field">
              <span class="club-label">Max spots (blank = unlimited)</span>
              <input
                v-model="form.maxPlayersInput"
                class="club-input"
                type="number"
                min="1"
                max="200"
                placeholder="e.g. 12"
              />
            </label>
            <label class="club-field">
              <span class="club-label">Max guests / member</span>
              <input
                v-model.number="form.maxGuestsPerMember"
                class="club-input"
                type="number"
                min="0"
                max="10"
                :disabled="!form.allowGuests"
              />
            </label>
          </div>

          <div class="club-row-between">
            <div class="club-row">
              <label class="club-check">
                <input v-model="form.allowGuests" type="checkbox" />
                <span>Allow guests (+1)</span>
              </label>
              <label v-if="activeSession.finances.canAddExtraCourt || form.extraCourtForRemainder" class="club-check">
                <input v-model="form.extraCourtForRemainder" type="checkbox" />
                <span>+1 court for {{ activeSession.finances.leftoverPlayers }} leftover player(s)</span>
              </label>
            </div>

            <button type="submit" class="club-btn club-btn-accent club-btn-sm" :disabled="busy">
              {{ busy ? 'Saving…' : 'Save Session' }}
            </button>
          </div>
        </form>
      </section>

      <!-- Confirmed Roster -->
      <section class="club-card club-stack">
        <div class="club-card-header" style="margin-bottom: 0">
          <div>
            <h2 class="club-card-title">Confirmed Roster ({{ activeSession.finances.confirmedSlots }} spots)</h2>
            <p class="club-card-subtitle">
              Add an allowlisted member or a walk-in player, adjust guests/shares, or mark paid.
            </p>
          </div>
        </div>

        <!-- Add Player Row -->
        <form class="club-add-row" @submit.prevent="submitAddSignup">
          <select v-model="addForm.memberId" class="club-select" aria-label="Pick allowlisted member">
            <option value="">Walk-in / Manual name</option>
            <option v-for="m in availableMembers" :key="m.id" :value="m.id">
              {{ m.displayName }} ({{ m.email }})
            </option>
          </select>

          <input
            v-if="!addForm.memberId"
            v-model="addForm.displayName"
            class="club-input"
            type="text"
            placeholder="Player name"
            maxlength="80"
          />

          <input
            v-model.number="addForm.guestCount"
            class="club-input club-num-input"
            type="number"
            min="0"
            max="10"
            aria-label="Guest count"
            title="Extra guests"
          />

          <label class="club-check">
            <input v-model="addForm.isOrganizer" type="checkbox" />
            <span>Org</span>
          </label>

          <button type="submit" class="club-btn club-btn-primary club-btn-sm" :disabled="busy">
            Add
          </button>
        </form>

        <div v-if="confirmedSignups.length === 0" class="club-muted">
          No confirmed players yet.
        </div>

        <div v-else class="club-signup-list">
          <div v-for="s in confirmedSignups" :key="s.id" class="club-signup-row">
            <div class="club-signup-info">
              <label class="club-check">
                <input
                  type="checkbox"
                  :checked="s.paid"
                  :disabled="busy"
                  :aria-label="`Mark ${s.displayName} paid`"
                  @change="$emit('patch-signup', activeSession.id, s.id, { paid: ($event.target as HTMLInputElement).checked })"
                />
                <span class="club-signup-name">
                  {{ s.displayName }}
                  <span v-if="s.guestCount > 0" class="club-pill club-pill-accent">+{{ s.guestCount }}</span>
                  <span v-if="s.isOrganizer" class="club-pill">Org</span>
                </span>
              </label>
              <span class="club-muted club-mono">
                ×{{ s.effectiveShares }} · {{ formatCents(s.owedCents, activeSession.currency) }}
              </span>
            </div>

            <div class="club-row">
              <label class="club-inline-num" title="Guests">
                <span class="club-muted">+G</span>
                <input
                  type="number"
                  class="club-input club-mini-input"
                  min="0"
                  max="10"
                  :value="s.guestCount"
                  :disabled="busy"
                  @change="onGuestChange(s, $event)"
                />
              </label>

              <label class="club-inline-num" title="Shares override (blank = 1 + guests)">
                <span class="club-muted">×</span>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="20"
                  class="club-input club-mini-input"
                  :value="s.sharesOverride ?? ''"
                  :placeholder="String(1 + s.guestCount)"
                  :disabled="busy"
                  @change="onSharesChange(s, $event)"
                />
              </label>

              <button
                type="button"
                class="club-btn club-btn-sm"
                title="Move to waitlist"
                :disabled="busy"
                @click="$emit('patch-signup', activeSession.id, s.id, { state: 'waitlisted' })"
              >
                Waitlist
              </button>
              <button
                type="button"
                class="club-btn club-btn-danger club-btn-sm"
                :disabled="busy"
                @click="$emit('delete-signup', activeSession.id, s.id)"
              >
                ×
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Waitlist Roster -->
      <section v-if="waitlistedSignups.length > 0" class="club-card club-stack">
        <h2 class="club-card-title">Waitlist ({{ activeSession.finances.waitlistedSlots }} spots)</h2>
        <div class="club-signup-list">
          <div v-for="(s, idx) in waitlistedSignups" :key="s.id" class="club-signup-row">
            <div class="club-signup-info">
              <span class="club-signup-name">
                #{{ idx + 1 }} {{ s.displayName }}
                <span v-if="s.guestCount > 0" class="club-pill club-pill-warn">+{{ s.guestCount }}</span>
              </span>
            </div>
            <div class="club-row">
              <button
                type="button"
                class="club-btn club-btn-accent club-btn-sm"
                :disabled="busy"
                @click="$emit('patch-signup', activeSession.id, s.id, { state: 'confirmed' })"
              >
                Promote
              </button>
              <button
                type="button"
                class="club-btn club-btn-danger club-btn-sm"
                :disabled="busy"
                @click="$emit('delete-signup', activeSession.id, s.id)"
              >
                ×
              </button>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import type {
  ClubMemberDto,
  ClubSessionOrganiserDto,
  ClubSignupOrganiserDto
} from '../../../shared/types/club'
import type { ClubSessionStatus } from '../../../server/db/schema'
import { formatCents } from '~/utils/badminton/finance'

const STATUSES: ClubSessionStatus[] = ['draft', 'open', 'locked', 'finalized', 'cancelled']

const props = defineProps<{
  sessions: ClubSessionOrganiserDto[]
  activeSession: ClubSessionOrganiserDto | null
  members: ClubMemberDto[]
  busy: boolean
}>()

const emit = defineEmits<{
  'select-session': [id: string]
  'create-session': []
  'duplicate-session': [sourceId: string]
  'patch-session': [id: string, patch: Record<string, unknown>]
  'delete-session': [id: string]
  'add-signup': [sessionId: string, payload: Record<string, unknown>]
  'patch-signup': [sessionId: string, signupId: string, patch: Record<string, unknown>]
  'delete-signup': [sessionId: string, signupId: string]
}>()

const form = reactive({
  title: '',
  venueName: '',
  date: '',
  startTime: '19:00',
  endTime: '21:00',
  signupCutoffLocal: '',
  maxPlayersInput: '',
  allowGuests: true,
  maxGuestsPerMember: 2,
  extraCourtForRemainder: false
})

const addForm = reactive({
  memberId: '',
  displayName: '',
  guestCount: 0,
  isOrganizer: false
})

function isoToDatetimeLocal(iso: string | null): string {
  if (!iso) return ''
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}

watch(
  () => props.activeSession,
  (s) => {
    if (!s) return
    form.title = s.title
    form.venueName = s.venueName
    form.date = s.date
    form.startTime = s.startTime
    form.endTime = s.endTime
    form.signupCutoffLocal = isoToDatetimeLocal(s.signupCutoffAt)
    form.maxPlayersInput = s.maxPlayers === null ? '' : String(s.maxPlayers)
    form.allowGuests = s.allowGuests
    form.maxGuestsPerMember = s.maxGuestsPerMember
    form.extraCourtForRemainder = s.extraCourtForRemainder
  },
  { immediate: true }
)

const confirmedSignups = computed(() =>
  (props.activeSession?.signups ?? []).filter((s) => s.state === 'confirmed')
)

const waitlistedSignups = computed(() =>
  (props.activeSession?.signups ?? []).filter((s) => s.state === 'waitlisted')
)

const availableMembers = computed(() => {
  const signedUpIds = new Set(
    (props.activeSession?.signups ?? []).map((s) => s.memberId).filter(Boolean)
  )
  return props.members.filter((m) => m.active && !signedUpIds.has(m.id))
})

function savePatch(patch: Record<string, unknown>) {
  if (!props.activeSession) return
  emit('patch-session', props.activeSession.id, patch)
}

function saveForm() {
  if (!props.activeSession) return
  const parsedMax = form.maxPlayersInput.trim() === '' ? null : Number(form.maxPlayersInput)
  const cutoffIso = form.signupCutoffLocal ? new Date(form.signupCutoffLocal).toISOString() : null

  emit('patch-session', props.activeSession.id, {
    title: form.title,
    venueName: form.venueName,
    date: form.date,
    startTime: form.startTime,
    endTime: form.endTime,
    signupCutoffAt: cutoffIso,
    maxPlayers: parsedMax !== null && Number.isInteger(parsedMax) && parsedMax > 0 ? parsedMax : null,
    allowGuests: form.allowGuests,
    maxGuestsPerMember: Math.max(0, Math.min(10, Math.floor(form.maxGuestsPerMember || 0))),
    extraCourtForRemainder: form.extraCourtForRemainder
  })
}

function confirmDeleteSession() {
  if (!props.activeSession) return
  if (typeof window !== 'undefined' && !window.confirm(`Delete session ${props.activeSession.date}?`)) {
    return
  }
  emit('delete-session', props.activeSession.id)
}

function submitAddSignup() {
  if (!props.activeSession) return
  if (!addForm.memberId && !addForm.displayName.trim()) return

  const payload: Record<string, unknown> = {
    guestCount: Math.max(0, Math.floor(addForm.guestCount || 0)),
    isOrganizer: addForm.isOrganizer
  }
  if (addForm.memberId) {
    payload.memberId = addForm.memberId
  } else {
    payload.displayName = addForm.displayName.trim()
  }

  emit('add-signup', props.activeSession.id, payload)
  addForm.memberId = ''
  addForm.displayName = ''
  addForm.guestCount = 0
  addForm.isOrganizer = false
}

function onGuestChange(signup: ClubSignupOrganiserDto, event: Event) {
  if (!props.activeSession) return
  const val = Number((event.target as HTMLInputElement).value)
  if (!Number.isInteger(val) || val < 0 || val > 10) return
  emit('patch-signup', props.activeSession.id, signup.id, { guestCount: val })
}

function onSharesChange(signup: ClubSignupOrganiserDto, event: Event) {
  if (!props.activeSession) return
  const raw = (event.target as HTMLInputElement).value.trim()
  if (raw === '') {
    emit('patch-signup', props.activeSession.id, signup.id, { sharesOverride: null })
    return
  }
  const val = Number(raw)
  if (!Number.isFinite(val) || val <= 0 || val > 20) return
  emit('patch-signup', props.activeSession.id, signup.id, { sharesOverride: val })
}
</script>

<style scoped>
.club-status-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.club-status-btn {
  padding: 0.28rem 0.62rem;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-color);
  background: var(--bg-secondary);
  color: var(--text-secondary);
  font-size: 0.76rem;
  font-weight: 600;
  text-transform: capitalize;
  cursor: pointer;
}

.club-status-btn.active {
  background: var(--accent);
  border-color: var(--accent);
  color: #ffffff;
}

.club-check {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.88rem;
  cursor: pointer;
}

.club-add-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.club-add-row > .club-select,
.club-add-row > .club-input:not(.club-num-input) {
  flex: 1;
  min-width: 150px;
}

.club-num-input {
  width: 72px;
}

.club-signup-list {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.club-signup-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.55rem 0.7rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-secondary);
  flex-wrap: wrap;
}

.club-signup-info {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.club-signup-name {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-weight: 600;
  font-size: 0.9rem;
}

.club-inline-num {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.club-mini-input {
  width: 58px;
  padding: 0.3rem 0.4rem;
  font-size: 0.82rem;
}
</style>
