import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { hashPassphrase, verifyPassphrase } from '../server/utils/club/passphrase.ts'
import {
  computeIpHash,
  computeNextFailureState,
  evaluateRateLimitCheck,
  ORGANIZER_RATE_LIMIT_CONFIG
} from '../server/utils/club/rateLimitLogic.ts'

describe('Club organiser passphrase hashing (scrypt)', () => {
  it('hashes and verifies valid passphrases with unique random salts', async () => {
    const hashA = await hashPassphrase('shuttlecock-friday-2027')
    const hashB = await hashPassphrase('shuttlecock-friday-2027')

    assert.notEqual(hashA, hashB, 'salts must be unique per hash')
    assert.ok(hashA.startsWith('scrypt$16384$8$1$'))
    assert.equal(await verifyPassphrase('shuttlecock-friday-2027', hashA), true)
    assert.equal(await verifyPassphrase('shuttlecock-friday-2027', hashB), true)
    assert.equal(await verifyPassphrase('wrong-passphrase-2027', hashA), false)
    assert.equal(await verifyPassphrase('', hashA), false)
  })

  it('rejects passphrases shorter than 8 characters and malformed stored hashes', async () => {
    await assert.rejects(() => hashPassphrase('short'), /at least 8 characters/)
    assert.equal(await verifyPassphrase('valid-passphrase', 'not-a-valid-hash'), false)
    assert.equal(await verifyPassphrase('valid-passphrase', 'scrypt$16$8$1$aa$bb'), false)
    assert.equal(await verifyPassphrase('valid-passphrase', ''), false)
  })
})

describe('Club organiser login rate limiter', () => {
  it('hashes IPs deterministically per secret without exposing raw IP', () => {
    const hash1 = computeIpHash('203.0.113.42', 'secret-a')
    const hash2 = computeIpHash('203.0.113.42', 'secret-a')
    const hashOtherSecret = computeIpHash('203.0.113.42', 'secret-b')

    assert.equal(hash1, hash2)
    assert.notEqual(hash1, hashOtherSecret)
    assert.ok(!hash1.includes('203.0.113.42'))
    assert.equal(hash1.length, 64)
  })

  it('locks after maxFailures within the window and resets once window or lock expires', () => {
    const t0 = new Date('2027-01-01T12:00:00Z')
    let state = computeNextFailureState(null, t0)
    assert.equal(state.failedCount, 1)
    assert.equal(state.locked, false)

    for (let i = 2; i < ORGANIZER_RATE_LIMIT_CONFIG.maxFailures; i++) {
      state = computeNextFailureState(state, new Date(t0.getTime() + i * 1000))
      assert.equal(state.failedCount, i)
      assert.equal(state.locked, false)
    }

    // 5th failure triggers lock
    const tLock = new Date(t0.getTime() + 10_000)
    state = computeNextFailureState(state, tLock)
    assert.equal(state.failedCount, ORGANIZER_RATE_LIMIT_CONFIG.maxFailures)
    assert.equal(state.locked, true)
    assert.ok(state.lockedUntil instanceof Date)
    assert.ok(state.retryAfterSeconds > 0)

    // Still blocked mid-lock
    const midCheck = evaluateRateLimitCheck(state, new Date(tLock.getTime() + 60_000))
    assert.equal(midCheck.allowed, false)
    assert.ok(midCheck.retryAfterSeconds > 0)

    // Allowed again once lock expires
    const afterLock = new Date(tLock.getTime() + ORGANIZER_RATE_LIMIT_CONFIG.lockDurationMs + 1000)
    const afterCheck = evaluateRateLimitCheck(state, afterLock)
    assert.equal(afterCheck.allowed, true)
    assert.equal(afterCheck.retryAfterSeconds, 0)

    // Next failure after lock expiry resets counter to 1
    const resetState = computeNextFailureState(state, afterLock)
    assert.equal(resetState.failedCount, 1)
    assert.equal(resetState.locked, false)
    assert.equal(resetState.lockedUntil, null)
  })
})

describe('Club privacy & route isolation static audit', () => {
  it('stores zero payment or personal contact PII columns in Drizzle schema and SQL migrations', () => {
    const schemaSource = readFileSync(join(process.cwd(), 'server/db/schema.ts'), 'utf8')
    const migrationsDir = join(process.cwd(), 'server/db/migrations')
    const sqlFiles = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql'))
    assert.ok(sqlFiles.length >= 1, 'Expected at least one generated SQL migration')

    const combinedSql = sqlFiles
      .map((f) => readFileSync(join(migrationsDir, f), 'utf8'))
      .join('\n')

    const forbiddenIdentifiers = [
      'iban',
      'bic',
      'paypal',
      'bank_account',
      'bank_name',
      'organizer_phone',
      'organizer_email',
      'venue_email',
      'templates_json'
    ]

    for (const token of forbiddenIdentifiers) {
      assert.ok(
        !combinedSql.toLowerCase().includes(token),
        `Forbidden payment/contact PII token "${token}" found in SQL migration`
      )
      assert.ok(
        !schemaSource.toLowerCase().includes(`'${token}'`),
        `Forbidden payment/contact PII column "${token}" found in server/db/schema.ts`
      )
    }
  })

  it('keeps nuxt-auth-utils server-only and sets no-cache/noindex/no-prerender on /club routes', () => {
    const nuxtConfig = readFileSync(join(process.cwd(), 'nuxt.config.ts'), 'utf8')
    assert.match(nuxtConfig, /serverUtilsOnly:\s*true/)
    assert.match(nuxtConfig, /'\/club':\s*\{[\s\S]*prerender:\s*false/)
    assert.match(nuxtConfig, /'\/club\/\*\*':\s*\{[\s\S]*prerender:\s*false/)
    assert.match(nuxtConfig, /'\/api\/club\/\*\*':\s*\{[\s\S]*prerender:\s*false/)
    assert.match(nuxtConfig, /'Cache-Control':\s*'private, no-store'/)
    assert.match(nuxtConfig, /'X-Robots-Tag':\s*'noindex, nofollow'/)
  })
})
