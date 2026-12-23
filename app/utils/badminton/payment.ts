export type IbanValidationStatus = 'empty' | 'valid' | 'invalid-format' | 'invalid-checksum'

export interface PaypalFormatResult {
  kind: 'empty' | 'email' | 'link'
  display: string
  linkWithAmount: string | null
}

export function normalizeIban(input: string): string {
  return input.replace(/\s+/g, '').toUpperCase()
}

export function formatIban(input: string): string {
  const normalized = normalizeIban(input)
  if (!normalized) return ''
  return normalized.replace(/(.{4})(?=.)/g, '$1 ')
}

/**
 * Pure client-side ISO 13616 IBAN format and mod-97 checksum validator.
 */
export function validateIban(input: string): IbanValidationStatus {
  const normalized = normalizeIban(input)
  if (!normalized) return 'empty'

  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(normalized)) {
    return 'invalid-format'
  }

  // Move the first 4 chars to the end, expand A-Z -> 10-35, compute mod 97 incrementally
  const rearranged = normalized.slice(4) + normalized.slice(0, 4)
  let remainder = 0

  for (let i = 0; i < rearranged.length; i++) {
    const code = rearranged.charCodeAt(i)
    if (code >= 48 && code <= 57) {
      remainder = (remainder * 10 + (code - 48)) % 97
    } else if (code >= 65 && code <= 90) {
      const value = code - 55
      remainder = (remainder * 100 + value) % 97
    } else {
      return 'invalid-format'
    }
  }

  return remainder === 1 ? 'valid' : 'invalid-checksum'
}

/**
 * Formats a user-entered PayPal identifier:
 * - Email address (contains @ without a paypal.me URL) -> plain email
 * - paypal.me URL or handle (e.g. "jisulee", "@jisulee", "https://paypal.me/jisulee")
 *   -> canonical https://paypal.me/<handle> plus optional direct amount link
 */
export function formatPaypalPayment(
  rawHandle: string,
  amountCents?: number,
  currency = 'EUR'
): PaypalFormatResult {
  const trimmed = rawHandle.trim()
  if (!trimmed) {
    return { kind: 'empty', display: '', linkWithAmount: null }
  }

  // Detect email address (e.g. name@example.com)
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return {
      kind: 'email',
      display: trimmed,
      linkWithAmount: null
    }
  }

  // Extract handle from paypal.me URL or raw handle
  let handle = trimmed
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/^paypal\.me\//i, '')
    .replace(/^@/, '')
    .split(/[/?#]/)[0]
    ?.trim() ?? ''

  if (!handle) {
    return { kind: 'email', display: trimmed, linkWithAmount: null }
  }

  const baseUrl = `https://paypal.me/${handle}`
  let linkWithAmount: string | null = null

  if (typeof amountCents === 'number' && Number.isFinite(amountCents) && amountCents > 0) {
    const code = currency.trim().toUpperCase() || 'EUR'
    const amountStr = code === 'KRW'
      ? String(Math.round(amountCents / 100))
      : (amountCents / 100).toFixed(2)
    linkWithAmount = `${baseUrl}/${amountStr}${code}`
  }

  return {
    kind: 'link',
    display: baseUrl,
    linkWithAmount
  }
}
