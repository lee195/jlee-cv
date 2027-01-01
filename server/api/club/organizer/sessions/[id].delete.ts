import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'nuxt/server'
import { requireClubDb } from '../../../../db'
import { clubSessions } from '../../../../db/schema'
import { requireOrganizer } from '../../../../utils/club/auth'
import { isValidUuid } from '../../../../utils/club/validation'

export default defineEventHandler(async (event) => {
  await requireOrganizer(event)

  const id = getRouterParam(event, 'id')
  if (!isValidUuid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid session ID' })
  }

  const db = requireClubDb()
  const [deleted] = await db
    .delete(clubSessions)
    .where(eq(clubSessions.id, id))
    .returning({ id: clubSessions.id })

  if (!deleted) {
    throw createError({ statusCode: 404, statusMessage: 'Session not found' })
  }

  return { ok: true, id: deleted.id }
})
