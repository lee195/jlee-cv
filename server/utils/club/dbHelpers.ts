import { asc, eq, inArray } from 'drizzle-orm'
import type { ClubSettingsDto } from '../../../shared/types/club'
import type { ClubDatabase } from '../../db'
import {
  clubSessions,
  clubSettings,
  clubSignups,
  type ClubSessionRow,
  type ClubSettingsRow,
  type ClubSignupRow
} from '../../db/schema'
import { getSignupSlots, selectWaitlistPromotions } from './waitlist'

type ClubTransaction = Parameters<Parameters<ClubDatabase['transaction']>[0]>[0]
type ClubQueryable = ClubDatabase | ClubTransaction

export function formatClubSettingsDto(row: ClubSettingsRow): ClubSettingsDto {
  return {
    defaultVenueName: row.defaultVenueName,
    defaultCostPerCourtCents: row.defaultCostPerCourtCents,
    defaultStartTime: row.defaultStartTime,
    defaultEndTime: row.defaultEndTime,
    defaultCurrency: row.defaultCurrency,
    defaultRoundingMode: row.defaultRoundingMode,
    defaultAllowGuests: row.defaultAllowGuests,
    defaultMaxGuestsPerMember: row.defaultMaxGuestsPerMember,
    updatedAt: row.updatedAt.toISOString()
  }
}

/**
 * Ensures the singleton non-PII club_settings row (id = 1) exists and returns it.
 */
export async function ensureClubSettings(db: ClubQueryable): Promise<ClubSettingsRow> {
  const [existing] = await db
    .select()
    .from(clubSettings)
    .where(eq(clubSettings.id, 1))
    .limit(1)

  if (existing) return existing

  await db
    .insert(clubSettings)
    .values({ id: 1 })
    .onConflictDoNothing({ target: clubSettings.id })

  const [created] = await db
    .select()
    .from(clubSettings)
    .where(eq(clubSettings.id, 1))
    .limit(1)

  return created!
}

/**
 * Locks a club_sessions row FOR UPDATE inside a Postgres transaction so concurrent
 * signups/cancellations cannot race past max_players.
 */
export async function lockSessionForUpdate(
  tx: ClubTransaction,
  sessionId: string
): Promise<ClubSessionRow | null> {
  const [session] = await tx
    .select()
    .from(clubSessions)
    .where(eq(clubSessions.id, sessionId))
    .for('update')
    .limit(1)

  return session ?? null
}

/**
 * Loads all signups for a session ordered FIFO by createdAt ASC.
 */
export async function loadSessionSignups(
  db: ClubQueryable,
  sessionId: string
): Promise<ClubSignupRow[]> {
  return db
    .select()
    .from(clubSignups)
    .where(eq(clubSignups.sessionId, sessionId))
    .orderBy(asc(clubSignups.createdAt), asc(clubSignups.id))
}

/**
 * Promotes waitlisted signups in FIFO order inside an active transaction whenever
 * confirmed capacity has spare slots. Returns the IDs promoted.
 */
export async function promoteWaitlistInTx(
  tx: ClubTransaction,
  sessionId: string,
  maxPlayers: number | null
): Promise<string[]> {
  const signups = await loadSessionSignups(tx, sessionId)
  const confirmedSlots = signups
    .filter((s) => s.state === 'confirmed')
    .reduce((sum, s) => sum + getSignupSlots(s.guestCount), 0)

  const waitlisted = signups
    .filter((s) => s.state === 'waitlisted')
    .map((s) => ({ id: s.id, guestCount: s.guestCount, createdAt: s.createdAt }))

  const promotedIds = selectWaitlistPromotions(waitlisted, maxPlayers, confirmedSlots)
  if (promotedIds.length === 0) return []

  await tx
    .update(clubSignups)
    .set({ state: 'confirmed', updatedAt: new Date() })
    .where(inArray(clubSignups.id, promotedIds))

  return promotedIds
}
