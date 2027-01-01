import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, readBody, setResponseStatus } from 'nuxt/server'
import type { ClubSessionOrganiserDto } from '../../../../../../../shared/types/club'
import { requireClubDb } from '../../../../../../db'
import { clubMembers, clubSignups } from '../../../../../../db/schema'
import { requireOrganizer } from '../../../../../../utils/club/auth'
import {
  ensureClubSettings,
  loadSessionSignups,
  lockSessionForUpdate
} from '../../../../../../utils/club/dbHelpers'
import { projectSessionForOrganizer } from '../../../../../../utils/club/projection'
import {
  isValidUuid,
  validateOrganizerSignupCreateBody
} from '../../../../../../utils/club/validation'
import { getSignupSlots } from '../../../../../../utils/club/waitlist'

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: unknown; cause?: { code?: unknown } }
  return e.code === '23505' || e.cause?.code === '23505'
}

export default defineEventHandler(async (event): Promise<ClubSessionOrganiserDto> => {
  await requireOrganizer(event)

  const sessionId = getRouterParam(event, 'id')
  if (!isValidUuid(sessionId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid session ID' })
  }

  const body = await readBody(event)
  const validated = validateOrganizerSignupCreateBody(body)
  if (!validated.ok) {
    throw createError({ statusCode: 400, statusMessage: validated.error })
  }

  const input = validated.data
  const db = requireClubDb()

  try {
    const result = await db.transaction(async (tx) => {
      const session = await lockSessionForUpdate(tx, sessionId)
      if (!session) {
        throw createError({ statusCode: 404, statusMessage: 'Session not found' })
      }

      let displayName = input.displayName ?? ''
      if (input.memberId) {
        const [member] = await tx
          .select({ id: clubMembers.id, displayName: clubMembers.displayName })
          .from(clubMembers)
          .where(eq(clubMembers.id, input.memberId))
          .limit(1)

        if (!member) {
          throw createError({ statusCode: 404, statusMessage: 'Member not found' })
        }
        if (!displayName) {
          displayName = member.displayName
        }
      }

      const existingSignups = await loadSessionSignups(tx, sessionId)
      const confirmedSlots = existingSignups
        .filter((s) => s.state === 'confirmed')
        .reduce((sum, s) => sum + getSignupSlots(s.guestCount), 0)

      const requestedSlots = getSignupSlots(input.guestCount)
      const defaultState =
        session.maxPlayers === null || confirmedSlots + requestedSlots <= session.maxPlayers
          ? 'confirmed'
          : 'waitlisted'

      const now = new Date()
      await tx.insert(clubSignups).values({
        sessionId,
        memberId: input.memberId,
        displayName,
        guestCount: input.guestCount,
        sharesOverride: input.sharesOverride,
        state: input.state ?? defaultState,
        isOrganizer: input.isOrganizer,
        paid: input.paid,
        paidAt: input.paid ? now : null
      })

      const [settings, updatedSignups] = await Promise.all([
        ensureClubSettings(tx),
        loadSessionSignups(tx, sessionId)
      ])

      return {
        session,
        signups: updatedSignups,
        currency: settings.defaultCurrency
      }
    })

    setResponseStatus(event, 201)
    return projectSessionForOrganizer(result.session, result.signups, result.currency)
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw createError({
        statusCode: 409,
        statusMessage: 'This member is already signed up for this session'
      })
    }
    throw err
  }
})
