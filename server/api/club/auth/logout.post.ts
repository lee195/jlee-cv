import { defineEventHandler } from 'nuxt/server'
import { clearParticipantSession } from '../../../utils/club/auth'

export default defineEventHandler(async (event) => {
  await clearParticipantSession(event)
  return { ok: true }
})
