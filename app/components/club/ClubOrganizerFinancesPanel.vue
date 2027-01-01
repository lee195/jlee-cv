<template>
  <div v-if="!session" class="club-card">
    <p class="club-muted">Select or create a session first to manage finances.</p>
  </div>

  <div v-else class="club-stack">
    <!-- Cost Inputs -->
    <section class="club-card club-stack">
      <div class="club-card-header" style="margin-bottom: 0">
        <div>
          <h2 class="club-card-title">Session Costs ({{ session.currency }})</h2>
          <p class="club-card-subtitle">
            {{ session.finances.courtCount }} court(s) calculated from {{ session.finances.confirmedSlots }} confirmed spot(s).
          </p>
        </div>
      </div>

      <form class="club-stack" @submit.prevent="saveCosts">
        <div class="club-grid-3">
          <label class="club-field">
            <span class="club-label">Cost per court ({{ session.currency }})</span>
            <input v-model="costPerCourtInput" class="club-input" type="text" inputmode="decimal" placeholder="24.00" />
          </label>

          <label class="club-field">
            <span class="club-label">Extra costs (shuttles, etc.)</span>
            <input v-model="extraCostInput" class="club-input" type="text" inputmode="decimal" placeholder="0.00" />
          </label>

          <label class="club-field">
            <span class="club-label">Rounding</span>
            <select v-model="roundingMode" class="club-select">
              <option value="exact">Exact</option>
              <option value="ceil-10c">Round up (0.10 / ₩100)</option>
              <option value="ceil-50c">Round up (0.50 / ₩500)</option>
            </select>
          </label>
        </div>

        <div class="club-row-between">
          <label class="club-field" style="flex: 1; min-width: 200px">
            <span class="club-label">Extra cost note (optional)</span>
            <input v-model="extraCostNote" class="club-input" type="text" placeholder="Feather shuttles" maxlength="200" />
          </label>

          <button type="submit" class="club-btn club-btn-accent club-btn-sm" :disabled="busy" style="align-self: flex-end">
            {{ busy ? 'Saving…' : 'Update Costs' }}
          </button>
        </div>
      </form>
    </section>

    <!-- KPI Summary -->
    <section class="club-kpi-grid">
      <div class="club-card club-kpi">
        <span class="club-label">Total Cost</span>
        <strong class="club-kpi-val">{{ formatCents(session.finances.totalCostCents, session.currency) }}</strong>
        <span class="club-muted">{{ session.finances.courtCount }} court(s) + extra</span>
      </div>
      <div class="club-card club-kpi">
        <span class="club-label">Per Share (×1)</span>
        <strong class="club-kpi-val">{{ formatCents(session.finances.costPerShareCents, session.currency) }}</strong>
        <span class="club-muted">{{ session.finances.totalShares }} total share(s)</span>
      </div>
      <div class="club-card club-kpi">
        <span class="club-label">Collected</span>
        <strong class="club-kpi-val club-val-success">{{ formatCents(session.finances.collectedCents, session.currency) }}</strong>
        <span class="club-muted">{{ session.finances.paidCount }} / {{ session.finances.confirmedSignupCount }} paid</span>
      </div>
      <div class="club-card club-kpi">
        <span class="club-label">Outstanding</span>
        <strong class="club-kpi-val" :class="session.finances.outstandingCents > 0 ? 'club-val-warn' : ''">
          {{ formatCents(session.finances.outstandingCents, session.currency) }}
        </strong>
        <span class="club-muted">{{ session.finances.unpaidCount }} unpaid</span>
      </div>
    </section>

    <!-- Settlement Ledger -->
    <section class="club-card club-stack">
      <div class="club-row-between">
        <div>
          <h2 class="club-card-title">Settlement Status</h2>
          <p class="club-card-subtitle">
            Only confirmed players are billed. Set status to <strong>finalized</strong> so participants can see their owed share on <code>/club</code>.
          </p>
        </div>
        <button
          v-if="session.status !== 'finalized'"
          type="button"
          class="club-btn club-btn-primary club-btn-sm"
          :disabled="busy"
          @click="$emit('patch-session', session.id, { status: 'finalized' })"
        >
          Finalize Session
        </button>
      </div>

      <div v-if="confirmedSignups.length === 0" class="club-muted">
        No confirmed players in this session yet.
      </div>

      <div v-else class="club-stack" style="gap: 0.45rem">
        <div v-for="s in confirmedSignups" :key="s.id" class="club-ledger-row">
          <label class="club-ledger-left">
            <input
              type="checkbox"
              :checked="s.paid"
              :disabled="busy"
              @change="$emit('patch-signup', session.id, s.id, { paid: ($event.target as HTMLInputElement).checked })"
            />
            <span>
              <strong>{{ s.displayName }}</strong>
              <span v-if="s.guestCount > 0" class="club-muted"> (+{{ s.guestCount }})</span>
              <span v-if="s.effectiveShares !== 1" class="club-muted"> · ×{{ s.effectiveShares }}</span>
            </span>
          </label>
          <div class="club-row">
            <span class="club-mono" style="font-weight: 700">
              {{ formatCents(s.owedCents, session.currency) }}
            </span>
            <span class="club-pill" :class="s.paid ? 'club-pill-success' : 'club-pill-warn'">
              {{ s.paid ? 'Paid' : 'Unpaid' }}
            </span>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ClubSessionOrganiserDto } from '../../../shared/types/club'
import type { ClubRoundingMode } from '../../../server/db/schema'
import {
  formatCents,
  formatCentsForInput,
  isZeroDecimalCurrency,
  parseCurrencyToCents
} from '~/utils/badminton/finance'

const props = defineProps<{
  session: ClubSessionOrganiserDto | null
  busy: boolean
}>()

const emit = defineEmits<{
  'patch-session': [id: string, patch: Record<string, unknown>]
  'patch-signup': [sessionId: string, signupId: string, patch: Record<string, unknown>]
}>()

const costPerCourtInput = ref('')
const extraCostInput = ref('')
const extraCostNote = ref('')
const roundingMode = ref<ClubRoundingMode>('exact')

watch(
  () => props.session,
  (s) => {
    if (!s) return
    costPerCourtInput.value = formatCentsForInput(s.costPerCourtCents, s.currency)
    extraCostInput.value = formatCentsForInput(s.extraCostCents, s.currency)
    extraCostNote.value = s.extraCostNote
    roundingMode.value = s.roundingMode
  },
  { immediate: true }
)

const confirmedSignups = computed(() =>
  (props.session?.signups ?? []).filter((s) => s.state === 'confirmed')
)

function parseInputForCurrency(raw: string, currency: string): number {
  const cents = parseCurrencyToCents(raw)
  if (!isZeroDecimalCurrency(currency)) return cents
  // parseCurrencyToCents multiplies by 100, which already matches our ×100 KRW integer storage
  return cents
}

function saveCosts() {
  if (!props.session) return
  emit('patch-session', props.session.id, {
    costPerCourtCents: parseInputForCurrency(costPerCourtInput.value, props.session.currency),
    extraCostCents: parseInputForCurrency(extraCostInput.value, props.session.currency),
    extraCostNote: extraCostNote.value,
    roundingMode: roundingMode.value
  })
}
</script>

<style scoped>
.club-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem;
}

.club-kpi {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.9rem 1rem;
}

.club-kpi-val {
  font-size: 1.2rem;
  font-weight: 800;
  font-family: var(--font-heading);
}

.club-val-success {
  color: var(--status-success);
}

.club-val-warn {
  color: var(--status-warn);
}

.club-ledger-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.55rem 0.75rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-secondary);
}

.club-ledger-left {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  cursor: pointer;
}

@media (max-width: 680px) {
  .club-kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
