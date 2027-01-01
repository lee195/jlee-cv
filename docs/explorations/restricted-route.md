# Exploration: Adding a Restricted Route to `jlee-cv`

**Status:** Decided → see [`docs/plans/club-badminton-plan.md`](../plans/club-badminton-plan.md)  
**Date:** 2027-01-01  
**Repo:** `lee195/jlee-cv` (Nuxt 4.5 + Vue 3.5 + Nitro on Vercel — **public GitHub repo**)

---

## 1. Context & Current Baseline

Today `jlee-cv` exposes two routes:

| Route | Purpose | Rendering | Access / Indexing |
| --- | --- | --- | --- |
| `/` | Public CV & portfolio | SSR / Nuxt default | Public, indexable |
| `/badminton` | Local-only badminton organizer PWA | `prerender: true` | Unlisted (`X-Robots-Tag: noindex, nofollow`), strict CSP, zero runtime network calls (`localStorage` only) |

`/badminton` is **unlisted**, not restricted — anyone with the URL can load it, which is fine because it contains zero private data in the codebase or bundle.

Adding a **restricted route** introduces constraints that are easy to miss in a public-repo Nuxt + Vercel setup.

---

## 2. Critical Constraints Specific to `lee195/jlee-cv`

1. **Public GitHub repository (`lee195/jlee-cv`)**  
   Anything committed in plaintext — even inside `server/` or gated behind auth middleware — is publicly readable on GitHub and preserved in git history forever. Confidential content must either:
   - Live outside git (e.g., Vercel Environment Variables, private Vercel Blob / KV / DB, private GitHub repo fetched server-side, etc.), **or**
   - Be **encrypted before commit** (AES-256-GCM ciphertext only in git; decryption key never committed).

2. **Client bundle visibility (`/_nuxt/*.js`)**  
   Nuxt compiles page components into static JS chunks under `/_nuxt/`. Even if server middleware returns `401`/`403` for `GET /secret`, an attacker can inspect the Nuxt build manifest or chunk URLs and download `/_nuxt/*.js` directly.  
   **Rule:** Keep the Vue page as an **UI shell only** — never hardcode restricted text, endpoints' secrets, or private data in `.vue` files. Fetch protected payloads from an authenticated `server/api/*` route at runtime (or decrypt ciphertext client-side).

3. **`public/` bypasses Nitro middleware on Vercel**  
   Files in `public/` are served directly by Vercel's CDN edge before hitting Nuxt/Nitro. Restricted PDFs, images, or JSON files must **not** live in `public/`; stream them through an authenticated Nitro handler (or serve encrypted blobs).

4. **Prerendering & CDN caching**  
   Never set `prerender: true` on an auth-gated SSR route. Protected responses (HTML and API) must return:
   - `Cache-Control: private, no-store`
   - `X-Robots-Tag: noindex, nofollow`
   - `Vary: Cookie` (when cookie-authenticated)

5. **Isolation from existing routes**  
   - `/` (CV) must stay fast, public, and unaffected.
   - `/badminton` must preserve its strict CSP and zero-network guarantee (enforced by `tests/badminton.test.ts`).
   - Do **not** list secret route paths in `public/robots.txt` (`Disallow: /secret` advertises the path to scrapers).

---

## 3. Architecture Options

### Option A — Server-Side Passphrase / Password Gate (Nitro + Signed Cookie)

**How it works**
- Route uses SSR (`prerender: false`, `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow`).
- `POST /api/auth/login` verifies a passphrase against a `scrypt`-hashed value stored in Vercel env vars (`NUXT_...` via `runtimeConfig`, compared with `crypto.timingSafeEqual`).
- On success, sets an `HttpOnly; Secure; SameSite=Lax` HMAC-signed (or sealed via `nuxt-auth-utils`) session cookie.
- A Nitro helper (`requireRestrictedSession(event)`) guards all `/api/restricted/**` endpoints; Nuxt route middleware redirects unauthenticated visitors to a minimal unlock screen.
- Restricted content/data is fetched server-side from an external private source (or decrypted server-side from an encrypted asset using a Vercel env key).

**Pros**
- Works on **Vercel Hobby (free)** with zero external auth providers.
- Clean UX (custom login page, logout button, session expiry).
- Real server-side enforcement — restricted data never leaves the server without a valid cookie.
- Easy to extend later with multiple routes or APIs.

**Cons**
- Shared secret model (no per-user identity unless you issue distinct credentials).
- Requires basic brute-force protection (rate limiting / delay or strong passphrase).
- Needs a place for the restricted content outside plaintext git (Vercel env/Blob/external API, or encrypted at rest).

**Best for:** Personal tools, small trusted group (friends/family), or private pages where a shared passphrase is acceptable.

---

### Option B — OAuth / Identity Gate (GitHub OAuth or Passkeys via `nuxt-auth-utils`)

**How it works**
- Integrate `nuxt-auth-utils` with GitHub OAuth (or Google OAuth / WebAuthn Passkeys).
- Authenticate the user via OAuth and enforce an **allowlist** stored in Vercel env vars (e.g., `ALLOWED_GITHUB_IDS=lee195` or comma-separated user IDs/emails).
- Same sealed `HttpOnly` cookie + `requireRestrictedSession(event)` guard on `/api/restricted/**`.

**Pros**
- **No shared passwords** to manage, type, or accidentally leak.
- True per-user identity & trivial instant revocation (remove user from allowlist).
- Effortless for owner-only access (`lee195` is already signed into GitHub).
- Free on Vercel Hobby.

**Cons**
- Requires creating an OAuth App (client ID + secret in Vercel env vars).
- Every allowed visitor must have an account with the chosen provider (e.g., GitHub or Google).

**Best for:** Owner-only routes (personal dashboard/tools/notes) or allowlisted technical users.

---

### Option C — Signed / Expiring Capability Links (Token-Gated Access)

**How it works**
- Generate HMAC-SHA256 signed tokens containing `{ scope, sub, exp, ver }` (using a secret in Vercel env vars) via a small CLI script.
- Recipient opens `/r/enter?token=<payload>.<sig>`.
- Server verifies signature, expiry, and revocation version (`ver`), sets an `HttpOnly; Secure; SameSite=Lax` session cookie, and `302`-redirects to the clean route (stripping the token from the URL so it doesn't leak in `Referer` headers or screenshots).

**Pros**
- **Zero login friction** for external recipients (recruiters, clients, collaborators).
- Per-recipient expiry and easy bulk/version revocation without needing a database (or per-token revocation with a tiny KV/store).
- Free on Vercel Hobby.

**Cons**
- Links can be forwarded until they expire (mitigable with short TTLs or one-time-use tokens backed by KV).
- Requires minting links when sharing.

**Best for:** Sharing private docs, tailored portfolios, proposals, or limited-time access with external people.

---

### Option D — Client-Side Zero-Knowledge Encryption (Static / Prerendered + WebCrypto)

**How it works**
- Encrypt the restricted document/JSON offline with **AES-256-GCM** (key derived via PBKDF2 / Argon2id, or a random 256-bit key carried in the URL `#fragment`, which browsers never transmit to servers).
- Commit only the **ciphertext** to the public repo.
- Keep the route 100% static/prerendered (same security/offline model as `/badminton`).
- Browser prompts for the passphrase (or reads `#key`) and decrypts in memory via `crypto.subtle`.

**Pros**
- **Zero backend / zero runtime secrets** — even Vercel and GitHub never see plaintext.
- Safe in a public repo *provided the passphrase/key has high entropy* (e.g., generated key or 4+ random words).
- Works offline / as a PWA.

**Cons**
- **Offline brute-force risk:** Because the ciphertext is public, a weak passphrase can be cracked offline at attacker speed.
- No revocation once someone has copied the ciphertext + key.
- Only suitable for static/read-mostly documents — cannot protect server-side APIs or dynamic mutations.

**Best for:** Static confidential docs/pages where zero-backend simplicity and public-repo safety matter most.

---

### Option E — Platform / Edge-Level Protection (Vercel Protection / Cloudflare Access)

**How it works**
- **Vercel Deployment Protection (Password / Vercel Auth):** Only free for *Preview* deployments; enabling it on *Production* requires Vercel Pro + Protection add-on (or Enterprise), and applies site-wide unless carefully bypassed — poor fit since `/` CV must remain public.
- **Cloudflare Zero Trust Access:** Free up to 50 users (email OTP, GitHub, Google) on a specific path rule (`/restricted/*`), *only* if the site uses a custom domain proxied through Cloudflare DNS.
- **Vercel Edge Middleware (Basic Auth):** Free on Hobby, but poor UX (browser modal, no logout) and still requires keeping secrets out of the public repo and `/_nuxt/` bundles.

**Best for:** Custom domain already behind Cloudflare DNS, where zero-code path-level Zero Trust auth is desired.

---

## 4. Quick Comparison

| Criterion | A. Passphrase + Cookie | B. OAuth Allowlist | C. Signed Links | D. Client-Side Crypto | E. Cloudflare Access |
| --- | --- | --- | --- | --- | --- |
| Works on Vercel Hobby (free) | Yes | Yes | Yes | Yes | Only w/ custom domain + CF |
| Safe with public GitHub repo | Yes (if data external/encrypted) | Yes (if data external/encrypted) | Yes (if data external/encrypted) | Yes (strong key required) | Yes (if data external/encrypted) |
| Protects server APIs / dynamic data | Yes | Yes | Yes | No (static payload only) | Yes (w/ JWT verification) |
| Per-user identity & revocation | No (shared secret) | Yes | Per-link / version | No | Yes |
| Visitor friction | Low (enter passphrase) | Low (OAuth click) | Lowest (open link) | Low (passphrase or `#key`) | Low (email OTP / OAuth) |
| Implementation effort | Small | Small–Medium | Small | Small | Low (infra config) |

---

## 5. Recommended Defaults by Use Case

- **Just for you (personal tools/notes/admin):** **Option B (GitHub OAuth allowlisted to `lee195`)** — zero passwords to manage, strong security, trivial to expand to multiple private routes later.
- **Small trusted group (e.g., friends / club):** **Option A (Passphrase + signed cookie)**, or **Option B** if everyone has Google/GitHub.
- **Sharing a private doc with external people:** **Option C (Signed expiring links → session cookie)**, optionally combined with **Option A** as a fallback.
- **Pure static private doc with zero server state:** **Option D (AES-256-GCM + high-entropy `#key` or strong passphrase)** — matches `/badminton`'s zero-backend philosophy, provided revocation isn't needed.

> Note: Options **A, B, and C** share the exact same Nuxt/Nitro session-cookie architecture (`nuxt-auth-utils` or lightweight custom HMAC session + `server/api/` guard), so you can start with one (e.g., B or A) and add another (e.g., C) cleanly later.

---

## 6. Decisions Needed to Finalize the Plan

Before writing implementation code, decide on:

1. **Audience:** Who needs access? (Only you / a small known group / external guests?)
2. **Route & content type:** What is living on this route? (Static doc/page, interactive app, downloadable files, or protecting an existing route like `/badminton`?)
3. **Content sensitivity & storage:** Where should the restricted content/data live so plaintext never enters the public `lee195/jlee-cv` repo? (Encrypted in-repo, Vercel env/Blob, external API/DB, or client-only local data?)
4. **Auth mechanism:** Pick **A**, **B**, **C**, **D**, or **E** (or a hybrid like **B + C**).
5. **URL & discoverability:** Is a normal route path (e.g., `/private/...`) fine, or should the path itself be non-guessable?
6. **Domain / hosting:** Staying on `jlee-cv.vercel.app` (Hobby) or using a custom domain (e.g., behind Cloudflare)?
