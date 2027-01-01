import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'nuxt/server'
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
import { isValidUuid } from '../../../../utils/club/validation'
import { evaluateParticipantLeaveAction } from '../../../../utils/club/waitlist'

export default defineEventHandler(async (event): Promise<ClubSessionParticipantDto> => {
  const participant = await requireParticipant(event)

  const sessionId = getRouterParam(event, 'id')
  if (!isValidUuid(sessionId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid session ID' })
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

    const now = new Date()
    const decision = evaluateParticipantLeaveAction({
      session,
      existingSignup: existing
        ? { id: existing.id, state: existing.state, guestCount: existing.guestCount }
        : null,
      now
    })

    if (!decision.ok) {
      throw createError({
        statusCode: decision.statusCode,
        statusMessage: decision.message
      })
    }

    await tx
      .delete(clubSignups)
      .where(and(eq(clubSignups.id, existing!.id), eq(clubSignups.sessionId, sessionId)))

    if (existing!.state === 'confirmed') {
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
