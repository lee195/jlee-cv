<template>
  <article class="club-card club-session-card" :class="{ 'is-joined': session.mySignup?.state === 'confirmed' }">
    <div class="club-card-header">
      <div>
        <h3 class="club-card-title">
          {{ session.title || formattedDate }}
        </h3>
        <p class="club-card-subtitle">
          <span>{{ formattedDate }}</span>
          <span> · {{ session.startTime }}–{{ session.endTime }}</span>
          <span v-if="session.venueName"> · {{ session.venueName }}</span>
        </p>
      </div>
      <div class="club-row">
        <span class="club-pill" :class="statusPillClass">{{ statusLabel }}</span>
        <span v-if="cutoffLabel" class="club-pill" :class="session.isCutoffPassed ? 'club-pill-warn' : ''">
          {{ cutoffLabel }}
        </span>
      </div>
    </div>

    <!-- Key Metrics Row -->
    <div class="club-metrics-bar">
      <div class="club-metric">
        <span class="club-metric-label">Spots</span>
        <span class="club-metric-value">
          {{ session.confirmedSlots }}<template v-if="session.maxPlayers !== null"> / {{ session.maxPlayers }}</template>
        </span>
      </div>
      <div class="club-metric">
        <span class="club-metric-label">Courts</span>
        <span class="club-metric-value">{{ session.courtCount }}</span>
      </div>
      <div v-if="session.waitlistedSlots > 0" class="club-metric">
        <span class="club-metric-label">Waitlist</span>
        <span class="club-metric-value">{{ session.waitlistedSlots }}</span>
      </div>
      <div v-if="session.estimatedCostPerShareCents > 0" class="club-metric">
        <span class="club-metric-label">{{ session.status === 'finalized' ? 'Per share' : 'Est. / share' }}</span>
        <span class="club-metric-value">
          {{ formatCents(session.estimatedCostPerShareCents, session.currency) }}
        </span>
      </div>
    </div>

    <!-- Finalized Settlement Callout (own owed share & paid state only — zero server payment PII) -->
    <div
      v-if="session.status === 'finalized' && session.mySignup?.state === 'confirmed' && session.mySignup.owedCents !== null"
      class="club-banner"
      :class="session.mySignup.paid ? 'club-banner-success' : 'club-banner-warn'"
    >
      <div class="club-row-between">
        <div>
          <strong>Your share: {{ formatCents(session.mySignup.owedCents, session.currency) }}</strong>
          <span v-if="session.mySignup.shares !== 1"> (×{{ session.mySignup.shares }})</span>
          <p class="club-settlement-note">
            Payment details are shared in the group chat by the organiser.
          </p>
        </div>
        <span class="club-pill" :class="session.mySignup.paid ? 'club-pill-success' : 'club-pill-warn'">
          {{ session.mySignup.paid ? 'Paid ✓' : 'Unpaid' }}
        </span>
      </div>
    </div>

    <!-- Waitlist Callout -->
    <div
      v-else-if="session.mySignup?.state === 'waitlisted'"
      class="club-banner club-banner-info"
    >
      You're on the waitlist
      <strong v-if="session.mySignup.waitlistPosition">(#{{ session.mySignup.waitlistPosition }})</strong>
      <span v-if="session.mySignup.guestCount > 0"> with +{{ session.mySignup.guestCount }} guest(s)</span>.
      You'll be promoted automatically if spots open up.
    </div>

    <!-- Join / Leave / Guest Controls -->
    <div v-if="session.canModifySignup" class="club-action-bar">
      <template v-if="!session.mySignup">
        <div v-if="session.allowGuests && session.maxGuestsPerMember > 0" class="club-guest-picker">
          <span class="club-label">Guests</span>
          <div class="club-stepper">
            <button
              type="button"
              class="club-step-btn"
              :disabled="busy || draftGuests <= 0"
              aria-label="Decrease guests"
              @click="draftGuests = Math.max(0, draftGuests - 1)"
            >
              −
            </button>
            <span class="club-step-val">+{{ draftGuests }}</span>
            <button
              type="button"
              class="club-step-btn"
              :disabled="busy || draftGuests >= session.maxGuestsPerMember"
              aria-label="Increase guests"
              @click="draftGuests = Math.min(session.maxGuestsPerMember, draftGuests + 1)"
            >
              +
            </button>
          </div>
        </div>

        <button
          type="button"
          class="club-btn club-btn-primary"
          :disabled="busy"
          @click="$emit('signup', session.id, draftGuests)"
        >
          {{ busy ? 'Saving…' : willJoinWaitlist ? 'Join Waitlist' : 'Join Session' }}
        </button>
      </template>

      <template v-else>
        <div v-if="session.allowGuests && session.maxGuestsPerMember > 0" class="club-guest-picker">
          <span class="club-label">Your guests</span>
          <div class="club-stepper">
            <button
              type="button"
              class="club-step-btn"
              :disabled="busy || session.mySignup.guestCount <= 0"
              aria-label="Remove one guest"
              @click="$emit('signup', session.id, session.mySignup.guestCount - 1)"
            >
              −
            </button>
            <span class="club-step-val">+{{ session.mySignup.guestCount }}</span>
            <button
              type="button"
              class="club-step-btn"
              :disabled="busy || session.mySignup.guestCount >= session.maxGuestsPerMember"
              aria-label="Add one guest"
              @click="$emit('signup', session.id, session.mySignup.guestCount + 1)"
            >
              +
            </button>
          </div>
        </div>

        <button
          type="button"
          class="club-btn club-btn-danger club-btn-sm"
          :disabled="busy"
          @click="$emit('leave', session.id)"
        >
          {{ busy ? 'Updating…' : 'Leave Session' }}
        </button>
      </template>
    </div>

    <!-- Roster Lists -->
    <div class="club-roster-section">
      <div class="club-roster-heading">
        Confirmed ({{ session.confirmedSlots }})
      </div>
      <div v-if="session.confirmed.length > 0" class="club-roster-chips">
        <span
          v-for="item in session.confirmed"
          :key="item.id"
          class="club-pill"
          :class="{ 'club-pill-accent': item.isMe }"
        >
          {{ item.displayName }}<template v-if="item.guestCount > 0"> (+{{ item.guestCount }})</template>
          <span v-if="item.isMe" class="club-you-tag">You</span>
        </span>
      </div>
      <p v-else class="club-muted">No signups yet — be the first to join.</p>

      <template v-if="session.waitlisted.length > 0">
        <div class="club-roster-heading club-waitlist-heading">
          Waitlist ({{ session.waitlistedSlots }})
        </div>
        <div class="club-roster-chips">
          <span
            v-for="(item, idx) in session.waitlisted"
            :key="item.id"
            class="club-pill"
            :class="{ 'club-pill-warn': item.isMe }"
          >
            #{{ idx + 1 }} {{ item.displayName }}<template v-if="item.guestCount > 0"> (+{{ item.guestCount }})</template>
            <span v-if="item.isMe" class="club-you-tag">You</span>
          </span>
        </div>
      </template>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ClubSessionParticipantDto } from '../../../shared/types/club'
import { formatCents } from '~/utils/badminton/finance'

const props = defineProps<{
  session: ClubSessionParticipantDto
  busy?: boolean
}>()

defineEmits<{
  signup: [sessionId: string, guestCount: number]
  leave: [sessionId: string]
}>()

const draftGuests = ref(0)

watch(
  () => props.session.maxGuestsPerMember,
  (max) => {
    if (draftGuests.value > max) draftGuests.value = max
  }
)

const formattedDate = computed(() => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(props.session.date)
  if (!match) return props.session.date
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return dt.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  })
})

const statusLabel = computed(() => {
  switch (props.session.status) {
    case 'open':
      return props.session.isCutoffPassed ? 'Cutoff passed' : 'Open'
    case 'locked':
      return 'Locked'
    case 'finalized':
      return 'Finalized'
    case 'cancelled':
      return 'Cancelled'
  }
})

const statusPillClass = computed(() => {
  switch (props.session.status) {
    case 'open':
      return props.session.isCutoffPassed ? 'club-pill-warn' : 'club-pill-success'
    case 'locked':
      return 'club-pill-accent'
    case 'finalized':
      return ''
    case 'cancelled':
      return 'club-pill-danger'
  }
})

const cutoffLabel = computed(() => {
  if (!props.session.signupCutoffAt || props.session.status !== 'open') return ''
  const dt = new Date(props.session.signupCutoffAt)
  if (Number.isNaN(dt.getTime())) return ''
  const formatted = dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
  return props.session.isCutoffPassed ? `Closed ${formatted}` : `Cutoff ${formatted}`
})

const willJoinWaitlist = computed(() => {
  if (props.session.maxPlayers === null) return false
  return props.session.confirmedSlots + 1 + draftGuests.value > props.session.maxPlayers
})
</script>

<style scoped>
.club-session-card {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.club-session-card.is-joined {
  border-color: var(--border-accent);
}

.club-metrics-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem 1.35rem;
  padding: 0.65rem 0.85rem;
  border-radius: var(--radius-sm);
  background: var(--bg-secondary);
  border: 1px solid var(--border-color);
}

.club-metric {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.club-metric-label {
  font-size: 0.72rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
}

.club-metric-value {
  font-size: 0.96rem;
  font-weight: 700;
  color: var(--text-primary);
}

.club-settlement-note {
  font-size: 0.8rem;
  margin-top: 0.15rem;
  opacity: 0.9;
}

.club-action-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.club-guest-picker {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
}

.club-stepper {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: var(--bg-primary);
}

.club-step-btn {
  width: 30px;
  height: 30px;
  border: none;
  background: transparent;
  color: var(--text-primary);
  font-size: 1rem;
  font-weight: 700;
  cursor: pointer;
}

.club-step-btn:hover:not(:disabled) {
  background: var(--bg-secondary);
}

.club-step-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.club-step-val {
  min-width: 2.2rem;
  text-align: center;
  font-size: 0.84rem;
  font-weight: 700;
  font-family: var(--font-mono);
}

.club-roster-section {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.club-roster-heading {
  font-size: 0.76rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
}

.club-waitlist-heading {
  margin-top: 0.35rem;
}

.club-roster-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.club-you-tag {
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  opacity: 0.85;
}
</style>
