import type { ClubSessionStatus, ClubSignupState } from '../../server/db/schema'

export interface WaitlistSessionPolicy {
  status: ClubSessionStatus
  signupCutoffAt: Date | string | null
  maxPlayers: number | null
  allowGuests: boolean
  maxGuestsPerMember: number
}

export interface ExistingSignupSnapshot {
  id: string
  state: ClubSignupState
  guestCount: number
}

export interface WaitlistCandidate {
  id: string
  guestCount: number
  createdAt: Date | string
}

export type ParticipantSignupDecision =
  | {
      ok: true
      action: 'create' | 'update'
      nextState: ClubSignupState
      guestCount: number
      shouldRunPromotions: boolean
    }
  | {
      ok: false
      statusCode: 400 | 409
      message: string
    }

export type ParticipantLeaveDecision =
  | { ok: true }
  | { ok: false; statusCode: 404 | 409; message: string }

/**
 * Total physical court slots occupied by a signup (participant + guests).
 */
export function getSignupSlots(guestCount: number): number {
  const safeGuests = Number.isFinite(guestCount) && guestCount > 0 ? Math.floor(guestCount) : 0
  return 1 + safeGuests
}

/**
 * Effective cost-splitting shares for a signup.
 * Defaults to 1 + guestCount unless the organiser explicitly sets a positive sharesOverride.
 */
export function getEffectiveShares(signup: {
  guestCount: number
  sharesOverride: number | null
}): number {
  if (
    typeof signup.sharesOverride === 'number' &&
    Number.isFinite(signup.sharesOverride) &&
    signup.sharesOverride > 0
  ) {
    return signup.sharesOverride
  }
  return getSignupSlots(signup.guestCount)
}

export function isCutoffPassed(
  signupCutoffAt: Date | string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!signupCutoffAt) return false
  const cutoff = signupCutoffAt instanceof Date ? signupCutoffAt : new Date(signupCutoffAt)
  if (Number.isNaN(cutoff.getTime())) return false
  return now.getTime() >= cutoff.getTime()
}

export function canParticipantModifySession(
  session: Pick<WaitlistSessionPolicy, 'status' | 'signupCutoffAt'>,
  now: Date = new Date()
): boolean {
  return session.status === 'open' && !isCutoffPassed(session.signupCutoffAt, now)
}

/**
 * Evaluates whether a participant can join or adjust guestCount on a session,
 * enforcing status, cutoff, guest rules, and capacity without silently demoting
 * an already-confirmed participant.
 */
export function evaluateParticipantSignupAction(params: {
  session: WaitlistSessionPolicy
  existingSignup: ExistingSignupSnapshot | null
  requestedGuestCount: number
  confirmedSlots: number
  now?: Date
}): ParticipantSignupDecision {
  const { session, existingSignup, requestedGuestCount, confirmedSlots, now = new Date() } = params

  if (session.status !== 'open') {
    return {
      ok: false,
      statusCode: 409,
      message: 'Signups are currently closed for this session'
    }
  }

  if (isCutoffPassed(session.signupCutoffAt, now)) {
    return {
      ok: false,
      statusCode: 409,
      message: 'The signup cutoff for this session has passed'
    }
  }

  if (!Number.isInteger(requestedGuestCount) || requestedGuestCount < 0) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Guest count must be a non-negative integer'
    }
  }

  if (!session.allowGuests && requestedGuestCount > 0) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Guests are not enabled for this session'
    }
  }

  if (session.allowGuests && requestedGuestCount > session.maxGuestsPerMember) {
    return {
      ok: false,
      statusCode: 400,
      message: `At most ${session.maxGuestsPerMember} guest(s) per participant are allowed`
    }
  }

  const requestedSlots = getSignupSlots(requestedGuestCount)
  const maxPlayers = session.maxPlayers

  if (!existingSignup) {
    const fits = maxPlayers === null || confirmedSlots + requestedSlots <= maxPlayers
    return {
      ok: true,
      action: 'create',
      nextState: fits ? 'confirmed' : 'waitlisted',
      guestCount: requestedGuestCount,
      shouldRunPromotions: false
    }
  }

  const oldSlots = getSignupSlots(existingSignup.guestCount)

  if (existingSignup.state === 'confirmed') {
    const slotsWithoutSelf = Math.max(0, confirmedSlots - oldSlots)
    if (maxPlayers !== null && slotsWithoutSelf + requestedSlots > maxPlayers) {
      const remainingExtra = Math.max(0, maxPlayers - confirmedSlots)
      return {
        ok: false,
        statusCode: 409,
        message:
          remainingExtra === 0
            ? 'No spare spots left to add more guests'
            : `Only ${remainingExtra} spare spot(s) left in this session`
      }
    }

    return {
      ok: true,
      action: 'update',
      nextState: 'confirmed',
      guestCount: requestedGuestCount,
      shouldRunPromotions: requestedSlots < oldSlots
    }
  }

  // Existing waitlisted signup updating guestCount: stay waitlisted and let FIFO promoter check if it now fits.
  return {
    ok: true,
    action: 'update',
    nextState: 'waitlisted',
    guestCount: requestedGuestCount,
    shouldRunPromotions: requestedSlots < oldSlots
  }
}

export function evaluateParticipantLeaveAction(params: {
  session: Pick<WaitlistSessionPolicy, 'status' | 'signupCutoffAt'>
  existingSignup: ExistingSignupSnapshot | null
  now?: Date
}): ParticipantLeaveDecision {
  const { session, existingSignup, now = new Date() } = params

  if (!existingSignup) {
    return {
      ok: false,
      statusCode: 404,
      message: 'You are not signed up for this session'
    }
  }

  if (session.status !== 'open') {
    return {
      ok: false,
      statusCode: 409,
      message: 'Signups are closed; ask the organiser to update your attendance'
    }
  }

  if (isCutoffPassed(session.signupCutoffAt, now)) {
    return {
      ok: false,
      statusCode: 409,
      message: 'The signup cutoff has passed; ask the organiser to update your attendance'
    }
  }

  return { ok: true }
}

/**
 * Scans waitlisted entries in FIFO order (createdAt ASC) and returns the IDs of
 * entries whose total slots (1 + guestCount) fit into remaining capacity.
 */
export function selectWaitlistPromotions(
  waitlisted: WaitlistCandidate[],
  maxPlayers: number | null,
  confirmedSlots: number
): string[] {
  if (waitlisted.length === 0) return []

  const ordered = [...waitlisted].sort((a, b) => {
    const timeA = a.createdAt instanceof Date ? a.createdAt.getTime() : new Date(a.createdAt).getTime()
    const timeB = b.createdAt instanceof Date ? b.createdAt.getTime() : new Date(b.createdAt).getTime()
    if (timeA !== timeB) return timeA - timeB
    return a.id.localeCompare(b.id)
  })

  if (maxPlayers === null) {
    return ordered.map((item) => item.id)
  }

  let remaining = Math.max(0, maxPlayers - confirmedSlots)
  if (remaining <= 0) return []

  const promotedIds: string[] = []
  for (const entry of ordered) {
    const needed = getSignupSlots(entry.guestCount)
    if (needed <= remaining) {
      promotedIds.push(entry.id)
      remaining -= needed
      if (remaining === 0) break
    }
  }

  return promotedIds
}
