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

    <!-- Outstanding Quick Settlement -->
    <div class="bm-card">
      <div class="bm-card-head">
        <h2>Outstanding Payments</h2>
        <span class="bm-mono bm-hint">{{ unpaidPlayers.length }} remaining</span>
      </div>

      <div v-if="activeSession.players.length === 0" class="bm-empty">
        Add players in the Session tab to track individual payments.
      </div>

      <div v-else-if="unpaidPlayers.length === 0" class="bm-settled">
        Everyone in this session has paid. Outstanding balance is {{ formatCents(0, currency) }}.
      </div>

      <ul v-else class="bm-unpaid-list">
        <li v-for="player in unpaidPlayers" :key="player.id" class="bm-unpaid-row">
          <div>
            <strong>{{ player.name }}</strong>
            <span v-if="player.shares !== 1" class="bm-share-pill">×{{ player.shares }}</span>
            <div class="bm-mono bm-unpaid-amt">
              {{ formatCents(finances.playerAmounts[player.id] ?? 0, currency) }}
            </div>
          </div>
          <div class="bm-unpaid-actions">
            <button
              type="button"
              class="bm-btn bm-btn-secondary bm-btn-sm"
              @click="onCopyReminder(player)"
            >
              Copy reminder
            </button>
            <button
              type="button"
              class="bm-btn bm-btn-primary bm-btn-sm"
              @click="togglePlayerPaid(player.id)"
            >
              Mark paid
            </button>
          </div>
        </li>
      </ul>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useBadmintonStore } from '~/composables/useBadmintonStore'
import type { PlayerEntry, RoundingMode } from '~/types/badminton'
import {
  formatCents,
  formatCentsForInput,
  getCurrencySymbol,
  parseCurrencyToCents
} from '~/utils/badminton/finance'
import { renderIndividualReminder } from '~/utils/badminton/templates'

const emit = defineEmits<{
  copy: [text: string, label: string]
}>()

const {
  activeSession,
  organizer,
  templates,
  finances,
  updateActiveSession,
  setRoundingMode,
  togglePlayerPaid
} = useBadmintonStore()

const currency = computed(() => organizer.value.defaultCurrency || 'EUR')
const currencySymbol = computed(() => getCurrencySymbol(currency.value))

const roundingOptions = computed<{ value: RoundingMode; label: string }[]>(() => [
  { value: 'exact', label: 'Exact cent' },
  { value: 'ceil-10c', label: `Round up ${currencySymbol.value}0.10` },
  { value: 'ceil-50c', label: `Round up ${currencySymbol.value}0.50` }
])

const costPerCourtInput = ref('')
const extraInput = ref('')

function syncInputsFromSession() {
  costPerCourtInput.value = formatCentsForInput(activeSession.value.costPerCourtCents)
  extraInput.value = formatCentsForInput(activeSession.value.extraCostCents)
}

watch(
  () => [activeSession.value.id, activeSession.value.costPerCourtCents, activeSession.value.extraCostCents] as const,
  ([newId], oldValues) => {
    const oldId = oldValues?.[0]
    if (newId !== oldId || (costPerCourtInput.value === '' && activeSession.value.costPerCourtCents > 0)) {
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

function onCopyReminder(player: PlayerEntry) {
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

.bm-settled {
  padding: 1rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--status-success-border);
  background: var(--status-success-soft);
  color: var(--status-success);
  font-weight: 600;
  font-size: 0.9rem;
}

.bm-empty {
  padding: 1.25rem;
  text-align: center;
  color: var(--text-muted);
  border: 1px dashed var(--border-color);
  border-radius: var(--radius-sm);
  font-size: 0.9rem;
}

.bm-unpaid-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.bm-unpaid-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 0.7rem 0.85rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-secondary);
}

.bm-share-pill {
  margin-left: 0.4rem;
  font-size: 0.75rem;
  font-family: var(--font-mono);
  color: var(--text-muted);
}

.bm-unpaid-amt {
  font-size: 0.88rem;
  color: var(--status-warn);
  font-weight: 700;
  margin-top: 0.1rem;
}

.bm-unpaid-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

@media (max-width: 520px) {
  .bm-segment {
    grid-template-columns: 1fr;
  }
}
</style>
