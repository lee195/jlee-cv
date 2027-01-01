import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, readBody } from 'nuxt/server'
import type { ClubMemberDto } from '../../../../../shared/types/club'
import { requireClubDb } from '../../../../db'
import { clubMembers } from '../../../../db/schema'
import { requireOrganizer } from '../../../../utils/club/auth'
import { isValidUuid, validateMemberPatchBody } from '../../../../utils/club/validation'

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: unknown; cause?: { code?: unknown } }
  return e.code === '23505' || e.cause?.code === '23505'
}

export default defineEventHandler(async (event): Promise<ClubMemberDto> => {
  await requireOrganizer(event)

  const id = getRouterParam(event, 'id')
  if (!isValidUuid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid member ID' })
  }

  const body = await readBody(event)
  const validated = validateMemberPatchBody(body)
  if (!validated.ok) {
    throw createError({ statusCode: 400, statusMessage: validated.error })
  }

  const db = requireClubDb()
  const [existing] = await db
    .select()
    .from(clubMembers)
    .where(eq(clubMembers.id, id))
    .limit(1)

  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Member not found' })
  }

  const emailChanged =
    validated.data.email !== undefined && validated.data.email !== existing.email

  try {
    const [updated] = await db
      .update(clubMembers)
      .set({
        ...validated.data,
        ...(emailChanged ? { googleSub: null } : {}),
        updatedAt: new Date()
      })
      .where(eq(clubMembers.id, id))
      .returning()

    return {
      id: updated!.id,
      email: updated!.email,
      displayName: updated!.displayName,
      active: updated!.active,
      hasSignedIn: updated!.googleSub !== null,
      createdAt: updated!.createdAt.toISOString(),
      updatedAt: updated!.updatedAt.toISOString()
    }
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Another member already uses this email'
      })
    }
    throw err
  }
})
