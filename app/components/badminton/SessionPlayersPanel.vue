<template>
  <section class="bm-stack" aria-label="Session and attending players">
    <!-- Quick Finance Summary Strip -->
    <div class="bm-card bm-summary-card">
      <div class="bm-summary-grid">
        <div class="bm-stat">
          <span class="bm-stat-label">Total Cost</span>
          <strong class="bm-stat-value">{{
            formatCents(finances.totalCostCents, currency)
          }}</strong>
        </div>
        <div class="bm-stat">
          <span class="bm-stat-label">Per Share</span>
          <strong class="bm-stat-value bm-accent">{{
            formatCents(finances.costPerShareCents, currency)
          }}</strong>
        </div>
        <div class="bm-stat">
          <span class="bm-stat-label">Collected</span>
          <strong class="bm-stat-value bm-emerald">{{
            formatCents(finances.collectedCents, currency)
          }}</strong>
        </div>
        <div class="bm-stat">
          <span class="bm-stat-label">Outstanding</span>
          <strong
            class="bm-stat-value"
            :class="{ 'bm-warn': finances.outstandingCents > 0 }"
          >
            {{ formatCents(finances.outstandingCents, currency) }}
          </strong>
        </div>
      </div>

      <div class="bm-progress-row">
        <div
          class="bm-progress-track"
          role="progressbar"
          :aria-valuenow="paidPercent"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div class="bm-progress-fill" :style="{ width: `${paidPercent}%` }" />
        </div>
        <span class="bm-progress-label">
          {{ finances.paidCount }}/{{ finances.playerCount }} paid
        </span>
      </div>
    </div>

    <!-- Session Details -->
    <div class="bm-card">
      <div class="bm-card-head">
        <h2>Session Details</h2>
        <button
          type="button"
          class="bm-btn bm-btn-secondary bm-btn-sm"
          @click="duplicateActiveForNextWeek"
        >
          + Next week (+7d)
        </button>
      </div>

      <div class="bm-form-grid">
        <label class="bm-field">
          <span>Date</span>
          <input
            type="date"
            class="bm-input"
            :value="activeSession.date"
            @input="
              updateActiveSession({
                date: ($event.target as HTMLInputElement).value,
              })
            "
          />
        </label>

        <div class="bm-field bm-courts-field">
          <span>Required Courts</span>
          <div class="bm-courts-box" aria-live="polite">
            <div class="bm-courts-top">
              <strong class="bm-courts-count">
                {{ courtCalculation.courtCount }}
                {{ courtCalculation.courtCount === 1 ? "court" : "courts" }}
              </strong>
              <span class="bm-courts-formula">{{ courtsBreakdownText }}</span>
            </div>

            <label
              class="bm-courts-check"
              :class="{ disabled: !courtCalculation.canAddExtraCourt }"
            >
              <input
                type="checkbox"
                :checked="courtCalculation.extraCourtApplied"
                :disabled="!courtCalculation.canAddExtraCourt"
                @change="
                  setExtraCourtForRemainder(
                    ($event.target as HTMLInputElement).checked,
                  )
                "
              />
              <span v-if="courtCalculation.canAddExtraCourt">
                +1 court for {{ courtCalculation.leftoverPlayers }} leftover
                players
              </span>
              <span v-else> +1 court (optional for 2–3 leftover players) </span>
            </label>
          </div>
        </div>

        <label class="bm-field">
          <span>Start</span>
          <input
            type="time"
            class="bm-input"
            :value="activeSession.startTime"
            @input="
              updateActiveSession({
                startTime: ($event.target as HTMLInputElement).value,
              })
            "
          />
        </label>

        <label class="bm-field">
          <span>End</span>
          <input
            type="time"
            class="bm-input"
            :value="activeSession.endTime"
            @input="
              updateActiveSession({
                endTime: ($event.target as HTMLInputElement).value,
              })
            "
          />
        </label>

        <label class="bm-field bm-field-span">
          <span>Venue / Hall</span>
          <input
            type="text"
            class="bm-input"
            placeholder="e.g. Sportcenter Beispiel"
            :value="activeSession.venueName"
            @input="
              updateActiveSession({
                venueName: ($event.target as HTMLInputElement).value,
              })
            "
          />
        </label>

        <label class="bm-field bm-field-span">
          <span>Session Label (optional)</span>
          <input
            type="text"
            class="bm-input"
            placeholder="e.g. Thursday Doubles"
            :value="activeSession.title"
            @input="
              updateActiveSession({
                title: ($event.target as HTMLInputElement).value,
              })
            "
          />
        </label>
      </div>
    </div>

    <!-- Attending Players -->
    <div class="bm-card">
      <div class="bm-card-head">
        <div>
          <h2>Attending Players ({{ finances.playerCount }})</h2>
          <p class="bm-hint">
            Add one name or paste a comma/line-separated signup list.
          </p>
        </div>
        <span class="bm-courts-pill">
          {{ courtCalculation.courtCount }}
          {{ courtCalculation.courtCount === 1 ? "court" : "courts" }}
        </span>
      </div>

      <form class="bm-add-row" @submit.prevent="onAddPlayers">
        <input
          v-model="playerInput"
          type="text"
          class="bm-input"
          placeholder="Player name (or paste: Minji, Alex, Soo)"
          aria-label="Add player name"
        />
        <button type="submit" class="bm-btn bm-btn-primary">Add</button>
      </form>

      <!-- Saved Regulars Quick-Add Chips -->
      <div v-if="availableRegulars.length > 0" class="bm-regulars">
        <span class="bm-regulars-label">Quick add regulars:</span>
        <div class="bm-chips">
          <button
            v-for="name in availableRegulars"
            :key="name"
            type="button"
            class="bm-chip"
            @click="addPlayer(name)"
          >
            + {{ name }}
          </button>
        </div>
      </div>

      <!-- Organizer Excluded Notice -->
      <div v-if="!hasOrganizerInSession" class="bm-org-excluded-bar">
        <span>Organizer is removed from this session.</span>
        <button
          type="button"
          class="bm-btn bm-btn-secondary bm-btn-xs"
          @click="includeOrganizerInActiveSession"
        >
          + Include organizer
        </button>
      </div>

      <!-- Empty State -->
      <div v-if="activeSession.players.length === 0" class="bm-empty">
        No players added yet. Add attending players above to split session
        costs.
      </div>

      <!-- Player Roster -->
      <ul v-else class="bm-player-list">
        <li
          v-for="player in activeSession.players"
          :key="player.id"
          class="bm-player-row"
          :class="{ paid: player.paid }"
        >
          <button
            type="button"
            class="bm-paid-toggle"
            :class="{ checked: player.paid }"
            :aria-pressed="player.paid"
            :aria-label="
              player.paid
                ? `Mark ${player.name} as unpaid`
                : `Mark ${player.name} as paid`
            "
            @click="togglePlayerPaid(player.id)"
          >
            <svg
              v-if="player.paid"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="3"
              aria-hidden="true"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </button>

          <div class="bm-player-info">
            <div class="bm-player-name-line">
              <span class="bm-player-name">{{ player.name }}</span>
              <span v-if="player.isOrganizer" class="bm-tag">Organizer</span>
            </div>
            <div class="bm-player-sub">
              <span class="bm-player-amount">
                {{
                  formatCents(finances.playerAmounts[player.id] ?? 0, currency)
                }}
              </span>
              <span class="bm-player-status" :class="{ paid: player.paid }">
                {{ player.paid ? "Paid" : "Unpaid" }}
              </span>
            </div>
          </div>

          <div class="bm-player-controls">
            <div class="bm-stepper" aria-label="Cost shares">
              <button
                type="button"
                class="bm-step-btn"
                :disabled="player.shares <= 0.5"
                :aria-label="`Decrease shares for ${player.name}`"
                @click="setPlayerShares(player.id, player.shares - 0.5)"
              >
                −
              </button>
              <span class="bm-step-val">×{{ player.shares }}</span>
              <button
                type="button"
                class="bm-step-btn"
                :disabled="player.shares >= 10"
                :aria-label="`Increase shares for ${player.name}`"
                @click="setPlayerShares(player.id, player.shares + 0.5)"
              >
                +
              </button>
            </div>

            <button
              v-if="!player.paid"
              type="button"
              class="bm-btn bm-btn-secondary bm-btn-xs"
              :title="`Copy payment reminder for ${player.name}`"
              @click="onCopyReminder(player)"
            >
              Remind
            </button>

            <template v-if="player.isOrganizer">
              <button
                v-if="!confirmRemoveOrganizer"
                type="button"
                class="bm-btn bm-btn-danger-ghost bm-btn-xs"
                @click="confirmRemoveOrganizer = true"
              >
                Leave session
              </button>
              <div v-else class="bm-inline-confirm">
                <span class="bm-confirm-text">Remove organizer?</span>
                <button
                  type="button"
                  class="bm-btn bm-btn-danger bm-btn-xs"
                  @click="onConfirmRemoveOrganizer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  class="bm-btn bm-btn-secondary bm-btn-xs"
                  @click="confirmRemoveOrganizer = false"
                >
                  Cancel
                </button>
              </div>
            </template>

            <button
              v-else
              type="button"
              class="bm-remove-btn"
              :aria-label="`Remove ${player.name}`"
              @click="removePlayer(player.id)"
            >
              ×
            </button>
          </div>
        </li>
      </ul>

      <!-- Bulk Actions -->
      <div v-if="activeSession.players.length > 0" class="bm-bulk-bar">
        <div class="bm-bulk-left">
          <button
            v-if="finances.unpaidCount > 0"
            type="button"
            class="bm-btn bm-btn-secondary bm-btn-sm"
            @click="markAllPlayersPaid(true)"
          >
            Mark all paid
          </button>
          <button
            v-else
            type="button"
            class="bm-btn bm-btn-secondary bm-btn-sm"
            @click="markAllPlayersPaid(false)"
          >
            Mark all unpaid
          </button>
        </div>

        <div v-if="otherPlayerCount > 0" class="bm-bulk-right">
          <template v-if="!confirmClear">
            <button
              type="button"
              class="bm-btn bm-btn-danger-ghost bm-btn-sm"
              @click="confirmClear = true"
            >
              Clear all players
            </button>
          </template>
          <template v-else>
            <span class="bm-confirm-text">
              Remove {{ otherPlayerCount }}
              {{ hasOrganizerInSession ? "other" : "" }}
              {{ otherPlayerCount === 1 ? "player" : "players" }}?{{
                hasOrganizerInSession ? " (Organizer stays)" : ""
              }}
            </span>
            <button
              type="button"
              class="bm-btn bm-btn-danger bm-btn-sm"
              @click="onConfirmClearAll"
            >
              Yes, clear
            </button>
            <button
              type="button"
              class="bm-btn bm-btn-secondary bm-btn-sm"
              @click="confirmClear = false"
            >
              Cancel
            </button>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from "vue";
  import { useBadmintonStore } from "~/composables/useBadmintonStore";
  import type { PlayerEntry } from "~/types/badminton";
  import { formatCents } from "~/utils/badminton/finance";
  import { renderIndividualReminder } from "~/utils/badminton/templates";

  const emit = defineEmits<{
    copy: [text: string, label: string];
  }>();

  const {
    activeSession,
    organizer,
    regulars,
    templates,
    finances,
    courtCalculation,
    updateActiveSession,
    setExtraCourtForRemainder,
    duplicateActiveForNextWeek,
    addPlayer,
    addPlayersFromInput,
    removePlayer,
    removeOrganizerFromSession,
    includeOrganizerInActiveSession,
    clearAllPlayers,
    togglePlayerPaid,
    setPlayerShares,
    markAllPlayersPaid,
  } = useBadmintonStore();

  const playerInput = ref("");
  const confirmClear = ref(false);
  const confirmRemoveOrganizer = ref(false);

  const currency = computed(() => organizer.value.defaultCurrency || "EUR");

  const hasOrganizerInSession = computed(() =>
    activeSession.value.players.some((p) => p.isOrganizer),
  );

  const otherPlayerCount = computed(
    () => activeSession.value.players.filter((p) => !p.isOrganizer).length,
  );

  const paidPercent = computed(() => {
    if (finances.value.playerCount === 0) return 0;
    return Math.round(
      (finances.value.paidCount / finances.value.playerCount) * 100,
    );
  });

  const availableRegulars = computed(() => {
    const existing = new Set(
      activeSession.value.players.map((p) => p.name.toLowerCase()),
    );
    return regulars.value.filter((name) => !existing.has(name.toLowerCase()));
  });

  const courtsBreakdownText = computed(() => {
    const { playerCount, baseCourts, leftoverPlayers } = courtCalculation.value;
    if (playerCount === 0) return "1 per 4 players";
    if (leftoverPlayers === 0) return `${baseCourts} × 4 players`;
    if (baseCourts === 0) return `${leftoverPlayers} leftover`;
    return `${baseCourts} × 4 + ${leftoverPlayers} leftover`;
  });

  watch(
    () => activeSession.value.id,
    () => {
      confirmClear.value = false;
      confirmRemoveOrganizer.value = false;
    },
  );

  function onAddPlayers() {
    if (!playerInput.value.trim()) return;
    addPlayersFromInput(playerInput.value);
    playerInput.value = "";
  }

  function onConfirmClearAll() {
    clearAllPlayers();
    confirmClear.value = false;
  }

  function onConfirmRemoveOrganizer() {
    removeOrganizerFromSession();
    confirmRemoveOrganizer.value = false;
  }

  function onCopyReminder(player: PlayerEntry) {
    const amount = finances.value.playerAmounts[player.id] ?? 0;
    const text = renderIndividualReminder(
      activeSession.value,
      player,
      amount,
      organizer.value,
      templates.value,
    );
    emit("copy", text, `Reminder for ${player.name}`);
  }
</script>

<style scoped>
  .bm-summary-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .bm-stat {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .bm-stat-label {
    font-size: 0.76rem;
    color: var(--text-muted);
    text-transform: uppercase;
    letter-spacing: 0.03em;
    font-weight: 600;
  }

  .bm-stat-value {
    font-family: var(--font-mono);
    font-size: 1.05rem;
    font-weight: 700;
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

  .bm-progress-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-top: 0.85rem;
  }

  .bm-progress-track {
    flex: 1;
    height: 7px;
    border-radius: var(--radius-full);
    background: var(--bg-secondary);
    overflow: hidden;
    border: 1px solid var(--border-color);
  }

  .bm-progress-fill {
    height: 100%;
    background: var(--accent);
    transition: width var(--transition-fast);
  }

  .bm-progress-label {
    font-size: 0.8rem;
    font-family: var(--font-mono);
    color: var(--text-muted);
    white-space: nowrap;
  }

  .bm-add-row {
    display: flex;
    gap: 0.5rem;
  }

  .bm-add-row .bm-input {
    flex: 1;
  }

  .bm-regulars {
    margin-top: 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .bm-regulars-label {
    font-size: 0.78rem;
    color: var(--text-muted);
    font-weight: 600;
  }

  .bm-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .bm-chip {
    padding: 0.3rem 0.65rem;
    border-radius: var(--radius-full);
    border: 1px solid var(--border-color);
    background: var(--bg-secondary);
    color: var(--text-secondary);
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
    transition:
      border-color var(--transition-fast),
      color var(--transition-fast);
  }

  .bm-chip:hover {
    border-color: var(--accent);
    color: var(--accent);
  }

  .bm-empty {
    margin-top: 1rem;
    padding: 1.5rem 1rem;
    text-align: center;
    color: var(--text-muted);
    border: 1px dashed var(--border-color);
    border-radius: var(--radius-sm);
    font-size: 0.9rem;
  }

  .bm-player-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    margin-top: 1rem;
  }

  .bm-player-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.65rem 0.75rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-color);
    background: var(--bg-secondary);
    transition: border-color var(--transition-fast);
  }

  .bm-player-row.paid {
    border-color: var(--status-success-border);
  }

  .bm-paid-toggle {
    width: 34px;
    height: 34px;
    border-radius: var(--radius-sm);
    border: 2px solid var(--border-color);
    background: var(--bg-card);
    color: var(--text-inverse);
    display: grid;
    place-items: center;
    cursor: pointer;
    flex-shrink: 0;
    transition: all var(--transition-fast);
  }

  .bm-paid-toggle.checked {
    background: var(--status-success);
    border-color: var(--status-success);
    color: var(--text-inverse);
  }

  .bm-player-info {
    flex: 1;
    min-width: 0;
  }

  .bm-player-name-line {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .bm-player-name {
    font-weight: 700;
    font-size: 0.95rem;
    word-break: break-word;
  }

  .bm-tag {
    font-size: 0.68rem;
    font-family: var(--font-mono);
    text-transform: uppercase;
    padding: 0.1rem 0.4rem;
    border-radius: var(--radius-full);
    border: 1px solid var(--border-accent);
    background: var(--accent-soft);
    color: var(--accent);
  }

  .bm-player-sub {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    margin-top: 0.15rem;
    font-size: 0.8rem;
  }

  .bm-player-amount {
    font-family: var(--font-mono);
    font-weight: 700;
    color: var(--text-secondary);
  }

  .bm-player-status {
    color: var(--status-warn);
    font-weight: 600;
  }

  .bm-player-status.paid {
    color: var(--status-success);
  }

  .bm-player-controls {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-shrink: 0;
  }

  .bm-stepper {
    display: inline-flex;
    align-items: center;
    border: 1px solid var(--border-color);
    border-radius: var(--radius-sm);
    background: var(--bg-card);
    overflow: hidden;
  }

  .bm-step-btn {
    width: 26px;
    height: 28px;
    border: none;
    background: transparent;
    color: var(--text-primary);
    font-size: 0.95rem;
    cursor: pointer;
  }

  .bm-step-btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  .bm-step-val {
    min-width: 2.3rem;
    text-align: center;
    font-family: var(--font-mono);
    font-size: 0.78rem;
    font-weight: 700;
  }

  .bm-remove-btn {
    width: 30px;
    height: 30px;
    border-radius: var(--radius-sm);
    border: 1px solid transparent;
    background: transparent;
    color: var(--text-muted);
    font-size: 1.2rem;
    line-height: 1;
    cursor: pointer;
  }

  .bm-remove-btn:hover {
    color: var(--status-danger);
    border-color: var(--status-danger-border);
  }

  .bm-bulk-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.65rem;
    margin-top: 1rem;
    padding-top: 0.9rem;
    border-top: 1px solid var(--border-color);
  }

  .bm-bulk-right {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .bm-confirm-text {
    font-size: 0.82rem;
    color: var(--status-danger);
    font-weight: 600;
  }

  .bm-org-excluded-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.85rem;
    padding: 0.6rem 0.8rem;
    border-radius: var(--radius-sm);
    border: 1px dashed var(--border-color);
    background: var(--bg-secondary);
    font-size: 0.84rem;
    color: var(--text-muted);
  }

  .bm-inline-confirm {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .bm-courts-box {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.55rem 0.75rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-color);
    background: var(--bg-secondary);
  }

  .bm-courts-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .bm-courts-count {
    font-family: var(--font-mono);
    font-size: 0.95rem;
    color: var(--accent);
  }

  .bm-courts-formula {
    font-size: 0.76rem;
    font-weight: 500;
    color: var(--text-muted);
  }

  .bm-courts-check {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .bm-courts-check.disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .bm-courts-pill {
    flex-shrink: 0;
    font-family: var(--font-mono);
    font-size: 0.8rem;
    font-weight: 700;
    padding: 0.25rem 0.6rem;
    border-radius: var(--radius-full);
    border: 1px solid var(--border-accent);
    background: var(--accent-soft);
    color: var(--accent);
  }

  @media (max-width: 640px) {
    .bm-summary-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .bm-player-row {
      flex-wrap: wrap;
    }

    .bm-player-controls {
      width: 100%;
      justify-content: flex-end;
      padding-top: 0.35rem;
      border-top: 1px solid var(--border-color);
    }
  }
</style>
