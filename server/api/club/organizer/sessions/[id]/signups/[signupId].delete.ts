import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'nuxt/server'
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
import { isValidUuid } from '../../../../../../utils/club/validation'

export default defineEventHandler(async (event): Promise<ClubSessionOrganiserDto> => {
  await requireOrganizer(event)

  const sessionId = getRouterParam(event, 'id')
  const signupId = getRouterParam(event, 'signupId')
  if (!isValidUuid(sessionId) || !isValidUuid(signupId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid session or signup ID' })
  }

  const db = requireClubDb()

  const result = await db.transaction(async (tx) => {
    const session = await lockSessionForUpdate(tx, sessionId)
    if (!session) {
      throw createError({ statusCode: 404, statusMessage: 'Session not found' })
    }

    const [deleted] = await tx
      .delete(clubSignups)
      .where(and(eq(clubSignups.id, signupId), eq(clubSignups.sessionId, sessionId)))
      .returning({ id: clubSignups.id, state: clubSignups.state })

    if (!deleted) {
      throw createError({ statusCode: 404, statusMessage: 'Signup not found' })
    }

    if (deleted.state === 'confirmed') {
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
