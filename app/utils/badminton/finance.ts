import type {
  BadmintonSession,
  RoundingMode,
  SessionFinanceSummary
} from '~/types/badminton'
import { calculateRequiredCourts } from './courts.ts'

const CURRENCY_SYMBOLS: Record<string, string> = {
  EUR: '€',
  USD: '$',
  GBP: '£',
  CHF: 'CHF',
  KRW: '₩'
}

export function getCurrencySymbol(currency = 'EUR'): string {
  const code = currency.trim().toUpperCase() || 'EUR'
  return CURRENCY_SYMBOLS[code] ?? code
}

/**
 * Parses a human-entered decimal string (supports German comma "48,50" or dot "48.50")
 * into non-negative integer cents. Returns 0 for invalid or negative inputs.
 */
export function parseCurrencyToCents(raw: string | number): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return 0
    return Math.round(raw * 100)
  }

  const trimmed = raw.trim().replace(/[€$£₩\s]/g, '')
  if (!trimmed || trimmed.startsWith('-')) return 0

  let normalized = trimmed
  const hasComma = normalized.includes(',')
  const hasDot = normalized.includes('.')

  if (hasComma && hasDot) {
    // Whichever separator appears last is the decimal separator
    if (normalized.lastIndexOf(',') > normalized.lastIndexOf('.')) {
      normalized = normalized.replace(/\./g, '').replace(',', '.')
    } else {
      normalized = normalized.replace(/,/g, '')
    }
  } else if (hasComma) {
    normalized = normalized.replace(',', '.')
  }

  if (!/^\d+(\.\d*)?$/.test(normalized)) return 0

  const parsed = Number.parseFloat(normalized)
  if (!Number.isFinite(parsed) || parsed <= 0) return 0
  return Math.round(parsed * 100)
}

export function isZeroDecimalCurrency(currency = 'EUR'): boolean {
  return currency.trim().toUpperCase() === 'KRW'
}

export function formatCentsForInput(cents: number, currency = 'EUR'): string {
  if (!Number.isFinite(cents) || cents <= 0) return ''
  if (isZeroDecimalCurrency(currency)) {
    return String(Math.round(cents / 100))
  }
  return (cents / 100).toFixed(2)
}

export function formatCents(
  cents: number,
  currency = 'EUR',
  style: 'de' | 'ko' | 'compact' = 'compact'
): string {
  const safeCents = Number.isFinite(cents) ? Math.round(cents) : 0
  const sign = safeCents < 0 ? '-' : ''
  const absCents = Math.abs(safeCents)
  const code = currency.trim().toUpperCase() || 'EUR'
  const symbol = getCurrencySymbol(code)

  if (isZeroDecimalCurrency(code)) {
    const wholeUnits = Math.round(absCents / 100)
    const formatted = wholeUnits.toLocaleString('en-US')
    return style === 'ko' ? `${sign}${formatted}원` : `${sign}${symbol}${formatted}`
  }

  const units = Math.floor(absCents / 100)
  const remainder = absCents % 100
  const paddedRem = String(remainder).padStart(2, '0')
  if (style === 'de') {
    return `${sign}${units},${paddedRem} ${symbol}`
  }
  if (symbol.length > 1) {
    return `${sign}${units}.${paddedRem} ${symbol}`
  }
  return `${sign}${symbol}${units}.${paddedRem}`
}

export function roundCents(rawCents: number, mode: RoundingMode, currency = 'EUR'): number {
  if (!Number.isFinite(rawCents) || rawCents <= 0) return 0
  // Avoid floating-point overshoots like 1200.0000000000002 rounding up to 1210
  const epsilonSafe = Math.round(rawCents * 1000) / 1000

  if (isZeroDecimalCurrency(currency)) {
    // KRW is stored in ×100 integer units (1 KRW = 100 cents), so steps map to ₩1 / ₩100 / ₩500
    switch (mode) {
      case 'ceil-10c':
        return Math.ceil(epsilonSafe / 10000) * 10000
      case 'ceil-50c':
        return Math.ceil(epsilonSafe / 50000) * 50000
      case 'exact':
      default:
        return Math.round(epsilonSafe / 100) * 100
    }
  }

  switch (mode) {
    case 'ceil-10c':
      return Math.ceil(epsilonSafe / 10) * 10
    case 'ceil-50c':
      return Math.ceil(epsilonSafe / 50) * 50
    case 'exact':
    default:
      return Math.round(epsilonSafe)
  }
}

export function calculateSessionFinances(
  session: BadmintonSession,
  currency = 'EUR'
): SessionFinanceSummary {
  const courtCount = calculateRequiredCourts(
    session.players.length,
    session.extraCourtForRemainder
  ).courtCount
  const costPerCourtCents = Math.max(0, Math.round(session.costPerCourtCents || 0))
  const courtCostCents = courtCount * costPerCourtCents
  const extraCents = Math.max(0, Math.round(session.extraCostCents || 0))
  const totalCostCents = courtCostCents + extraCents

  const playerCount = session.players.length
  const totalShares = session.players.reduce((sum, p) => {
    const validShares = Number.isFinite(p.shares) && p.shares > 0 ? p.shares : 0
    return sum + validShares
  }, 0)

  const playerAmounts: Record<string, number> = {}
  if (totalShares <= 0 || totalCostCents <= 0) {
    let paidCount = 0
    for (const player of session.players) {
      playerAmounts[player.id] = 0
      if (player.paid) paidCount++
    }
    return {
      courtCount,
      costPerCourtCents,
      courtCostCents,
      totalCostCents,
      totalShares,
      costPerShareCents: 0,
      playerAmounts,
      expectedTotalCents: 0,
      collectedCents: 0,
      outstandingCents: 0,
      roundingDeltaCents: 0,
      playerCount,
      paidCount,
      unpaidCount: playerCount - paidCount
    }
  }

  const rawPerShare = totalCostCents / totalShares
  const costPerShareCents = roundCents(rawPerShare, session.roundingMode, currency)

  let expectedTotalCents = 0
  let collectedCents = 0
  let outstandingCents = 0
  let paidCount = 0

  for (const player of session.players) {
    const validShares = Number.isFinite(player.shares) && player.shares > 0 ? player.shares : 0
    const amount = validShares > 0
      ? roundCents(rawPerShare * validShares, session.roundingMode, currency)
      : 0

    playerAmounts[player.id] = amount
    expectedTotalCents += amount

    if (player.paid) {
      collectedCents += amount
      paidCount++
    } else {
      outstandingCents += amount
    }
  }

  return {
    courtCount,
    costPerCourtCents,
    courtCostCents,
    totalCostCents,
    totalShares,
    costPerShareCents,
    playerAmounts,
    expectedTotalCents,
    collectedCents,
    outstandingCents,
    roundingDeltaCents: expectedTotalCents - totalCostCents,
    playerCount,
    paidCount,
    unpaidCount: playerCount - paidCount
  }
}
