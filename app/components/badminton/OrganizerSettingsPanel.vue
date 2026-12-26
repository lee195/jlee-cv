<template>
  <section class="bm-stack" aria-label="Organizer settings and local data">
    <!-- Organizer Identity -->
    <div class="bm-card">
      <div class="bm-card-head">
        <div>
          <h2>Organizer Info</h2>
          <p class="bm-hint">Stored only in this browser. Used in court emails and payment notices.</p>
        </div>
      </div>

      <div class="bm-form-grid">
        <label class="bm-field bm-field-span">
          <span>Your Name</span>
          <input
            type="text"
            class="bm-input"
            placeholder="e.g. Jisu Lee"
            :value="organizer.name"
            @input="updateOrganizer({ name: ($event.target as HTMLInputElement).value })"
          />
        </label>

        <label class="bm-field">
          <span>Email (optional, for email signature)</span>
          <input
            type="email"
            class="bm-input"
            placeholder="you@example.com"
            :value="organizer.email"
            @input="updateOrganizer({ email: ($event.target as HTMLInputElement).value })"
          />
        </label>

        <label class="bm-field">
          <span>Phone (optional, for booking confirmation)</span>
          <input
            type="tel"
            class="bm-input"
            placeholder="+49 170 1234567"
            :value="organizer.phone"
            @input="updateOrganizer({ phone: ($event.target as HTMLInputElement).value })"
          />
        </label>
      </div>
    </div>

    <!-- Payment Details -->
    <div class="bm-card">
      <div class="bm-card-head">
        <div>
          <h2>Payment Addresses</h2>
          <p class="bm-hint">Blank fields are automatically omitted from generated player messages.</p>
        </div>
      </div>

      <div class="bm-form-grid">
        <label class="bm-field bm-field-span">
          <span>PayPal (paypal.me handle, URL, or email)</span>
          <input
            type="text"
            class="bm-input"
            placeholder="e.g. jisulee or name@example.com"
            :value="organizer.paypalHandle"
            @input="updateOrganizer({ paypalHandle: ($event.target as HTMLInputElement).value })"
          />
          <small v-if="paypalPreview.kind !== 'empty'" class="bm-field-helper">
            Message output:
            <code class="bm-mono">{{ paypalPreview.linkWithAmount || paypalPreview.display }}</code>
          </small>
        </label>

        <label class="bm-field bm-field-span">
          <span>Bank Account Holder (defaults to your name)</span>
          <input
            type="text"
            class="bm-input"
            :placeholder="organizer.name || 'Account holder full name'"
            :value="organizer.bankAccountHolder"
            @input="updateOrganizer({ bankAccountHolder: ($event.target as HTMLInputElement).value })"
          />
        </label>

        <label class="bm-field bm-field-span">
          <span class="bm-label-between">
            <span>IBAN</span>
            <span v-if="ibanStatus === 'valid'" class="bm-badge-ok">Valid IBAN</span>
            <span v-else-if="ibanStatus === 'invalid-checksum'" class="bm-badge-warn">Check IBAN checksum</span>
            <span v-else-if="ibanStatus === 'invalid-format'" class="bm-badge-warn">Check IBAN format</span>
          </span>
          <input
            type="text"
            class="bm-input bm-mono"
            placeholder="DE89 3704 0044 0532 0130 00"
            :value="organizer.iban"
            @input="updateOrganizer({ iban: ($event.target as HTMLInputElement).value })"
            @blur="onFormatIban"
          />
        </label>

        <label class="bm-field">
          <span>BIC (optional)</span>
          <input
            type="text"
            class="bm-input bm-mono"
            placeholder="COBADEFFXXX"
            :value="organizer.bic"
            @input="updateOrganizer({ bic: ($event.target as HTMLInputElement).value })"
          />
        </label>

        <label class="bm-field">
          <span>Bank Name (optional)</span>
          <input
            type="text"
            class="bm-input"
            placeholder="e.g. ING / N26 / DKB"
            :value="organizer.bankName"
            @input="updateOrganizer({ bankName: ($event.target as HTMLInputElement).value })"
          />
        </label>
      </div>
    </div>

    <!-- Session Defaults -->
    <div class="bm-card">
      <div class="bm-card-head">
        <h2>Default Session Settings</h2>
      </div>

      <div class="bm-form-grid">
        <label class="bm-field">
          <span>Default Venue Name</span>
          <input
            type="text"
            class="bm-input"
            placeholder="Sportcenter Beispiel"
            :value="organizer.defaultVenueName"
            @input="updateOrganizer({ defaultVenueName: ($event.target as HTMLInputElement).value })"
          />
        </label>

        <label class="bm-field">
          <span>Default Venue Booking Email</span>
          <input
            type="email"
            class="bm-input"
            placeholder="buchung@sportcenter.de"
            :value="organizer.defaultVenueEmail"
            @input="updateOrganizer({ defaultVenueEmail: ($event.target as HTMLInputElement).value })"
          />
        </label>

        <label class="bm-field">
          <span>Default Start Time</span>
          <input
            type="time"
            class="bm-input"
            :value="organizer.defaultStartTime"
            @input="updateOrganizer({ defaultStartTime: ($event.target as HTMLInputElement).value })"
          />
        </label>

        <label class="bm-field">
          <span>Default End Time</span>
          <input
            type="time"
            class="bm-input"
            :value="organizer.defaultEndTime"
            @input="updateOrganizer({ defaultEndTime: ($event.target as HTMLInputElement).value })"
          />
        </label>

        <label class="bm-field">
          <span>Default Cost per Court ({{ currencySymbol }})</span>
          <input
            v-model="defaultCostPerCourtInput"
            type="text"
            inputmode="decimal"
            class="bm-input bm-mono"
            placeholder="0.00"
            @input="onDefaultCostPerCourtInput"
            @blur="syncDefaultCostInput"
          />
        </label>

        <label class="bm-field">
          <span>Currency</span>
          <select
            class="bm-input"
            :value="organizer.defaultCurrency"
            @change="updateOrganizer({ defaultCurrency: ($event.target as HTMLSelectElement).value })"
          >
            <option value="EUR">EUR (€)</option>
            <option value="KRW">KRW (₩)</option>
            <option value="USD">USD ($)</option>
            <option value="GBP">GBP (£)</option>
            <option value="CHF">CHF</option>
          </select>
        </label>
      </div>
    </div>

    <!-- Saved Regulars -->
    <div class="bm-card">
      <div class="bm-card-head">
        <div>
          <h2>Saved Regulars ({{ regulars.length }})</h2>
          <p class="bm-hint">One-tap quick-add roster in the Session tab.</p>
        </div>
      </div>

      <form class="bm-add-row" @submit.prevent="onAddRegular">
        <input
          v-model="newRegular"
          type="text"
          class="bm-input"
          placeholder="Add regular player name"
          aria-label="Regular player name"
        />
        <button type="submit" class="bm-btn bm-btn-secondary">Add</button>
      </form>

      <div v-if="regulars.length > 0" class="bm-regular-tags">
        <span v-for="name in regulars" :key="name" class="bm-regular-tag">
          {{ name }}
          <button
            type="button"
            class="bm-tag-remove"
            :aria-label="`Remove ${name} from regulars`"
            @click="removeRegular(name)"
          >
            ×
          </button>
        </span>
      </div>
    </div>

    <!-- Install App (hidden once installed or on unsupported desktop) -->
    <div v-if="canInstall" class="bm-card">
      <div class="bm-card-head">
        <div>
          <h2>Install App</h2>
          <p class="bm-hint">
            Add Badminton Organizer to your home screen for full-screen access and offline use.
          </p>
        </div>
      </div>

      <div class="bm-backup-actions">
        <button type="button" class="bm-btn bm-btn-accent" @click="emit('install')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>{{ installButtonLabel }}</span>
        </button>
      </div>
    </div>

    <!-- Local-Only Privacy & Backup -->
    <div class="bm-card bm-privacy-card">
      <div class="bm-card-head">
        <div>
          <h2>Privacy &amp; On-Device Data</h2>
          <p class="bm-hint">
            100% local-only. Your name, PayPal, IBAN, players, and sessions stay inside this device's
            <code class="bm-mono">localStorage</code> and are never sent to any server.
          </p>
        </div>
      </div>

      <div class="bm-backup-actions">
        <button type="button" class="bm-btn bm-btn-secondary" @click="onExportBackup">
          Export JSON backup
        </button>

        <button type="button" class="bm-btn bm-btn-secondary" @click="fileInputRef?.click()">
          Import JSON backup
        </button>
        <input
          ref="fileInputRef"
          type="file"
          accept="application/json,.json"
          class="bm-sr-only"
          @change="onFileSelected"
        />
      </div>

      <p v-if="importFeedback" class="bm-import-feedback" :class="{ err: importFeedback.isError }">
        {{ importFeedback.message }}
      </p>

      <div class="bm-danger-zone">
        <template v-if="!confirmWipe">
          <button type="button" class="bm-btn bm-btn-danger-ghost bm-btn-sm" @click="confirmWipe = true">
            Wipe all local data
          </button>
        </template>
        <template v-else>
          <span class="bm-confirm-text">Delete all organizer info, regulars, and sessions on this device?</span>
          <div class="bm-danger-confirm-btns">
            <button type="button" class="bm-btn bm-btn-danger bm-btn-sm" @click="onConfirmWipe">
              Yes, wipe everything
            </button>
            <button type="button" class="bm-btn bm-btn-secondary bm-btn-sm" @click="confirmWipe = false">
              Cancel
            </button>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useBadmintonStore } from '~/composables/useBadmintonStore'
import { formatCentsForInput, getCurrencySymbol, parseCurrencyToCents } from '~/utils/badminton/finance'
import { formatIban, formatPaypalPayment, validateIban } from '~/utils/badminton/payment'
import { getTodayIsoDate } from '~/utils/badminton/storage'

const props = defineProps<{
  canInstall: boolean
  hasNativePrompt: boolean
  isInAppBrowser: boolean
}>()

const emit = defineEmits<{
  notify: [message: string]
  install: []
}>()

const installButtonLabel = computed(() => {
  if (props.hasNativePrompt) return 'Install on this device'
  if (props.isInAppBrowser) return 'Open in Browser to Install'
  return 'How to Install App'
})

const {
  organizer,
  regulars,
  updateOrganizer,
  addRegular,
  removeRegular,
  exportJson,
  importJson,
  wipeAllData
} = useBadmintonStore()

const newRegular = ref('')
const defaultCostPerCourtInput = ref('')
const confirmWipe = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
const importFeedback = ref<{ message: string; isError: boolean } | null>(null)

const currency = computed(() => organizer.value.defaultCurrency || 'EUR')
const currencySymbol = computed(() => getCurrencySymbol(currency.value))

function syncDefaultCostInput() {
  defaultCostPerCourtInput.value = formatCentsForInput(organizer.value.defaultCostPerCourtCents, currency.value)
}

watch(
  () => [organizer.value.defaultCostPerCourtCents, currency.value] as const,
  ([next, nextCurrency], oldValues) => {
    const prevCurrency = oldValues?.[1]
    if (nextCurrency !== prevCurrency || (defaultCostPerCourtInput.value === '' && next > 0)) {
      syncDefaultCostInput()
    } else if (next === 0 && defaultCostPerCourtInput.value !== '') {
      defaultCostPerCourtInput.value = ''
    }
  },
  { immediate: true }
)

function onDefaultCostPerCourtInput() {
  updateOrganizer({ defaultCostPerCourtCents: parseCurrencyToCents(defaultCostPerCourtInput.value) })
}

const ibanStatus = computed(() => validateIban(organizer.value.iban))

const paypalPreview = computed(() =>
  formatPaypalPayment(organizer.value.paypalHandle, 1250, organizer.value.defaultCurrency || 'EUR')
)

function onFormatIban() {
  if (!organizer.value.iban.trim()) return
  updateOrganizer({ iban: formatIban(organizer.value.iban) })
}

function onAddRegular() {
  if (!newRegular.value.trim()) return
  addRegular(newRegular.value)
  newRegular.value = ''
}

function onExportBackup() {
  const json = exportJson()
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `badminton-backup-${getTodayIsoDate()}.json`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
  emit('notify', 'Backup JSON downloaded locally.')
}

function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  const reader = new FileReader()
  reader.onload = () => {
    const raw = typeof reader.result === 'string' ? reader.result : ''
    const result = importJson(raw)
    if (result.ok) {
      importFeedback.value = { message: 'Backup imported successfully.', isError: false }
      emit('notify', 'Local backup restored.')
    } else {
      importFeedback.value = { message: result.error, isError: true }
    }
    input.value = ''
  }
  reader.onerror = () => {
    importFeedback.value = { message: 'Could not read the selected file.', isError: true }
    input.value = ''
  }
  reader.readAsText(file)
}

function onConfirmWipe() {
  wipeAllData()
  confirmWipe.value = false
  importFeedback.value = null
  emit('notify', 'All local data wiped from this device.')
}
</script>

<style scoped>
.bm-label-between {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}

.bm-field-helper {
  font-size: 0.78rem;
  color: var(--text-muted);
  margin-top: 0.25rem;
}

.bm-badge-ok {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--status-success);
}

.bm-badge-warn {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--status-warn);
}

.bm-checkbox {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.88rem;
  color: var(--text-secondary);
  cursor: pointer;
}

.bm-mt {
  margin-top: 0.9rem;
}

.bm-add-row {
  display: flex;
  gap: 0.5rem;
}

.bm-add-row .bm-input {
  flex: 1;
}

.bm-regular-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-top: 0.85rem;
}

.bm-regular-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem 0.6rem;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-color);
  background: var(--bg-secondary);
  font-size: 0.84rem;
  font-weight: 600;
}

.bm-tag-remove {
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
  padding: 0 0.1rem;
}

.bm-tag-remove:hover {
  color: var(--status-danger);
}

.bm-backup-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
}

.bm-import-feedback {
  margin-top: 0.7rem;
  font-size: 0.85rem;
  color: var(--status-success);
  font-weight: 600;
}

.bm-import-feedback.err {
  color: var(--status-danger);
}

.bm-danger-zone {
  margin-top: 1.1rem;
  padding-top: 0.9rem;
  border-top: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.55rem;
}

.bm-confirm-text {
  font-size: 0.84rem;
  color: var(--status-danger);
  font-weight: 600;
}

.bm-danger-confirm-btns {
  display: flex;
  gap: 0.45rem;
}

.bm-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}
</style>
