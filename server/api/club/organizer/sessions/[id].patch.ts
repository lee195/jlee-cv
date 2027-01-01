import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, readBody } from 'nuxt/server'
import type { ClubSessionOrganiserDto } from '../../../../../shared/types/club'
import { requireClubDb } from '../../../../db'
import { clubSessions } from '../../../../db/schema'
import { requireOrganizer } from '../../../../utils/club/auth'
import {
  ensureClubSettings,
  loadSessionSignups,
  lockSessionForUpdate,
  promoteWaitlistInTx
} from '../../../../utils/club/dbHelpers'
import { projectSessionForOrganizer } from '../../../../utils/club/projection'
import { isValidUuid, validateSessionPatchBody } from '../../../../utils/club/validation'

export default defineEventHandler(async (event): Promise<ClubSessionOrganiserDto> => {
  await requireOrganizer(event)

  const id = getRouterParam(event, 'id')
  if (!isValidUuid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid session ID' })
  }

  const body = await readBody(event)
  const validated = validateSessionPatchBody(body)
  if (!validated.ok) {
    throw createError({ statusCode: 400, statusMessage: validated.error })
  }

  const db = requireClubDb()

  const result = await db.transaction(async (tx) => {
    const existing = await lockSessionForUpdate(tx, id)
    if (!existing) {
      throw createError({ statusCode: 404, statusMessage: 'Session not found' })
    }

    const [updated] = await tx
      .update(clubSessions)
      .set({
        ...validated.data,
        updatedAt: new Date()
      })
      .where(eq(clubSessions.id, id))
      .returning()

    const capacityIncreased =
      validated.data.maxPlayers !== undefined &&
      (validated.data.maxPlayers === null ||
        (existing.maxPlayers !== null && validated.data.maxPlayers > existing.maxPlayers))

    if (capacityIncreased) {
      await promoteWaitlistInTx(tx, id, updated!.maxPlayers)
    }

    const [settings, signups] = await Promise.all([
      ensureClubSettings(tx),
      loadSessionSignups(tx, id)
    ])

    return {
      session: updated!,
      signups,
      currency: settings.defaultCurrency
    }
  })

  return projectSessionForOrganizer(result.session, result.signups, result.currency)
})
