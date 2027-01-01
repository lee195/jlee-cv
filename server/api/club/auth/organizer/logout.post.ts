import { defineEventHandler } from 'nuxt/server'
import { clearOrganizerSession } from '../../../../utils/club/auth'

export default defineEventHandler(async (event) => {
  await clearOrganizerSession(event)
  return { ok: true }
})
