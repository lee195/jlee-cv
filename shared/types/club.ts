import type {
  ClubRoundingMode,
  ClubSessionStatus,
  ClubSignupState
} from '../../server/db/schema'

export interface ClubSettingsDto {
  defaultVenueName: string
  defaultCostPerCourtCents: number
  defaultStartTime: string
  defaultEndTime: string
  defaultCurrency: string
  defaultRoundingMode: ClubRoundingMode
  defaultAllowGuests: boolean
  defaultMaxGuestsPerMember: number
  updatedAt: string
}

export interface ClubMemberDto {
  id: string
  email: string
  displayName: string
  active: boolean
  hasSignedIn: boolean
  createdAt: string
  updatedAt: string
}

export interface ClubSessionFinancesDto {
  courtCount: number
  canAddExtraCourt: boolean
  extraCourtApplied: boolean
  leftoverPlayers: number
  confirmedSlots: number
  waitlistedSlots: number
  costPerCourtCents: number
  courtCostCents: number
  extraCostCents: number
  totalCostCents: number
  totalShares: number
  costPerShareCents: number
  expectedTotalCents: number
  collectedCents: number
  outstandingCents: number
  roundingDeltaCents: number
  confirmedSignupCount: number
  paidCount: number
  unpaidCount: number
}

export interface ClubSignupOrganiserDto {
  id: string
  sessionId: string
  memberId: string | null
  displayName: string
  guestCount: number
  sharesOverride: number | null
  effectiveShares: number
  state: ClubSignupState
  isOrganizer: boolean
  paid: boolean
  paidAt: string | null
  owedCents: number
  createdAt: string
  updatedAt: string
}

export interface ClubSessionOrganiserDto {
  id: string
  title: string
  date: string
  startTime: string
  endTime: string
  venueName: string
  status: ClubSessionStatus
  signupCutoffAt: string | null
  isCutoffPassed: boolean
  maxPlayers: number | null
  extraCourtForRemainder: boolean
  costPerCourtCents: number
  extraCostCents: number
  extraCostNote: string
  roundingMode: ClubRoundingMode
  allowGuests: boolean
  maxGuestsPerMember: number
  currency: string
  finances: ClubSessionFinancesDto
  signups: ClubSignupOrganiserDto[]
  createdAt: string
  updatedAt: string
}

export interface ClubOrganizerBootstrapDto {
  settings: ClubSettingsDto
  members: ClubMemberDto[]
  sessions: ClubSessionOrganiserDto[]
}

/**
 * Strict participant-safe roster item: never includes email, memberId, googleSub, or paid status.
 */
export interface ClubRosterParticipantItem {
  id: string
  displayName: string
  guestCount: number
  isMe: boolean
}

export interface ClubMySignupDto {
  id: string
  state: ClubSignupState
  guestCount: number
  shares: number
  paid: boolean
  owedCents: number | null
  waitlistPosition: number | null
}

export interface ClubSessionParticipantDto {
  id: string
  title: string
  date: string
  startTime: string
  endTime: string
  venueName: string
  status: Exclude<ClubSessionStatus, 'draft'>
  signupCutoffAt: string | null
  isCutoffPassed: boolean
  canModifySignup: boolean
  maxPlayers: number | null
  allowGuests: boolean
  maxGuestsPerMember: number
  confirmedSlots: number
  waitlistedSlots: number
  courtCount: number
  currency: string
  estimatedCostPerShareCents: number
  confirmed: ClubRosterParticipantItem[]
  waitlisted: ClubRosterParticipantItem[]
  mySignup: ClubMySignupDto | null
}
