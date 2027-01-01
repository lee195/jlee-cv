<template>
  <div class="club-stack">
    <!-- Card 1: Club Session Defaults (Synced to Neon DB — Zero PII) -->
    <section class="club-card club-stack">
      <div class="club-row-between">
        <div>
          <h2 class="club-card-title">Club Session Defaults</h2>
          <p class="club-card-subtitle">Non-personal defaults used when creating new sessions.</p>
        </div>
        <span class="club-pill club-pill-accent">Synced to DB · No PII</span>
      </div>

      <form class="club-stack" @submit.prevent="saveDbSettings">
        <div class="club-grid-2">
          <label class="club-field">
            <span class="club-label">Default Venue Name</span>
            <input v-model="dbForm.defaultVenueName" class="club-input" type="text" placeholder="Sportcenter Nord" maxlength="120" />
          </label>
          <label class="club-field">
            <span class="club-label">Currency</span>
            <select v-model="dbForm.defaultCurrency" class="club-select">
              <option value="EUR">EUR (€)</option>
              <option value="KRW">KRW (₩)</option>
              <option value="USD">USD ($)</option>
              <option value="GBP">GBP (£)</option>
              <option value="CHF">CHF</option>
            </select>
          </label>
        </div>

        <div class="club-grid-3">
          <label class="club-field">
            <span class="club-label">Default Start</span>
            <input v-model="dbForm.defaultStartTime" class="club-input" type="time" required />
          </label>
          <label class="club-field">
            <span class="club-label">Default End</span>
            <input v-model="dbForm.defaultEndTime" class="club-input" type="time" required />
          </label>
          <label class="club-field">
            <span class="club-label">Default Cost / Court ({{ dbForm.defaultCurrency }})</span>
            <input v-model="dbForm.costInput" class="club-input" type="text" inputmode="decimal" placeholder="24.00" />
          </label>
        </div>

        <div class="club-grid-2">
          <label class="club-field">
            <span class="club-label">Default Rounding</span>
            <select v-model="dbForm.defaultRoundingMode" class="club-select">
              <option value="exact">Exact</option>
              <option value="ceil-10c">Round up (0.10 / ₩100)</option>
              <option value="ceil-50c">Round up (0.50 / ₩500)</option>
            </select>
          </label>
          <label class="club-field">
            <span class="club-label">Default Max Guests / Member</span>
            <input
              v-model.number="dbForm.defaultMaxGuestsPerMember"
              class="club-input"
              type="number"
              min="0"
              max="10"
              :disabled="!dbForm.defaultAllowGuests"
            />
          </label>
        </div>

        <div class="club-row-between">
          <label class="club-check">
            <input v-model="dbForm.defaultAllowGuests" type="checkbox" />
            <span>Allow guests by default</span>
          </label>

          <button type="submit" class="club-btn club-btn-accent club-btn-sm" :disabled="busy">
            {{ busy ? 'Saving…' : 'Save Club Defaults' }}
          </button>
        </div>
      </form>
    </section>

    <!-- Card 2: Local-Only Payment & Contact Info (Never Uploaded) -->
    <section class="club-card club-stack">
      <div class="club-row-between">
        <div>
          <h2 class="club-card-title">Local Payment &amp; Contact Profile</h2>
          <p class="club-card-subtitle">
            Used strictly on this device to generate copy-pasteable reservation emails and payment messages.
          </p>
        </div>
        <span class="club-pill club-pill-success">Device Only · Never Uploaded</span>
      </div>

      <div v-if="storageError" class="club-banner club-banner-error" role="alert">
        Local storage error: {{ storageError }}
      </div>

      <div class="club-grid-2">
        <label class="club-field">
          <span class="club-label">Your Name (for email signature)</span>
          <input
            class="club-input"
            type="text"
            :value="contact.name"
            placeholder="Jisu Lee"
            @input="updateContact({ name: ($event.target as HTMLInputElement).value })"
          />
        </label>
        <label class="club-field">
          <span class="club-label">Venue Booking Email (for mailto:)</span>
          <input
            class="club-input"
            type="email"
            :value="contact.defaultVenueEmail"
            placeholder="buchung@sportcenter.de"
            @input="updateContact({ defaultVenueEmail: ($event.target as HTMLInputElement).value })"
          />
        </label>
      </div>

      <div class="club-grid-2">
        <label class="club-field">
          <span class="club-label">Your Contact Email (optional)</span>
          <input
            class="club-input"
            type="email"
            :value="contact.email"
            placeholder="you@example.com"
            @input="updateContact({ email: ($event.target as HTMLInputElement).value })"
          />
        </label>
        <label class="club-field">
          <span class="club-label">Your Phone (optional)</span>
          <input
            class="club-input"
            type="tel"
            :value="contact.phone"
            placeholder="+49 ..."
            @input="updateContact({ phone: ($event.target as HTMLInputElement).value })"
          />
        </label>
      </div>

      <hr class="club-divider" />

      <div class="club-grid-2">
        <label class="club-field">
          <span class="club-label">PayPal.me Handle or Email</span>
          <input
            class="club-input"
            type="text"
            :value="contact.paypalHandle"
            placeholder="paypal.me/yourhandle"
            @input="updateContact({ paypalHandle: ($event.target as HTMLInputElement).value })"
          />
        </label>
        <label class="club-field">
          <span class="club-label">Bank Account Holder</span>
          <input
            class="club-input"
            type="text"
            :value="contact.bankAccountHolder"
            placeholder="Jisu Lee"
            @input="updateContact({ bankAccountHolder: ($event.target as HTMLInputElement).value })"
          />
        </label>
      </div>

      <div class="club-grid-3">
        <label class="club-field">
          <span class="club-label">
            IBAN
            <span v-if="ibanStatus === 'valid'" class="club-iban-ok">✓ valid</span>
            <span v-else-if="ibanStatus === 'invalid'" class="club-iban-err">check digits</span>
          </span>
          <input
            class="club-input club-mono"
            type="text"
            :value="contact.iban"
            placeholder="DE89 3704 0044 ..."
            @input="updateContact({ iban: ($event.target as HTMLInputElement).value })"
          />
        </label>
        <label class="club-field">
          <span class="club-label">BIC (optional)</span>
          <input
            class="club-input club-mono"
            type="text"
            :value="contact.bic"
            placeholder="COBADEFFXXX"
            @input="updateContact({ bic: ($event.target as HTMLInputElement).value })"
          />
        </label>
        <label class="club-field">
          <span class="club-label">Bank Name (optional)</span>
          <input
            class="club-input"
            type="text"
            :value="contact.bankName"
            placeholder="ING / Commerzbank"
            @input="updateContact({ bankName: ($event.target as HTMLInputElement).value })"
          />
        </label>
      </div>

      <hr class="club-divider" />

      <div class="club-row-between">
        <div class="club-row">
          <button type="button" class="club-btn club-btn-sm" @click="downloadLocalBackup">
            Export Local Backup (JSON)
          </button>
          <label class="club-btn club-btn-sm" style="cursor: pointer">
            Import Backup
            <input type="file" accept="application/json" style="display: none" @change="handleImportFile" />
          </label>
        </div>

        <button type="button" class="club-btn club-btn-danger club-btn-sm" @click="confirmWipeLocal">
          Wipe Local Profile
        </button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { useClubLocalProfile } from '~/composables/useClubLocalProfile'
import { formatCentsForInput, parseCurrencyToCents } from '~/utils/badminton/finance'
import { validateIban } from '~/utils/badminton/payment'
import type { ClubSettingsDto } from '../../../shared/types/club'
import type { ClubRoundingMode } from '../../../server/db/schema'

const props = defineProps<{
  settings: ClubSettingsDto | null
  busy: boolean
}>()

const emit = defineEmits<{
  'patch-settings': [patch: Record<string, unknown>]
  notify: [message: string]
}>()

const {
  contact,
  storageError,
  updateContact,
  exportBackupJson,
  importBackupJson,
  wipeLocalProfile
} = useClubLocalProfile()

const dbForm = reactive({
  defaultVenueName: '',
  defaultCurrency: 'EUR',
  defaultStartTime: '19:00',
  defaultEndTime: '21:00',
  costInput: '',
  defaultRoundingMode: 'exact' as ClubRoundingMode,
  defaultAllowGuests: true,
  defaultMaxGuestsPerMember: 2
})

watch(
  () => props.settings,
  (s) => {
    if (!s) return
    dbForm.defaultVenueName = s.defaultVenueName
    dbForm.defaultCurrency = s.defaultCurrency
    dbForm.defaultStartTime = s.defaultStartTime
    dbForm.defaultEndTime = s.defaultEndTime
    dbForm.costInput = formatCentsForInput(s.defaultCostPerCourtCents, s.defaultCurrency)
    dbForm.defaultRoundingMode = s.defaultRoundingMode
    dbForm.defaultAllowGuests = s.defaultAllowGuests
    dbForm.defaultMaxGuestsPerMember = s.defaultMaxGuestsPerMember
  },
  { immediate: true }
)

const ibanStatus = computed<'empty' | 'valid' | 'invalid'>(() => {
  const cleaned = contact.value.iban.trim()
  if (!cleaned) return 'empty'
  return validateIban(cleaned) ? 'valid' : 'invalid'
})

function saveDbSettings() {
  emit('patch-settings', {
    defaultVenueName: dbForm.defaultVenueName,
    defaultCurrency: dbForm.defaultCurrency,
    defaultStartTime: dbForm.defaultStartTime,
    defaultEndTime: dbForm.defaultEndTime,
    defaultCostPerCourtCents: parseCurrencyToCents(dbForm.costInput),
    defaultRoundingMode: dbForm.defaultRoundingMode,
    defaultAllowGuests: dbForm.defaultAllowGuests,
    defaultMaxGuestsPerMember: Math.max(0, Math.min(10, Math.floor(dbForm.defaultMaxGuestsPerMember || 0)))
  })
}

function downloadLocalBackup() {
  if (typeof window === 'undefined') return
  const json = exportBackupJson()
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `club-organizer-local-profile-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
  emit('notify', 'Local profile backup downloaded')
}

async function handleImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    const res = importBackupJson(text)
    if (res.ok) emit('notify', 'Local profile imported')
    else emit('notify', res.error)
  } finally {
    input.value = ''
  }
}

function confirmWipeLocal() {
  if (
    typeof window !== 'undefined' &&
    !window.confirm('Clear all local payment & contact details stored in this browser?')
  ) {
    return
  }
  wipeLocalProfile()
  emit('notify', 'Local profile wiped from this device')
}
</script>

<style scoped>
.club-check {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.88rem;
  cursor: pointer;
}

.club-iban-ok {
  color: var(--status-success);
  margin-left: 0.35rem;
}

.club-iban-err {
  color: var(--status-warn);
  margin-left: 0.35rem;
}
</style>
