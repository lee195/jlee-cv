import { eq } from 'drizzle-orm'
import type { ClubDatabase } from '../../db'
import { clubAuthAttempts } from '../../db/schema'
import {
  computeNextFailureState,
  evaluateRateLimitCheck,
  type RateLimitCheckResult,
  type RateLimitFailureTransition
} from './rateLimitLogic'

export async function checkOrganizerRateLimit(
  db: ClubDatabase,
  ipHash: string,
  now: Date = new Date()
): Promise<RateLimitCheckResult> {
  const [record] = await db
    .select({
      failedCount: clubAuthAttempts.failedCount,
      windowStartedAt: clubAuthAttempts.windowStartedAt,
      lockedUntil: clubAuthAttempts.lockedUntil
    })
    .from(clubAuthAttempts)
    .where(eq(clubAuthAttempts.ipHash, ipHash))
    .limit(1)

  return evaluateRateLimitCheck(record, now)
}

export async function recordOrganizerLoginFailure(
  db: ClubDatabase,
  ipHash: string,
  now: Date = new Date()
): Promise<RateLimitFailureTransition> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        failedCount: clubAuthAttempts.failedCount,
        windowStartedAt: clubAuthAttempts.windowStartedAt,
        lockedUntil: clubAuthAttempts.lockedUntil
      })
      .from(clubAuthAttempts)
      .where(eq(clubAuthAttempts.ipHash, ipHash))
      .limit(1)

    const next = computeNextFailureState(existing, now)

    await tx
      .insert(clubAuthAttempts)
      .values({
        ipHash,
        failedCount: next.failedCount,
        windowStartedAt: next.windowStartedAt,
        lockedUntil: next.lockedUntil
      })
      .onConflictDoUpdate({
        target: clubAuthAttempts.ipHash,
        set: {
          failedCount: next.failedCount,
          windowStartedAt: next.windowStartedAt,
          lockedUntil: next.lockedUntil
        }
      })

    return next
  })
}

export async function clearOrganizerLoginFailures(
  db: ClubDatabase,
  ipHash: string
): Promise<void> {
  await db.delete(clubAuthAttempts).where(eq(clubAuthAttempts.ipHash, ipHash))
}
