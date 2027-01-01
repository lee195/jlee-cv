import { asc } from 'drizzle-orm'
import { defineEventHandler } from 'nuxt/server'
import type { ClubMemberDto } from '../../../../../shared/types/club'
import { requireClubDb } from '../../../../db'
import { clubMembers } from '../../../../db/schema'
import { requireOrganizer } from '../../../../utils/club/auth'

export default defineEventHandler(async (event): Promise<ClubMemberDto[]> => {
  await requireOrganizer(event)
  const db = requireClubDb()

  const rows = await db
    .select()
    .from(clubMembers)
    .orderBy(asc(clubMembers.displayName), asc(clubMembers.email))

  return rows.map((m) => ({
    id: m.id,
    email: m.email,
    displayName: m.displayName,
    active: m.active,
    hasSignedIn: m.googleSub !== null,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString()
  }))
})
