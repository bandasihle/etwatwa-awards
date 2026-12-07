# Etwatwa TV Entertainment Awards: voting site

Built and run by Sihle Banda for Etwatwa TV.

## Run it locally
```
npm install
npm run dev        # http://127.0.0.1:3000   admin: /admin
npm test           # API tests (in-memory Postgres)
```
`.env` holds `DEMO_MODE=1`, which turns on sample finalists, demo sign-in (type any name) and the "Open the demo admin" button.
Local data lives in `.data/` (gitignored). Delete `.data/pg` to start fresh.

## What's in it
- **Public:** home with the voting lock and countdown (unlocks automatically on 17 Dec 2026, 00:00 SAST), 22 categories, finalists, vote flow (Google sign-in, one free vote per category, share to WhatsApp/Facebook), results (hidden, top 3 or live), rules and privacy.
- **Admin:** overview (votes, voters, votes per hour, leaders), categories and finalists (add/edit/hide/reorder, CSV import, locked once voting opens or a category has votes), voting lock (automatic / locked / open now, dates, results visibility), votes and flags (remove/restore with a reason), Facebook graphics (1080×1080 PNG), audit log, CSV export.
- **No paid votes yet.** That is the next phase (see docs/plan.md section 2a).

## Production (Vercel)
Set these environment variables, with `DEMO_MODE` unset:
`DATABASE_URL` (Neon), `GOOGLE_CLIENT_ID`, `ADMIN_EMAILS` (comma-separated), `SESSION_SECRET`, `VOTER_SECRET` (32+ random bytes each, hex), `DATA_KEY` (32 random bytes, base64), and optionally `TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET`.
Migrations run on first request; `npm run migrate` also works.

## Security notes
- Google ID tokens are verified on the server; we store only `HMAC(secret, google_sub)`, never name or email.
- `UNIQUE (voter_id, category_id)` in the database is the final word on one vote per category.
- The voting window is checked against server time on every vote.
- Admin: signed HttpOnly SameSite=Strict cookie (8 h) + allowlist checked on every request + CSRF token on every write.
- Nominee phones are AES-256-GCM encrypted and never returned by public endpoints (tested).
- Strict CSP (no inline scripts or styles), HSTS, frame denial, same-origin check on writes, rate limits, CSV export formula-injection guard.
- Rate limits are per instance; the database constraint is the real guarantee.
