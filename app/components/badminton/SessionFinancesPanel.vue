<template>
  <section class="bm-stack" aria-label="Session finances">
    <div class="bm-card">
      <div class="bm-card-head">
        <div>
          <h2>Session Costs</h2>
          <p class="bm-hint">All calculations use exact integer cents. Supports comma or dot decimals.</p>
        </div>
      </div>

      <div class="bm-form-grid">
        <label class="bm-field">
          <span>Cost per Court ({{ currencySymbol }})</span>
          <input
            v-model="costPerCourtInput"
            type="text"
            inputmode="decimal"
            class="bm-input bm-mono"
            placeholder="0.00"
            @input="onCostPerCourtInput"
            @blur="syncInputsFromSession"
          />
          <small class="bm-cost-helper bm-mono">
            {{ finances.courtCount }} {{ finances.courtCount === 1 ? 'court' : 'courts' }}
            × {{ formatCents(finances.costPerCourtCents, currency) }}
            = {{ formatCents(finances.courtCostCents, currency) }}
          </small>
        </label>

        <label class="bm-field">
          <span>Extras / Shuttles ({{ currencySymbol }})</span>
          <input
            v-model="extraInput"
            type="text"
            inputmode="decimal"
            class="bm-input bm-mono"
            placeholder="0.00"
            @input="onExtraInput"
            @blur="syncInputsFromSession"
          />
        </label>

        <label class="bm-field bm-field-span">
          <span>Extras Note (optional)</span>
          <input
            type="text"
            class="bm-input"
            placeholder="e.g. 1 tube feather shuttles"
            :value="activeSession.extraCostNote"
            @input="updateActiveSession({ extraCostNote: ($event.target as HTMLInputElement).value })"
          />
        </label>
      </div>

      <div class="bm-rounding-block">
        <span class="bm-label-title">Per-Player Rounding</span>
        <div class="bm-segment" role="radiogroup" aria-label="Rounding mode">
          <button
            v-for="opt in roundingOptions"
            :key="opt.value"
            type="button"
            role="radio"
            class="bm-segment-btn"
            :aria-checked="activeSession.roundingMode === opt.value"
            :class="{ active: activeSession.roundingMode === opt.value }"
            @click="setRoundingMode(opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- Breakdown -->
    <div class="bm-card">
      <div class="bm-card-head">
        <h2>Financial Summary</h2>
      </div>

      <dl class="bm-ledger">
        <div class="bm-ledger-row">
          <dt>
            Court Fee ({{ finances.courtCount }} {{ finances.courtCount === 1 ? 'court' : 'courts' }} × {{ formatCents(finances.costPerCourtCents, currency) }})
          </dt>
          <dd class="bm-mono">{{ formatCents(finances.courtCostCents, currency) }}</dd>
        </div>
        <div v-if="activeSession.extraCostCents > 0" class="bm-ledger-row">
          <dt>Extras {{ activeSession.extraCostNote ? `(${activeSession.extraCostNote})` : '' }}</dt>
          <dd class="bm-mono">{{ formatCents(activeSession.extraCostCents, currency) }}</dd>
        </div>
        <div class="bm-ledger-row bm-ledger-strong">
          <dt>Total Session Cost</dt>
          <dd class="bm-mono">{{ formatCents(finances.totalCostCents, currency) }}</dd>
        </div>
        <div class="bm-ledger-row">
          <dt>Total Shares ({{ finances.playerCount }} players)</dt>
          <dd class="bm-mono">{{ finances.totalShares }}</dd>
        </div>
        <div class="bm-ledger-row">
          <dt>Cost per 1× Share</dt>
          <dd class="bm-mono bm-accent">{{ formatCents(finances.costPerShareCents, currency) }}</dd>
        </div>
        <div v-if="finances.roundingDeltaCents !== 0" class="bm-ledger-row">
          <dt>Rounding Difference</dt>
          <dd class="bm-mono">
            {{ finances.roundingDeltaCents > 0 ? '+' : '' }}{{ formatCents(finances.roundingDeltaCents, currency) }}
          </dd>
        </div>
        <div class="bm-ledger-row">
          <dt>Collected ({{ finances.paidCount }} paid)</dt>
          <dd class="bm-mono bm-emerald">{{ formatCents(finances.collectedCents, currency) }}</dd>
        </div>
        <div class="bm-ledger-row bm-ledger-strong">
          <dt>Outstanding ({{ finances.unpaidCount }} unpaid)</dt>
          <dd class="bm-mono" :class="{ 'bm-warn': finances.outstandingCents > 0 }">
            {{ formatCents(finances.outstandingCents, currency) }}
          </dd>
        </div>
      </dl>
    </div>

    <!-- Settlement Status -->
    <div class="bm-card">
      <div class="bm-card-head">
        <div>
          <h2>Settlement Status</h2>
          <p class="bm-hint">Individual payments and reminders are managed in Session &amp; Players.</p>
        </div>
        <span
          v-if="activeSession.players.length > 0"
          class="bm-status-pill bm-mono"
          :class="unpaidPlayers.length === 0 ? 'settled' : 'pending'"
        >
          {{ unpaidPlayers.length === 0 ? 'Settled' : `${unpaidPlayers.length} unpaid` }}
        </span>
      </div>

      <div v-if="activeSession.players.length === 0" class="bm-empty">
        <p class="bm-empty-text">No players in this session yet. Add players to split costs and track payments.</p>
        <button
          type="button"
          class="bm-btn bm-btn-primary bm-btn-sm"
          @click="emit('go-players')"
        >
          Add players in Session →
        </button>
      </div>

      <div v-else-if="unpaidPlayers.length === 0" class="bm-settled">
        <svg
          class="bm-callout-icon"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
        <span>
          Everyone in this session has paid. Outstanding balance is {{ formatCents(0, currency) }}.
        </span>
      </div>

      <div v-else class="bm-settlement-callout">
        <div class="bm-settlement-top">
          <div class="bm-settlement-summary">
            <svg
              class="bm-callout-icon"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <strong class="bm-settlement-title">
              {{ unpaidPlayers.length }} {{ unpaidPlayers.length === 1 ? 'player' : 'players' }} unpaid
            </strong>
          </div>
          <span class="bm-mono bm-settlement-outstanding">
            {{ formatCents(finances.outstandingCents, currency) }} outstanding
          </span>
        </div>

        <div class="bm-progress-row">
          <div
            class="bm-progress-track"
            role="progressbar"
            :aria-valuenow="paidPercent"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-label="`${finances.paidCount} of ${finances.playerCount} players paid`"
          >
            <div class="bm-progress-fill" :style="{ width: `${paidPercent}%` }" />
          </div>
          <span class="bm-progress-label bm-mono">
            {{ finances.paidCount }}/{{ finances.playerCount }} paid
          </span>
        </div>

        <div class="bm-settlement-footer">
          <p class="bm-waiting-line">
            <span class="bm-waiting-label">Waiting on:</span>
            <span class="bm-waiting-names">{{ unpaidNamesPreview }}</span>
          </p>
          <button
            type="button"
            class="bm-btn bm-btn-primary bm-btn-sm bm-settlement-cta"
            @click="emit('go-players')"
          >
            Manage payments in Session →
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useBadmintonStore } from '~/composables/useBadmintonStore'
import type { RoundingMode } from '~/types/badminton'
import {
  formatCents,
  formatCentsForInput,
  getCurrencySymbol,
  isZeroDecimalCurrency,
  parseCurrencyToCents
} from '~/utils/badminton/finance'

const emit = defineEmits<{
  'go-players': []
}>()

const {
  activeSession,
  organizer,
  finances,
  updateActiveSession,
  setRoundingMode
} = useBadmintonStore()

const currency = computed(() => organizer.value.defaultCurrency || 'EUR')
const currencySymbol = computed(() => getCurrencySymbol(currency.value))

const roundingOptions = computed<{ value: RoundingMode; label: string }[]>(() => {
  if (isZeroDecimalCurrency(currency.value)) {
    return [
      { value: 'exact', label: `Exact ${currencySymbol.value}1` },
      { value: 'ceil-10c', label: `Round up ${currencySymbol.value}100` },
      { value: 'ceil-50c', label: `Round up ${currencySymbol.value}500` }
    ]
  }
  return [
    { value: 'exact', label: 'Exact cent' },
    { value: 'ceil-10c', label: `Round up ${currencySymbol.value}0.10` },
    { value: 'ceil-50c', label: `Round up ${currencySymbol.value}0.50` }
  ]
})

const costPerCourtInput = ref('')
const extraInput = ref('')

function syncInputsFromSession() {
  costPerCourtInput.value = formatCentsForInput(activeSession.value.costPerCourtCents, currency.value)
  extraInput.value = formatCentsForInput(activeSession.value.extraCostCents, currency.value)
}

watch(
  () => [activeSession.value.id, activeSession.value.costPerCourtCents, activeSession.value.extraCostCents, currency.value] as const,
  ([newId, , , newCurrency], oldValues) => {
    const oldId = oldValues?.[0]
    const oldCurrency = oldValues?.[3]
    if (
      newId !== oldId ||
      newCurrency !== oldCurrency ||
      (costPerCourtInput.value === '' && activeSession.value.costPerCourtCents > 0) ||
      (extraInput.value === '' && activeSession.value.extraCostCents > 0)
    ) {
      syncInputsFromSession()
    }
  },
  { immediate: true }
)

function onCostPerCourtInput() {
  updateActiveSession({ costPerCourtCents: parseCurrencyToCents(costPerCourtInput.value) })
}

function onExtraInput() {
  updateActiveSession({ extraCostCents: parseCurrencyToCents(extraInput.value) })
}

const unpaidPlayers = computed(() => activeSession.value.players.filter((p) => !p.paid))

const paidPercent = computed(() => {
  if (finances.value.playerCount === 0) return 0
  return Math.round((finances.value.paidCount / finances.value.playerCount) * 100)
})

const MAX_PREVIEW_NAMES = 5
const unpaidNamesPreview = computed(() => {
  const names = unpaidPlayers.value.map((p) => p.name)
  if (names.length <= MAX_PREVIEW_NAMES) {
    return names.join(', ')
  }
  const visible = names.slice(0, MAX_PREVIEW_NAMES).join(', ')
  return `${visible} +${names.length - MAX_PREVIEW_NAMES} more`
})
</script>

<style scoped>
.bm-rounding-block {
  margin-top: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.bm-cost-helper {
  font-size: 0.76rem;
  color: var(--text-muted);
  margin-top: 0.2rem;
}

.bm-label-title {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--text-muted);
}

.bm-segment {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
}

.bm-segment-btn {
  padding: 0.55rem 0.65rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-secondary);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: all var(--transition-fast);
}

.bm-segment-btn.active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

.bm-ledger {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.bm-ledger-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  font-size: 0.92rem;
  color: var(--text-secondary);
}

.bm-ledger-strong {
  padding-top: 0.55rem;
  border-top: 1px solid var(--border-color);
  font-weight: 700;
  color: var(--text-primary);
}

.bm-accent {
  color: var(--accent);
}

.bm-emerald {
  color: var(--status-success);
}

.bm-warn {
  color: var(--status-warn);
}

.bm-status-pill {
  flex-shrink: 0;
  font-size: 0.75rem;
  font-weight: 700;
  padding: 0.2rem 0.55rem;
  border-radius: var(--radius-full);
  border: 1px solid transparent;
}

.bm-status-pill.settled {
  background: var(--status-success-soft);
  border-color: var(--status-success-border);
  color: var(--status-success);
}

.bm-status-pill.pending {
  background: var(--status-warn-soft);
  border-color: var(--status-warn-border);
  color: var(--status-warn);
}

.bm-callout-icon {
  flex-shrink: 0;
}

.bm-settled {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.9rem 1rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--status-success-border);
  background: var(--status-success-soft);
  color: var(--status-success);
  font-weight: 600;
  font-size: 0.9rem;
}

.bm-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
  padding: 1.25rem 1rem;
  text-align: center;
  color: var(--text-muted);
  border: 1px dashed var(--border-color);
  border-radius: var(--radius-sm);
  font-size: 0.9rem;
}

.bm-empty-text {
  margin: 0;
}

.bm-settlement-callout {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.95rem 1rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--status-warn-border);
  background: var(--status-warn-soft);
}

.bm-settlement-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.45rem 0.75rem;
}

.bm-settlement-summary {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--status-warn);
}

.bm-settlement-title {
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--text-primary);
}

.bm-settlement-outstanding {
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--status-warn);
}

.bm-progress-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.bm-progress-track {
  flex: 1;
  height: 7px;
  border-radius: var(--radius-full);
  background: var(--bg-card);
  overflow: hidden;
  border: 1px solid var(--status-warn-border);
}

.bm-progress-fill {
  height: 100%;
  background: var(--status-success);
  transition: width var(--transition-fast);
}

.bm-progress-label {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-secondary);
  white-space: nowrap;
}

.bm-settlement-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.65rem 0.9rem;
  padding-top: 0.65rem;
  border-top: 1px solid var(--status-warn-border);
}

.bm-waiting-line {
  margin: 0;
  font-size: 0.86rem;
  color: var(--text-secondary);
  min-width: 0;
  flex: 1 1 200px;
}

.bm-waiting-label {
  font-weight: 700;
  color: var(--text-primary);
  margin-right: 0.35rem;
}

.bm-waiting-names {
  word-break: break-word;
}

.bm-settlement-cta {
  flex-shrink: 0;
}

@media (max-width: 520px) {
  .bm-segment {
    grid-template-columns: 1fr;
  }

  .bm-settlement-cta {
    width: 100%;
  }
}
</style>
