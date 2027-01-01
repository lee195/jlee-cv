import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, readBody } from 'nuxt/server'
import type { ClubSessionOrganiserDto } from '../../../../../../../shared/types/club'
import { requireClubDb } from '../../../../../../db'
import { clubSignups } from '../../../../../../db/schema'
import { requireOrganizer } from '../../../../../../utils/club/auth'
import {
  ensureClubSettings,
  loadSessionSignups,
  lockSessionForUpdate,
  promoteWaitlistInTx
} from '../../../../../../utils/club/dbHelpers'
import { projectSessionForOrganizer } from '../../../../../../utils/club/projection'
import {
  isValidUuid,
  validateOrganizerSignupPatchBody
} from '../../../../../../utils/club/validation'

export default defineEventHandler(async (event): Promise<ClubSessionOrganiserDto> => {
  await requireOrganizer(event)

  const sessionId = getRouterParam(event, 'id')
  const signupId = getRouterParam(event, 'signupId')
  if (!isValidUuid(sessionId) || !isValidUuid(signupId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid session or signup ID' })
  }

  const body = await readBody(event)
  const validated = validateOrganizerSignupPatchBody(body)
  if (!validated.ok) {
    throw createError({ statusCode: 400, statusMessage: validated.error })
  }

  const patch = validated.data
  const db = requireClubDb()

  const result = await db.transaction(async (tx) => {
    const session = await lockSessionForUpdate(tx, sessionId)
    if (!session) {
      throw createError({ statusCode: 404, statusMessage: 'Session not found' })
    }

    const [existing] = await tx
      .select()
      .from(clubSignups)
      .where(and(eq(clubSignups.id, signupId), eq(clubSignups.sessionId, sessionId)))
      .limit(1)

    if (!existing) {
      throw createError({ statusCode: 404, statusMessage: 'Signup not found' })
    }

    const now = new Date()
    const paidAtUpdate =
      patch.paid === undefined
        ? {}
        : { paidAt: patch.paid ? (existing.paidAt ?? now) : null }

    await tx
      .update(clubSignups)
      .set({
        ...patch,
        ...paidAtUpdate,
        updatedAt: now
      })
      .where(and(eq(clubSignups.id, signupId), eq(clubSignups.sessionId, sessionId)))

    // If an already-confirmed signup reduced its guestCount, promote waitlisted players who now fit.
    // (Skip auto-promotion when the organiser explicitly changed `state` so manual demotions stick.)
    const reducedConfirmedGuests =
      patch.state === undefined &&
      existing.state === 'confirmed' &&
      patch.guestCount !== undefined &&
      patch.guestCount < existing.guestCount

    if (reducedConfirmedGuests) {
      await promoteWaitlistInTx(tx, sessionId, session.maxPlayers)
    }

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

  return projectSessionForOrganizer(result.session, result.signups, result.currency)
})
