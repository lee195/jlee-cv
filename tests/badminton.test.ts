import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import type { BadmintonSession } from '../app/types/badminton.ts'
import { calculateRequiredCourts } from '../app/utils/badminton/courts.ts'
import {
  calculateSessionFinances,
  formatCents,
  formatCentsForInput,
  parseCurrencyToCents,
  roundCents
} from '../app/utils/badminton/finance.ts'
import {
  formatIban,
  formatPaypalPayment,
  validateIban
} from '../app/utils/badminton/payment.ts'
import {
  detectPwaPlatform,
  isInAppPwaPlatform,
  isMobilePwaPlatform,
  resolveInstallAction
} from '../app/utils/badminton/pwa.ts'
import {
  addDaysToIsoDate,
  BADMINTON_STORAGE_KEY,
  createDefaultOrganizer,
  createDefaultStoreState,
  createDefaultTemplates,
  createNewSession,
  createSsrPlaceholderStoreState,
  exportStoreToJson,
  loadStoreFromStorage,
  parseImportedStoreJson,
  saveStoreToStorage
} from '../app/utils/badminton/storage.ts'
import {
  buildMailtoHref,
  renderIndividualReminder,
  renderPaymentMessage,
  renderReservationEmail
} from '../app/utils/badminton/templates.ts'

function makePlayers(count: number) {
  return Array.from({ length: count }, (_, idx) => ({
    id: `p-${idx + 1}`,
    name: `Player ${idx + 1}`,
    shares: 1,
    paid: idx === 0,
    paidAt: idx === 0 ? '2026-12-24T10:00:00Z' : null,
    isOrganizer: idx === 0
  }))
}

function makeSession(overrides: Partial<BadmintonSession> = {}): BadmintonSession {
  const organizer = createDefaultOrganizer()
  return createNewSession(organizer, {
    id: 'sess-1',
    date: '2026-12-24',
    startTime: '19:00',
    endTime: '21:00',
    venueName: 'Sportcenter Nord',
    venueEmail: 'buchung@sportcenter.de',
    costPerCourtCents: 2500,
    extraCostCents: 0,
    roundingMode: 'exact',
    players: [],
    ...overrides
  })
}

describe('Automatic court count calculation', () => {
  it('allocates 1 court per 4 players and only enables +1 court when leftover is 2 or 3', () => {
    const cases: [number, boolean, number, boolean][] = [
      [0, false, 0, false],
      [0, true, 0, false],
      [1, false, 0, false],
      [1, true, 0, false],
      [2, false, 0, true],
      [2, true, 1, true],
      [3, false, 0, true],
      [3, true, 1, true],
      [4, false, 1, false],
      [4, true, 1, false],
      [5, false, 1, false],
      [5, true, 1, false],
      [6, false, 1, true],
      [6, true, 2, true],
      [7, false, 1, true],
      [7, true, 2, true],
      [8, false, 2, false],
      [8, true, 2, false],
      [9, true, 2, false],
      [10, false, 2, true],
      [10, true, 3, true],
      [11, true, 3, true],
      [12, true, 3, false]
    ]

    for (const [players, extraOpt, expectedCourts, expectedCanAdd] of cases) {
      const result = calculateRequiredCourts(players, extraOpt)
      assert.equal(result.courtCount, expectedCourts, `players=${players}, extra=${extraOpt}`)
      assert.equal(result.canAddExtraCourt, expectedCanAdd, `canAdd for players=${players}`)
      assert.equal(result.extraCourtApplied, expectedCanAdd && extraOpt)
    }
  })
})

describe('Badminton finance calculations', () => {
  it('parses dot and comma currency inputs into integer cents', () => {
    assert.equal(parseCurrencyToCents('48.50'), 4850)
    assert.equal(parseCurrencyToCents('48,50'), 4850)
    assert.equal(parseCurrencyToCents('€ 1.234,56'), 123456)
    assert.equal(parseCurrencyToCents('1,234.56'), 123456)
    assert.equal(parseCurrencyToCents('50'), 5000)
    assert.equal(parseCurrencyToCents('-10'), 0)
    assert.equal(parseCurrencyToCents('abc'), 0)
    assert.equal(parseCurrencyToCents(''), 0)
  })

  it('formats cents cleanly across currencies and locales', () => {
    assert.equal(formatCents(1250, 'EUR', 'compact'), '€12.50')
    assert.equal(formatCents(1250, 'EUR', 'de'), '12,50 €')
    assert.equal(formatCents(1500000, 'KRW', 'ko'), '15,000원')
    assert.equal(formatCents(0, 'EUR', 'compact'), '€0.00')
  })

  it('handles exact, 10c, and 50c ceiling rounding without float drift', () => {
    assert.equal(roundCents(5000 / 3, 'exact'), 1667)
    assert.equal(roundCents(5000 / 3, 'ceil-10c'), 1670)
    assert.equal(roundCents(5000 / 3, 'ceil-50c'), 1700)
    assert.equal(roundCents(1200, 'ceil-10c'), 1200)
    assert.equal(roundCents(1250, 'ceil-50c'), 1250)
  })

  it('rounds and formats zero-decimal KRW amounts in ₩1 / ₩100 / ₩500 steps', () => {
    // 10,000 KRW split 3 ways = 3,333.33 KRW = 333333.33 cents
    assert.equal(roundCents(1000000 / 3, 'exact', 'KRW'), 333300)
    assert.equal(roundCents(1000000 / 3, 'ceil-10c', 'KRW'), 340000)
    assert.equal(roundCents(1000000 / 3, 'ceil-50c', 'KRW'), 350000)
    assert.equal(formatCentsForInput(1500000, 'KRW'), '15000')
    assert.equal(formatCentsForInput(1250, 'EUR'), '12.50')

    const krwSession = makeSession({
      costPerCourtCents: 1000000,
      extraCourtForRemainder: true, // 3 players + opt-in => 1 court => 10,000 KRW total
      roundingMode: 'ceil-50c',
      players: makePlayers(3)
    })
    const summary = calculateSessionFinances(krwSession, 'KRW')
    assert.equal(summary.costPerShareCents, 350000)
    assert.equal(formatCents(summary.costPerShareCents, 'KRW', 'ko'), '3,500원')
    assert.equal(summary.roundingDeltaCents, 50000)
  })

  it('handles zero players safely without NaN or Infinity', () => {
    const summary = calculateSessionFinances(makeSession({ costPerCourtCents: 2400, extraCostCents: 600, players: [] }))
    assert.equal(summary.courtCount, 0)
    assert.equal(summary.courtCostCents, 0)
    assert.equal(summary.totalCostCents, 600)
    assert.equal(summary.costPerShareCents, 0)
    assert.equal(summary.outstandingCents, 0)
    assert.equal(summary.collectedCents, 0)
  })

  it('scales court cost by calculated court count and splits weighted shares accurately', () => {
    // 4 players => 1 court × 4000 + 1000 extras = 5000 cents across 5 shares = 1000 cents/share
    const session = makeSession({
      costPerCourtCents: 4000,
      extraCostCents: 1000,
      players: [
        { id: 'org', name: 'Jisu', shares: 1, paid: true, paidAt: '2026-12-24T10:00:00Z', isOrganizer: true },
        { id: 'p2', name: 'Minji', shares: 2, paid: false, paidAt: null, isOrganizer: false },
        { id: 'p3', name: 'Alex', shares: 1.5, paid: true, paidAt: '2026-12-24T11:00:00Z', isOrganizer: false },
        { id: 'p4', name: 'Soo', shares: 0.5, paid: false, paidAt: null, isOrganizer: false }
      ]
    })

    const summary = calculateSessionFinances(session)
    assert.equal(summary.courtCount, 1)
    assert.equal(summary.courtCostCents, 4000)
    assert.equal(summary.totalCostCents, 5000)
    assert.equal(summary.totalShares, 5)
    assert.equal(summary.costPerShareCents, 1000)
    assert.equal(summary.playerAmounts.org, 1000)
    assert.equal(summary.playerAmounts.p2, 2000)
    assert.equal(summary.playerAmounts.p3, 1500)
    assert.equal(summary.playerAmounts.p4, 500)
    assert.equal(summary.collectedCents, 2500)
    assert.equal(summary.outstandingCents, 2500)
    assert.equal(summary.paidCount, 2)
    assert.equal(summary.unpaidCount, 2)

    // 6 players + extraCourtForRemainder => 2 courts × 2400 = 4800 => 800/player
    const sixWithExtra = calculateSessionFinances(makeSession({
      costPerCourtCents: 2400,
      extraCourtForRemainder: true,
      players: makePlayers(6)
    }))
    assert.equal(sixWithExtra.courtCount, 2)
    assert.equal(sixWithExtra.courtCostCents, 4800)
    assert.equal(sixWithExtra.costPerShareCents, 800)
  })
})

describe('Payment formatting and IBAN validation', () => {
  it('formats and validates IBANs with ISO 13616 mod-97 checksum', () => {
    assert.equal(formatIban('de89370400440532013000'), 'DE89 3704 0044 0532 0130 00')
    assert.equal(validateIban(''), 'empty')
    assert.equal(validateIban('DE89 3704 0044 0532 0130 00'), 'valid')
    assert.equal(validateIban('DE89 3704 0044 0532 0130 01'), 'invalid-checksum')
    assert.equal(validateIban('INVALID'), 'invalid-format')
  })

  it('distinguishes PayPal email from paypal.me handle/URL and builds amount links', () => {
    const email = formatPaypalPayment('jisu@example.com', 1250, 'EUR')
    assert.equal(email.kind, 'email')
    assert.equal(email.display, 'jisu@example.com')
    assert.equal(email.linkWithAmount, null)

    const handle = formatPaypalPayment('@jisulee', 1250, 'EUR')
    assert.equal(handle.kind, 'link')
    assert.equal(handle.display, 'https://paypal.me/jisulee')
    assert.equal(handle.linkWithAmount, 'https://paypal.me/jisulee/12.50EUR')

    const fullUrl = formatPaypalPayment('https://www.paypal.me/jisulee/10', 800, 'EUR')
    assert.equal(fullUrl.display, 'https://paypal.me/jisulee')
    assert.equal(fullUrl.linkWithAmount, 'https://paypal.me/jisulee/8.00EUR')
  })
})

describe('DE and KO communication templates', () => {
  const organizer = {
    ...createDefaultOrganizer(),
    name: 'Jisu Lee',
    phone: '+49 170 0000000',
    paypalHandle: 'jisulee',
    iban: 'DE89370400440532013000',
    bankName: 'ING'
  }

  it('renders German and Korean court reservation emails with mailto links', () => {
    const session = makeSession({ players: makePlayers(8) })
    const templates = createDefaultTemplates()

    const de = renderReservationEmail(session, organizer, templates, 'de')
    assert.equal(de.to, 'buchung@sportcenter.de')
    assert.ok(de.subject.includes('24.12.2026'))
    assert.ok(de.body.includes('Donnerstag, den 24.12.2026'))
    assert.ok(de.body.includes('2 Plätze'))
    assert.ok(de.body.includes('Jisu Lee'))
    assert.ok(de.mailtoHref.startsWith('mailto:buchung@sportcenter.de?subject='))

    const ko = renderReservationEmail(session, organizer, templates, 'ko')
    assert.ok(ko.subject.includes('2026.12.24'))
    assert.ok(ko.body.includes('2026년 12월 24일 (목)'))
    assert.ok(ko.body.includes('2면'))
    assert.ok(ko.body.includes('Sportcenter Nord 담당자님'))

    // 6 players + extraCourtForRemainder = true -> 2 courts; false -> 1 court
    const sixWithExtra = makeSession({ players: makePlayers(6), extraCourtForRemainder: true })
    assert.ok(renderReservationEmail(sixWithExtra, organizer, templates, 'de').body.includes('2 Plätze'))
    const sixWithoutExtra = makeSession({ players: makePlayers(6), extraCourtForRemainder: false })
    assert.ok(renderReservationEmail(sixWithoutExtra, organizer, templates, 'de').body.includes('1 Platz'))
  })

  it('renders Korean and German payment notices and omits empty payment methods', () => {
    const session = makeSession({
      costPerCourtCents: 3000,
      extraCourtForRemainder: true, // 2 players + leftover opt-in => 1 court => 3000 total => 1500/player
      players: [
        { id: '1', name: 'Jisu', shares: 1, paid: true, paidAt: '2026-12-24T10:00:00Z', isOrganizer: true },
        { id: '2', name: 'Minji', shares: 1, paid: false, paidAt: null, isOrganizer: false }
      ]
    })
    const finances = calculateSessionFinances(session)
    const templates = createDefaultTemplates()

    const ko = renderPaymentMessage(session, finances, organizer, templates, 'ko')
    assert.ok(ko.includes('1인당 €15.00'))
    assert.ok(ko.includes('https://paypal.me/jisulee/15.00EUR'))
    assert.ok(ko.includes('IBAN: DE89 3704 0044 0532 0130 00'))
    assert.ok(ko.includes('✅ Jisu'))
    assert.ok(ko.includes('⏳ Minji'))

    const bankOnlyOrg = { ...organizer, paypalHandle: '' }
    const de = renderPaymentMessage(session, finances, bankOnlyOrg, templates, 'de')
    assert.equal(de.includes('PayPal:'), false)
    assert.ok(de.includes('Überweisung:'))
    assert.ok(de.includes('15,00 € pro Person'))

    const reminder = renderIndividualReminder(session, session.players[1]!, 1500, organizer, templates, 'ko')
    assert.ok(reminder.includes('Minji님'))
    assert.ok(reminder.includes('€15.00'))
    assert.ok(reminder.includes('https://paypal.me/jisulee/15.00EUR'))
  })

  it('supports custom template overrides and mailto encoding', () => {
    const session = makeSession({ players: makePlayers(8) })
    const templates = {
      ...createDefaultTemplates(),
      customReservationTemplates: {
        de: { subject: 'Custom {{date}}', body: 'Hi {{organizerName}} ({{courtsLabel}})' }
      }
    }
    const rendered = renderReservationEmail(session, organizer, templates, 'de')
    assert.equal(rendered.subject, 'Custom 24.12.2026')
    assert.equal(rendered.body, 'Hi Jisu Lee (2 Plätze)')

    const href = buildMailtoHref('test@example.com', 'A & B', 'Line 1\nLine 2')
    assert.equal(href, 'mailto:test@example.com?subject=A%20%26%20B&body=Line%201%0ALine%202')
  })
})

describe('Local storage persistence and JSON backup portability', () => {
  it('round-trips state through localStorage and recovers from corrupt JSON', () => {
    const map = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v)
      }
    }

    const state = createDefaultStoreState()
    state.organizer.name = 'Jisu'
    state.regulars = ['Alex', 'Minji']

    assert.deepEqual(saveStoreToStorage(mockStorage, state), { ok: true })
    const loaded = loadStoreFromStorage(mockStorage)
    assert.equal(loaded.organizer.name, 'Jisu')
    assert.deepEqual(loaded.regulars, ['Alex', 'Minji'])

    map.set(BADMINTON_STORAGE_KEY, '{not valid json')
    const recovered = loadStoreFromStorage(mockStorage)
    assert.equal(recovered.schemaVersion, 1)
    assert.equal(recovered.sessions.length, 1)
  })

  it('exports and imports JSON backups and rejects invalid files', () => {
    const state = createDefaultStoreState()
    state.organizer.iban = 'DE89 3704 0044 0532 0130 00'
    const json = exportStoreToJson(state)

    const imported = parseImportedStoreJson(json)
    assert.equal(imported.ok, true)
    if (imported.ok) {
      assert.equal(imported.state.organizer.iban, 'DE89 3704 0044 0532 0130 00')
    }

    assert.equal(parseImportedStoreJson('{"schemaVersion":999}').ok, false)
    assert.equal(parseImportedStoreJson('not-json').ok, false)
  })

  it('shifts ISO dates accurately across month/year boundaries', () => {
    assert.equal(addDaysToIsoDate('2026-12-28', 7), '2027-01-04')
  })

  it('auto-includes organizer in new and restored sessions unless explicitly excluded', () => {
    const defaultState = createDefaultStoreState()
    assert.equal(defaultState.sessions[0]!.players.length, 1)
    assert.equal(defaultState.sessions[0]!.players[0]!.isOrganizer, true)
    assert.equal(defaultState.sessions[0]!.players[0]!.paid, true)
    assert.equal(defaultState.sessions[0]!.players[0]!.name, 'Organizer')

    // Restoring a session with organizer name set updates the organizer player's name
    defaultState.organizer.name = 'Jisu Lee'
    defaultState.sessions[0]!.players = []
    defaultState.sessions[0]!.organizerExcluded = false
    const restoredIncluded = parseImportedStoreJson(exportStoreToJson(defaultState))
    assert.equal(restoredIncluded.ok, true)
    if (restoredIncluded.ok) {
      assert.equal(restoredIncluded.state.sessions[0]!.players.length, 1)
      assert.equal(restoredIncluded.state.sessions[0]!.players[0]!.name, 'Jisu Lee')
      assert.equal(restoredIncluded.state.sessions[0]!.players[0]!.isOrganizer, true)
    }

    // Explicitly excluded organizer stays excluded on reload
    defaultState.sessions[0]!.organizerExcluded = true
    defaultState.sessions[0]!.players = []
    const restoredExcluded = parseImportedStoreJson(exportStoreToJson(defaultState))
    assert.equal(restoredExcluded.ok, true)
    if (restoredExcluded.ok) {
      assert.equal(restoredExcluded.state.sessions[0]!.players.length, 0)
      assert.equal(restoredExcluded.state.sessions[0]!.organizerExcluded, true)
    }

    // Contradictory organizerExcluded=true when an organizer player is present normalizes to false
    defaultState.sessions[0]!.organizerExcluded = true
    defaultState.sessions[0]!.players = [
      { id: 'org-1', name: 'Jisu Lee', shares: 1, paid: true, paidAt: null, isOrganizer: true }
    ]
    const restoredContradictory = parseImportedStoreJson(exportStoreToJson(defaultState))
    assert.equal(restoredContradictory.ok, true)
    if (restoredContradictory.ok) {
      assert.equal(restoredContradictory.state.sessions[0]!.organizerExcluded, false)
    }
  })

  it('produces a deterministic SSR placeholder state independent of build date or random IDs', () => {
    const first = createSsrPlaceholderStoreState()
    const second = createSsrPlaceholderStoreState()
    assert.deepEqual(first, second)
    assert.equal(first.sessions[0]!.date, '')
    assert.equal(first.sessions[0]!.id, 'ssr-placeholder-session')
  })
})

describe('Badminton PWA install detection and action resolution', () => {
  it('classifies iOS Safari, iPadOS desktop UA, iOS third-party browsers, Android browsers, in-app browsers, and desktop', () => {
    assert.equal(
      detectPwaPlatform(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
        5
      ),
      'ios-safari'
    )
    // iPadOS requesting desktop site reports Macintosh + maxTouchPoints > 1
    assert.equal(
      detectPwaPlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
        5
      ),
      'ios-safari'
    )
    assert.equal(
      detectPwaPlatform(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.6422.80 Mobile/15E148 Safari/604.1',
        5
      ),
      'ios-other'
    )
    assert.equal(
      detectPwaPlatform(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/126.0 Mobile/15E148 Safari/605.1.15',
        5
      ),
      'ios-other'
    )
    assert.equal(
      detectPwaPlatform(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.7.0',
        5
      ),
      'in-app-ios'
    )
    assert.equal(
      detectPwaPlatform(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36 KAKAOTALK 10.7.0',
        5
      ),
      'in-app-android'
    )
    assert.equal(
      detectPwaPlatform(
        'Mozilla/5.0 (Linux; Android 14; SM-S921B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36',
        5
      ),
      'in-app-android'
    )
    assert.equal(
      detectPwaPlatform(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.6422.113 Mobile Safari/537.36',
        5
      ),
      'android-chrome'
    )
    assert.equal(
      detectPwaPlatform(
        'Mozilla/5.0 (Android 14; Mobile; rv:126.0) Gecko/126.0 Firefox/126.0',
        5
      ),
      'android-firefox'
    )
    assert.equal(
      detectPwaPlatform(
        'Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Waterfox/140.0',
        5
      ),
      'android-firefox'
    )
    assert.equal(
      detectPwaPlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        0
      ),
      'desktop'
    )

    assert.equal(isMobilePwaPlatform('ios-safari'), true)
    assert.equal(isMobilePwaPlatform('android-chrome'), true)
    assert.equal(isMobilePwaPlatform('in-app-ios'), true)
    assert.equal(isMobilePwaPlatform('desktop'), false)

    assert.equal(isInAppPwaPlatform('in-app-ios'), true)
    assert.equal(isInAppPwaPlatform('in-app-android'), true)
    assert.equal(isInAppPwaPlatform('ios-safari'), false)
  })

  it('resolves install action: hides when standalone, uses native prompt when available, falls back to guide on mobile only', () => {
    // Already installed -> always hidden
    assert.equal(
      resolveInstallAction({ isStandalone: true, hasNativePrompt: true, platform: 'android-chrome' }),
      'hidden'
    )
    assert.equal(
      resolveInstallAction({ isStandalone: true, hasNativePrompt: false, platform: 'ios-safari' }),
      'hidden'
    )

    // Native prompt available -> native on both mobile and desktop
    assert.equal(
      resolveInstallAction({ isStandalone: false, hasNativePrompt: true, platform: 'android-chrome' }),
      'native'
    )
    assert.equal(
      resolveInstallAction({ isStandalone: false, hasNativePrompt: true, platform: 'desktop' }),
      'native'
    )

    // No native prompt -> guide on mobile, hidden on desktop
    assert.equal(
      resolveInstallAction({ isStandalone: false, hasNativePrompt: false, platform: 'ios-safari' }),
      'guide'
    )
    assert.equal(
      resolveInstallAction({ isStandalone: false, hasNativePrompt: false, platform: 'in-app-ios' }),
      'guide'
    )
    assert.equal(
      resolveInstallAction({ isStandalone: false, hasNativePrompt: false, platform: 'android-firefox' }),
      'guide'
    )
    assert.equal(
      resolveInstallAction({ isStandalone: false, hasNativePrompt: false, platform: 'android-chrome' }),
      'guide'
    )
    assert.equal(
      resolveInstallAction({ isStandalone: false, hasNativePrompt: false, platform: 'desktop' }),
      'hidden'
    )
  })

  it('links manifest with use-credentials and ships a valid standalone manifest', () => {
    const root = join(import.meta.dirname, '..')
    const pageSource = readFileSync(join(root, 'app/pages/badminton.vue'), 'utf8')
    assert.match(
      pageSource,
      /rel:\s*'manifest'[^}]*crossorigin:\s*'use-credentials'/
    )

    const manifest = JSON.parse(
      readFileSync(join(root, 'public/badminton/manifest.webmanifest'), 'utf8')
    ) as {
      name: string
      short_name: string
      start_url: string
      scope: string
      display: string
      icons: { src: string; sizes: string; purpose?: string }[]
    }

    assert.ok(manifest.name || manifest.short_name)
    assert.equal(manifest.display, 'standalone')
    assert.ok(manifest.start_url.startsWith(manifest.scope))
    assert.ok(
      manifest.icons.some(
        (icon) => icon.sizes === '192x192' && (!icon.purpose || icon.purpose.includes('any'))
      )
    )
    assert.ok(
      manifest.icons.some(
        (icon) => icon.sizes === '512x512' && (!icon.purpose || icon.purpose.includes('any'))
      )
    )
  })
})

describe('Zero-network-transfer static audit for /badminton', () => {
  function collectFiles(targetPath: string): string[] {
    const stats = statSync(targetPath)
    if (stats.isFile()) return [targetPath]
    const results: string[] = []
    for (const entry of readdirSync(targetPath)) {
      results.push(...collectFiles(join(targetPath, entry)))
    }
    return results
  }

  it('contains zero runtime network APIs or external font links in badminton source files', () => {
    const root = join(import.meta.dirname, '..')
    const targets = [
      join(root, 'app/pages/badminton.vue'),
      join(root, 'app/components/badminton'),
      join(root, 'app/composables/useBadmintonStore.ts'),
      join(root, 'app/composables/useBadmintonPwa.ts'),
      join(root, 'app/utils/badminton'),
      join(root, 'app/types/badminton.ts')
    ]

    const forbiddenPatterns: [string, RegExp][] = [
      ['fetch(', /\bfetch\s*\(/],
      ['$fetch', /\$fetch\b/],
      ['useFetch', /\buseFetch\b/],
      ['useAsyncData', /\buseAsyncData\b/],
      ['XMLHttpRequest', /\bXMLHttpRequest\b/],
      ['sendBeacon', /\bsendBeacon\b/],
      ['fonts.googleapis.com', /fonts\.googleapis\.com/i]
    ]

    const files = targets.flatMap(collectFiles)
    assert.ok(files.length >= 10)

    for (const file of files) {
      const content = readFileSync(file, 'utf8')
      for (const [label, regex] of forbiddenPatterns) {
        assert.equal(regex.test(content), false, `${file} must not reference ${label}`)
      }
    }
  })
})
