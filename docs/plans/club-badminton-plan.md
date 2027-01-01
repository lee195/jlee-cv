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
| **Data Minimization** | **No PII stored on the server/DB aside from participant allowlist emails** (needed for Google OAuth matching). All payment & contact info (IBAN, BIC, bank holder, PayPal handle, phone, venue/organiser emails, custom message templates) stays **strictly in the organiser's device `localStorage`**, and copy-pasteable messages are generated 100% locally in the browser. |
| **v1 Scope** | 1-tap Join/Leave with optional cutoff & waitlist; guest signups (+1 / extra shares); organiser-managed email allowlist in UI; per-participant owed share & paid/unpaid status once finalized; local-only organiser message helpers (reservation email, group payment notice, 1-on-1 reminders) for copy/paste into messaging apps. |

---

## 2. Security, Privacy & Public-Repo Boundaries

1. **Email-only server PII (strict data minimization):**
   - **Never stored in git, Vercel env, or Neon Postgres:** IBAN, BIC, bank account holder, bank name, PayPal handle, phone numbers, organiser personal email, venue booking email, or message templates.
   - **Stored in Neon Postgres (minimal):** Participant allowlist emails (lowercased, strictly for Google OAuth verification) + display nicknames + session schedules, signups, headcounts, and cent amounts/paid flags.
   - **Stored locally on the organiser's device (`localStorage`):** Payment details, organiser/venue contact info, and DE/KO message templates (with JSON export/import and local wipe, matching `/badminton`'s local-only model). Message rendering merges the live DB session roster/amounts with local-only payment info **entirely in the browser** — those payment fields are never transmitted over the network.
2. **Zero secrets in git:** All runtime secrets live in Vercel Environment Variables (`DATABASE_URL`, Google OAuth credentials, `NUXT_SESSION_PASSWORD`, `NUXT_CLUB_ORGANIZER_PASSPHRASE_HASH`).
3. **UI-shell-only client bundles:** `/club` and `/club/organizer` `.vue` files contain zero private data. All club data is loaded at runtime from authenticated `/api/club/**` endpoints.
4. **Strict response projection (least privilege):**
   - Participants only see non-draft sessions, confirmed/waitlisted display names + guest counts (never other members' emails, Google IDs, or payment status), and **only their own** owed amount and `paid` flag once a session is `finalized`.
   - The member email allowlist and full payment ledger are only accessible to an authenticated organiser.
5. **Instant allowlist revocation:** `requireParticipant(event)` checks the sealed cookie **and** verifies `club_members.active = true` in Neon on every request, so deactivating a member in the Organiser UI cuts off access immediately.
6. **No caching / no indexing / no prerendering:**
   - `nuxt.config.ts` sets `prerender: false`, `X-Robots-Tag: noindex, nofollow`, `Cache-Control: private, no-store`, and `Vary: Cookie` on `/club`, `/club/**`, and `/api/club/**`.
   - Scoped CSP on `/club` and `/club/**` (`connect-src 'self'`, `frame-ancestors 'none'`).
7. **Zero impact on `/` and `/badminton`:** Existing `/badminton` stays prerendered, offline-first, and 100% local-only (all 21 existing unit + static zero-network audit tests remain untouched and green).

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
- Uses a **separate** sealed `HttpOnly; Secure; SameSite=Lax` cookie (`club_organizer_session`, e.g., 7-day TTL) so organiser and participant sessions never clobber each other.
- Flow:
  1. Organiser visits `/club/organizer` and enters the passphrase → `POST /api/club/auth/organizer/login`.
  2. Server hashes the client IP (with server salt) and checks `club_auth_attempts` in Neon (e.g., max 5 failures per 15-minute window → HTTP `429`).
  3. Verifies passphrase against `NUXT_CLUB_ORGANIZER_PASSPHRASE_HASH` (`scrypt` salt+derived key) using `crypto.timingSafeEqual`.
  4. On match: resets failure counter, issues sealed organiser cookie, returns `{ ok: true }`.
- `POST /api/club/auth/organizer/logout` clears only the organiser cookie.

---

## 4. Storage Split: Neon Postgres vs. Organiser Device Storage

### A. Server Database (Neon Postgres + Drizzle ORM — Email-Only PII)
Driver: `@neondatabase/serverless` (HTTP/WebSocket driver built for Vercel serverless) + `drizzle-orm` + `drizzle-kit`.

```text
club_settings (singleton, id = 1 — non-PII club session defaults only)
├── default_venue_name (text NOT NULL DEFAULT '')
├── default_cost_per_court_cents (integer NOT NULL DEFAULT 0)
├── default_start_time (text NOT NULL DEFAULT '19:00')
├── default_end_time (text NOT NULL DEFAULT '21:00')
├── default_currency (text NOT NULL DEFAULT 'EUR')
├── default_rounding_mode (text NOT NULL DEFAULT 'exact')
├── default_allow_guests (boolean NOT NULL DEFAULT true)
├── default_max_guests_per_member (integer NOT NULL DEFAULT 2)
└── updated_at

club_members (participant allowlist — ONLY table containing PII: email)
├── id (uuid PK)
├── email (text UNIQUE NOT NULL, always stored lowercased)
├── display_name (text NOT NULL — short nickname shown on roster)
├── google_sub (text UNIQUE NULL)
├── active (boolean NOT NULL DEFAULT true)
├── created_at, updated_at

club_sessions (non-PII schedule, capacity & cost metadata)
├── id (uuid PK)
├── title (text NOT NULL DEFAULT '')
├── date (text NOT NULL — YYYY-MM-DD)
├── start_time (text NOT NULL), end_time (text NOT NULL)
├── venue_name (text NOT NULL DEFAULT '')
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

### B. Organiser Device Storage (`localStorage` — Never Sent to Server)
Stored under a dedicated key (e.g., `jlee-club-organizer-local-v1`), with JSON export/import and wipe:
- Organiser contact details (`name`, `email`, `phone`, `defaultVenueEmail`)
- Payment instructions (`paypalHandle`, `bankAccountHolder`, `iban`, `bic`, `bankName`)
- Bilingual DE/KO message templates & overrides (`TemplatePreferences`)

Used strictly client-side in `/club/organizer` to render copy-pasteable court reservation emails (`mailto:` + text), group payment notices, and 1-on-1 unpaid reminders for pasting into WhatsApp/KakaoTalk/Signal/etc.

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
  - Session metadata, `status`, `signupCutoffAt`, `isCutoffPassed`, `maxPlayers`, confirmed slot count, calculated `courtCount`, estimated cost per share, `currency`.
  - Roster lists (`confirmed`, `waitlisted`) containing **only** `{ id, displayName, guestCount, isMe }` (no emails, no payment info, no other players' paid status).
  - `mySignup`: `{ id, state, guestCount, shares, paid, owedCents } | null` (`owedCents` populated when `status === 'finalized'` and `state === 'confirmed'`).
- `POST /api/club/sessions/:id/signup` — join or update `guestCount` (validates `status === 'open'`, cutoff not passed, `allow_guests`, `0 <= guestCount <= max_guests_per_member`).
- `DELETE /api/club/sessions/:id/signup` — leave session (validates `status === 'open'` and cutoff not passed; runs waitlist promotion).

### Organiser (`requireOrganizer`)
- `GET /api/club/organizer/bootstrap` — returns `{ settings, members, sessions }` (non-PII club settings, member allowlist, and all sessions including `draft` with full signup/payment status ledger).
- `POST /api/club/organizer/sessions` — create new session (or duplicate an existing session for next week).
- `PATCH /api/club/organizer/sessions/:id` — edit metadata, status (`draft` / `open` / `locked` / `finalized` / `cancelled`), cutoff, `maxPlayers`, costs, rounding, guest rules (triggers waitlist promotion if `maxPlayers` increases).
- `DELETE /api/club/organizer/sessions/:id` — delete session.
- `POST /api/club/organizer/sessions/:id/signups` — manually add a member, walk-in player, or organiser.
- `PATCH /api/club/organizer/sessions/:id/signups/:signupId` — adjust `guestCount`, `sharesOverride`, `state` (`confirmed`/`waitlisted`), or toggle `paid`.
- `DELETE /api/club/organizer/sessions/:id/signups/:signupId` — remove signup & auto-promote waitlist.
- `POST /api/club/organizer/members` / `PATCH /api/club/organizer/members/:id` / `DELETE /api/club/organizer/members/:id` — manage participant allowlist.
- `PATCH /api/club/organizer/settings` — update non-PII club session defaults only.

---

## 6. UI Views (Ink & Cobalt Theme)

### `/club` — Participant View (`app/pages/club/index.vue`)
- **Signed out:** Clean Ink & Cobalt sign-in card with **Sign in with Google** button and clear error banner if not on the allowlist.
- **Signed in:**
  - Compact header with club title, participant name, theme toggle, sign-out button.
  - **Upcoming / Open Sessions:** Card per session with date/time/venue, cutoff countdown/badge, confirmed slots / capacity, auto-calculated court count, confirmed roster (`Name`, `Name (+1)`), waitlist section if present, 1-tap **Join / Leave** button, and optional **Guests (+0/+1/+2)** selector.
  - **Finalized Sessions:** Highlights **Your share: €X.XX** + `Paid` / `Unpaid` status pill (with a short note that payment instructions are posted by the organiser in group chat — no bank/PayPal info ever leaves the organiser's device).

### `/club/organizer` — Organiser View (`app/pages/club/organizer.vue`)
- **Locked:** Clean passphrase unlock form with error/rate-limit feedback.
- **Unlocked:** Tabbed workspace matching `/badminton`'s Ink & Cobalt aesthetic:
  1. **Sessions & Roster** — session switcher, create/duplicate, status pipeline (`Draft → Open → Locked → Finalized`), cutoff & capacity controls, confirmed & waitlist rosters, manual player add, shares override, paid checkboxes.
  2. **Finances** — integer-cent cost breakdown, rounding selector, collected vs. outstanding ledger.
  3. **Messages (100% local helper)** — combines the active DB session's roster & shares with the organiser's device-local payment/contact details & DE/KO templates to generate copy-pasteable court reservation emails, group payment notices, and 1-on-1 unpaid reminders (via `CopyableTextarea`).
  4. **Members** — add/edit/deactivate/remove allowed Google emails + status badge (`Signed in` vs. `Invited`).
  5. **Settings** — explicitly split into two clearly labeled cards:
     - **Club Session Defaults (Synced to DB — no PII):** default venue name, start/end time, court cost, currency, rounding, guest policy.
     - **Local Payment & Contact Profile (This device only — never uploaded):** organiser name/email/phone, venue booking email, PayPal handle, IBAN/BIC/bank details, template overrides, plus local JSON export/import & wipe.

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
- Add unit tests in `tests/club.test.ts` covering waitlist promotion, guest capacity limits, cutoff enforcement, participant data redaction, passphrase verification, rate limiting, and a static assertion that **no payment/contact PII fields** (`iban`, `bic`, `paypal`, `phone`, `bank`) exist in `server/db/schema.ts` or `/api/club/**` API handlers.

### Phase 3 — Participant & Organiser UI
- Build `/club` (`app/pages/club/index.vue` + `app/components/club/*`) with Google sign-in, session list, 1-tap Join/Leave, guest stepper, and finalized share/paid status card.
- Build `/club/organizer` (`app/pages/club/organizer.vue` + organiser panels) with passphrase login, the 5-tab management console, local-only `localStorage` payment/template profile (`app/composables/useClubLocalProfile.ts`), and client-side copy-paste message generators.

### Phase 4 — Verification & Deployment Readiness
- Run `node --experimental-strip-types --test tests/badminton.test.ts tests/club.test.ts` (confirming existing 21/21 `/badminton` tests + new `/club` tests pass).
- Run `NITRO_PRESET=vercel npm run build` and verify prerender output (ensuring `/club` is NOT prerendered while `/badminton` still is, and route headers match).
- Provide a concise setup checklist for wiring Neon Postgres, Google OAuth, and Vercel env vars before merging.
