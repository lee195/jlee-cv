import { asc, desc } from 'drizzle-orm'
import { defineEventHandler } from 'nuxt/server'
import type { ClubMemberDto, ClubOrganizerBootstrapDto } from '../../../../shared/types/club'
import { requireClubDb } from '../../../db'
import { clubMembers, clubSessions, clubSignups, type ClubSignupRow } from '../../../db/schema'
import { requireOrganizer } from '../../../utils/club/auth'
import { ensureClubSettings, formatClubSettingsDto } from '../../../utils/club/dbHelpers'
import { projectSessionForOrganizer } from '../../../utils/club/projection'

export default defineEventHandler(async (event): Promise<ClubOrganizerBootstrapDto> => {
  await requireOrganizer(event)
  const db = requireClubDb()

  const [settingsRow, memberRows, sessionRows, signupRows] = await Promise.all([
    ensureClubSettings(db),
    db
      .select()
      .from(clubMembers)
      .orderBy(asc(clubMembers.displayName), asc(clubMembers.email)),
    db
      .select()
      .from(clubSessions)
      .orderBy(desc(clubSessions.date), desc(clubSessions.createdAt)),
    db
      .select()
      .from(clubSignups)
      .orderBy(asc(clubSignups.createdAt), asc(clubSignups.id))
  ])

  const signupsBySession = new Map<string, ClubSignupRow[]>()
  for (const row of signupRows) {
    const list = signupsBySession.get(row.sessionId)
    if (list) list.push(row)
    else signupsBySession.set(row.sessionId, [row])
  }

  const members: ClubMemberDto[] = memberRows.map((m) => ({
    id: m.id,
    email: m.email,
    displayName: m.displayName,
    active: m.active,
    hasSignedIn: m.googleSub !== null,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString()
  }))

  const now = new Date()
  const sessions = sessionRows.map((session) =>
    projectSessionForOrganizer(
      session,
      signupsBySession.get(session.id) ?? [],
      settingsRow.defaultCurrency,
      now
    )
  )

  return {
    settings: formatClubSettingsDto(settingsRow),
    members,
    sessions
  }
})
