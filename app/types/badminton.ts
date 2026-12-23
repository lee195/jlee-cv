export type RoundingMode = 'exact' | 'ceil-10c' | 'ceil-50c'

export type TemplateLang = 'de' | 'ko'

export interface OrganizerProfile {
  name: string
  email: string
  phone: string
  paypalHandle: string
  bankAccountHolder: string
  iban: string
  bic: string
  bankName: string
  defaultVenueName: string
  defaultVenueEmail: string
  defaultCourtCount: number
  defaultCostPerCourtCents: number
  defaultStartTime: string
  defaultEndTime: string
  defaultCurrency: string
  includeOrganizerInSession: boolean
}

export interface PlayerEntry {
  id: string
  name: string
  shares: number
  paid: boolean
  paidAt: string | null
  isOrganizer: boolean
}

export interface BadmintonSession {
  id: string
  title: string
  date: string
  startTime: string
  endTime: string
  venueName: string
  venueEmail: string
  courtCount: number
  extraCourtForRemainder: boolean
  costPerCourtCents: number
  courtCostCents: number
  extraCostCents: number
  extraCostNote: string
  roundingMode: RoundingMode
  organizerExcluded: boolean
  players: PlayerEntry[]
  createdAt: string
  updatedAt: string
}

export interface ReservationTemplateOverride {
  subject: string
  body: string
}

export interface TemplatePreferences {
  reservationLang: TemplateLang
  paymentLang: TemplateLang
  includeStatusInPaymentMessage: boolean
  includePaypalAmountLink: boolean
  customReservationTemplates: Partial<Record<TemplateLang, ReservationTemplateOverride>>
  customPaymentTemplates: Partial<Record<TemplateLang, string>>
  customReminderTemplates: Partial<Record<TemplateLang, string>>
}

export interface BadmintonStoreState {
  schemaVersion: 1
  organizer: OrganizerProfile
  regulars: string[]
  sessions: BadmintonSession[]
  activeSessionId: string | null
  templates: TemplatePreferences
}

export interface SessionFinanceSummary {
  courtCount: number
  costPerCourtCents: number
  courtCostCents: number
  totalCostCents: number
  totalShares: number
  costPerShareCents: number
  playerAmounts: Record<string, number>
  expectedTotalCents: number
  collectedCents: number
  outstandingCents: number
  roundingDeltaCents: number
  playerCount: number
  paidCount: number
  unpaidCount: number
}
