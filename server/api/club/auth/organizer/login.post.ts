import {
  createError,
  defineEventHandler,
  deriveSecret,
  getRequestIP,
  readBody,
  useRuntimeConfig
} from 'nuxt/server'
import { requireClubDb } from '../../../../db'
import { setOrganizerSession } from '../../../../utils/club/auth'
import { verifyPassphrase } from '../../../../utils/club/passphrase'
import {
  checkOrganizerRateLimit,
  clearOrganizerLoginFailures,
  recordOrganizerLoginFailure
} from '../../../../utils/club/rateLimit'
import { computeIpHash } from '../../../../utils/club/rateLimitLogic'

interface OrganizerLoginBody {
  passphrase?: unknown
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const storedHash =
    typeof config.clubOrganizerPassphraseHash === 'string'
      ? config.clubOrganizerPassphraseHash.trim()
      : ''

  if (!storedHash) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Organiser authentication is not configured'
    })
  }

  const body = await readBody<OrganizerLoginBody>(event)
  const passphrase = typeof body?.passphrase === 'string' ? body.passphrase : ''
  if (!passphrase || passphrase.length > 256) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Passphrase is required'
    })
  }

  const db = requireClubDb()
  const clientIp = getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'
  const ipHash = computeIpHash(clientIp, deriveSecret('club-organizer-rate-limit'))

  const rateCheck = await checkOrganizerRateLimit(db, ipHash)
  if (!rateCheck.allowed) {
    event.res.headers.set('Retry-After', String(rateCheck.retryAfterSeconds))
    throw createError({
      statusCode: 429,
      statusMessage: 'Too many failed attempts. Please try again later.'
    })
  }

  const isValid = await verifyPassphrase(passphrase, storedHash)
  if (!isValid) {
    const transition = await recordOrganizerLoginFailure(db, ipHash)
    if (transition.locked) {
      event.res.headers.set('Retry-After', String(transition.retryAfterSeconds))
      throw createError({
        statusCode: 429,
        statusMessage: 'Too many failed attempts. Please try again later.'
      })
    }
    throw createError({
      statusCode: 401,
      statusMessage: 'Invalid passphrase'
    })
  }

  await clearOrganizerLoginFailures(db, ipHash)
  await setOrganizerSession(event)

  return { ok: true }
})
