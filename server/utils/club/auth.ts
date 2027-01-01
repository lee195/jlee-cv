import { and, eq } from 'drizzle-orm'
import { createError, useSession, type RequestEvent } from 'nuxt/server'
import { getClubDb } from '../../db'
import { clubMembers } from '../../db/schema'

export interface ClubParticipantSessionUser {
  memberId: string
  email: string
  displayName: string
}

export interface ClubOrganizerSessionData {
  authenticated?: boolean
  authenticatedAt?: string
}

export interface ClubAuthStatus {
  participant: ClubParticipantSessionUser | null
  organizer: boolean
}

const ORGANIZER_SESSION_COOKIE_NAME = 'club-organizer-session'
const ORGANIZER_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7 // 7 days

function getOrganizerSessionConfig() {
  const isProd = process.env.NODE_ENV === 'production'
  return {
    name: ORGANIZER_SESSION_COOKIE_NAME,
    maxAge: ORGANIZER_SESSION_MAX_AGE_SECONDS,
    cookie: {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: isProd,
      path: '/'
    }
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export async function setParticipantSession(
  event: RequestEvent,
  user: ClubParticipantSessionUser
): Promise<void> {
  await replaceUserSession(event, {
    user,
    loggedInAt: new Date().toISOString()
  })
}

export async function clearParticipantSession(event: RequestEvent): Promise<void> {
  try {
    await clearUserSession(event)
  } catch {
    // Ignore when appSecret is unset during misconfigured local runs
  }
}

/**
 * Verifies both the sealed participant cookie AND active membership in Neon Postgres.
 * Deactivating or removing a member in the Organiser UI revokes access immediately.
 */
export async function getVerifiedParticipant(
  event: RequestEvent
): Promise<ClubParticipantSessionUser | null> {
  let session: Awaited<ReturnType<typeof getUserSession>>
  try {
    session = await getUserSession(event)
  } catch {
    return null
  }

  const memberId = session.user?.memberId
  if (!memberId) return null

  const db = getClubDb()
  if (!db) return null

  const [member] = await db
    .select({
      id: clubMembers.id,
      email: clubMembers.email,
      displayName: clubMembers.displayName
    })
    .from(clubMembers)
    .where(and(eq(clubMembers.id, memberId), eq(clubMembers.active, true)))
    .limit(1)

  if (!member) {
    await clearParticipantSession(event)
    return null
  }

  return {
    memberId: member.id,
    email: member.email,
    displayName: member.displayName
  }
}

export async function requireParticipant(
  event: RequestEvent
): Promise<ClubParticipantSessionUser> {
  const participant = await getVerifiedParticipant(event)
  if (!participant) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Participant authentication required'
    })
  }
  return participant
}

export async function getOrganizerSession(event: RequestEvent): Promise<boolean> {
  try {
    const session = await useSession<ClubOrganizerSessionData>(event, getOrganizerSessionConfig())
    return session.data?.authenticated === true
  } catch {
    return false
  }
}

export async function setOrganizerSession(event: RequestEvent): Promise<void> {
  const session = await useSession<ClubOrganizerSessionData>(event, getOrganizerSessionConfig())
  await session.update({
    authenticated: true,
    authenticatedAt: new Date().toISOString()
  })
}

export async function clearOrganizerSession(event: RequestEvent): Promise<void> {
  try {
    const session = await useSession<ClubOrganizerSessionData>(event, getOrganizerSessionConfig())
    await session.clear()
  } catch {
    // Ignore if appSecret is missing
  }
}

export async function requireOrganizer(event: RequestEvent): Promise<void> {
  const authenticated = await getOrganizerSession(event)
  if (!authenticated) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Organiser authentication required'
    })
  }
}
