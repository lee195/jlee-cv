import { and, eq } from 'drizzle-orm'
import { sendRedirect } from 'nuxt/server'
import { getClubDb } from '../../../db'
import { clubMembers } from '../../../db/schema'
import {
  clearParticipantSession,
  normalizeEmail,
  setParticipantSession
} from '../../../utils/club/auth'

interface GoogleUserInfo {
  sub?: string
  email?: string
  email_verified?: boolean
  name?: string
}

export default defineOAuthGoogleEventHandler({
  config: {
    scope: ['openid', 'email', 'profile']
  },
  async onSuccess(event, { user }) {
    const googleUser = user as GoogleUserInfo | undefined
    const rawEmail = typeof googleUser?.email === 'string' ? googleUser.email : ''
    const googleSub = typeof googleUser?.sub === 'string' ? googleUser.sub.trim() : ''

    if (!rawEmail || googleUser?.email_verified === false) {
      await clearParticipantSession(event)
      return sendRedirect(event, '/club?error=unverified_email')
    }

    const db = getClubDb()
    if (!db) {
      return sendRedirect(event, '/club?error=service_unavailable')
    }

    const email = normalizeEmail(rawEmail)
    const [member] = await db
      .select({
        id: clubMembers.id,
        email: clubMembers.email,
        displayName: clubMembers.displayName,
        googleSub: clubMembers.googleSub
      })
      .from(clubMembers)
      .where(and(eq(clubMembers.email, email), eq(clubMembers.active, true)))
      .limit(1)

    if (!member) {
      await clearParticipantSession(event)
      return sendRedirect(event, '/club?error=not_invited')
    }

    // Bind google_sub on first login; reject if an already-bound account mismatches.
    if (googleSub) {
      if (member.googleSub && member.googleSub !== googleSub) {
        await clearParticipantSession(event)
        return sendRedirect(event, '/club?error=account_mismatch')
      }
      if (!member.googleSub) {
        await db
          .update(clubMembers)
          .set({ googleSub, updatedAt: new Date() })
          .where(eq(clubMembers.id, member.id))
      }
    }

    await setParticipantSession(event, {
      memberId: member.id,
      email: member.email,
      displayName: member.displayName
    })

    return sendRedirect(event, '/club')
  },
  onError(event, error) {
    console.warn('[club/auth/google] OAuth error:', error?.message ?? 'unknown')
    return sendRedirect(event, '/club?error=oauth_failed')
  }
})
