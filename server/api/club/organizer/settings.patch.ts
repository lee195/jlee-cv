import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, readBody } from 'nuxt/server'
import type { ClubSettingsDto } from '../../../../shared/types/club'
import { requireClubDb } from '../../../db'
import { clubSettings } from '../../../db/schema'
import { requireOrganizer } from '../../../utils/club/auth'
import { ensureClubSettings, formatClubSettingsDto } from '../../../utils/club/dbHelpers'
import { validateSettingsPatchBody } from '../../../utils/club/validation'

export default defineEventHandler(async (event): Promise<ClubSettingsDto> => {
  await requireOrganizer(event)

  const body = await readBody(event)
  const validated = validateSettingsPatchBody(body)
  if (!validated.ok) {
    throw createError({ statusCode: 400, statusMessage: validated.error })
  }

  const db = requireClubDb()
  await ensureClubSettings(db)

  const [updated] = await db
    .update(clubSettings)
    .set({
      ...validated.data,
      updatedAt: new Date()
    })
    .where(eq(clubSettings.id, 1))
    .returning()

  return formatClubSettingsDto(updated!)
})
