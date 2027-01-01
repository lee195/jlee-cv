<template>
  <div v-if="!session" class="club-card">
    <p class="club-muted">Select or create a session first to generate messages.</p>
  </div>

  <div v-else class="club-stack">
    <!-- Local-only Privacy Callout -->
    <div class="club-banner club-banner-info">
      <strong>100% local message helper:</strong> Payment details (IBAN, PayPal) and contact info
      are read directly from this browser's <code>localStorage</code> and merged locally with the
      session roster for copy &amp; paste — nothing is ever uploaded to the server.
    </div>

    <div v-if="!hasPaymentDetails" class="club-banner club-banner-warn">
      <div class="club-row-between">
        <span>No local PayPal or IBAN saved on this device yet.</span>
        <button type="button" class="club-btn club-btn-sm" @click="$emit('go-settings')">
          Set up local payment info →
        </button>
      </div>
    </div>

    <!-- 1. Court Reservation Email -->
    <section class="club-card club-stack">
      <div class="club-row-between">
        <div>
          <h2 class="club-card-title">Court Reservation Email</h2>
          <p class="club-card-subtitle">
            For {{ session.finances.courtCount }} court(s) · {{ session.date }} ({{ session.startTime }}–{{ session.endTime }})
          </p>
        </div>
        <div class="club-row">
          <div class="club-lang-toggle">
            <button
              type="button"
              class="club-btn club-btn-sm"
              :class="{ 'club-btn-accent': templates.reservationLang === 'de' }"
              @click="updateTemplates({ reservationLang: 'de' })"
            >
              DE
            </button>
            <button
              type="button"
              class="club-btn club-btn-sm"
              :class="{ 'club-btn-accent': templates.reservationLang === 'ko' }"
              @click="updateTemplates({ reservationLang: 'ko' })"
            >
              KO
            </button>
          </div>
          <a
            v-if="reservationEmail.to"
            :href="reservationEmail.mailtoHref"
            class="club-btn club-btn-primary club-btn-sm"
          >
            Open Email App
          </a>
        </div>
      </div>

      <div class="club-field">
        <span class="club-label">Subject</span>
        <CopyableTextarea
          :model-value="reservationEmail.subject"
          :rows="2"
          aria-label="Reservation email subject"
          copy-label="Copy subject"
          @copy="$emit('copy', reservationEmail.subject, 'Email subject')"
        />
      </div>

      <div class="club-field">
        <span class="club-label">Body</span>
        <CopyableTextarea
          :model-value="reservationEmail.body"
          :rows="7"
          aria-label="Reservation email body"
          copy-label="Copy email body"
          @copy="$emit('copy', reservationEmail.body, 'Reservation email')"
        />
      </div>
    </section>

    <!-- 2. Group Payment Notice -->
    <section class="club-card club-stack">
      <div class="club-row-between">
        <div>
          <h2 class="club-card-title">Group Payment Notice</h2>
          <p class="club-card-subtitle">Copy and paste directly into WhatsApp, KakaoTalk, or Signal.</p>
        </div>
        <div class="club-row">
          <button
            type="button"
            class="club-btn club-btn-sm"
            :class="{ 'club-btn-accent': templates.paymentLang === 'ko' }"
            @click="updateTemplates({ paymentLang: 'ko' })"
          >
            KO
          </button>
          <button
            type="button"
            class="club-btn club-btn-sm"
            :class="{ 'club-btn-accent': templates.paymentLang === 'de' }"
            @click="updateTemplates({ paymentLang: 'de' })"
          >
            DE
          </button>
        </div>
      </div>

      <div class="club-row">
        <label class="club-check">
          <input
            type="checkbox"
            :checked="templates.includeStatusInPaymentMessage"
            @change="updateTemplates({ includeStatusInPaymentMessage: ($event.target as HTMLInputElement).checked })"
          />
          <span>Include per-player status list</span>
        </label>
        <label class="club-check">
          <input
            type="checkbox"
            :checked="templates.includePaypalAmountLink"
            @change="updateTemplates({ includePaypalAmountLink: ($event.target as HTMLInputElement).checked })"
          />
          <span>Include amount in PayPal.me link</span>
        </label>
      </div>

      <CopyableTextarea
        :model-value="paymentMessage"
        :rows="10"
        aria-label="Group payment message"
        copy-label="Copy group payment notice"
        @copy="$emit('copy', paymentMessage, 'Group payment notice')"
      />

      <div class="club-row">
        <button
          type="button"
          class="club-btn club-btn-primary club-btn-sm"
          @click="$emit('copy', paymentMessage, 'Group payment notice')"
        >
          Copy Group Notice
        </button>
      </div>
    </section>

    <!-- 3. 1-on-1 Unpaid Reminders -->
    <section class="club-card club-stack">
      <div>
        <h2 class="club-card-title">1-on-1 Unpaid Reminders</h2>
        <p class="club-card-subtitle">Pick an unpaid confirmed player to copy a tailored reminder.</p>
      </div>

      <div v-if="unpaidPlayers.length === 0" class="club-banner club-banner-success">
        Everyone confirmed in this session is marked paid!
      </div>

      <template v-else>
        <div class="club-row">
          <button
            v-for="p in unpaidPlayers"
            :key="p.id"
            type="button"
            class="club-btn club-btn-sm"
            :class="{ 'club-btn-accent': selectedReminderPlayer?.id === p.id }"
            @click="selectedPlayerId = p.id"
          >
            {{ p.name }} ({{ formatCents(adapters.financesSummary.playerAmounts[p.id] ?? 0, session.currency) }})
          </button>
        </div>

        <CopyableTextarea
          v-if="reminderMessage"
          :model-value="reminderMessage"
          :rows="6"
          aria-label="1-on-1 payment reminder"
          copy-label="Copy reminder"
          @copy="$emit('copy', reminderMessage, 'Payment reminder')"
        />

        <div class="club-row">
          <button
            type="button"
            class="club-btn club-btn-primary club-btn-sm"
            @click="$emit('copy', reminderMessage, 'Payment reminder')"
          >
            Copy Reminder for {{ selectedReminderPlayer?.name }}
          </button>
        </div>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CopyableTextarea from '~/components/badminton/CopyableTextarea.vue'
import { useClubLocalProfile } from '~/composables/useClubLocalProfile'
import { formatCents } from '~/utils/badminton/finance'
import {
  renderIndividualReminder,
  renderPaymentMessage,
  renderReservationEmail
} from '~/utils/badminton/templates'
import { buildClubTemplateAdapters } from '~/utils/club/localProfile'
import type { ClubSessionOrganiserDto } from '../../../shared/types/club'

const props = defineProps<{
  session: ClubSessionOrganiserDto | null
}>()

defineEmits<{
  copy: [text: string, label: string]
  'go-settings': []
}>()

const { profileState, templates, hasPaymentDetails, updateTemplates } = useClubLocalProfile()
const selectedPlayerId = ref('')

const adapters = computed(() => {
  if (!props.session) return null
  return buildClubTemplateAdapters(props.session, profileState.value)
})

const reservationEmail = computed(() => {
  if (!adapters.value) {
    return { to: '', subject: '', body: '', mailtoHref: '' }
  }
  return renderReservationEmail(
    adapters.value.reservationSession,
    adapters.value.organizerProfile,
    templates.value,
    templates.value.reservationLang
  )
})

const paymentMessage = computed(() => {
  if (!adapters.value) return ''
  return renderPaymentMessage(
    adapters.value.paymentSession,
    adapters.value.financesSummary,
    adapters.value.organizerProfile,
    templates.value,
    templates.value.paymentLang
  )
})

const unpaidPlayers = computed(() =>
  (adapters.value?.paymentSession.players ?? []).filter((p) => !p.paid)
)

watch(
  unpaidPlayers,
  (list) => {
    if (list.length === 0) {
      selectedPlayerId.value = ''
    } else if (!list.some((p) => p.id === selectedPlayerId.value)) {
      selectedPlayerId.value = list[0]!.id
    }
  },
  { immediate: true }
)

const selectedReminderPlayer = computed(
  () => unpaidPlayers.value.find((p) => p.id === selectedPlayerId.value) ?? unpaidPlayers.value[0] ?? null
)

const reminderMessage = computed(() => {
  if (!adapters.value || !selectedReminderPlayer.value) return ''
  const amount = adapters.value.financesSummary.playerAmounts[selectedReminderPlayer.value.id] ?? 0
  return renderIndividualReminder(
    adapters.value.paymentSession,
    selectedReminderPlayer.value,
    amount,
    adapters.value.organizerProfile,
    templates.value,
    templates.value.paymentLang
  )
})
</script>

<style scoped>
.club-lang-toggle {
  display: inline-flex;
  gap: 0.25rem;
}

.club-check {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.86rem;
  cursor: pointer;
}
</style>
