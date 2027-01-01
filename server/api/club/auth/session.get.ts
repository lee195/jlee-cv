import { defineEventHandler } from 'nuxt/server'
import {
  getOrganizerSession,
  getVerifiedParticipant,
  type ClubAuthStatus
} from '../../../utils/club/auth'

export default defineEventHandler(async (event): Promise<ClubAuthStatus> => {
  const [participant, organizer] = await Promise.all([
    getVerifiedParticipant(event),
    getOrganizerSession(event)
  ])

  return {
    participant,
    organizer
  }
})
