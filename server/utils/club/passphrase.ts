import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'

const SCRYPT_PREFIX = 'scrypt'
const DEFAULT_COST = 16384 // N = 2^14
const DEFAULT_BLOCK_SIZE = 8 // r = 8
const DEFAULT_PARALLELIZATION = 1 // p = 1
const KEY_LENGTH = 64
const SALT_BYTES = 16

export const MIN_PASSPHRASE_LENGTH = 8
export const MAX_PASSPHRASE_LENGTH = 256
export const MAX_PASSPHRASE_NORMALIZED_BYTES = 1024

const MIN_SALT_BYTES = 8
const MAX_SALT_BYTES = 64
const MIN_KEY_BYTES = 16
const MAX_KEY_BYTES = 128
const MAX_STORED_HASH_LENGTH = 512
const HEX_PATTERN = /^[0-9a-f]+$/i

export type PassphraseBodyValidationResult =
  | { ok: true; passphrase: string }
  | { ok: false; error: string }

function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0
}

function normalizeAndBoundPassphrase(raw: string): string | null {
  if (raw.length === 0 || raw.length > MAX_PASSPHRASE_LENGTH) {
    return null
  }
  // Reject NUL bytes explicitly: scrypt's internal PBKDF2-HMAC-SHA256 zero-pads
  // keys shorter than 64 bytes, so trailing \0 bytes would otherwise verify identically.
  if (raw.includes('\0')) {
    return null
  }
  const normalized = raw.normalize('NFKC')
  if (Buffer.byteLength(normalized, 'utf8') > MAX_PASSPHRASE_NORMALIZED_BYTES) {
    return null
  }
  return normalized
}

/**
 * Validates an untrusted JSON request body for organiser passphrase login.
 * Rejects non-objects, inherited prototype properties, type-confusion payloads,
 * empty strings, NUL bytes, and oversized or NFKC-amplified strings before hitting scrypt.
 */
export function validateLoginPassphraseBody(body: unknown): PassphraseBodyValidationResult {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body' }
  }

  if (!Object.prototype.hasOwnProperty.call(body, 'passphrase')) {
    return { ok: false, error: 'Passphrase is required' }
  }

  const raw = (body as Record<string, unknown>).passphrase
  if (typeof raw !== 'string' || raw.length === 0) {
    return { ok: false, error: 'Passphrase is required' }
  }

  if (raw.includes('\0')) {
    return { ok: false, error: 'Passphrase contains invalid characters' }
  }

  if (normalizeAndBoundPassphrase(raw) === null) {
    return { ok: false, error: 'Passphrase exceeds maximum allowed length' }
  }

  return { ok: true, passphrase: raw }
}

function deriveScryptKey(
  normalizedPassphrase: string,
  salt: Buffer,
  keyLength: number,
  options: { N: number; r: number; p: number }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      normalizedPassphrase,
      salt,
      keyLength,
      {
        N: options.N,
        r: options.r,
        p: options.p,
        maxmem: 128 * options.N * options.r * 2
      },
      (err, derivedKey) => {
        if (err) reject(err)
        else resolve(derivedKey)
      }
    )
  })
}

/**
 * Produces a self-describing scrypt hash string:
 *   scrypt$<N>$<r>$<p>$<saltHex>$<keyHex>
 */
export async function hashPassphrase(passphrase: string): Promise<string> {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters long`)
  }
  if (passphrase.includes('\0')) {
    throw new Error('Passphrase must not contain NUL bytes')
  }
  const normalized = normalizeAndBoundPassphrase(passphrase)
  if (normalized === null) {
    throw new Error(
      `Passphrase must be at most ${MAX_PASSPHRASE_LENGTH} characters (${MAX_PASSPHRASE_NORMALIZED_BYTES} UTF-8 bytes normalized)`
    )
  }

  const salt = randomBytes(SALT_BYTES)
  const derived = await deriveScryptKey(normalized, salt, KEY_LENGTH, {
    N: DEFAULT_COST,
    r: DEFAULT_BLOCK_SIZE,
    p: DEFAULT_PARALLELIZATION
  })
  return [
    SCRYPT_PREFIX,
    DEFAULT_COST,
    DEFAULT_BLOCK_SIZE,
    DEFAULT_PARALLELIZATION,
    salt.toString('hex'),
    derived.toString('hex')
  ].join('$')
}

export async function verifyPassphrase(
  plainPassphrase: unknown,
  storedHash: unknown
): Promise<boolean> {
  if (typeof plainPassphrase !== 'string' || typeof storedHash !== 'string') {
    return false
  }

  const normalized = normalizeAndBoundPassphrase(plainPassphrase)
  if (normalized === null) return false

  const trimmedHash = storedHash.trim()
  if (trimmedHash.length === 0 || trimmedHash.length > MAX_STORED_HASH_LENGTH) {
    return false
  }

  const parts = trimmedHash.split('$')
  if (parts.length !== 6 || parts[0] !== SCRYPT_PREFIX) return false

  const N = Number(parts[1])
  const r = Number(parts[2])
  const p = Number(parts[3])
  const saltHex = parts[4]
  const keyHex = parts[5]

  if (
    !isPowerOfTwo(N) ||
    N < 1024 ||
    N > 131072 ||
    !Number.isInteger(r) ||
    r < 1 ||
    r > 32 ||
    !Number.isInteger(p) ||
    p < 1 ||
    p > 16 ||
    !saltHex ||
    !keyHex ||
    saltHex.length % 2 !== 0 ||
    keyHex.length % 2 !== 0 ||
    !HEX_PATTERN.test(saltHex) ||
    !HEX_PATTERN.test(keyHex)
  ) {
    return false
  }

  const salt = Buffer.from(saltHex, 'hex')
  const expectedKey = Buffer.from(keyHex, 'hex')
  if (
    salt.length < MIN_SALT_BYTES ||
    salt.length > MAX_SALT_BYTES ||
    expectedKey.length < MIN_KEY_BYTES ||
    expectedKey.length > MAX_KEY_BYTES
  ) {
    return false
  }

  try {
    const actualKey = await deriveScryptKey(normalized, salt, expectedKey.length, { N, r, p })
    if (actualKey.length !== expectedKey.length) return false
    return timingSafeEqual(actualKey, expectedKey)
  } catch {
    return false
  }
}
