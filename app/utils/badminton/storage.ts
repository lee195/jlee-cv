import type {
  BadmintonSession,
  BadmintonStoreState,
  OrganizerProfile,
  PlayerEntry,
  RoundingMode,
  TemplateLang,
  TemplatePreferences
} from '~/types/badminton'
import { calculateRequiredCourts } from './courts.ts'

export const BADMINTON_STORAGE_KEY = 'badminton-organizer:v1'

export function generateLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function getTodayIsoDate(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDaysToIsoDate(dateStr: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) return getTodayIsoDate()
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days))
  const y = dt.getUTCFullYear()
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function createDefaultOrganizer(): OrganizerProfile {
  return {
    name: '',
    email: '',
    phone: '',
    paypalHandle: '',
    bankAccountHolder: '',
    iban: '',
    bic: '',
    bankName: '',
    defaultVenueName: '',
    defaultVenueEmail: '',
    defaultCourtCount: 2,
    defaultCostPerCourtCents: 0,
    defaultStartTime: '19:00',
    defaultEndTime: '21:00',
    defaultCurrency: 'EUR',
    includeOrganizerInSession: true
  }
}

export function createDefaultTemplates(): TemplatePreferences {
  return {
    reservationLang: 'de',
    paymentLang: 'ko',
    includeStatusInPaymentMessage: true,
    includePaypalAmountLink: true,
    customReservationTemplates: {},
    customPaymentTemplates: {},
    customReminderTemplates: {}
  }
}

export function getOrganizerDisplayName(organizer: OrganizerProfile): string {
  return organizer.name.trim() || 'Organizer'
}

export function createOrganizerPlayer(organizer: OrganizerProfile, now = new Date().toISOString()): PlayerEntry {
  return {
    id: generateLocalId(),
    name: getOrganizerDisplayName(organizer),
    shares: 1,
    paid: true,
    paidAt: now,
    isOrganizer: true
  }
}

export function createNewSession(
  organizer: OrganizerProfile,
  overrides: Partial<BadmintonSession> = {}
): BadmintonSession {
  const now = new Date().toISOString()
  const organizerExcluded = overrides.organizerExcluded ?? false
  const players: PlayerEntry[] = overrides.players
    ? overrides.players
    : organizerExcluded
      ? []
      : [createOrganizerPlayer(organizer, now)]

  const extraCourtForRemainder = overrides.extraCourtForRemainder ?? false
  const calculatedCourts = calculateRequiredCourts(players.length, extraCourtForRemainder).courtCount
  const costPerCourtCents = Math.max(
    0,
    Math.round(overrides.costPerCourtCents ?? organizer.defaultCostPerCourtCents)
  )

  return {
    id: overrides.id ?? generateLocalId(),
    title: overrides.title ?? '',
    date: overrides.date ?? getTodayIsoDate(),
    startTime: overrides.startTime ?? organizer.defaultStartTime,
    endTime: overrides.endTime ?? organizer.defaultEndTime,
    venueName: overrides.venueName ?? organizer.defaultVenueName,
    venueEmail: overrides.venueEmail ?? organizer.defaultVenueEmail,
    courtCount: overrides.courtCount ?? calculatedCourts,
    extraCourtForRemainder,
    costPerCourtCents,
    courtCostCents: overrides.courtCostCents ?? calculatedCourts * costPerCourtCents,
    extraCostCents: overrides.extraCostCents ?? 0,
    extraCostNote: overrides.extraCostNote ?? '',
    roundingMode: overrides.roundingMode ?? 'exact',
    organizerExcluded,
    players,
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now
  }
}

export function createDefaultStoreState(): BadmintonStoreState {
  const organizer = createDefaultOrganizer()
  const initialSession = createNewSession(organizer)
  return {
    schemaVersion: 1,
    organizer,
    regulars: [],
    sessions: [initialSession],
    activeSessionId: initialSession.id,
    templates: createDefaultTemplates()
  }
}

/**
 * Deterministic initial state for SSR/prerender so static HTML and initial client
 * hydration always match regardless of build date, timezone, or random UUIDs.
 * Real localStorage data (or a fresh today-dated session) replaces this in onMounted.
 */
export function createSsrPlaceholderStoreState(): BadmintonStoreState {
  const organizer = createDefaultOrganizer()
  const placeholderSession: BadmintonSession = {
    id: 'ssr-placeholder-session',
    title: '',
    date: '',
    startTime: organizer.defaultStartTime,
    endTime: organizer.defaultEndTime,
    venueName: '',
    venueEmail: '',
    courtCount: 0,
    extraCourtForRemainder: false,
    costPerCourtCents: 0,
    courtCostCents: 0,
    extraCostCents: 0,
    extraCostNote: '',
    roundingMode: 'exact',
    organizerExcluded: false,
    players: [
      {
        id: 'ssr-placeholder-organizer',
        name: getOrganizerDisplayName(organizer),
        shares: 1,
        paid: true,
        paidAt: null,
        isOrganizer: true
      }
    ],
    createdAt: '',
    updatedAt: ''
  }
  return {
    schemaVersion: 1,
    organizer,
    regulars: [],
    sessions: [placeholderSession],
    activeSessionId: placeholderSession.id,
    templates: createDefaultTemplates()
  }
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function asRoundingMode(value: unknown): RoundingMode {
  if (value === 'ceil-10c' || value === 'ceil-50c' || value === 'exact') return value
  return 'exact'
}

function asLang(value: unknown, fallback: TemplateLang): TemplateLang {
  return value === 'de' || value === 'ko' ? value : fallback
}

function sanitizePlayer(raw: unknown): PlayerEntry | null {
  if (!raw || typeof raw !== 'object') return null
  const rec = raw as Record<string, unknown>
  const name = asString(rec.name).trim()
  if (!name) return null
  const shares = asNumber(rec.shares, 1)
  return {
    id: asString(rec.id) || generateLocalId(),
    name,
    shares: shares > 0 && shares <= 20 ? shares : 1,
    paid: asBoolean(rec.paid, false),
    paidAt: typeof rec.paidAt === 'string' ? rec.paidAt : null,
    isOrganizer: asBoolean(rec.isOrganizer, false)
  }
}

function sanitizeSession(raw: unknown, organizer: OrganizerProfile): BadmintonSession | null {
  if (!raw || typeof raw !== 'object') return null
  const rec = raw as Record<string, unknown>
  const now = new Date().toISOString()
  let organizerExcluded = asBoolean(rec.organizerExcluded, false)
  const organizerName = getOrganizerDisplayName(organizer)

  const players = Array.isArray(rec.players)
    ? rec.players.map(sanitizePlayer).filter((p): p is PlayerEntry => p !== null)
    : []

  let hasOrganizer = false
  for (const player of players) {
    if (player.isOrganizer) {
      player.name = organizerName
      hasOrganizer = true
    }
  }

  if (hasOrganizer) {
    organizerExcluded = false
  } else if (!organizerExcluded) {
    players.unshift(createOrganizerPlayer(organizer, now))
  }

  const extraCourtForRemainder = asBoolean(rec.extraCourtForRemainder, false)
  const calculatedCourts = calculateRequiredCourts(players.length, extraCourtForRemainder).courtCount
  const legacyTotalCourtCents = Math.max(0, Math.round(asNumber(rec.courtCostCents, 0)))
  const hasExplicitCostPerCourt = typeof rec.costPerCourtCents === 'number' && Number.isFinite(rec.costPerCourtCents)
  const costPerCourtCents = hasExplicitCostPerCourt
    ? Math.max(0, Math.round(rec.costPerCourtCents as number))
    : (calculatedCourts > 0 && legacyTotalCourtCents > 0
        ? Math.round(legacyTotalCourtCents / calculatedCourts)
        : organizer.defaultCostPerCourtCents)

  return {
    id: asString(rec.id) || generateLocalId(),
    title: asString(rec.title),
    date: asString(rec.date, getTodayIsoDate()),
    startTime: asString(rec.startTime, organizer.defaultStartTime),
    endTime: asString(rec.endTime, organizer.defaultEndTime),
    venueName: asString(rec.venueName),
    venueEmail: asString(rec.venueEmail),
    courtCount: calculatedCourts,
    extraCourtForRemainder,
    costPerCourtCents,
    courtCostCents: calculatedCourts * costPerCourtCents,
    extraCostCents: Math.max(0, Math.round(asNumber(rec.extraCostCents, 0))),
    extraCostNote: asString(rec.extraCostNote),
    roundingMode: asRoundingMode(rec.roundingMode),
    organizerExcluded,
    players,
    createdAt: asString(rec.createdAt, now),
    updatedAt: asString(rec.updatedAt, now)
  }
}

export function sanitizeStoreState(raw: unknown): BadmintonStoreState | null {
  if (!raw || typeof raw !== 'object') return null
  const rec = raw as Record<string, unknown>

  if (rec.schemaVersion !== 1) return null

  const rawOrg = (rec.organizer && typeof rec.organizer === 'object')
    ? (rec.organizer as Record<string, unknown>)
    : {}
  const defaultOrg = createDefaultOrganizer()
  const organizer: OrganizerProfile = {
    name: asString(rawOrg.name, defaultOrg.name),
    email: asString(rawOrg.email, defaultOrg.email),
    phone: asString(rawOrg.phone, defaultOrg.phone),
    paypalHandle: asString(rawOrg.paypalHandle, defaultOrg.paypalHandle),
    bankAccountHolder: asString(rawOrg.bankAccountHolder, defaultOrg.bankAccountHolder),
    iban: asString(rawOrg.iban, defaultOrg.iban),
    bic: asString(rawOrg.bic, defaultOrg.bic),
    bankName: asString(rawOrg.bankName, defaultOrg.bankName),
    defaultVenueName: asString(rawOrg.defaultVenueName, defaultOrg.defaultVenueName),
    defaultVenueEmail: asString(rawOrg.defaultVenueEmail, defaultOrg.defaultVenueEmail),
    defaultCourtCount: Math.max(1, Math.min(20, Math.round(asNumber(rawOrg.defaultCourtCount, defaultOrg.defaultCourtCount)))),
    defaultCostPerCourtCents: Math.max(0, Math.round(asNumber(rawOrg.defaultCostPerCourtCents, defaultOrg.defaultCostPerCourtCents))),
    defaultStartTime: asString(rawOrg.defaultStartTime, defaultOrg.defaultStartTime),
    defaultEndTime: asString(rawOrg.defaultEndTime, defaultOrg.defaultEndTime),
    defaultCurrency: asString(rawOrg.defaultCurrency, defaultOrg.defaultCurrency) || 'EUR',
    includeOrganizerInSession: asBoolean(rawOrg.includeOrganizerInSession, defaultOrg.includeOrganizerInSession)
  }

  const regulars = Array.isArray(rec.regulars)
    ? Array.from(
        new Set(
          rec.regulars
            .filter((item): item is string => typeof item === 'string')
            .map((name) => name.trim())
            .filter(Boolean)
        )
      )
    : []

  const sessions = Array.isArray(rec.sessions)
    ? rec.sessions
        .map((s) => sanitizeSession(s, organizer))
        .filter((s): s is BadmintonSession => s !== null)
    : []

  if (sessions.length === 0) {
    sessions.push(createNewSession(organizer))
  }

  const rawActiveId = asString(rec.activeSessionId)
  const activeSessionId = sessions.some((s) => s.id === rawActiveId)
    ? rawActiveId
    : sessions[0]!.id

  const rawTpl = (rec.templates && typeof rec.templates === 'object')
    ? (rec.templates as Record<string, unknown>)
    : {}
  const defaultTpl = createDefaultTemplates()

  const customReservationTemplates: TemplatePreferences['customReservationTemplates'] = {}
  if (rawTpl.customReservationTemplates && typeof rawTpl.customReservationTemplates === 'object') {
    const map = rawTpl.customReservationTemplates as Record<string, unknown>
    for (const lang of ['de', 'ko'] as const) {
      const entry = map[lang]
      if (entry && typeof entry === 'object') {
        const eRec = entry as Record<string, unknown>
        if (typeof eRec.subject === 'string' && typeof eRec.body === 'string') {
          customReservationTemplates[lang] = { subject: eRec.subject, body: eRec.body }
        }
      }
    }
  }

  const customPaymentTemplates: TemplatePreferences['customPaymentTemplates'] = {}
  if (rawTpl.customPaymentTemplates && typeof rawTpl.customPaymentTemplates === 'object') {
    const map = rawTpl.customPaymentTemplates as Record<string, unknown>
    for (const lang of ['de', 'ko'] as const) {
      if (typeof map[lang] === 'string') {
        customPaymentTemplates[lang] = map[lang] as string
      }
    }
  }

  const customReminderTemplates: TemplatePreferences['customReminderTemplates'] = {}
  if (rawTpl.customReminderTemplates && typeof rawTpl.customReminderTemplates === 'object') {
    const map = rawTpl.customReminderTemplates as Record<string, unknown>
    for (const lang of ['de', 'ko'] as const) {
      if (typeof map[lang] === 'string') {
        customReminderTemplates[lang] = map[lang] as string
      }
    }
  }

  const templates: TemplatePreferences = {
    reservationLang: asLang(rawTpl.reservationLang, defaultTpl.reservationLang),
    paymentLang: asLang(rawTpl.paymentLang, defaultTpl.paymentLang),
    includeStatusInPaymentMessage: asBoolean(
      rawTpl.includeStatusInPaymentMessage,
      defaultTpl.includeStatusInPaymentMessage
    ),
    includePaypalAmountLink: asBoolean(
      rawTpl.includePaypalAmountLink,
      defaultTpl.includePaypalAmountLink
    ),
    customReservationTemplates,
    customPaymentTemplates,
    customReminderTemplates
  }

  return {
    schemaVersion: 1,
    organizer,
    regulars,
    sessions,
    activeSessionId,
    templates
  }
}

export function loadStoreFromStorage(storage: Pick<Storage, 'getItem'> | null): BadmintonStoreState {
  if (!storage) return createDefaultStoreState()
  try {
    const raw = storage.getItem(BADMINTON_STORAGE_KEY)
    if (!raw) return createDefaultStoreState()
    const parsed: unknown = JSON.parse(raw)
    return sanitizeStoreState(parsed) ?? createDefaultStoreState()
  } catch {
    return createDefaultStoreState()
  }
}

export function saveStoreToStorage(
  storage: Pick<Storage, 'setItem'> | null,
  state: BadmintonStoreState
): { ok: true } | { ok: false; error: string } {
  if (!storage) return { ok: true }
  try {
    storage.setItem(BADMINTON_STORAGE_KEY, JSON.stringify(state))
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to save to local device storage.'
    }
  }
}

export function clearStoreFromStorage(storage: Pick<Storage, 'removeItem'> | null): void {
  if (!storage) return
  try {
    storage.removeItem(BADMINTON_STORAGE_KEY)
  } catch {
    // Ignore storage removal failure in restricted private browsing modes
  }
}

export function exportStoreToJson(state: BadmintonStoreState): string {
  return JSON.stringify(state, null, 2)
}

export function parseImportedStoreJson(
  rawJson: string
): { ok: true; state: BadmintonStoreState } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(rawJson)
    const sanitized = sanitizeStoreState(parsed)
    if (!sanitized) {
      return {
        ok: false,
        error: 'Invalid backup file format (expected Badminton Organizer v1 JSON).'
      }
    }
    return { ok: true, state: sanitized }
  } catch {
    return { ok: false, error: 'Backup file is not valid JSON.' }
  }
}
