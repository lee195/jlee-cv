import { asc, desc, inArray, ne } from 'drizzle-orm'
import { defineEventHandler } from 'nuxt/server'
import type { ClubSessionParticipantDto } from '../../../../shared/types/club'
import { requireClubDb } from '../../../db'
import { clubSessions, clubSignups, type ClubSignupRow } from '../../../db/schema'
import { requireParticipant } from '../../../utils/club/auth'
import { ensureClubSettings } from '../../../utils/club/dbHelpers'
import { projectSessionForParticipant } from '../../../utils/club/projection'

export default defineEventHandler(async (event): Promise<ClubSessionParticipantDto[]> => {
  const participant = await requireParticipant(event)
  const db = requireClubDb()

  const [settings, sessionRows] = await Promise.all([
    ensureClubSettings(db),
    db
      .select()
      .from(clubSessions)
      .where(ne(clubSessions.status, 'draft'))
      .orderBy(desc(clubSessions.date), desc(clubSessions.createdAt))
  ])

  if (sessionRows.length === 0) return []

  const sessionIds = sessionRows.map((s) => s.id)
  const signupRows = await db
    .select()
    .from(clubSignups)
    .where(inArray(clubSignups.sessionId, sessionIds))
    .orderBy(asc(clubSignups.createdAt), asc(clubSignups.id))

  const signupsBySession = new Map<string, ClubSignupRow[]>()
  for (const row of signupRows) {
    const list = signupsBySession.get(row.sessionId)
    if (list) list.push(row)
    else signupsBySession.set(row.sessionId, [row])
  }

  const now = new Date()
  const projected: ClubSessionParticipantDto[] = []
  for (const session of sessionRows) {
    const dto = projectSessionForParticipant(
      session,
      signupsBySession.get(session.id) ?? [],
      participant.memberId,
      settings.defaultCurrency,
      now
    )
    if (dto) projected.push(dto)
  }

  return projected
})
