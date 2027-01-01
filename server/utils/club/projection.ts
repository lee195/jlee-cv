import { calculateRequiredCourts } from '../../../app/utils/badminton/courts.ts'
import { roundCents } from '../../../app/utils/badminton/finance.ts'
import type {
  ClubSessionFinancesDto,
  ClubSessionOrganiserDto,
  ClubSessionParticipantDto,
  ClubSignupOrganiserDto
} from '../../../shared/types/club'
import type {
  ClubRoundingMode,
  ClubSessionStatus,
  ClubSignupState
} from '../../db/schema'
import {
  canParticipantModifySession,
  getEffectiveShares,
  getSignupSlots,
  isCutoffPassed
} from './waitlist.ts'

export interface SessionRecordInput {
  id: string
  title: string
  date: string
  startTime: string
  endTime: string
  venueName: string
  status: ClubSessionStatus
  signupCutoffAt: Date | string | null
  maxPlayers: number | null
  extraCourtForRemainder: boolean
  costPerCourtCents: number
  extraCostCents: number
  extraCostNote: string
  roundingMode: ClubRoundingMode
  allowGuests: boolean
  maxGuestsPerMember: number
  createdAt: Date | string
  updatedAt: Date | string
}

export interface SignupRecordInput {
  id: string
  sessionId: string
  memberId: string | null
  displayName: string
  guestCount: number
  sharesOverride: number | null
  state: ClubSignupState
  isOrganizer: boolean
  paid: boolean
  paidAt: Date | string | null
  createdAt: Date | string
  updatedAt: Date | string
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toNullableIsoString(value: Date | string | null): string | null {
  if (value === null) return null
  return toIsoString(value)
}

function sortSignupsByCreatedAt<T extends { id: string; createdAt: Date | string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const tA = a.createdAt instanceof Date ? a.createdAt.getTime() : new Date(a.createdAt).getTime()
    const tB = b.createdAt instanceof Date ? b.createdAt.getTime() : new Date(b.createdAt).getTime()
    if (tA !== tB) return tA - tB
    return a.id.localeCompare(b.id)
  })
}

export interface ComputedClubFinances {
  finances: ClubSessionFinancesDto
  amountsBySignupId: Record<string, number>
}

/**
 * Computes court counts from confirmed physical headcount (1 + guestCount)
 * and splits total costs across confirmed effective shares using exact integer cents.
 */
export function computeClubSessionFinances(
  session: Pick<
    SessionRecordInput,
    'extraCourtForRemainder' | 'costPerCourtCents' | 'extraCostCents' | 'roundingMode'
  >,
  signups: SignupRecordInput[],
  currency = 'EUR'
): ComputedClubFinances {
  const confirmed = signups.filter((s) => s.state === 'confirmed')
  const waitlisted = signups.filter((s) => s.state === 'waitlisted')

  const confirmedSlots = confirmed.reduce((sum, s) => sum + getSignupSlots(s.guestCount), 0)
  const waitlistedSlots = waitlisted.reduce((sum, s) => sum + getSignupSlots(s.guestCount), 0)

  const courtCalc = calculateRequiredCourts(confirmedSlots, session.extraCourtForRemainder)
  const costPerCourtCents = Math.max(0, Math.round(session.costPerCourtCents || 0))
  const courtCostCents = courtCalc.courtCount * costPerCourtCents
  const extraCostCents = Math.max(0, Math.round(session.extraCostCents || 0))
  const totalCostCents = courtCostCents + extraCostCents

  const totalShares = confirmed.reduce((sum, s) => sum + getEffectiveShares(s), 0)
  const amountsBySignupId: Record<string, number> = {}

  for (const s of waitlisted) {
    amountsBySignupId[s.id] = 0
  }

  if (totalShares <= 0 || totalCostCents <= 0) {
    let paidCount = 0
    for (const s of confirmed) {
      amountsBySignupId[s.id] = 0
      if (s.paid) paidCount++
    }
    return {
      amountsBySignupId,
      finances: {
        courtCount: courtCalc.courtCount,
        canAddExtraCourt: courtCalc.canAddExtraCourt,
        extraCourtApplied: courtCalc.extraCourtApplied,
        leftoverPlayers: courtCalc.leftoverPlayers,
        confirmedSlots,
        waitlistedSlots,
        costPerCourtCents,
        courtCostCents,
        extraCostCents,
        totalCostCents,
        totalShares,
        costPerShareCents: 0,
        expectedTotalCents: 0,
        collectedCents: 0,
        outstandingCents: 0,
        roundingDeltaCents: 0,
        confirmedSignupCount: confirmed.length,
        paidCount,
        unpaidCount: confirmed.length - paidCount
      }
    }
  }

  const rawPerShare = totalCostCents / totalShares
  const costPerShareCents = roundCents(rawPerShare, session.roundingMode, currency)

  let expectedTotalCents = 0
  let collectedCents = 0
  let outstandingCents = 0
  let paidCount = 0

  for (const s of confirmed) {
    const shares = getEffectiveShares(s)
    const amount = roundCents(rawPerShare * shares, session.roundingMode, currency)
    amountsBySignupId[s.id] = amount
    expectedTotalCents += amount

    if (s.paid) {
      collectedCents += amount
      paidCount++
    } else {
      outstandingCents += amount
    }
  }

  return {
    amountsBySignupId,
    finances: {
      courtCount: courtCalc.courtCount,
      canAddExtraCourt: courtCalc.canAddExtraCourt,
      extraCourtApplied: courtCalc.extraCourtApplied,
      leftoverPlayers: courtCalc.leftoverPlayers,
      confirmedSlots,
      waitlistedSlots,
      costPerCourtCents,
      courtCostCents,
      extraCostCents,
      totalCostCents,
      totalShares,
      costPerShareCents,
      expectedTotalCents,
      collectedCents,
      outstandingCents,
      roundingDeltaCents: expectedTotalCents - totalCostCents,
      confirmedSignupCount: confirmed.length,
      paidCount,
      unpaidCount: confirmed.length - paidCount
    }
  }
}

/**
 * Projects a session for the Organiser console with full signup/payment ledger.
 */
export function projectSessionForOrganizer(
  session: SessionRecordInput,
  signups: SignupRecordInput[],
  currency = 'EUR',
  now: Date = new Date()
): ClubSessionOrganiserDto {
  const ordered = sortSignupsByCreatedAt(signups)
  const { finances, amountsBySignupId } = computeClubSessionFinances(session, ordered, currency)

  const signupDtos: ClubSignupOrganiserDto[] = ordered.map((s) => ({
    id: s.id,
    sessionId: s.sessionId,
    memberId: s.memberId,
    displayName: s.displayName,
    guestCount: s.guestCount,
    sharesOverride: s.sharesOverride,
    effectiveShares: getEffectiveShares(s),
    state: s.state,
    isOrganizer: s.isOrganizer,
    paid: s.paid,
    paidAt: toNullableIsoString(s.paidAt),
    owedCents: amountsBySignupId[s.id] ?? 0,
    createdAt: toIsoString(s.createdAt),
    updatedAt: toIsoString(s.updatedAt)
  }))

  return {
    id: session.id,
    title: session.title,
    date: session.date,
    startTime: session.startTime,
    endTime: session.endTime,
    venueName: session.venueName,
    status: session.status,
    signupCutoffAt: toNullableIsoString(session.signupCutoffAt),
    isCutoffPassed: isCutoffPassed(session.signupCutoffAt, now),
    maxPlayers: session.maxPlayers,
    extraCourtForRemainder: session.extraCourtForRemainder,
    costPerCourtCents: session.costPerCourtCents,
    extraCostCents: session.extraCostCents,
    extraCostNote: session.extraCostNote,
    roundingMode: session.roundingMode,
    allowGuests: session.allowGuests,
    maxGuestsPerMember: session.maxGuestsPerMember,
    currency,
    finances,
    signups: signupDtos,
    createdAt: toIsoString(session.createdAt),
    updatedAt: toIsoString(session.updatedAt)
  }
}

/**
 * Projects a non-draft session for an authenticated participant with strict least-privilege redaction:
 * - Returns null for 'draft' sessions.
 * - Roster entries contain ONLY { id, displayName, guestCount, isMe }.
 * - Never exposes emails, memberIds, googleSubs, or other players' payment state.
 * - Populates mySignup.owedCents ONLY when status === 'finalized' and state === 'confirmed'.
 */
export function projectSessionForParticipant(
  session: SessionRecordInput,
  signups: SignupRecordInput[],
  memberId: string,
  currency = 'EUR',
  now: Date = new Date()
): ClubSessionParticipantDto | null {
  if (session.status === 'draft') {
    return null
  }

  const ordered = sortSignupsByCreatedAt(signups)
  const { finances, amountsBySignupId } = computeClubSessionFinances(session, ordered, currency)

  const confirmedRows = ordered.filter((s) => s.state === 'confirmed')
  const waitlistedRows = ordered.filter((s) => s.state === 'waitlisted')

  const myRow = ordered.find((s) => s.memberId !== null && s.memberId === memberId) ?? null
  let mySignup: ClubSessionParticipantDto['mySignup'] = null

  if (myRow) {
    const waitlistIdx =
      myRow.state === 'waitlisted'
        ? waitlistedRows.findIndex((w) => w.id === myRow.id)
        : -1

    mySignup = {
      id: myRow.id,
      state: myRow.state,
      guestCount: myRow.guestCount,
      shares: getEffectiveShares(myRow),
      paid: myRow.paid,
      owedCents:
        session.status === 'finalized' && myRow.state === 'confirmed'
          ? (amountsBySignupId[myRow.id] ?? 0)
          : null,
      waitlistPosition: waitlistIdx >= 0 ? waitlistIdx + 1 : null
    }
  }

  return {
    id: session.id,
    title: session.title,
    date: session.date,
    startTime: session.startTime,
    endTime: session.endTime,
    venueName: session.venueName,
    status: session.status,
    signupCutoffAt: toNullableIsoString(session.signupCutoffAt),
    isCutoffPassed: isCutoffPassed(session.signupCutoffAt, now),
    canModifySignup: canParticipantModifySession(session, now),
    maxPlayers: session.maxPlayers,
    allowGuests: session.allowGuests,
    maxGuestsPerMember: session.maxGuestsPerMember,
    confirmedSlots: finances.confirmedSlots,
    waitlistedSlots: finances.waitlistedSlots,
    courtCount: finances.courtCount,
    currency,
    estimatedCostPerShareCents: finances.costPerShareCents,
    confirmed: confirmedRows.map((s) => ({
      id: s.id,
      displayName: s.displayName,
      guestCount: s.guestCount,
      isMe: s.memberId !== null && s.memberId === memberId
    })),
    waitlisted: waitlistedRows.map((s) => ({
      id: s.id,
      displayName: s.displayName,
      guestCount: s.guestCount,
      isMe: s.memberId !== null && s.memberId === memberId
    })),
    mySignup
  }
}
