import { createHmac } from 'node:crypto'

export interface RateLimitConfig {
  maxFailures: number
  windowMs: number
  lockDurationMs: number
}

export const ORGANIZER_RATE_LIMIT_CONFIG: RateLimitConfig = {
  maxFailures: 5,
  windowMs: 15 * 60 * 1000,
  lockDurationMs: 15 * 60 * 1000
}

export interface RateLimitRecord {
  failedCount: number
  windowStartedAt: Date
  lockedUntil: Date | null
}

export interface RateLimitCheckResult {
  allowed: boolean
  retryAfterSeconds: number
}

export interface RateLimitFailureTransition {
  failedCount: number
  windowStartedAt: Date
  lockedUntil: Date | null
  locked: boolean
  retryAfterSeconds: number
}

/**
 * Computes a keyed HMAC hash of the client IP so raw IPs are never stored in Neon Postgres.
 */
export function computeIpHash(ip: string, secretKey: string): string {
  const normalizedIp = ip.trim() || 'unknown'
  return createHmac('sha256', secretKey).update(normalizedIp).digest('hex')
}

export function evaluateRateLimitCheck(
  record: RateLimitRecord | null | undefined,
  now: Date,
  _config: RateLimitConfig = ORGANIZER_RATE_LIMIT_CONFIG
): RateLimitCheckResult {
  if (!record || !record.lockedUntil) {
    return { allowed: true, retryAfterSeconds: 0 }
  }

  const remainingMs = record.lockedUntil.getTime() - now.getTime()
  if (remainingMs <= 0) {
    return { allowed: true, retryAfterSeconds: 0 }
  }

  return {
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000))
  }
}

export function computeNextFailureState(
  record: RateLimitRecord | null | undefined,
  now: Date,
  config: RateLimitConfig = ORGANIZER_RATE_LIMIT_CONFIG
): RateLimitFailureTransition {
  const windowExpired =
    !record || now.getTime() - record.windowStartedAt.getTime() >= config.windowMs

  const priorLockExpired =
    record?.lockedUntil !== null &&
    record?.lockedUntil !== undefined &&
    record.lockedUntil.getTime() <= now.getTime()

  const shouldReset = windowExpired || priorLockExpired
  const windowStartedAt = shouldReset ? now : record!.windowStartedAt
  const failedCount = shouldReset ? 1 : record!.failedCount + 1

  if (failedCount >= config.maxFailures) {
    const lockedUntil = new Date(now.getTime() + config.lockDurationMs)
    return {
      failedCount,
      windowStartedAt,
      lockedUntil,
      locked: true,
      retryAfterSeconds: Math.max(1, Math.ceil(config.lockDurationMs / 1000))
    }
  }

  return {
    failedCount,
    windowStartedAt,
    lockedUntil: null,
    locked: false,
    retryAfterSeconds: 0
  }
}
