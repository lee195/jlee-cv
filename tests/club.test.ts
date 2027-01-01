import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { renderPaymentMessage, renderReservationEmail } from '../app/utils/badminton/templates.ts'
import {
  buildClubTemplateAdapters,
  CLUB_LOCAL_PROFILE_KEY,
  createDefaultClubLocalProfile,
  exportClubLocalProfileJson,
  loadClubLocalProfile,
  parseImportedClubLocalProfileJson,
  saveClubLocalProfile
} from '../app/utils/club/localProfile.ts'
import {
  hashPassphrase,
  MAX_PASSPHRASE_LENGTH,
  validateLoginPassphraseBody,
  verifyPassphrase
} from '../server/utils/club/passphrase.ts'
import {
  computeClubSessionFinances,
  projectSessionForOrganizer,
  projectSessionForParticipant,
  type SessionRecordInput,
  type SignupRecordInput
} from '../server/utils/club/projection.ts'
import {
  computeIpHash,
  computeNextFailureState,
  evaluateRateLimitCheck,
  ORGANIZER_RATE_LIMIT_CONFIG
} from '../server/utils/club/rateLimitLogic.ts'
import {
  isValidUuid,
  validateMemberCreateBody,
  validateOrganizerSignupCreateBody,
  validateParticipantSignupBody,
  validateSessionCreateBody,
  validateSettingsPatchBody
} from '../server/utils/club/validation.ts'
import {
  evaluateParticipantLeaveAction,
  evaluateParticipantSignupAction,
  getEffectiveShares,
  getSignupSlots,
  selectWaitlistPromotions
} from '../server/utils/club/waitlist.ts'

function collectTsFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) out.push(...collectTsFiles(full))
    else if (entry.endsWith('.ts')) out.push(full)
  }
  return out
}

function makeClubSession(overrides: Partial<SessionRecordInput> = {}): SessionRecordInput {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Friday Badminton',
    date: '2027-01-08',
    startTime: '19:00',
    endTime: '21:00',
    venueName: 'Sportcenter Nord',
    status: 'open',
    signupCutoffAt: new Date('2027-01-08T12:00:00Z'),
    maxPlayers: 8,
    extraCourtForRemainder: false,
    costPerCourtCents: 2400,
    extraCostCents: 400,
    extraCostNote: 'Shuttlecocks',
    roundingMode: 'exact',
    allowGuests: true,
    maxGuestsPerMember: 2,
    createdAt: new Date('2027-01-01T10:00:00Z'),
    updatedAt: new Date('2027-01-01T10:00:00Z'),
    ...overrides
  }
}

function makeSignup(overrides: Partial<SignupRecordInput> = {}): SignupRecordInput {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    sessionId: '11111111-1111-4111-8111-111111111111',
    memberId: '33333333-3333-4333-8333-333333333333',
    displayName: 'Alex',
    guestCount: 0,
    sharesOverride: null,
    state: 'confirmed',
    isOrganizer: false,
    paid: false,
    paidAt: null,
    createdAt: new Date('2027-01-01T10:05:00Z'),
    updatedAt: new Date('2027-01-01T10:05:00Z'),
    ...overrides
  }
}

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
      `${validPass}\u202E`,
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
      `scrypt$16$8$1$${validSalt}$${validKey}`,
      `scrypt$1048576$8$1$${validSalt}$${validKey}`,
      `scrypt$16385$8$1$${validSalt}$${validKey}`,
      `scrypt$-16384$8$1$${validSalt}$${validKey}`,
      `scrypt$NaN$8$1$${validSalt}$${validKey}`,
      `scrypt$Infinity$8$1$${validSalt}$${validKey}`,
      `scrypt$16384$0$1$${validSalt}$${validKey}`,
      `scrypt$16384$64$1$${validSalt}$${validKey}`,
      `scrypt$16384$8$0$${validSalt}$${validKey}`,
      `scrypt$16384$8$32$${validSalt}$${validKey}`,
      `scrypt$16384$8$1$${validSalt.slice(0, 16)}zzzz$${validKey}`,
      `scrypt$16384$8$1$${validSalt}$${validKey.slice(0, 32)}zzzz`,
      `scrypt$16384$8$1$${'ab'.repeat(65)}$${validKey}`,
      `scrypt$16384$8$1$${validSalt}$${'cd'.repeat(129)}`,
      `${validHash}$extra`,
      `bcrypt$16384$8$1$${validSalt}$${validKey}`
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

describe('Club waitlist, cutoff, and guest capacity logic', () => {
  it('places new signups on confirmed or waitlisted based on capacity including guests', () => {
    const session = makeClubSession({ maxPlayers: 4 })
    const beforeCutoff = new Date('2027-01-08T10:00:00Z')

    const fits = evaluateParticipantSignupAction({
      session,
      existingSignup: null,
      requestedGuestCount: 1, // 2 slots
      confirmedSlots: 2,
      now: beforeCutoff
    })
    assert.deepEqual(fits, {
      ok: true,
      action: 'create',
      nextState: 'confirmed',
      guestCount: 1,
      shouldRunPromotions: false
    })

    const overflows = evaluateParticipantSignupAction({
      session,
      existingSignup: null,
      requestedGuestCount: 1, // 2 slots, only 1 left
      confirmedSlots: 3,
      now: beforeCutoff
    })
    assert.deepEqual(overflows, {
      ok: true,
      action: 'create',
      nextState: 'waitlisted',
      guestCount: 1,
      shouldRunPromotions: false
    })
  })

  it('rejects guest increase beyond capacity with 409 without demoting confirmed participant, and promotes on decrease', () => {
    const session = makeClubSession({ maxPlayers: 4 })
    const beforeCutoff = new Date('2027-01-08T10:00:00Z')

    const conflict = evaluateParticipantSignupAction({
      session,
      existingSignup: { id: 's1', state: 'confirmed', guestCount: 0 },
      requestedGuestCount: 2, // needs +2 more, only 1 left
      confirmedSlots: 3,
      now: beforeCutoff
    })
    assert.equal(conflict.ok, false)
    if (!conflict.ok) assert.equal(conflict.statusCode, 409)

    const decrease = evaluateParticipantSignupAction({
      session,
      existingSignup: { id: 's1', state: 'confirmed', guestCount: 2 },
      requestedGuestCount: 0,
      confirmedSlots: 4,
      now: beforeCutoff
    })
    assert.deepEqual(decrease, {
      ok: true,
      action: 'update',
      nextState: 'confirmed',
      guestCount: 0,
      shouldRunPromotions: true
    })
  })

  it('enforces session status, signup cutoff, and guest limits for join and leave', () => {
    const beforeCutoff = new Date('2027-01-08T10:00:00Z')
    const afterCutoff = new Date('2027-01-08T12:00:00Z')

    for (const status of ['draft', 'locked', 'finalized', 'cancelled'] as const) {
      const res = evaluateParticipantSignupAction({
        session: makeClubSession({ status }),
        existingSignup: null,
        requestedGuestCount: 0,
        confirmedSlots: 0,
        now: beforeCutoff
      })
      assert.equal(res.ok, false)
      if (!res.ok) assert.equal(res.statusCode, 409)
    }

    const pastCutoffJoin = evaluateParticipantSignupAction({
      session: makeClubSession(),
      existingSignup: null,
      requestedGuestCount: 0,
      confirmedSlots: 0,
      now: afterCutoff
    })
    assert.equal(pastCutoffJoin.ok, false)

    const pastCutoffLeave = evaluateParticipantLeaveAction({
      session: makeClubSession(),
      existingSignup: { id: 's1', state: 'confirmed', guestCount: 0 },
      now: afterCutoff
    })
    assert.equal(pastCutoffLeave.ok, false)

    const noGuests = evaluateParticipantSignupAction({
      session: makeClubSession({ allowGuests: false }),
      existingSignup: null,
      requestedGuestCount: 1,
      confirmedSlots: 0,
      now: beforeCutoff
    })
    assert.equal(noGuests.ok, false)
    if (!noGuests.ok) assert.equal(noGuests.statusCode, 400)

    const tooManyGuests = evaluateParticipantSignupAction({
      session: makeClubSession({ allowGuests: true, maxGuestsPerMember: 1 }),
      existingSignup: null,
      requestedGuestCount: 2,
      confirmedSlots: 0,
      now: beforeCutoff
    })
    assert.equal(tooManyGuests.ok, false)
    if (!tooManyGuests.ok) assert.equal(tooManyGuests.statusCode, 400)
  })

  it('promotes waitlisted entries in FIFO order and skips oversized parties when smaller entries fit', () => {
    const waitlisted = [
      { id: 'w-pair', guestCount: 1, createdAt: '2027-01-01T10:01:00Z' }, // needs 2
      { id: 'w-solo-1', guestCount: 0, createdAt: '2027-01-01T10:02:00Z' }, // needs 1
      { id: 'w-solo-2', guestCount: 0, createdAt: '2027-01-01T10:03:00Z' } // needs 1
    ]

    // 1 spot open: skips w-pair (needs 2) and promotes w-solo-1
    assert.deepEqual(selectWaitlistPromotions(waitlisted, 8, 7), ['w-solo-1'])
    // 2 spots open: promotes w-pair first (FIFO)
    assert.deepEqual(selectWaitlistPromotions(waitlisted, 8, 6), ['w-pair'])
    // 3 spots open: promotes w-pair + w-solo-1
    assert.deepEqual(selectWaitlistPromotions(waitlisted, 8, 5), ['w-pair', 'w-solo-1'])
    // Unlimited capacity: promotes all in FIFO order
    assert.deepEqual(selectWaitlistPromotions(waitlisted, null, 8), [
      'w-pair',
      'w-solo-1',
      'w-solo-2'
    ])
  })
})

describe('Club finances with guests and participant DTO redaction', () => {
  it('computes courts from total confirmed slots (including guests) and ignores waitlisted signups', () => {
    const session = makeClubSession({
      costPerCourtCents: 2400,
      extraCostCents: 400,
      roundingMode: 'exact'
    })
    const signups: SignupRecordInput[] = [
      makeSignup({
        id: 's1',
        memberId: 'm1',
        displayName: 'Alex',
        guestCount: 1, // 2 slots, 2 shares
        paid: true
      }),
      makeSignup({
        id: 's2',
        memberId: 'm2',
        displayName: 'Mina',
        guestCount: 1, // 2 slots, 2 shares
        paid: false
      }),
      makeSignup({
        id: 's3',
        memberId: 'm3',
        displayName: 'Waitlisted',
        guestCount: 0,
        state: 'waitlisted'
      })
    ]

    assert.equal(getSignupSlots(1), 2)
    assert.equal(getEffectiveShares({ guestCount: 1, sharesOverride: null }), 2)
    assert.equal(getEffectiveShares({ guestCount: 1, sharesOverride: 0.5 }), 0.5)

    const { finances, amountsBySignupId } = computeClubSessionFinances(session, signups, 'EUR')
    // 4 confirmed slots -> 1 court -> 2400 + 400 = 2800 cents across 4 shares -> 700/share
    assert.equal(finances.confirmedSlots, 4)
    assert.equal(finances.waitlistedSlots, 1)
    assert.equal(finances.courtCount, 1)
    assert.equal(finances.totalCostCents, 2800)
    assert.equal(finances.costPerShareCents, 700)
    assert.equal(amountsBySignupId.s1, 1400)
    assert.equal(amountsBySignupId.s2, 1400)
    assert.equal(amountsBySignupId.s3, 0)
    assert.equal(finances.collectedCents, 1400)
    assert.equal(finances.outstandingCents, 1400)
  })

  it('hides draft sessions and strictly redacts sensitive fields in participant projections', () => {
    const draftDto = projectSessionForParticipant(
      makeClubSession({ status: 'draft' }),
      [],
      'm1'
    )
    assert.equal(draftDto, null)

    const signups: SignupRecordInput[] = [
      makeSignup({ id: 's1', memberId: 'm1', displayName: 'Alex', guestCount: 1, paid: true }),
      makeSignup({ id: 's2', memberId: 'm2', displayName: 'Mina', guestCount: 1, paid: false }),
      makeSignup({
        id: 's3',
        memberId: 'm3',
        displayName: 'Ken',
        guestCount: 0,
        state: 'waitlisted'
      })
    ]

    // Open session: mySignup.owedCents must be null (not finalized yet)
    const openDto = projectSessionForParticipant(
      makeClubSession({ status: 'open' }),
      signups,
      'm1',
      'EUR',
      new Date('2027-01-08T10:00:00Z')
    )
    assert.ok(openDto)
    assert.equal(openDto.mySignup?.owedCents, null)
    assert.equal(openDto.canModifySignup, true)

    // Verify roster items expose ONLY { id, displayName, guestCount, isMe }
    for (const item of [...openDto.confirmed, ...openDto.waitlisted]) {
      assert.deepEqual(Object.keys(item).sort(), ['displayName', 'guestCount', 'id', 'isMe'])
    }

    // Finalized session: confirmed member sees their own owedCents; waitlisted member still sees null
    const finalizedForM1 = projectSessionForParticipant(
      makeClubSession({ status: 'finalized' }),
      signups,
      'm1'
    )
    assert.equal(finalizedForM1?.mySignup?.owedCents, 1400)
    assert.equal(finalizedForM1?.mySignup?.paid, true)

    const finalizedForWaitlisted = projectSessionForParticipant(
      makeClubSession({ status: 'finalized' }),
      signups,
      'm3'
    )
    assert.equal(finalizedForWaitlisted?.mySignup?.owedCents, null)
    assert.equal(finalizedForWaitlisted?.mySignup?.waitlistPosition, 1)

    // Organiser projection retains full ledger
    const orgDto = projectSessionForOrganizer(makeClubSession({ status: 'finalized' }), signups)
    assert.equal(orgDto.signups.length, 3)
    assert.equal(orgDto.finances.collectedCents, 1400)
    assert.equal(orgDto.finances.outstandingCents, 1400)
  })
})

describe('Club input validators', () => {
  it('validates UUIDs, member emails, dates, times, cents, and rejects hostile payloads', () => {
    assert.equal(isValidUuid('11111111-1111-4111-8111-111111111111'), true)
    assert.equal(isValidUuid("11111111-1111-4111-8111-111111111111' OR 1=1"), false)

    const memberOk = validateMemberCreateBody({
      email: '  Player@Example.COM ',
      displayName: 'Player One'
    })
    assert.equal(memberOk.ok, true)
    if (memberOk.ok) assert.equal(memberOk.data.email, 'player@example.com')

    assert.equal(validateMemberCreateBody({ email: 'not-an-email', displayName: 'A' }).ok, false)
    assert.equal(validateMemberCreateBody({ email: 'a@b.de', displayName: 'A\0B' }).ok, false)

    assert.equal(validateParticipantSignupBody({ guestCount: 2 }).ok, true)
    assert.equal(validateParticipantSignupBody({ guestCount: -1 }).ok, false)
    assert.equal(validateParticipantSignupBody({ guestCount: 1.5 }).ok, false)
    assert.equal(validateParticipantSignupBody([]).ok, false)

    assert.equal(validateSessionCreateBody({ date: '2027-02-30' }).ok, false)
    assert.equal(validateSessionCreateBody({ startTime: '25:00' }).ok, false)
    assert.equal(validateSessionCreateBody({ costPerCourtCents: -100 }).ok, false)
    assert.equal(validateSessionCreateBody({ date: '2027-01-15', startTime: '19:30' }).ok, true)

    assert.equal(validateSettingsPatchBody({ defaultCurrency: 'eur' }).ok, true)
    assert.equal(validateSettingsPatchBody({ defaultCurrency: 'EURO' }).ok, false)
    assert.equal(validateSettingsPatchBody({}).ok, false)

    assert.equal(validateOrganizerSignupCreateBody({ displayName: 'Walk-in' }).ok, true)
    assert.equal(validateOrganizerSignupCreateBody({ sharesOverride: 0 }).ok, false)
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

    const tLock = new Date(t0.getTime() + 10_000)
    state = computeNextFailureState(state, tLock)
    assert.equal(state.failedCount, ORGANIZER_RATE_LIMIT_CONFIG.maxFailures)
    assert.equal(state.locked, true)
    assert.ok(state.lockedUntil instanceof Date)
    assert.ok(state.retryAfterSeconds > 0)

    const midCheck = evaluateRateLimitCheck(state, new Date(tLock.getTime() + 60_000))
    assert.equal(midCheck.allowed, false)
    assert.ok(midCheck.retryAfterSeconds > 0)

    const afterLock = new Date(tLock.getTime() + ORGANIZER_RATE_LIMIT_CONFIG.lockDurationMs + 1000)
    const afterCheck = evaluateRateLimitCheck(state, afterLock)
    assert.equal(afterCheck.allowed, true)
    assert.equal(afterCheck.retryAfterSeconds, 0)

    const resetState = computeNextFailureState(state, afterLock)
    assert.equal(resetState.failedCount, 1)
    assert.equal(resetState.locked, false)
    assert.equal(resetState.lockedUntil, null)
  })
})

describe('Club privacy, auth guards, and route isolation static audit', () => {
  it('stores zero payment or personal contact PII columns in Drizzle schema, SQL migrations, or /api/club handlers', () => {
    const schemaSource = readFileSync(join(process.cwd(), 'server/db/schema.ts'), 'utf8')
    const migrationsDir = join(process.cwd(), 'server/db/migrations')
    const sqlFiles = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql'))
    assert.ok(sqlFiles.length >= 1, 'Expected at least one generated SQL migration')

    const combinedSql = sqlFiles
      .map((f) => readFileSync(join(migrationsDir, f), 'utf8'))
      .join('\n')

    const apiFiles = collectTsFiles(join(process.cwd(), 'server/api/club'))
    assert.ok(apiFiles.length >= 15, 'Expected all Phase 1 + Phase 2 /api/club handlers')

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
      for (const apiFile of apiFiles) {
        const src = readFileSync(apiFile, 'utf8').toLowerCase()
        assert.ok(
          !src.includes(token),
          `Forbidden payment/contact PII token "${token}" found in ${apiFile}`
        )
      }
    }
  })

  it('enforces requireOrganizer on every /api/club/organizer handler and requireParticipant on every /api/club/sessions handler', () => {
    const organizerHandlers = collectTsFiles(join(process.cwd(), 'server/api/club/organizer'))
    assert.ok(organizerHandlers.length >= 12)
    for (const file of organizerHandlers) {
      const src = readFileSync(file, 'utf8')
      assert.match(src, /await\s+requireOrganizer\(event\)/, `Missing requireOrganizer guard in ${file}`)
    }

    const participantHandlers = collectTsFiles(join(process.cwd(), 'server/api/club/sessions'))
    assert.ok(participantHandlers.length >= 3)
    for (const file of participantHandlers) {
      const src = readFileSync(file, 'utf8')
      assert.match(
        src,
        /await\s+requireParticipant\(event\)/,
        `Missing requireParticipant guard in ${file}`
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

describe('Organiser local-only payment profile & message adapter', () => {
  it('round-trips local profile through storage, handles corrupt JSON, and renders guest-accurate DE/KO messages locally', () => {
    const mem = new Map<string, string>()
    const fakeStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v) },
      removeItem: (k: string) => { mem.delete(k) },
      clear: () => { mem.clear() },
      key: () => null,
      length: 0
    } as unknown as Storage

    const profile = createDefaultClubLocalProfile()
    profile.contact.name = 'Jisu'
    profile.contact.defaultVenueEmail = 'booking@hall.de'
    profile.contact.paypalHandle = 'paypal.me/jisuclub'
    profile.contact.iban = 'DE89370400440532013000'

    assert.equal(saveClubLocalProfile(fakeStorage, profile).ok, true)
    assert.ok(mem.has(CLUB_LOCAL_PROFILE_KEY))

    const loaded = loadClubLocalProfile(fakeStorage)
    assert.equal(loaded.contact.iban, 'DE89370400440532013000')
    assert.equal(loaded.contact.paypalHandle, 'paypal.me/jisuclub')

    const exported = exportClubLocalProfileJson(loaded)
    const imported = parseImportedClubLocalProfileJson(exported)
    assert.equal(imported.ok, true)
    assert.equal(parseImportedClubLocalProfileJson('{broken').ok, false)

    // Corrupt storage falls back safely to defaults
    mem.set(CLUB_LOCAL_PROFILE_KEY, 'not-json')
    assert.equal(loadClubLocalProfile(fakeStorage).contact.iban, '')

    // Adapter merges 4 physical confirmed slots (2 signups x 2 slots) into 1 court reservation + payment message
    const orgSession = projectSessionForOrganizer(
      makeClubSession({ status: 'finalized', costPerCourtCents: 2400, extraCostCents: 400 }),
      [
        makeSignup({ id: 's1', displayName: 'Alex', guestCount: 1, paid: true }),
        makeSignup({ id: 's2', memberId: 'm2', displayName: 'Mina', guestCount: 1, paid: false })
      ],
      'EUR'
    )

    const adapters = buildClubTemplateAdapters(orgSession, loaded)
    const email = renderReservationEmail(
      adapters.reservationSession,
      adapters.organizerProfile,
      loaded.templates,
      'de'
    )
    assert.equal(email.to, 'booking@hall.de')
    assert.ok(email.body.includes('1 Platz'), 'Expected 4 confirmed slots to request 1 court')

    const notice = renderPaymentMessage(
      adapters.paymentSession,
      adapters.financesSummary,
      adapters.organizerProfile,
      loaded.templates,
      'ko'
    )
    assert.ok(notice.includes('paypal.me/jisuclub'))
    assert.ok(notice.includes('DE89 3704 0044 0532 0130 00'))
    assert.ok(notice.includes('Alex (+1)'))
    assert.ok(notice.includes('Mina (+1)'))
  })

  it('keeps /club participant page free of organiser route links', () => {
    const participantPage = readFileSync(join(process.cwd(), 'app/pages/club/index.vue'), 'utf8')
    assert.ok(!participantPage.includes('/club/organizer'))
  })
})

