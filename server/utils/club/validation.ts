import {
  CLUB_ROUNDING_MODES,
  CLUB_SESSION_STATUSES,
  CLUB_SIGNUP_STATES,
  type ClubRoundingMode,
  type ClubSessionStatus,
  type ClubSignupState
} from '../../db/schema.ts'

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string }

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const CURRENCY_REGEX = /^[A-Z]{3}$/

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key)
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim())
}

function readCleanString(
  raw: unknown,
  field: string,
  options: { min?: number; max?: number; required?: boolean } = {}
): ValidationResult<string> {
  const { min = 0, max = 160, required = false } = options
  if (typeof raw !== 'string') {
    return { ok: false, error: `${field} must be a string` }
  }
  if (raw.includes('\0')) {
    return { ok: false, error: `${field} contains invalid characters` }
  }
  const trimmed = raw.trim()
  if (required && trimmed.length === 0) {
    return { ok: false, error: `${field} is required` }
  }
  if (trimmed.length < min || trimmed.length > max) {
    return { ok: false, error: `${field} must be between ${min} and ${max} characters` }
  }
  return { ok: true, data: trimmed }
}

function readNonNegativeInt(
  raw: unknown,
  field: string,
  max = 100_000_000
): ValidationResult<number> {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > max) {
    return { ok: false, error: `${field} must be an integer between 0 and ${max}` }
  }
  return { ok: true, data: raw }
}

function readValidDate(raw: unknown, field: string): ValidationResult<string> {
  const str = readCleanString(raw, field, { min: 10, max: 10, required: true })
  if (!str.ok) return str
  if (!ISO_DATE_REGEX.test(str.data)) {
    return { ok: false, error: `${field} must be in YYYY-MM-DD format` }
  }
  const parsed = new Date(`${str.data}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== str.data) {
    return { ok: false, error: `${field} is not a valid calendar date` }
  }
  return { ok: true, data: str.data }
}

function readValidTime(raw: unknown, field: string): ValidationResult<string> {
  const str = readCleanString(raw, field, { min: 5, max: 5, required: true })
  if (!str.ok) return str
  if (!TIME_HHMM_REGEX.test(str.data)) {
    return { ok: false, error: `${field} must be in HH:MM 24-hour format` }
  }
  return { ok: true, data: str.data }
}

function readNullableCutoff(raw: unknown): ValidationResult<Date | null> {
  if (raw === null || raw === '') return { ok: true, data: null }
  if (typeof raw !== 'string' || raw.includes('\0') || raw.length > 64) {
    return { ok: false, error: 'signupCutoffAt must be an ISO timestamp or null' }
  }
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, error: 'signupCutoffAt is not a valid timestamp' }
  }
  return { ok: true, data: parsed }
}

export function validateParticipantSignupBody(
  body: unknown
): ValidationResult<{ guestCount: number }> {
  if (body === undefined || body === null) {
    return { ok: true, data: { guestCount: 0 } }
  }
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Invalid request body' }
  }
  if (!hasOwn(body, 'guestCount') || body.guestCount === undefined) {
    return { ok: true, data: { guestCount: 0 } }
  }
  const parsed = readNonNegativeInt(body.guestCount, 'guestCount', 20)
  if (!parsed.ok) return parsed
  return { ok: true, data: { guestCount: parsed.data } }
}

export interface MemberCreateInput {
  email: string
  displayName: string
  active: boolean
}

export function validateMemberCreateBody(body: unknown): ValidationResult<MemberCreateInput> {
  if (!isPlainObject(body)) return { ok: false, error: 'Invalid request body' }

  const emailRes = readCleanString(body.email, 'email', { min: 5, max: 254, required: true })
  if (!emailRes.ok) return emailRes
  const normalizedEmail = emailRes.data.toLowerCase()
  if (!EMAIL_REGEX.test(normalizedEmail)) {
    return { ok: false, error: 'email must be a valid email address' }
  }

  const nameRes = readCleanString(body.displayName, 'displayName', {
    min: 1,
    max: 80,
    required: true
  })
  if (!nameRes.ok) return nameRes

  let active = true
  if (hasOwn(body, 'active') && body.active !== undefined) {
    if (typeof body.active !== 'boolean') {
      return { ok: false, error: 'active must be a boolean' }
    }
    active = body.active
  }

  return {
    ok: true,
    data: {
      email: normalizedEmail,
      displayName: nameRes.data,
      active
    }
  }
}

export interface MemberPatchInput {
  email?: string
  displayName?: string
  active?: boolean
}

export function validateMemberPatchBody(body: unknown): ValidationResult<MemberPatchInput> {
  if (!isPlainObject(body)) return { ok: false, error: 'Invalid request body' }
  const patch: MemberPatchInput = {}

  if (hasOwn(body, 'email') && body.email !== undefined) {
    const emailRes = readCleanString(body.email, 'email', { min: 5, max: 254, required: true })
    if (!emailRes.ok) return emailRes
    const normalizedEmail = emailRes.data.toLowerCase()
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      return { ok: false, error: 'email must be a valid email address' }
    }
    patch.email = normalizedEmail
  }

  if (hasOwn(body, 'displayName') && body.displayName !== undefined) {
    const nameRes = readCleanString(body.displayName, 'displayName', {
      min: 1,
      max: 80,
      required: true
    })
    if (!nameRes.ok) return nameRes
    patch.displayName = nameRes.data
  }

  if (hasOwn(body, 'active') && body.active !== undefined) {
    if (typeof body.active !== 'boolean') {
      return { ok: false, error: 'active must be a boolean' }
    }
    patch.active = body.active
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: 'No valid fields provided to update' }
  }

  return { ok: true, data: patch }
}

export interface SettingsPatchInput {
  defaultVenueName?: string
  defaultCostPerCourtCents?: number
  defaultStartTime?: string
  defaultEndTime?: string
  defaultCurrency?: string
  defaultRoundingMode?: ClubRoundingMode
  defaultAllowGuests?: boolean
  defaultMaxGuestsPerMember?: number
}

export function validateSettingsPatchBody(body: unknown): ValidationResult<SettingsPatchInput> {
  if (!isPlainObject(body)) return { ok: false, error: 'Invalid request body' }
  const patch: SettingsPatchInput = {}

  if (hasOwn(body, 'defaultVenueName') && body.defaultVenueName !== undefined) {
    const res = readCleanString(body.defaultVenueName, 'defaultVenueName', { max: 120 })
    if (!res.ok) return res
    patch.defaultVenueName = res.data
  }

  if (hasOwn(body, 'defaultCostPerCourtCents') && body.defaultCostPerCourtCents !== undefined) {
    const res = readNonNegativeInt(body.defaultCostPerCourtCents, 'defaultCostPerCourtCents')
    if (!res.ok) return res
    patch.defaultCostPerCourtCents = res.data
  }

  if (hasOwn(body, 'defaultStartTime') && body.defaultStartTime !== undefined) {
    const res = readValidTime(body.defaultStartTime, 'defaultStartTime')
    if (!res.ok) return res
    patch.defaultStartTime = res.data
  }

  if (hasOwn(body, 'defaultEndTime') && body.defaultEndTime !== undefined) {
    const res = readValidTime(body.defaultEndTime, 'defaultEndTime')
    if (!res.ok) return res
    patch.defaultEndTime = res.data
  }

  if (hasOwn(body, 'defaultCurrency') && body.defaultCurrency !== undefined) {
    const res = readCleanString(body.defaultCurrency, 'defaultCurrency', {
      min: 3,
      max: 3,
      required: true
    })
    if (!res.ok) return res
    const code = res.data.toUpperCase()
    if (!CURRENCY_REGEX.test(code)) {
      return { ok: false, error: 'defaultCurrency must be a 3-letter ISO currency code' }
    }
    patch.defaultCurrency = code
  }

  if (hasOwn(body, 'defaultRoundingMode') && body.defaultRoundingMode !== undefined) {
    if (
      typeof body.defaultRoundingMode !== 'string' ||
      !(CLUB_ROUNDING_MODES as readonly string[]).includes(body.defaultRoundingMode)
    ) {
      return { ok: false, error: 'Invalid defaultRoundingMode' }
    }
    patch.defaultRoundingMode = body.defaultRoundingMode as ClubRoundingMode
  }

  if (hasOwn(body, 'defaultAllowGuests') && body.defaultAllowGuests !== undefined) {
    if (typeof body.defaultAllowGuests !== 'boolean') {
      return { ok: false, error: 'defaultAllowGuests must be a boolean' }
    }
    patch.defaultAllowGuests = body.defaultAllowGuests
  }

  if (hasOwn(body, 'defaultMaxGuestsPerMember') && body.defaultMaxGuestsPerMember !== undefined) {
    const res = readNonNegativeInt(body.defaultMaxGuestsPerMember, 'defaultMaxGuestsPerMember', 10)
    if (!res.ok) return res
    patch.defaultMaxGuestsPerMember = res.data
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: 'No valid settings fields provided' }
  }

  return { ok: true, data: patch }
}

export interface SessionCreateInput {
  duplicateFromSessionId?: string
  dateOffsetDays?: number
  copyConfirmedPlayers?: boolean
  title?: string
  date?: string
  startTime?: string
  endTime?: string
  venueName?: string
  status?: ClubSessionStatus
  signupCutoffAt?: Date | null
  maxPlayers?: number | null
  extraCourtForRemainder?: boolean
  costPerCourtCents?: number
  extraCostCents?: number
  extraCostNote?: string
  roundingMode?: ClubRoundingMode
  allowGuests?: boolean
  maxGuestsPerMember?: number
}

export function validateSessionCreateBody(body: unknown): ValidationResult<SessionCreateInput> {
  if (body === undefined || body === null) return { ok: true, data: {} }
  if (!isPlainObject(body)) return { ok: false, error: 'Invalid request body' }

  const out: SessionCreateInput = {}

  if (hasOwn(body, 'duplicateFromSessionId') && body.duplicateFromSessionId !== undefined) {
    if (!isValidUuid(body.duplicateFromSessionId)) {
      return { ok: false, error: 'duplicateFromSessionId must be a valid UUID' }
    }
    out.duplicateFromSessionId = body.duplicateFromSessionId.trim()
  }

  if (hasOwn(body, 'dateOffsetDays') && body.dateOffsetDays !== undefined) {
    if (
      typeof body.dateOffsetDays !== 'number' ||
      !Number.isInteger(body.dateOffsetDays) ||
      body.dateOffsetDays < -365 ||
      body.dateOffsetDays > 365
    ) {
      return { ok: false, error: 'dateOffsetDays must be an integer between -365 and 365' }
    }
    out.dateOffsetDays = body.dateOffsetDays
  }

  if (hasOwn(body, 'copyConfirmedPlayers') && body.copyConfirmedPlayers !== undefined) {
    if (typeof body.copyConfirmedPlayers !== 'boolean') {
      return { ok: false, error: 'copyConfirmedPlayers must be a boolean' }
    }
    out.copyConfirmedPlayers = body.copyConfirmedPlayers
  }

  const shared = validateSessionPatchFields(body)
  if (!shared.ok) return shared

  return { ok: true, data: { ...out, ...shared.data } }
}

export interface SessionPatchInput {
  title?: string
  date?: string
  startTime?: string
  endTime?: string
  venueName?: string
  status?: ClubSessionStatus
  signupCutoffAt?: Date | null
  maxPlayers?: number | null
  extraCourtForRemainder?: boolean
  costPerCourtCents?: number
  extraCostCents?: number
  extraCostNote?: string
  roundingMode?: ClubRoundingMode
  allowGuests?: boolean
  maxGuestsPerMember?: number
}

function validateSessionPatchFields(
  body: Record<string, unknown>
): ValidationResult<SessionPatchInput> {
  const patch: SessionPatchInput = {}

  if (hasOwn(body, 'title') && body.title !== undefined) {
    const res = readCleanString(body.title, 'title', { max: 120 })
    if (!res.ok) return res
    patch.title = res.data
  }

  if (hasOwn(body, 'date') && body.date !== undefined) {
    const res = readValidDate(body.date, 'date')
    if (!res.ok) return res
    patch.date = res.data
  }

  if (hasOwn(body, 'startTime') && body.startTime !== undefined) {
    const res = readValidTime(body.startTime, 'startTime')
    if (!res.ok) return res
    patch.startTime = res.data
  }

  if (hasOwn(body, 'endTime') && body.endTime !== undefined) {
    const res = readValidTime(body.endTime, 'endTime')
    if (!res.ok) return res
    patch.endTime = res.data
  }

  if (hasOwn(body, 'venueName') && body.venueName !== undefined) {
    const res = readCleanString(body.venueName, 'venueName', { max: 120 })
    if (!res.ok) return res
    patch.venueName = res.data
  }

  if (hasOwn(body, 'status') && body.status !== undefined) {
    if (
      typeof body.status !== 'string' ||
      !(CLUB_SESSION_STATUSES as readonly string[]).includes(body.status)
    ) {
      return { ok: false, error: 'Invalid session status' }
    }
    patch.status = body.status as ClubSessionStatus
  }

  if (hasOwn(body, 'signupCutoffAt') && body.signupCutoffAt !== undefined) {
    const res = readNullableCutoff(body.signupCutoffAt)
    if (!res.ok) return res
    patch.signupCutoffAt = res.data
  }

  if (hasOwn(body, 'maxPlayers') && body.maxPlayers !== undefined) {
    if (body.maxPlayers === null) {
      patch.maxPlayers = null
    } else if (
      typeof body.maxPlayers !== 'number' ||
      !Number.isInteger(body.maxPlayers) ||
      body.maxPlayers < 1 ||
      body.maxPlayers > 200
    ) {
      return { ok: false, error: 'maxPlayers must be an integer between 1 and 200, or null' }
    } else {
      patch.maxPlayers = body.maxPlayers
    }
  }

  if (hasOwn(body, 'extraCourtForRemainder') && body.extraCourtForRemainder !== undefined) {
    if (typeof body.extraCourtForRemainder !== 'boolean') {
      return { ok: false, error: 'extraCourtForRemainder must be a boolean' }
    }
    patch.extraCourtForRemainder = body.extraCourtForRemainder
  }

  if (hasOwn(body, 'costPerCourtCents') && body.costPerCourtCents !== undefined) {
    const res = readNonNegativeInt(body.costPerCourtCents, 'costPerCourtCents')
    if (!res.ok) return res
    patch.costPerCourtCents = res.data
  }

  if (hasOwn(body, 'extraCostCents') && body.extraCostCents !== undefined) {
    const res = readNonNegativeInt(body.extraCostCents, 'extraCostCents')
    if (!res.ok) return res
    patch.extraCostCents = res.data
  }

  if (hasOwn(body, 'extraCostNote') && body.extraCostNote !== undefined) {
    const res = readCleanString(body.extraCostNote, 'extraCostNote', { max: 200 })
    if (!res.ok) return res
    patch.extraCostNote = res.data
  }

  if (hasOwn(body, 'roundingMode') && body.roundingMode !== undefined) {
    if (
      typeof body.roundingMode !== 'string' ||
      !(CLUB_ROUNDING_MODES as readonly string[]).includes(body.roundingMode)
    ) {
      return { ok: false, error: 'Invalid roundingMode' }
    }
    patch.roundingMode = body.roundingMode as ClubRoundingMode
  }

  if (hasOwn(body, 'allowGuests') && body.allowGuests !== undefined) {
    if (typeof body.allowGuests !== 'boolean') {
      return { ok: false, error: 'allowGuests must be a boolean' }
    }
    patch.allowGuests = body.allowGuests
  }

  if (hasOwn(body, 'maxGuestsPerMember') && body.maxGuestsPerMember !== undefined) {
    const res = readNonNegativeInt(body.maxGuestsPerMember, 'maxGuestsPerMember', 10)
    if (!res.ok) return res
    patch.maxGuestsPerMember = res.data
  }

  return { ok: true, data: patch }
}

export function validateSessionPatchBody(body: unknown): ValidationResult<SessionPatchInput> {
  if (!isPlainObject(body)) return { ok: false, error: 'Invalid request body' }
  const res = validateSessionPatchFields(body)
  if (!res.ok) return res
  if (Object.keys(res.data).length === 0) {
    return { ok: false, error: 'No valid fields provided to update' }
  }
  return res
}

export interface OrganizerSignupCreateInput {
  memberId: string | null
  displayName?: string
  guestCount: number
  sharesOverride: number | null
  state?: ClubSignupState
  isOrganizer: boolean
  paid: boolean
}

export function validateOrganizerSignupCreateBody(
  body: unknown
): ValidationResult<OrganizerSignupCreateInput> {
  if (!isPlainObject(body)) return { ok: false, error: 'Invalid request body' }

  let memberId: string | null = null
  if (hasOwn(body, 'memberId') && body.memberId !== null && body.memberId !== undefined && body.memberId !== '') {
    if (!isValidUuid(body.memberId)) {
      return { ok: false, error: 'memberId must be a valid UUID' }
    }
    memberId = body.memberId.trim()
  }

  let displayName: string | undefined
  if (hasOwn(body, 'displayName') && body.displayName !== undefined) {
    const res = readCleanString(body.displayName, 'displayName', {
      min: 1,
      max: 80,
      required: !memberId
    })
    if (!res.ok) return res
    displayName = res.data
  } else if (!memberId) {
    return { ok: false, error: 'displayName is required when memberId is not provided' }
  }

  let guestCount = 0
  if (hasOwn(body, 'guestCount') && body.guestCount !== undefined) {
    const res = readNonNegativeInt(body.guestCount, 'guestCount', 20)
    if (!res.ok) return res
    guestCount = res.data
  }

  let sharesOverride: number | null = null
  if (hasOwn(body, 'sharesOverride') && body.sharesOverride !== null && body.sharesOverride !== undefined) {
    if (
      typeof body.sharesOverride !== 'number' ||
      !Number.isFinite(body.sharesOverride) ||
      body.sharesOverride <= 0 ||
      body.sharesOverride > 20
    ) {
      return { ok: false, error: 'sharesOverride must be a positive number up to 20, or null' }
    }
    sharesOverride = Math.round(body.sharesOverride * 100) / 100
  }

  let state: ClubSignupState | undefined
  if (hasOwn(body, 'state') && body.state !== undefined) {
    if (
      typeof body.state !== 'string' ||
      !(CLUB_SIGNUP_STATES as readonly string[]).includes(body.state)
    ) {
      return { ok: false, error: 'Invalid signup state' }
    }
    state = body.state as ClubSignupState
  }

  let isOrganizer = false
  if (hasOwn(body, 'isOrganizer') && body.isOrganizer !== undefined) {
    if (typeof body.isOrganizer !== 'boolean') {
      return { ok: false, error: 'isOrganizer must be a boolean' }
    }
    isOrganizer = body.isOrganizer
  }

  let paid = isOrganizer
  if (hasOwn(body, 'paid') && body.paid !== undefined) {
    if (typeof body.paid !== 'boolean') {
      return { ok: false, error: 'paid must be a boolean' }
    }
    paid = body.paid
  }

  return {
    ok: true,
    data: {
      memberId,
      displayName,
      guestCount,
      sharesOverride,
      state,
      isOrganizer,
      paid
    }
  }
}

export interface OrganizerSignupPatchInput {
  displayName?: string
  guestCount?: number
  sharesOverride?: number | null
  state?: ClubSignupState
  isOrganizer?: boolean
  paid?: boolean
}

export function validateOrganizerSignupPatchBody(
  body: unknown
): ValidationResult<OrganizerSignupPatchInput> {
  if (!isPlainObject(body)) return { ok: false, error: 'Invalid request body' }
  const patch: OrganizerSignupPatchInput = {}

  if (hasOwn(body, 'displayName') && body.displayName !== undefined) {
    const res = readCleanString(body.displayName, 'displayName', {
      min: 1,
      max: 80,
      required: true
    })
    if (!res.ok) return res
    patch.displayName = res.data
  }

  if (hasOwn(body, 'guestCount') && body.guestCount !== undefined) {
    const res = readNonNegativeInt(body.guestCount, 'guestCount', 20)
    if (!res.ok) return res
    patch.guestCount = res.data
  }

  if (hasOwn(body, 'sharesOverride') && body.sharesOverride !== undefined) {
    if (body.sharesOverride === null) {
      patch.sharesOverride = null
    } else if (
      typeof body.sharesOverride !== 'number' ||
      !Number.isFinite(body.sharesOverride) ||
      body.sharesOverride <= 0 ||
      body.sharesOverride > 20
    ) {
      return { ok: false, error: 'sharesOverride must be a positive number up to 20, or null' }
    } else {
      patch.sharesOverride = Math.round(body.sharesOverride * 100) / 100
    }
  }

  if (hasOwn(body, 'state') && body.state !== undefined) {
    if (
      typeof body.state !== 'string' ||
      !(CLUB_SIGNUP_STATES as readonly string[]).includes(body.state)
    ) {
      return { ok: false, error: 'Invalid signup state' }
    }
    patch.state = body.state as ClubSignupState
  }

  if (hasOwn(body, 'isOrganizer') && body.isOrganizer !== undefined) {
    if (typeof body.isOrganizer !== 'boolean') {
      return { ok: false, error: 'isOrganizer must be a boolean' }
    }
    patch.isOrganizer = body.isOrganizer
  }

  if (hasOwn(body, 'paid') && body.paid !== undefined) {
    if (typeof body.paid !== 'boolean') {
      return { ok: false, error: 'paid must be a boolean' }
    }
    patch.paid = body.paid
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: 'No valid fields provided to update' }
  }

  return { ok: true, data: patch }
}
