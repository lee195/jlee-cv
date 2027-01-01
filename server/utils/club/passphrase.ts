import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'

const SCRYPT_PREFIX = 'scrypt'
const DEFAULT_COST = 16384 // N = 2^14
const DEFAULT_BLOCK_SIZE = 8 // r = 8
const DEFAULT_PARALLELIZATION = 1 // p = 1
const KEY_LENGTH = 64
const SALT_BYTES = 16

function deriveScryptKey(
  passphrase: string,
  salt: Buffer,
  keyLength: number,
  options: { N: number; r: number; p: number }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      passphrase.normalize('NFKC'),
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
  if (!passphrase || passphrase.length < 8) {
    throw new Error('Passphrase must be at least 8 characters long')
  }
  const salt = randomBytes(SALT_BYTES)
  const derived = await deriveScryptKey(passphrase, salt, KEY_LENGTH, {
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
  plainPassphrase: string,
  storedHash: string
): Promise<boolean> {
  if (!plainPassphrase || !storedHash) return false

  const parts = storedHash.trim().split('$')
  if (parts.length !== 6 || parts[0] !== SCRYPT_PREFIX) return false

  const N = Number(parts[1])
  const r = Number(parts[2])
  const p = Number(parts[3])
  const saltHex = parts[4]
  const keyHex = parts[5]

  if (
    !Number.isInteger(N) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    N < 1024 ||
    N > 131072 ||
    r < 1 ||
    r > 32 ||
    p < 1 ||
    p > 16 ||
    !saltHex ||
    !keyHex ||
    saltHex.length % 2 !== 0 ||
    keyHex.length % 2 !== 0
  ) {
    return false
  }

  const salt = Buffer.from(saltHex, 'hex')
  const expectedKey = Buffer.from(keyHex, 'hex')
  if (salt.length < 8 || expectedKey.length < 16) return false

  try {
    const actualKey = await deriveScryptKey(plainPassphrase, salt, expectedKey.length, { N, r, p })
    if (actualKey.length !== expectedKey.length) return false
    return timingSafeEqual(actualKey, expectedKey)
  } catch {
    return false
  }
}
