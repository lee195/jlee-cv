import { createError, defineEventHandler, readBody, setResponseStatus } from 'nuxt/server'
import type { ClubMemberDto } from '../../../../../shared/types/club'
import { requireClubDb } from '../../../../db'
import { clubMembers } from '../../../../db/schema'
import { requireOrganizer } from '../../../../utils/club/auth'
import { validateMemberCreateBody } from '../../../../utils/club/validation'

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: unknown; cause?: { code?: unknown } }
  return e.code === '23505' || e.cause?.code === '23505'
}

export default defineEventHandler(async (event): Promise<ClubMemberDto> => {
  await requireOrganizer(event)

  const body = await readBody(event)
  const validated = validateMemberCreateBody(body)
  if (!validated.ok) {
    throw createError({ statusCode: 400, statusMessage: validated.error })
  }

  const db = requireClubDb()

  try {
    const [created] = await db
      .insert(clubMembers)
      .values({
        email: validated.data.email,
        displayName: validated.data.displayName,
        active: validated.data.active
      })
      .returning()

    setResponseStatus(event, 201)
    return {
      id: created!.id,
      email: created!.email,
      displayName: created!.displayName,
      active: created!.active,
      hasSignedIn: created!.googleSub !== null,
      createdAt: created!.createdAt.toISOString(),
      updatedAt: created!.updatedAt.toISOString()
    }
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw createError({
        statusCode: 409,
        statusMessage: 'A member with this email already exists'
      })
    }
    throw err
  }
})
