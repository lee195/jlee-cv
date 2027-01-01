import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import {
  hashPassphrase,
  MAX_PASSPHRASE_LENGTH,
  validateLoginPassphraseBody,
  verifyPassphrase
} from '../server/utils/club/passphrase.ts'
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

  it('supports complex Unicode, punctuation, and symbol passphrases accurately', async () => {
    const complex = `배드민턴!@#$%^&*()_+-=[]{}|;':",./<>? 🏸`
    const stored = await hashPassphrase(complex)
    assert.equal(await verifyPassphrase(complex, stored), true)
    assert.equal(await verifyPassphrase(complex.slice(0, -1), stored), false)
  })

  it('rejects passphrases shorter than 8 characters', async () => {
    await assert.rejects(() => hashPassphrase('short'), /at least 8 characters/)
  })
})

describe('Malicious password & request body inputs', () => {
  it('blocks oversized and NFKC-amplification DoS inputs without hanging', async () => {
    const stored = await hashPassphrase('legit-organiser-passphrase')
    const hugeAscii = 'a'.repeat(100_000)
    const justOverLimit = 'a'.repeat(MAX_PASSPHRASE_LENGTH + 1)
    // U+FDFA ("ﷺ") is 1 UTF-16 code unit but expands to 18 characters under NFKC (8,448 UTF-8 bytes)
    const nfkcBomb = '\uFDFA'.repeat(256)

    for (const payload of [hugeAscii, justOverLimit, nfkcBomb]) {
      assert.equal(validateLoginPassphraseBody({ passphrase: payload }).ok, false)
      await assert.rejects(() => hashPassphrase(payload), /at most 256 characters/)
      assert.equal(await verifyPassphrase(payload, stored), false)
    }
  })

  it('rejects non-string, type-confusion, and prototype-chain payloads safely', async () => {
    const validPass = 'legit-organiser-passphrase'
    const stored = await hashPassphrase(validPass)

    const maliciousBodies: unknown[] = [
      null,
      undefined,
      '',
      123,
      true,
      [validPass],
      {},
      { passphrase: null },
      { passphrase: undefined },
      { passphrase: 12345678 },
      { passphrase: true },
      { passphrase: [validPass] },
      { passphrase: { $ne: '' } },
      { passphrase: { toString: () => validPass } },
      // Inherited prototype property must not be accepted as own passphrase
      Object.create({ passphrase: validPass }),
      JSON.parse(`{"__proto__":{"passphrase":"${validPass}"}}`)
    ]

    for (const body of maliciousBodies) {
      assert.equal(validateLoginPassphraseBody(body).ok, false)
    }

    const nonStringPassphrases: unknown[] = [
      null,
      undefined,
      0,
      12345678,
      true,
      [validPass],
      { $ne: '' },
      { toString: () => validPass },
      Symbol('pass')
    ]

    for (const bad of nonStringPassphrases) {
      assert.equal(await verifyPassphrase(bad, stored), false)
      assert.equal(await verifyPassphrase(validPass, bad), false)
    }
  })

  it('does not bypass or crash on null bytes, injection strings, control chars, or boundary mutations', async () => {
    const validPass = 'shuttlecock-friday-2027'
    const stored = await hashPassphrase(validPass)

    const hostileInputs = [
      `${validPass}\0`,
      `${validPass}\0ignored`,
      `\0${validPass}`,
      `${validPass} `,
      ` ${validPass}`,
      `${validPass}\n`,
      `${validPass}\r\n`,
      validPass.toUpperCase(),
      validPass.slice(0, -1),
      `${validPass}x`,
      `' OR '1'='1`,
      `'; DROP TABLE club_auth_attempts; --`,
      `<script>alert(1)</script>`,
      `$(whoami)`,
      '`id`',
      `${validPass}\u202E`, // RTL override
      '\uD800invalid-surrogate'
    ]

    assert.equal(validateLoginPassphraseBody({ passphrase: `${validPass}\0` }).ok, false)
    await assert.rejects(() => hashPassphrase(`${validPass}\0`), /NUL bytes/)

    for (const candidate of hostileInputs) {
      assert.equal(
        await verifyPassphrase(candidate, stored),
        false,
        `Hostile input must not verify: ${JSON.stringify(candidate)}`
      )
    }
  })

  it('rejects tampered, non-hex, non-power-of-two, and oversized stored scrypt hashes', async () => {
    const validPass = 'shuttlecock-friday-2027'
    const validHash = await hashPassphrase(validPass)
    const parts = validHash.split('$')
    const validSalt = parts[4]!
    const validKey = parts[5]!

    const tamperedHashes = [
      '',
      'not-a-valid-hash',
      `scrypt$16$8$1$${validSalt}$${validKey}`, // N too low
      `scrypt$1048576$8$1$${validSalt}$${validKey}`, // N too high (DoS)
      `scrypt$16385$8$1$${validSalt}$${validKey}`, // N not a power of 2
      `scrypt$-16384$8$1$${validSalt}$${validKey}`, // negative N
      `scrypt$NaN$8$1$${validSalt}$${validKey}`,
      `scrypt$Infinity$8$1$${validSalt}$${validKey}`,
      `scrypt$16384$0$1$${validSalt}$${validKey}`, // r < 1
      `scrypt$16384$64$1$${validSalt}$${validKey}`, // r > 32
      `scrypt$16384$8$0$${validSalt}$${validKey}`, // p < 1
      `scrypt$16384$8$32$${validSalt}$${validKey}`, // p > 16
      `scrypt$16384$8$1$${validSalt.slice(0, 16)}zzzz$${validKey}`, // non-hex trailing chars in salt
      `scrypt$16384$8$1$${validSalt}$${validKey.slice(0, 32)}zzzz`, // non-hex trailing chars in key
      `scrypt$16384$8$1$${'ab'.repeat(65)}$${validKey}`, // salt > 64 bytes
      `scrypt$16384$8$1$${validSalt}$${'cd'.repeat(129)}`, // key > 128 bytes
      `${validHash}$extra`, // extra field
      `bcrypt$16384$8$1$${validSalt}$${validKey}` // wrong scheme
    ]

    for (const badHash of tamperedHashes) {
      assert.equal(
        await verifyPassphrase(validPass, badHash),
        false,
        `Tampered hash must be rejected: ${badHash.slice(0, 48)}`
      )
    }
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
