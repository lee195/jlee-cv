import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from 'drizzle-orm/pg-core'

export const CLUB_SESSION_STATUSES = [
  'draft',
  'open',
  'locked',
  'finalized',
  'cancelled'
] as const

export type ClubSessionStatus = (typeof CLUB_SESSION_STATUSES)[number]

export const CLUB_SIGNUP_STATES = ['confirmed', 'waitlisted'] as const

export type ClubSignupState = (typeof CLUB_SIGNUP_STATES)[number]

export const CLUB_ROUNDING_MODES = ['exact', 'ceil-10c', 'ceil-50c'] as const

export type ClubRoundingMode = (typeof CLUB_ROUNDING_MODES)[number]

/**
 * Non-PII singleton club defaults (id = 1).
 * Personal contact & payment info (IBAN, PayPal, phone, etc.) is intentionally
 * excluded from the database and lives only in the organiser's browser storage.
 */
export const clubSettings = pgTable(
  'club_settings',
  {
    id: integer('id').primaryKey().default(1),
    defaultVenueName: text('default_venue_name').notNull().default(''),
    defaultCostPerCourtCents: integer('default_cost_per_court_cents').notNull().default(0),
    defaultStartTime: text('default_start_time').notNull().default('19:00'),
    defaultEndTime: text('default_end_time').notNull().default('21:00'),
    defaultCurrency: text('default_currency').notNull().default('EUR'),
    defaultRoundingMode: text('default_rounding_mode').$type<ClubRoundingMode>().notNull().default('exact'),
    defaultAllowGuests: boolean('default_allow_guests').notNull().default(true),
    defaultMaxGuestsPerMember: integer('default_max_guests_per_member').notNull().default(2),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    check('club_settings_singleton_check', sql`${table.id} = 1`),
    check('club_settings_cost_non_negative', sql`${table.defaultCostPerCourtCents} >= 0`),
    check('club_settings_max_guests_non_negative', sql`${table.defaultMaxGuestsPerMember} >= 0`)
  ]
)

/**
 * Participant allowlist for Google OAuth sign-in.
 * Email is the ONLY PII stored in Neon Postgres.
 */
export const clubMembers = pgTable(
  'club_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: text('email').notNull(),
    displayName: text('display_name').notNull(),
    googleSub: text('google_sub'),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('club_members_email_unique_idx').on(table.email),
    uniqueIndex('club_members_google_sub_unique_idx')
      .on(table.googleSub)
      .where(sql`${table.googleSub} IS NOT NULL`)
  ]
)

/**
 * Badminton sessions with schedule, capacity, cutoff, and cost metadata.
 */
export const clubSessions = pgTable(
  'club_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: text('title').notNull().default(''),
    date: text('date').notNull(),
    startTime: text('start_time').notNull().default('19:00'),
    endTime: text('end_time').notNull().default('21:00'),
    venueName: text('venue_name').notNull().default(''),
    status: text('status').$type<ClubSessionStatus>().notNull().default('draft'),
    signupCutoffAt: timestamp('signup_cutoff_at', { withTimezone: true }),
    maxPlayers: integer('max_players'),
    extraCourtForRemainder: boolean('extra_court_for_remainder').notNull().default(false),
    costPerCourtCents: integer('cost_per_court_cents').notNull().default(0),
    extraCostCents: integer('extra_cost_cents').notNull().default(0),
    extraCostNote: text('extra_cost_note').notNull().default(''),
    roundingMode: text('rounding_mode').$type<ClubRoundingMode>().notNull().default('exact'),
    allowGuests: boolean('allow_guests').notNull().default(true),
    maxGuestsPerMember: integer('max_guests_per_member').notNull().default(2),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('club_sessions_date_idx').on(table.date),
    index('club_sessions_status_idx').on(table.status),
    check('club_sessions_max_players_positive', sql`${table.maxPlayers} IS NULL OR ${table.maxPlayers} > 0`),
    check('club_sessions_cost_non_negative', sql`${table.costPerCourtCents} >= 0`),
    check('club_sessions_extra_cost_non_negative', sql`${table.extraCostCents} >= 0`),
    check('club_sessions_max_guests_non_negative', sql`${table.maxGuestsPerMember} >= 0`)
  ]
)

/**
 * Session signups for allowlisted members and organiser-added manual players.
 */
export const clubSignups = pgTable(
  'club_signups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => clubSessions.id, { onDelete: 'cascade' }),
    memberId: uuid('member_id').references(() => clubMembers.id, { onDelete: 'set null' }),
    displayName: text('display_name').notNull(),
    guestCount: integer('guest_count').notNull().default(0),
    sharesOverride: doublePrecision('shares_override'),
    state: text('state').$type<ClubSignupState>().notNull().default('confirmed'),
    isOrganizer: boolean('is_organizer').notNull().default(false),
    paid: boolean('paid').notNull().default(false),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('club_signups_session_created_idx').on(table.sessionId, table.createdAt),
    uniqueIndex('club_signups_session_member_unique_idx')
      .on(table.sessionId, table.memberId)
      .where(sql`${table.memberId} IS NOT NULL`),
    check('club_signups_guest_count_non_negative', sql`${table.guestCount} >= 0`),
    check(
      'club_signups_shares_override_positive',
      sql`${table.sharesOverride} IS NULL OR ${table.sharesOverride} > 0`
    )
  ]
)

/**
 * Sliding-window rate-limit records for organiser passphrase login attempts.
 * Stores only a keyed hash of the requester IP (never raw IPs).
 */
export const clubAuthAttempts = pgTable(
  'club_auth_attempts',
  {
    ipHash: text('ip_hash').primaryKey(),
    failedCount: integer('failed_count').notNull().default(0),
    windowStartedAt: timestamp('window_started_at', { withTimezone: true }).notNull().defaultNow(),
    lockedUntil: timestamp('locked_until', { withTimezone: true })
  },
  (table) => [
    check('club_auth_attempts_failed_non_negative', sql`${table.failedCount} >= 0`)
  ]
)

export type ClubSettingsRow = typeof clubSettings.$inferSelect
export type ClubMemberRow = typeof clubMembers.$inferSelect
export type ClubSessionRow = typeof clubSessions.$inferSelect
export type ClubSignupRow = typeof clubSignups.$inferSelect
export type ClubAuthAttemptRow = typeof clubAuthAttempts.$inferSelect
