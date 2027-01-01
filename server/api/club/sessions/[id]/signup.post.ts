import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, readBody } from 'nuxt/server'
import type { ClubSessionParticipantDto } from '../../../../../shared/types/club'
import { requireClubDb } from '../../../../db'
import { clubSignups } from '../../../../db/schema'
import { requireParticipant } from '../../../../utils/club/auth'
import {
  ensureClubSettings,
  loadSessionSignups,
  lockSessionForUpdate,
  promoteWaitlistInTx
} from '../../../../utils/club/dbHelpers'
import { projectSessionForParticipant } from '../../../../utils/club/projection'
import {
  isValidUuid,
  validateParticipantSignupBody
} from '../../../../utils/club/validation'
import {
  evaluateParticipantSignupAction,
  getSignupSlots
} from '../../../../utils/club/waitlist'

export default defineEventHandler(async (event): Promise<ClubSessionParticipantDto> => {
  const participant = await requireParticipant(event)

  const sessionId = getRouterParam(event, 'id')
  if (!isValidUuid(sessionId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid session ID' })
  }

  const rawBody = await readBody(event).catch(() => undefined)
  const validated = validateParticipantSignupBody(rawBody)
  if (!validated.ok) {
    throw createError({ statusCode: 400, statusMessage: validated.error })
  }

  const db = requireClubDb()

  const result = await db.transaction(async (tx) => {
    const session = await lockSessionForUpdate(tx, sessionId)
    if (!session || session.status === 'draft') {
      throw createError({ statusCode: 404, statusMessage: 'Session not found' })
    }

    const currentSignups = await loadSessionSignups(tx, sessionId)
    const existing =
      currentSignups.find((s) => s.memberId !== null && s.memberId === participant.memberId) ?? null

    const confirmedSlots = currentSignups
      .filter((s) => s.state === 'confirmed')
      .reduce((sum, s) => sum + getSignupSlots(s.guestCount), 0)

    const now = new Date()
    const decision = evaluateParticipantSignupAction({
      session,
      existingSignup: existing
        ? { id: existing.id, state: existing.state, guestCount: existing.guestCount }
        : null,
      requestedGuestCount: validated.data.guestCount,
      confirmedSlots,
      now
    })

    if (!decision.ok) {
      throw createError({
        statusCode: decision.statusCode,
        statusMessage: decision.message
      })
    }

    if (decision.action === 'create') {
      await tx.insert(clubSignups).values({
        sessionId,
        memberId: participant.memberId,
        displayName: participant.displayName,
        guestCount: decision.guestCount,
        state: decision.nextState,
        isOrganizer: false,
        paid: false
      })
    } else if (existing) {
      await tx
        .update(clubSignups)
        .set({
          displayName: participant.displayName,
          guestCount: decision.guestCount,
          state: decision.nextState,
          updatedAt: now
        })
        .where(and(eq(clubSignups.id, existing.id), eq(clubSignups.sessionId, sessionId)))
    }

    if (decision.shouldRunPromotions) {
      await promoteWaitlistInTx(tx, sessionId, session.maxPlayers)
    }

    const [settings, updatedSignups] = await Promise.all([
      ensureClubSettings(tx),
      loadSessionSignups(tx, sessionId)
    ])

    return {
      session,
      signups: updatedSignups,
      currency: settings.defaultCurrency,
      now
    }
  })

  const dto = projectSessionForParticipant(
    result.session,
    result.signups,
    participant.memberId,
    result.currency,
    result.now
  )

  if (!dto) {
    throw createError({ statusCode: 404, statusMessage: 'Session not found' })
  }

  return dto
})
