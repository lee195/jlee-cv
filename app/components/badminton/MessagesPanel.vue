<template>
  <section class="bm-stack" aria-label="Communication helpers">
    <!-- Court Reservation Email -->
    <div class="bm-card">
      <div class="bm-card-head">
        <div>
          <h2>Court Reservation Email</h2>
          <p class="bm-hint">Preformatted booking email using session date, time, courts, and organizer info.</p>
        </div>

        <div class="bm-lang-toggle" role="group" aria-label="Reservation email language">
          <button
            type="button"
            class="bm-lang-btn"
            :class="{ active: templates.reservationLang === 'de' }"
            @click="updateTemplates({ reservationLang: 'de' })"
          >
            DE
          </button>
          <button
            type="button"
            class="bm-lang-btn"
            :class="{ active: templates.reservationLang === 'ko' }"
            @click="updateTemplates({ reservationLang: 'ko' })"
          >
            KO
          </button>
        </div>
      </div>

      <div class="bm-field-row">
        <label class="bm-field">
          <span>Venue Booking Email (To)</span>
          <input
            type="email"
            class="bm-input"
            placeholder="buchung@sportcenter.de"
            :value="activeSession.venueEmail || organizer.defaultVenueEmail"
            @input="updateActiveSession({ venueEmail: ($event.target as HTMLInputElement).value })"
          />
        </label>
      </div>

      <div class="bm-preview-block">
        <div class="bm-preview-label-row">
          <span>Subject</span>
          <button
            type="button"
            class="bm-link-btn"
            @click="$emit('copy', reservationEmail.subject, 'Email subject')"
          >
            Copy subject
          </button>
        </div>
        <div class="bm-subject-box">{{ reservationEmail.subject }}</div>
      </div>

      <div class="bm-preview-block">
        <div class="bm-preview-label-row">
          <span>Body</span>
        </div>
        <textarea
          class="bm-textarea"
          readonly
          rows="8"
          :value="reservationEmail.body"
          aria-label="Reservation email body preview"
        />
      </div>

      <div class="bm-action-bar">
        <button
          type="button"
          class="bm-btn bm-btn-primary"
          @click="$emit('copy', reservationEmail.body, 'Reservation email body')"
        >
          Copy email body
        </button>
        <a
          class="bm-btn bm-btn-secondary"
          :href="reservationEmail.mailtoHref"
        >
          Open in Mail app
        </a>
        <button
          type="button"
          class="bm-btn bm-btn-secondary bm-btn-sm"
          @click="editReservationOpen = !editReservationOpen"
        >
          {{ editReservationOpen ? 'Hide template' : 'Edit template' }}
        </button>
      </div>

      <!-- Editable Reservation Template -->
      <div v-if="editReservationOpen" class="bm-template-editor">
        <div class="bm-editor-head">
          <strong>Custom {{ templates.reservationLang.toUpperCase() }} Reservation Template</strong>
          <button
            type="button"
            class="bm-link-btn"
            @click="resetReservationTemplate(templates.reservationLang)"
          >
            Reset to default
          </button>
        </div>

        <div class="bm-placeholder-chips">
          <span class="bm-hint">Placeholders:</span>
          <button
            v-for="token in RESERVATION_PLACEHOLDERS"
            :key="token"
            type="button"
            class="bm-token-chip"
            @click="appendReservationToken(token)"
          >
            {{ token }}
          </button>
        </div>

        <label class="bm-field">
          <span>Subject Template</span>
          <input
            type="text"
            class="bm-input bm-mono"
            :value="currentReservationTemplate.subject"
            @input="onEditReservationSubject"
          />
        </label>

        <label class="bm-field">
          <span>Body Template</span>
          <textarea
            class="bm-textarea bm-mono"
            rows="7"
            :value="currentReservationTemplate.body"
            @input="onEditReservationBody"
          />
        </label>
      </div>
    </div>

    <!-- Player Payment Notice -->
    <div class="bm-card">
      <div class="bm-card-head">
        <div>
          <h2>Player Payment Notice</h2>
          <p class="bm-hint">Ready-to-paste chat message with per-person cost and your PayPal / IBAN details.</p>
        </div>

        <div class="bm-lang-toggle" role="group" aria-label="Payment message language">
          <button
            type="button"
            class="bm-lang-btn"
            :class="{ active: templates.paymentLang === 'ko' }"
            @click="updateTemplates({ paymentLang: 'ko' })"
          >
            KO
          </button>
          <button
            type="button"
            class="bm-lang-btn"
            :class="{ active: templates.paymentLang === 'de' }"
            @click="updateTemplates({ paymentLang: 'de' })"
          >
            DE
          </button>
        </div>
      </div>

      <div v-if="missingPaymentDetails" class="bm-notice-banner">
        <span>No PayPal or IBAN saved yet.</span>
        <button type="button" class="bm-link-btn" @click="$emit('go-organizer')">
          Add in Organizer tab →
        </button>
      </div>

      <div class="bm-check-row">
        <label class="bm-checkbox">
          <input
            type="checkbox"
            :checked="templates.includeStatusInPaymentMessage"
            @change="updateTemplates({ includeStatusInPaymentMessage: ($event.target as HTMLInputElement).checked })"
          />
          <span>Include player paid/unpaid checklist (✅/⏳)</span>
        </label>

        <label class="bm-checkbox">
          <input
            type="checkbox"
            :checked="templates.includePaypalAmountLink"
            @change="updateTemplates({ includePaypalAmountLink: ($event.target as HTMLInputElement).checked })"
          />
          <span>Append amount to paypal.me link</span>
        </label>
      </div>

      <div class="bm-preview-block">
        <textarea
          class="bm-textarea"
          readonly
          rows="10"
          :value="paymentMessage"
          aria-label="Player payment message preview"
        />
      </div>

      <div class="bm-action-bar">
        <button
          type="button"
          class="bm-btn bm-btn-primary"
          @click="$emit('copy', paymentMessage, 'Payment message')"
        >
          Copy payment message
        </button>
        <button
          type="button"
          class="bm-btn bm-btn-secondary bm-btn-sm"
          @click="editPaymentOpen = !editPaymentOpen"
        >
          {{ editPaymentOpen ? 'Hide templates' : 'Edit templates' }}
        </button>
      </div>

      <!-- Individual Unpaid Reminders -->
      <div v-if="unpaidPlayers.length > 0" class="bm-reminders-box">
        <div class="bm-reminders-head">
          <strong>1-on-1 Reminders ({{ unpaidPlayers.length }} unpaid)</strong>
        </div>
        <div class="bm-reminder-chips">
          <button
            v-for="player in unpaidPlayers"
            :key="player.id"
            type="button"
            class="bm-chip"
            @click="onCopyIndividualReminder(player)"
          >
            Copy for {{ player.name }} ({{ formatCents(finances.playerAmounts[player.id] ?? 0, currency) }})
          </button>
        </div>
      </div>

      <!-- Editable Payment & Reminder Templates -->
      <div v-if="editPaymentOpen" class="bm-template-editor">
        <div class="bm-editor-head">
          <strong>Custom {{ templates.paymentLang.toUpperCase() }} Group Payment Template</strong>
          <button
            type="button"
            class="bm-link-btn"
            @click="resetPaymentTemplate(templates.paymentLang)"
          >
            Reset to default
          </button>
        </div>

        <div class="bm-placeholder-chips">
          <span class="bm-hint">Placeholders:</span>
          <button
            v-for="token in PAYMENT_PLACEHOLDERS"
            :key="token"
            type="button"
            class="bm-token-chip"
            @click="appendPaymentToken(token)"
          >
            {{ token }}
          </button>
        </div>

        <textarea
          class="bm-textarea bm-mono"
          rows="7"
          :value="currentPaymentTemplate"
          @input="onEditPaymentTemplate"
        />

        <div class="bm-editor-head" style="margin-top: 0.75rem;">
          <strong>Custom {{ templates.paymentLang.toUpperCase() }} Individual Reminder Template</strong>
          <button
            type="button"
            class="bm-link-btn"
            @click="resetReminderTemplate(templates.paymentLang)"
          >
            Reset to default
          </button>
        </div>

        <textarea
          class="bm-textarea bm-mono"
          rows="4"
          :value="currentReminderTemplate"
          @input="onEditReminderTemplate"
        />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useBadmintonStore } from '~/composables/useBadmintonStore'
import type { PlayerEntry } from '~/types/badminton'
import { formatCents } from '~/utils/badminton/finance'
import {
  DEFAULT_PAYMENT_TEMPLATES,
  DEFAULT_REMINDER_TEMPLATES,
  DEFAULT_RESERVATION_TEMPLATES,
  PAYMENT_PLACEHOLDERS,
  RESERVATION_PLACEHOLDERS,
  renderIndividualReminder,
  renderPaymentMessage,
  renderReservationEmail
} from '~/utils/badminton/templates'

const emit = defineEmits<{
  copy: [text: string, label: string]
  'go-organizer': []
}>()

const {
  activeSession,
  organizer,
  templates,
  finances,
  updateActiveSession,
  updateTemplates,
  setReservationTemplateOverride,
  resetReservationTemplate,
  setPaymentTemplateOverride,
  resetPaymentTemplate,
  setReminderTemplateOverride,
  resetReminderTemplate
} = useBadmintonStore()

const editReservationOpen = ref(false)
const editPaymentOpen = ref(false)

const currency = computed(() => organizer.value.defaultCurrency || 'EUR')

const missingPaymentDetails = computed(
  () => !organizer.value.paypalHandle.trim() && !organizer.value.iban.trim()
)

const unpaidPlayers = computed(() => activeSession.value.players.filter((p) => !p.paid))

const reservationEmail = computed(() =>
  renderReservationEmail(activeSession.value, organizer.value, templates.value)
)

const paymentMessage = computed(() =>
  renderPaymentMessage(activeSession.value, finances.value, organizer.value, templates.value)
)

const currentReservationTemplate = computed(() => {
  const lang = templates.value.reservationLang
  return templates.value.customReservationTemplates[lang] ?? DEFAULT_RESERVATION_TEMPLATES[lang]
})

const currentPaymentTemplate = computed(() => {
  const lang = templates.value.paymentLang
  return templates.value.customPaymentTemplates[lang] ?? DEFAULT_PAYMENT_TEMPLATES[lang]
})

const currentReminderTemplate = computed(() => {
  const lang = templates.value.paymentLang
  return templates.value.customReminderTemplates[lang] ?? DEFAULT_REMINDER_TEMPLATES[lang]
})

function onEditReservationSubject(event: Event) {
  const lang = templates.value.reservationLang
  const subject = (event.target as HTMLInputElement).value
  setReservationTemplateOverride(lang, subject, currentReservationTemplate.value.body)
}

function onEditReservationBody(event: Event) {
  const lang = templates.value.reservationLang
  const body = (event.target as HTMLTextAreaElement).value
  setReservationTemplateOverride(lang, currentReservationTemplate.value.subject, body)
}

function appendReservationToken(token: string) {
  const lang = templates.value.reservationLang
  setReservationTemplateOverride(
    lang,
    currentReservationTemplate.value.subject,
    `${currentReservationTemplate.value.body}${currentReservationTemplate.value.body.endsWith('\n') ? '' : ' '}${token}`
  )
}

function onEditPaymentTemplate(event: Event) {
  setPaymentTemplateOverride(
    templates.value.paymentLang,
    (event.target as HTMLTextAreaElement).value
  )
}

function appendPaymentToken(token: string) {
  const lang = templates.value.paymentLang
  const cur = currentPaymentTemplate.value
  setPaymentTemplateOverride(lang, `${cur}${cur.endsWith('\n') ? '' : ' '}${token}`)
}

function onEditReminderTemplate(event: Event) {
  setReminderTemplateOverride(
    templates.value.paymentLang,
    (event.target as HTMLTextAreaElement).value
  )
}

function onCopyIndividualReminder(player: PlayerEntry) {
  const amount = finances.value.playerAmounts[player.id] ?? 0
  const text = renderIndividualReminder(
    activeSession.value,
    player,
    amount,
    organizer.value,
    templates.value
  )
  emit('copy', text, `Reminder for ${player.name}`)
}
</script>

<style scoped>
.bm-lang-toggle {
  display: inline-flex;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  overflow: hidden;
  flex-shrink: 0;
}

.bm-lang-btn {
  padding: 0.38rem 0.72rem;
  border: none;
  background: var(--bg-secondary);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
}

.bm-lang-btn.active {
  background: var(--accent-cyan);
  color: var(--text-inverse);
}

.bm-field-row {
  margin-bottom: 0.85rem;
}

.bm-preview-block {
  margin-bottom: 0.85rem;
}

.bm-preview-label-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.35rem;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-muted);
}

.bm-subject-box {
  padding: 0.65rem 0.8rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-secondary);
  color: var(--text-primary);
  font-size: 0.92rem;
  font-weight: 600;
}

.bm-textarea {
  width: 100%;
  padding: 0.75rem 0.85rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-secondary);
  color: var(--text-primary);
  font-family: var(--font-body);
  font-size: 0.9rem;
  line-height: 1.55;
  resize: vertical;
}

.bm-action-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}

.bm-notice-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding: 0.65rem 0.85rem;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(245, 158, 11, 0.45);
  background: rgba(245, 158, 11, 0.1);
  color: var(--text-primary);
  font-size: 0.86rem;
  margin-bottom: 0.85rem;
}

.bm-check-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.85rem 1.25rem;
  margin-bottom: 0.85rem;
}

.bm-checkbox {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.86rem;
  color: var(--text-secondary);
  cursor: pointer;
}

.bm-reminders-box {
  margin-top: 1rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--border-color);
}

.bm-reminders-head {
  font-size: 0.85rem;
  margin-bottom: 0.5rem;
}

.bm-reminder-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.bm-chip {
  padding: 0.35rem 0.7rem;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-color);
  background: var(--bg-secondary);
  color: var(--text-secondary);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.bm-chip:hover {
  border-color: var(--accent-cyan);
  color: var(--accent-cyan);
}

.bm-template-editor {
  margin-top: 1rem;
  padding: 0.9rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-primary);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.bm-editor-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  font-size: 0.85rem;
}

.bm-placeholder-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.bm-token-chip {
  padding: 0.2rem 0.45rem;
  border-radius: 6px;
  border: 1px solid var(--border-color);
  background: var(--bg-secondary);
  color: var(--accent-cyan);
  font-family: var(--font-mono);
  font-size: 0.74rem;
  cursor: pointer;
}

.bm-link-btn {
  background: none;
  border: none;
  color: var(--accent-cyan);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
  padding: 0;
}

.bm-link-btn:hover {
  text-decoration: underline;
}
</style>
