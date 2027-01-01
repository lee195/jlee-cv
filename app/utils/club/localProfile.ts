import type {
  BadmintonSession,
  OrganizerProfile,
  PlayerEntry,
  SessionFinanceSummary,
  TemplateLang,
  TemplatePreferences
} from '~/types/badminton'
import type { ClubSessionOrganiserDto } from '../../../shared/types/club'

export const CLUB_LOCAL_PROFILE_KEY = 'jlee-club-organizer-local-v1'

export interface ClubLocalContactProfile {
  name: string
  email: string
  phone: string
  defaultVenueEmail: string
  paypalHandle: string
  bankAccountHolder: string
  iban: string
  bic: string
  bankName: string
}

export interface ClubLocalProfileState {
  schemaVersion: 1
  contact: ClubLocalContactProfile
  templates: TemplatePreferences
}

export function createDefaultClubLocalContact(): ClubLocalContactProfile {
  return {
    name: '',
    email: '',
    phone: '',
    defaultVenueEmail: '',
    paypalHandle: '',
    bankAccountHolder: '',
    iban: '',
    bic: '',
    bankName: ''
  }
}

export function createDefaultClubTemplates(): TemplatePreferences {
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

export function createDefaultClubLocalProfile(): ClubLocalProfileState {
  return {
    schemaVersion: 1,
    contact: createDefaultClubLocalContact(),
    templates: createDefaultClubTemplates()
  }
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asLang(value: unknown, fallback: TemplateLang): TemplateLang {
  return value === 'de' || value === 'ko' ? value : fallback
}

function normalizeLocalProfile(raw: unknown): ClubLocalProfileState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  const rawContact = (obj.contact && typeof obj.contact === 'object' ? obj.contact : {}) as Record<
    string,
    unknown
  >
  const rawTemplates = (
    obj.templates && typeof obj.templates === 'object' ? obj.templates : {}
  ) as Record<string, unknown>

  const defaults = createDefaultClubLocalProfile()
  const customRes: TemplatePreferences['customReservationTemplates'] = {}
  const rawCustomRes = rawTemplates.customReservationTemplates
  if (rawCustomRes && typeof rawCustomRes === 'object') {
    for (const lang of ['de', 'ko'] as const) {
      const entry = (rawCustomRes as Record<string, unknown>)[lang]
      if (entry && typeof entry === 'object') {
        const subject = asString((entry as Record<string, unknown>).subject)
        const body = asString((entry as Record<string, unknown>).body)
        if (subject || body) {
          customRes[lang] = { subject, body }
        }
      }
    }
  }

  const customPay: TemplatePreferences['customPaymentTemplates'] = {}
  const rawCustomPay = rawTemplates.customPaymentTemplates
  if (rawCustomPay && typeof rawCustomPay === 'object') {
    for (const lang of ['de', 'ko'] as const) {
      const entry = (rawCustomPay as Record<string, unknown>)[lang]
      if (typeof entry === 'string' && entry.trim()) {
        customPay[lang] = entry
      }
    }
  }

  const customRem: TemplatePreferences['customReminderTemplates'] = {}
  const rawCustomRem = rawTemplates.customReminderTemplates
  if (rawCustomRem && typeof rawCustomRem === 'object') {
    for (const lang of ['de', 'ko'] as const) {
      const entry = (rawCustomRem as Record<string, unknown>)[lang]
      if (typeof entry === 'string' && entry.trim()) {
        customRem[lang] = entry
      }
    }
  }

  return {
    schemaVersion: 1,
    contact: {
      name: asString(rawContact.name),
      email: asString(rawContact.email),
      phone: asString(rawContact.phone),
      defaultVenueEmail: asString(rawContact.defaultVenueEmail),
      paypalHandle: asString(rawContact.paypalHandle),
      bankAccountHolder: asString(rawContact.bankAccountHolder),
      iban: asString(rawContact.iban),
      bic: asString(rawContact.bic),
      bankName: asString(rawContact.bankName)
    },
    templates: {
      reservationLang: asLang(rawTemplates.reservationLang, defaults.templates.reservationLang),
      paymentLang: asLang(rawTemplates.paymentLang, defaults.templates.paymentLang),
      includeStatusInPaymentMessage:
        typeof rawTemplates.includeStatusInPaymentMessage === 'boolean'
          ? rawTemplates.includeStatusInPaymentMessage
          : true,
      includePaypalAmountLink:
        typeof rawTemplates.includePaypalAmountLink === 'boolean'
          ? rawTemplates.includePaypalAmountLink
          : true,
      customReservationTemplates: customRes,
      customPaymentTemplates: customPay,
      customReminderTemplates: customRem
    }
  }
}

export function loadClubLocalProfile(storage: Storage | null): ClubLocalProfileState {
  if (!storage) return createDefaultClubLocalProfile()
  try {
    const raw = storage.getItem(CLUB_LOCAL_PROFILE_KEY)
    if (!raw) return createDefaultClubLocalProfile()
    const parsed = JSON.parse(raw)
    return normalizeLocalProfile(parsed) ?? createDefaultClubLocalProfile()
  } catch {
    return createDefaultClubLocalProfile()
  }
}

export function saveClubLocalProfile(
  storage: Storage | null,
  state: ClubLocalProfileState
): { ok: true } | { ok: false; error: string } {
  if (!storage) return { ok: true }
  try {
    storage.setItem(CLUB_LOCAL_PROFILE_KEY, JSON.stringify(state))
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to write to localStorage'
    }
  }
}

export function clearClubLocalProfile(storage: Storage | null): void {
  if (!storage) return
  try {
    storage.removeItem(CLUB_LOCAL_PROFILE_KEY)
  } catch {
    // Ignore storage removal errors
  }
}

export function exportClubLocalProfileJson(state: ClubLocalProfileState): string {
  return JSON.stringify(state, null, 2)
}

export function parseImportedClubLocalProfileJson(
  raw: string
): { ok: true; state: ClubLocalProfileState } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw)
    const normalized = normalizeLocalProfile(parsed)
    if (!normalized) {
      return { ok: false, error: 'File does not look like a valid local organiser profile backup.' }
    }
    return { ok: true, state: normalized }
  } catch {
    return { ok: false, error: 'Invalid JSON file.' }
  }
}

export interface ClubTemplateAdapterOutput {
  reservationSession: BadmintonSession
  paymentSession: BadmintonSession
  financesSummary: SessionFinanceSummary
  organizerProfile: OrganizerProfile
}

/**
 * Adapts a DB-backed ClubSessionOrganiserDto + device-local ClubLocalProfileState
 * into the existing pure badminton template structures so reservation emails,
 * group payment notices, and 1-on-1 reminders render 100% locally in the browser.
 */
export function buildClubTemplateAdapters(
  session: ClubSessionOrganiserDto,
  localProfile: ClubLocalProfileState
): ClubTemplateAdapterOutput {
  const confirmed = session.signups.filter((s) => s.state === 'confirmed')

  const paymentPlayers: PlayerEntry[] = confirmed.map((s) => ({
    id: s.id,
    name: s.guestCount > 0 ? `${s.displayName} (+${s.guestCount})` : s.displayName,
    shares: s.effectiveShares,
    paid: s.paid,
    paidAt: s.paidAt,
    isOrganizer: s.isOrganizer
  }))

  // renderReservationEmail calculates courts from session.players.length;
  // expand physical slots (confirmed players + guests) so court count matches exactly.
  const reservationSlotPlayers: PlayerEntry[] = Array.from(
    { length: session.finances.confirmedSlots },
    (_, idx) => ({
      id: `slot-${idx + 1}`,
      name: `Player ${idx + 1}`,
      shares: 1,
      paid: false,
      paidAt: null,
      isOrganizer: false
    })
  )

  const baseSession: Omit<BadmintonSession, 'players'> = {
    id: session.id,
    title: session.title,
    date: session.date,
    startTime: session.startTime,
    endTime: session.endTime,
    venueName: session.venueName,
    venueEmail: localProfile.contact.defaultVenueEmail,
    courtCount: session.finances.courtCount,
    extraCourtForRemainder: session.extraCourtForRemainder,
    costPerCourtCents: session.costPerCourtCents,
    courtCostCents: session.finances.courtCostCents,
    extraCostCents: session.extraCostCents,
    extraCostNote: session.extraCostNote,
    roundingMode: session.roundingMode,
    organizerExcluded: false,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt
  }

  const playerAmounts: Record<string, number> = {}
  for (const s of confirmed) {
    playerAmounts[s.id] = s.owedCents
  }

  const financesSummary: SessionFinanceSummary = {
    courtCount: session.finances.courtCount,
    costPerCourtCents: session.finances.costPerCourtCents,
    courtCostCents: session.finances.courtCostCents,
    totalCostCents: session.finances.totalCostCents,
    totalShares: session.finances.totalShares,
    costPerShareCents: session.finances.costPerShareCents,
    playerAmounts,
    expectedTotalCents: session.finances.expectedTotalCents,
    collectedCents: session.finances.collectedCents,
    outstandingCents: session.finances.outstandingCents,
    roundingDeltaCents: session.finances.roundingDeltaCents,
    playerCount: session.finances.confirmedSlots,
    paidCount: session.finances.paidCount,
    unpaidCount: session.finances.unpaidCount
  }

  const organizerProfile: OrganizerProfile = {
    name: localProfile.contact.name,
    email: localProfile.contact.email,
    phone: localProfile.contact.phone,
    paypalHandle: localProfile.contact.paypalHandle,
    bankAccountHolder: localProfile.contact.bankAccountHolder,
    iban: localProfile.contact.iban,
    bic: localProfile.contact.bic,
    bankName: localProfile.contact.bankName,
    defaultVenueName: session.venueName,
    defaultVenueEmail: localProfile.contact.defaultVenueEmail,
    defaultCourtCount: session.finances.courtCount,
    defaultCostPerCourtCents: session.costPerCourtCents,
    defaultStartTime: session.startTime,
    defaultEndTime: session.endTime,
    defaultCurrency: session.currency || 'EUR',
    includeOrganizerInSession: true
  }

  return {
    reservationSession: { ...baseSession, players: reservationSlotPlayers },
    paymentSession: { ...baseSession, players: paymentPlayers },
    financesSummary,
    organizerProfile
  }
}
