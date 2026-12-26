import { computed, effectScope, onMounted, ref, watch } from 'vue'
import type {
  BadmintonSession,
  BadmintonStoreState,
  OrganizerProfile,
  PlayerEntry,
  RoundingMode,
  TemplateLang,
  TemplatePreferences
} from '~/types/badminton'
import { calculateRequiredCourts } from '~/utils/badminton/courts'
import { calculateSessionFinances } from '~/utils/badminton/finance'
import {
  addDaysToIsoDate,
  clearStoreFromStorage,
  createDefaultStoreState,
  createNewSession,
  createOrganizerPlayer,
  createSsrPlaceholderStoreState,
  exportStoreToJson,
  generateLocalId,
  getOrganizerDisplayName,
  loadStoreFromStorage,
  parseImportedStoreJson,
  saveStoreToStorage
} from '~/utils/badminton/storage'

// Module-level reactive singleton shared across all /badminton components.
// Initialized deterministically so prerendered HTML matches initial client hydration;
// real localStorage data (or a fresh today-dated session) loads in onMounted.
const state = ref<BadmintonStoreState>(createSsrPlaceholderStoreState())
const isHydrated = ref(false)
const storageError = ref<string | null>(null)
let watcherRegistered = false

function touchSession(session: BadmintonSession) {
  session.updatedAt = new Date().toISOString()
}

function getBrowserStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function parsePlayerNamesInput(raw: string): string[] {
  return raw
    .split(/[\n,;]+/)
    .map((part) => part.replace(/^\s*(?:\d+[.)]\s*|[-*•]\s*)/, '').trim())
    .filter(Boolean)
}

export function useBadmintonStore() {
  if (typeof window !== 'undefined' && !watcherRegistered) {
    watcherRegistered = true
    const scope = effectScope(true)
    scope.run(() => {
      watch(
        state,
        (next) => {
          if (!isHydrated.value) return
          const result = saveStoreToStorage(getBrowserStorage(), next)
          storageError.value = result.ok ? null : result.error
        },
        { deep: true }
      )
    })
  }

  onMounted(() => {
    if (isHydrated.value) return
    state.value = loadStoreFromStorage(getBrowserStorage())
    isHydrated.value = true
  })

  const organizer = computed(() => state.value.organizer)
  const regulars = computed(() => state.value.regulars)
  const sessions = computed(() => state.value.sessions)
  const templates = computed(() => state.value.templates)

  const activeSession = computed<BadmintonSession>(() => {
    const found = state.value.sessions.find((s) => s.id === state.value.activeSessionId)
    if (found) return found
    return state.value.sessions[0]!
  })

  const finances = computed(() =>
    calculateSessionFinances(activeSession.value, state.value.organizer.defaultCurrency || 'EUR')
  )
  const courtCalculation = computed(() =>
    calculateRequiredCourts(
      activeSession.value.players.length,
      activeSession.value.extraCourtForRemainder
    )
  )

  const sessionSummaries = computed(() => {
    const currency = state.value.organizer.defaultCurrency || 'EUR'
    return state.value.sessions.map((session) => ({
      session,
      finances: calculateSessionFinances(session, currency)
    }))
  })

  const totalUnpaidCountAcrossSessions = computed(() =>
    sessionSummaries.value.reduce((sum, item) => sum + item.finances.unpaidCount, 0)
  )

  function selectSession(sessionId: string) {
    if (state.value.sessions.some((s) => s.id === sessionId)) {
      state.value.activeSessionId = sessionId
    }
  }

  function createSession(options: { copyPlayers?: boolean; dateOffsetDays?: number } = {}) {
    const current = activeSession.value
    const date = options.dateOffsetDays
      ? addDaysToIsoDate(current.date, options.dateOffsetDays)
      : undefined

    const now = new Date().toISOString()
    const copiedPlayers: PlayerEntry[] | undefined = options.copyPlayers
      ? current.players.map((p) => ({
          id: generateLocalId(),
          name: p.name,
          shares: p.shares,
          paid: p.isOrganizer,
          paidAt: p.isOrganizer ? now : null,
          isOrganizer: p.isOrganizer
        }))
      : undefined

    const next = createNewSession(state.value.organizer, {
      date,
      startTime: options.copyPlayers ? current.startTime : state.value.organizer.defaultStartTime,
      endTime: options.copyPlayers ? current.endTime : state.value.organizer.defaultEndTime,
      venueName: options.copyPlayers ? current.venueName : state.value.organizer.defaultVenueName,
      venueEmail: options.copyPlayers ? current.venueEmail : state.value.organizer.defaultVenueEmail,
      extraCourtForRemainder: options.copyPlayers ? current.extraCourtForRemainder : false,
      costPerCourtCents: options.copyPlayers
        ? current.costPerCourtCents
        : state.value.organizer.defaultCostPerCourtCents,
      extraCostCents: 0,
      extraCostNote: '',
      roundingMode: current.roundingMode,
      organizerExcluded: options.copyPlayers ? current.organizerExcluded : false,
      players: copiedPlayers
    })

    state.value.sessions.unshift(next)
    state.value.activeSessionId = next.id
    return next
  }

  function duplicateActiveForNextWeek() {
    return createSession({ copyPlayers: true, dateOffsetDays: 7 })
  }

  function deleteSession(sessionId: string) {
    const idx = state.value.sessions.findIndex((s) => s.id === sessionId)
    if (idx === -1) return

    state.value.sessions.splice(idx, 1)
    if (state.value.sessions.length === 0) {
      const fresh = createNewSession(state.value.organizer)
      state.value.sessions.push(fresh)
      state.value.activeSessionId = fresh.id
    } else if (state.value.activeSessionId === sessionId) {
      state.value.activeSessionId = state.value.sessions[Math.min(idx, state.value.sessions.length - 1)]!.id
    }
  }

  function syncSessionCourts(session: BadmintonSession) {
    session.courtCount = calculateRequiredCourts(
      session.players.length,
      session.extraCourtForRemainder
    ).courtCount
    session.courtCostCents = session.courtCount * Math.max(0, Math.round(session.costPerCourtCents || 0))
  }

  function updateActiveSession(patch: Partial<Omit<BadmintonSession, 'id' | 'players' | 'createdAt'>>) {
    const session = activeSession.value
    Object.assign(session, patch)
    syncSessionCourts(session)
    touchSession(session)
  }

  function setExtraCourtForRemainder(enabled: boolean) {
    updateActiveSession({ extraCourtForRemainder: enabled })
  }

  function setRoundingMode(mode: RoundingMode) {
    updateActiveSession({ roundingMode: mode })
  }

  function addRegular(name: string) {
    const clean = name.trim()
    if (!clean) return
    const exists = state.value.regulars.some((r) => r.toLowerCase() === clean.toLowerCase())
    if (!exists) {
      state.value.regulars.push(clean)
      state.value.regulars.sort((a, b) => a.localeCompare(b))
    }
  }

  function removeRegular(name: string) {
    state.value.regulars = state.value.regulars.filter(
      (r) => r.toLowerCase() !== name.trim().toLowerCase()
    )
  }

  function addPlayer(name: string, options: { isOrganizer?: boolean; shares?: number } = {}): boolean {
    const clean = name.trim()
    if (!clean) return false
    const session = activeSession.value
    const duplicate = session.players.some((p) => p.name.toLowerCase() === clean.toLowerCase())
    if (duplicate) return false

    const isOrganizer = options.isOrganizer ?? (
      Boolean(state.value.organizer.name.trim()) &&
      clean.toLowerCase() === state.value.organizer.name.trim().toLowerCase()
    )

    if (isOrganizer) {
      session.organizerExcluded = false
    }

    session.players.push({
      id: generateLocalId(),
      name: clean,
      shares: options.shares && options.shares > 0 ? options.shares : 1,
      paid: isOrganizer,
      paidAt: isOrganizer ? new Date().toISOString() : null,
      isOrganizer
    })
    addRegular(clean)
    syncSessionCourts(session)
    touchSession(session)
    return true
  }

  function addPlayersFromInput(rawInput: string): number {
    const names = parsePlayerNamesInput(rawInput)
    let added = 0
    for (const name of names) {
      if (addPlayer(name)) added++
    }
    return added
  }

  function removePlayer(playerId: string) {
    const session = activeSession.value
    const target = session.players.find((p) => p.id === playerId)
    // Removing the organizer must use the explicit removeOrganizerFromSession action
    if (!target || target.isOrganizer) return
    session.players = session.players.filter((p) => p.id !== playerId)
    syncSessionCourts(session)
    touchSession(session)
  }

  function removeOrganizerFromSession() {
    const session = activeSession.value
    session.players = session.players.filter((p) => !p.isOrganizer)
    session.organizerExcluded = true
    syncSessionCourts(session)
    touchSession(session)
  }

  function includeOrganizerInActiveSession() {
    const session = activeSession.value
    session.organizerExcluded = false
    if (!session.players.some((p) => p.isOrganizer)) {
      session.players.unshift(createOrganizerPlayer(state.value.organizer))
    }
    syncSessionCourts(session)
    touchSession(session)
  }

  function clearAllPlayers() {
    const session = activeSession.value
    // Preserve organizer unless they explicitly removed themselves from this session
    session.players = session.players.filter((p) => p.isOrganizer)
    syncSessionCourts(session)
    touchSession(session)
  }

  function togglePlayerPaid(playerId: string) {
    const session = activeSession.value
    const player = session.players.find((p) => p.id === playerId)
    if (!player) return
    player.paid = !player.paid
    player.paidAt = player.paid ? new Date().toISOString() : null
    touchSession(session)
  }

  function setPlayerShares(playerId: string, shares: number) {
    const session = activeSession.value
    const player = session.players.find((p) => p.id === playerId)
    if (!player) return
    const clamped = Math.max(0.5, Math.min(10, Math.round(shares * 2) / 2))
    player.shares = clamped
    touchSession(session)
  }

  function markAllPlayersPaid(paid: boolean) {
    const session = activeSession.value
    const now = new Date().toISOString()
    for (const player of session.players) {
      player.paid = paid
      player.paidAt = paid ? now : null
    }
    touchSession(session)
  }

  function updateOrganizer(patch: Partial<OrganizerProfile>) {
    Object.assign(state.value.organizer, patch)
    if (patch.name !== undefined) {
      const displayName = getOrganizerDisplayName(state.value.organizer)
      for (const session of state.value.sessions) {
        for (const player of session.players) {
          if (player.isOrganizer) {
            player.name = displayName
          }
        }
      }
    }
  }

  function updateTemplates(patch: Partial<TemplatePreferences>) {
    Object.assign(state.value.templates, patch)
  }

  function setReservationTemplateOverride(lang: TemplateLang, subject: string, body: string) {
    state.value.templates.customReservationTemplates[lang] = { subject, body }
  }

  function resetReservationTemplate(lang: TemplateLang) {
    delete state.value.templates.customReservationTemplates[lang]
  }

  function setPaymentTemplateOverride(lang: TemplateLang, template: string) {
    state.value.templates.customPaymentTemplates[lang] = template
  }

  function resetPaymentTemplate(lang: TemplateLang) {
    delete state.value.templates.customPaymentTemplates[lang]
  }

  function setReminderTemplateOverride(lang: TemplateLang, template: string) {
    state.value.templates.customReminderTemplates[lang] = template
  }

  function resetReminderTemplate(lang: TemplateLang) {
    delete state.value.templates.customReminderTemplates[lang]
  }

  function exportJson(): string {
    return exportStoreToJson(state.value)
  }

  function importJson(rawJson: string): { ok: true } | { ok: false; error: string } {
    const parsed = parseImportedStoreJson(rawJson)
    if (!parsed.ok) return parsed
    state.value = parsed.state
    return { ok: true }
  }

  function wipeAllData() {
    clearStoreFromStorage(getBrowserStorage())
    state.value = createDefaultStoreState()
    storageError.value = null
  }

  return {
    state,
    isHydrated,
    storageError,
    organizer,
    regulars,
    sessions,
    templates,
    activeSession,
    finances,
    courtCalculation,
    sessionSummaries,
    totalUnpaidCountAcrossSessions,
    selectSession,
    createSession,
    duplicateActiveForNextWeek,
    deleteSession,
    updateActiveSession,
    setExtraCourtForRemainder,
    setRoundingMode,
    addRegular,
    removeRegular,
    addPlayer,
    addPlayersFromInput,
    removePlayer,
    removeOrganizerFromSession,
    includeOrganizerInActiveSession,
    clearAllPlayers,
    togglePlayerPaid,
    setPlayerShares,
    markAllPlayersPaid,
    updateOrganizer,
    updateTemplates,
    setReservationTemplateOverride,
    resetReservationTemplate,
    setPaymentTemplateOverride,
    resetPaymentTemplate,
    setReminderTemplateOverride,
    resetReminderTemplate,
    exportJson,
    importJson,
    wipeAllData
  }
}
