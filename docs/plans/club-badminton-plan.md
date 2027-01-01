# Implementation Plan: Multi-User Badminton Club & Organiser (`/club`)

**Status:** Proposed Plan (Ready for Implementation)  
**Date:** 2027-01-01  
**Exploration Doc:** [`docs/explorations/restricted-route.md`](../explorations/restricted-route.md)  
**Target Repo:** `lee195/jlee-cv` (Nuxt 4.5 + Nitro on Vercel — **public GitHub repo**)

---

## 1. Decided Requirements

| Dimension | Decision |
| --- | --- |
| **Routes** | Keep local-only `/badminton` completely untouched. Host the DB-backed app on `/club` (participants) and `/club/organizer` (organiser). |
| **Participant Auth** | **Option B — Google OAuth + DB-managed email allowlist** (`nuxt-auth-utils`). |
| **Organiser Auth** | **Option A — Passphrase + signed `HttpOnly` cookie** (`scrypt` hash in Vercel env var + DB-backed rate limiting). |
| **Database** | **Neon Postgres** (Vercel Marketplace integration, auto-wired `DATABASE_URL`) via `@neondatabase/serverless` + `drizzle-orm`. |
| **v1 Scope** | 1-tap Join/Leave with optional cutoff & waitlist; guest signups (+1 / extra shares); organiser-managed email allowlist in UI; per-participant owed share & payment instructions (PayPal/IBAN) once a session is finalized. |

---

## 2. Security & Public-Repo Boundaries

1. **Zero secrets or PII in git:** No emails, IBANs, PayPal handles, session data, or passphrases are ever committed to `lee195/jlee-cv`. All configuration lives in Vercel env vars (`DATABASE_URL`, OAuth credentials, session secret, passphrase hash) and Neon Postgres.
2. **UI-shell-only client bundles:** `/club` and `/club/organizer` `.vue` files contain zero private content. All data is loaded at runtime from authenticated `/api/club/**` endpoints.
3. **Strict response projection (least privilege):**
   - Participants only see non-draft sessions, confirmed/waitlisted display names + guest counts (no other members' emails, Google IDs, or payment status), and **only their own** owed amount/paid flag + payment instructions once a session is `finalized`.
   - Organiser settings (IBAN/PayPal/venue defaults/templates) and the full member allowlist are only readable/writable by an authenticated organiser.
4. **Instant allowlist revocation:** `requireParticipant(event)` checks the sealed cookie **and** verifies `club_members.active = true` in Neon on every request, so deactivating a member in the Organiser UI cuts off access immediately.
5. **No caching / no indexing / no prerendering:**
   - `nuxt.config.ts` sets `prerender: false`, `X-Robots-Tag: noindex, nofollow`, `Cache-Control: private, no-store`, and `Vary: Cookie` on `/club`, `/club/**`, and `/api/club/**`.
   - Scoped CSP on `/club` and `/club/**` (`connect-src 'self'`, `frame-ancestors 'none'`).
6. **Zero impact on `/` and `/badminton`:** Existing `/badminton` stays prerendered, offline-first, and 100% local-only (all 21 existing unit + static zero-network audit tests remain untouched and green).

---

## 3. Authentication Architecture

### Participant Auth (Google OAuth + Allowlist)
- Uses **`nuxt-auth-utils`** (`defineOAuthGoogleEventHandler`) for OAuth state/CSRF protection and AES-256-GCM sealed `HttpOnly; Secure; SameSite=Lax` cookies.
- Flow:
  1. Participant clicks **Sign in with Google** on `/club` → `GET /api/club/auth/google`.
  2. Callback receives verified Google `email` (lowercased) and `sub`.
  3. Server looks up `club_members` where `email = $1 AND active = true`.
     - If **not found**: do not issue a session; redirect to `/club?error=not_invited` with a generic message (*"Your account isn't on the club list yet — ask the organiser to add your email"*).
     - If **found**: bind `google_sub` (on first login), issue sealed participant session `{ memberId, email, displayName }`, redirect to `/club`.
- `POST /api/club/auth/logout` clears the participant session.

### Organiser Auth (Passphrase + Signed Cookie)
- Uses a **separate** sealed `HttpOnly; Secure; SameSite=Lax` cookie (`club_organizer_session`, e.g. 7-day sliding or 24h TTL) so organiser and participant sessions never clobber each other.
- Flow:
  1. Organiser visits `/club/organizer` and enters the passphrase → `POST /api/club/auth/organizer/login`.
  2. Server hashes the client IP (with server salt) and checks `club_auth_attempts` in Neon (e.g., max 5 failures per 15-minute window → HTTP `429`).
  3. Verifies passphrase against `NUXT_CLUB_ORGANIZER_PASSPHRASE_HASH` (`scrypt` salt+derived key) using `crypto.timingSafeEqual`.
  4. On match: resets failure counter, issues sealed organiser cookie, returns `{ ok: true }`.
- `POST /api/club/auth/organizer/logout` clears only the organiser cookie.

---

## 4. Database Schema (Neon Postgres + Drizzle ORM)

Driver: `@neondatabase/serverless` (HTTP/WebSocket driver built for Vercel serverless) + `drizzle-orm` + `drizzle-kit`.

```text
club_settings (singleton, id = 1)
├── organizer_name, organizer_email, organizer_phone
├── paypal_handle, bank_account_holder, iban, bic, bank_name
├── default_venue_name, default_venue_email
├── default_cost_per_court_cents, default_start_time, default_end_time, default_currency
├── templates_json (JSONB: reservation/payment/reminder overrides & language prefs)
└── updated_at

club_members (participant allowlist)
├── id (uuid PK)
├── email (text UNIQUE NOT NULL, always stored lowercased)
├── display_name (text NOT NULL)
├── google_sub (text UNIQUE NULL)
├── active (boolean NOT NULL DEFAULT true)
├── created_at, updated_at

club_sessions
├── id (uuid PK)
├── title (text NOT NULL DEFAULT '')
├── date (text NOT NULL — YYYY-MM-DD)
├── start_time (text NOT NULL), end_time (text NOT NULL)
├── venue_name (text NOT NULL DEFAULT ''), venue_email (text NOT NULL DEFAULT '')
├── status (text NOT NULL — 'draft' | 'open' | 'locked' | 'finalized' | 'cancelled')
├── signup_cutoff_at (timestamptz NULL)
├── max_players (integer NULL — NULL = unlimited; counts total slots incl. guests)
├── extra_court_for_remainder (boolean NOT NULL DEFAULT false)
├── cost_per_court_cents (integer NOT NULL DEFAULT 0)
├── extra_cost_cents (integer NOT NULL DEFAULT 0)
├── extra_cost_note (text NOT NULL DEFAULT '')
├── rounding_mode (text NOT NULL DEFAULT 'exact' — 'exact' | 'ceil-10c' | 'ceil-50c')
├── allow_guests (boolean NOT NULL DEFAULT true)
├── max_guests_per_member (integer NOT NULL DEFAULT 2)
├── created_at, updated_at

club_signups
├── id (uuid PK)
├── session_id (uuid NOT NULL FK -> club_sessions.id ON DELETE CASCADE)
├── member_id (uuid NULL FK -> club_members.id ON DELETE SET NULL)
│     (NULL allows organiser to add walk-ins / non-OAuth players / themselves)
├── display_name (text NOT NULL)
├── guest_count (integer NOT NULL DEFAULT 0 CHECK (guest_count >= 0))
├── shares_override (double precision NULL)
│     (Effective shares = shares_override ?? (1 + guest_count))
├── state (text NOT NULL — 'confirmed' | 'waitlisted')
├── is_organizer (boolean NOT NULL DEFAULT false)
├── paid (boolean NOT NULL DEFAULT false)
├── paid_at (timestamptz NULL)
├── created_at (timestamptz NOT NULL DEFAULT now()), updated_at
└── UNIQUE INDEX (session_id, member_id) WHERE member_id IS NOT NULL

club_auth_attempts (organiser passphrase brute-force guard)
├── ip_hash (text PK)
├── failed_count (integer NOT NULL DEFAULT 0)
├── window_started_at (timestamptz NOT NULL)
└── locked_until (timestamptz NULL)
```

### Waitlist & Capacity Semantics
- **Slot count per signup:** `1 + guest_count` (the participant + any guests they bring).
- **On Join / Guest Increase (inside a Postgres transaction locking the session row):**
  - If `max_players` is `NULL` or `confirmedSlots + requestedSlots <= max_players` → `state = 'confirmed'`.
  - Otherwise → `state = 'waitlisted'` (FIFO order by `created_at`).
  - If an already-confirmed participant increases `guest_count` beyond remaining capacity → return `409 Conflict` with remaining available slots (instead of silently demoting them to waitlist).
- **On Leave / Guest Decrease / Capacity Increase / Organiser Removal (inside transaction):**
  - Scan `waitlisted` signups in `created_at ASC` order and promote each entry whose `1 + guest_count` fits in the remaining capacity.
- **Court & Finance Calculations:**
  - Only `'confirmed'` signups count toward headcount (`SUM(1 + guest_count)`) and cost splitting (`shares = shares_override ?? (1 + guest_count)`).
  - Reuses the existing pure calculation utilities in `app/utils/badminton/` (`calculateRequiredCourts`, `calculateSessionFinances`, `formatCents`, `formatIban`, `formatPaypalPayment`, `renderReservationEmail`, `renderPaymentMessage`, `renderIndividualReminder`).

---

## 5. API Surface (`/api/club/**`)

### Auth
- `GET /api/club/auth/session` — returns `{ participant: { memberId, email, displayName } | null, organizer: boolean }`
- `GET /api/club/auth/google` — Google OAuth login & allowlist check
- `POST /api/club/auth/logout` — clears participant session
- `POST /api/club/auth/organizer/login` — verifies passphrase (rate-limited), sets organiser cookie
- `POST /api/club/auth/organizer/logout` — clears organiser cookie

### Participant (`requireParticipant`)
- `GET /api/club/sessions` — returns upcoming + recent non-draft sessions with:
  - Session metadata, `status`, `signupCutoffAt`, `isCutoffPassed`, `maxPlayers`, confirmed slot count, calculated `courtCount`, estimated cost per share.
  - Roster lists (`confirmed`, `waitlisted`) containing **only** `{ id, displayName, guestCount, isMe }` (no emails or other players' payment state).
  - `mySignup`: `{ id, state, guestCount, shares, paid, owedCents } | null`.
  - `paymentInfo`: populated **only** when `status === 'finalized'` and `mySignup?.state === 'confirmed'` (`{ currency, paypalHandle, paypalLink, bankAccountHolder, iban, bic, bankName }`).
- `POST /api/club/sessions/:id/signup` — join or update `guestCount` (validates `status === 'open'`, cutoff not passed, `allow_guests`, `0 <= guestCount <= max_guests_per_member`).
- `DELETE /api/club/sessions/:id/signup` — leave session (validates `status === 'open'` and cutoff not passed; runs waitlist promotion).

### Organiser (`requireOrganizer`)
- `GET /api/club/organizer/bootstrap` — returns `{ settings, members, sessions }` (all statuses including `draft`, full signup & payment ledger).
- `POST /api/club/organizer/sessions` — create new session (or duplicate an existing session for next week).
- `PATCH /api/club/organizer/sessions/:id` — edit metadata, status (`draft` / `open` / `locked` / `finalized` / `cancelled`), cutoff, `maxPlayers`, costs, rounding, guest rules (triggers waitlist promotion if `maxPlayers` increases).
- `DELETE /api/club/organizer/sessions/:id` — delete session.
- `POST /api/club/organizer/sessions/:id/signups` — manually add a member, walk-in player, or organiser.
- `PATCH /api/club/organizer/sessions/:id/signups/:signupId` — adjust `guestCount`, `sharesOverride`, `state` (`confirmed`/`waitlisted`), or toggle `paid`.
- `DELETE /api/club/organizer/sessions/:id/signups/:signupId` — remove signup & auto-promote waitlist.
- `POST /api/club/organizer/members` / `PATCH /api/club/organizer/members/:id` / `DELETE /api/club/organizer/members/:id` — manage participant allowlist.
- `PATCH /api/club/organizer/settings` — update organizer profile, venue defaults, PayPal/IBAN, and message templates.

---

## 6. UI Views (Ink & Cobalt Theme)

### `/club` — Participant View (`app/pages/club/index.vue`)
- **Signed out:** Clean Ink & Cobalt sign-in card with **Sign in with Google** button and clear error banner if not on the allowlist.
- **Signed in:**
  - Compact header with club title, participant name, theme toggle, sign-out button.
  - **Upcoming / Open Sessions:** Card per session with date/time/venue, cutoff countdown/badge, confirmed slots / capacity, auto-calculated court count, confirmed roster (`Name`, `Name (+1)`), waitlist section if present, 1-tap **Join / Leave** button, and optional **Guests (+0/+1/+2)** selector.
  - **Finalized Sessions:** Highlights **Your share: €X.XX** + `Paid` / `Unpaid` status pill + one-click PayPal link & copyable IBAN/account block (using `CopyableTextarea`).

### `/club/organizer` — Organiser View (`app/pages/club/organizer.vue`)
- **Locked:** Clean passphrase unlock form with error/rate-limit feedback.
- **Unlocked:** Tabbed workspace matching `/badminton`'s Ink & Cobalt aesthetic:
  1. **Sessions & Roster** — session switcher, create/duplicate, status pipeline (`Draft → Open → Locked → Finalized`), cutoff & capacity controls, confirmed & waitlist rosters, manual player add, shares override, paid checkboxes.
  2. **Finances** — integer-cent cost breakdown, rounding selector, collected vs. outstanding ledger.
  3. **Messages** — court reservation email, group payment notice, and 1-on-1 unpaid reminders (reusing `CopyableTextarea` + bilingual DE/KO templates).
  4. **Members** — add/edit/deactivate/remove allowed Google emails + status badge (`Signed in` vs. `Invited`).
  5. **Settings** — organizer profile, PayPal/IBAN, default venue/court cost/currency, template preferences.

---

## 7. Required Environment Variables

| Variable | Purpose | Where Set |
| --- | --- | --- |
| `DATABASE_URL` | Neon Postgres connection string | Auto-wired by Vercel Marketplace Neon integration (`.env` locally) |
| `NUXT_SESSION_PASSWORD` | 32+ char secret sealing `HttpOnly` cookies | Vercel Env Vars (`.env` locally) |
| `NUXT_OAUTH_GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID | Google Cloud Console → Vercel Env Vars |
| `NUXT_OAUTH_GOOGLE_CLIENT_SECRET` | Google OAuth 2.0 Client Secret | Google Cloud Console → Vercel Env Vars |
| `NUXT_CLUB_ORGANIZER_PASSPHRASE_HASH` | `scrypt` salt:hash of organiser passphrase | Generated via `scripts/hash-passphrase.mjs` → Vercel Env Vars |

Google OAuth Authorized Redirect URIs:
- `https://jlee-cv.vercel.app/api/club/auth/google` (production)
- `http://localhost:3000/api/club/auth/google` (local dev)

---

## 8. Phased Implementation Plan

### Phase 1 — Foundation: Dependencies, DB Schema & Auth
- Install `nuxt-auth-utils`, `@neondatabase/serverless`, `drizzle-orm`, and `drizzle-kit`.
- Add `server/db/schema.ts`, `server/db/index.ts`, `drizzle.config.ts`, initial SQL migration, and `scripts/hash-passphrase.mjs`.
- Update `nuxt.config.ts` with `nuxt-auth-utils`, `runtimeConfig`, and route rules (`prerender: false`, `noindex`, `no-store`, CSP) scoped strictly to `/club/**` and `/api/club/**` (leaving `/badminton` untouched).
- Implement auth helpers (`server/utils/club/auth.ts`, `server/utils/club/rateLimit.ts`) and `/api/club/auth/*` endpoints.

### Phase 2 — Domain Logic & Backend APIs
- Extract pure club helpers (`server/utils/club/waitlist.ts`, `server/utils/club/projection.ts`) covering slot math, FIFO waitlist promotion, cutoff checks, and participant-safe DTO projection.
- Implement all Organiser APIs (`/api/club/organizer/**`) and Participant APIs (`/api/club/sessions/**`).
- Add unit tests in `tests/club.test.ts` covering waitlist promotion, guest capacity limits, cutoff enforcement, participant data redaction (no email/IBAN leak before finalized), passphrase verification, and rate limiting.

### Phase 3 — Participant & Organiser UI
- Build `/club` (`app/pages/club/index.vue` + `app/components/club/*`) with Google sign-in, session list, 1-tap Join/Leave, guest stepper, and finalized payment card.
- Build `/club/organizer` (`app/pages/club/organizer.vue` + organiser panels) with passphrase login and the 5-tab management console.

### Phase 4 — Verification & Deployment Readiness
- Run `node --experimental-strip-types --test tests/badminton.test.ts tests/club.test.ts` (confirming existing 21/21 `/badminton` tests + new `/club` tests pass).
- Run `NITRO_PRESET=vercel npm run build` and verify prerender output (ensuring `/club` is NOT prerendered while `/badminton` still is, and route headers match).
- Provide a concise setup checklist for wiring Neon Postgres, Google OAuth, and Vercel env vars before merging.
