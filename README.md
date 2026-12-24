# Barter — Cashless Skill Exchange Platform

**Barter** is a production-ready, mobile-first installable PWA (Progressive Web App) for cashless peer-to-peer skill exchange, hackathon team formation, and student competitions across 180+ Bangladeshi universities.

Built by [Khaled Bin A. Rob](https://khaledbinarob.onrender.com/).

## Production Features

- **100% Cashless Skill Bartering** — Direct 1-on-1 skill swaps + **Barter Time Credits** (1 credit = 1 hour) with atomic escrow, refunds, double-completion guards, and full credit ledger.
- **Smart Mutual Matching & Campus Hub** — Ranks peers by mutual skill fit across 180+ Bangladeshi universities (including National University & NU colleges), plus Teams, Competitions, Bookmarks, Reviews, and Real-Time SSE Chat.
- **Zero-Dependency Dual Database** — Built-in `node:sqlite` locally; seamlessly switches to **Turso Cloud SQLite** over native HTTPS (`fetch`) when `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` are set.
- **Production Security & Performance** — `scrypt` password hashing, `HttpOnly` signed sessions with instant token revocation on password change & sign-out-all-devices, CSP/HSTS/same-origin protections, sliding-window rate limiting with `Retry-After`, Gzip compression, and ETag/304 static caching.
- **Mobile-First PWA + 12 Themes** — Default Orange/Black/White (`ember-light`) with 12 switchable themes in Profile Settings, fixed bottom tab bar, and 1-tap mobile app install.

## Quick Local Run

Requires **Node.js 22.5+** (tested on Node v24):

```bash
node server/index.js
```

Open **http://127.0.0.1:5000** and create your account.

## Permanent Cloud Database (Turso SQLite)

1. Sign up free at [app.turso.tech](https://app.turso.tech) and create a database (e.g. `barter`).
2. Copy the **Database URL** (`libsql://...`) and generate a **Read & Write** Auth Token.
3. Add both environment variables in your host (**Render → Environment** or **Vercel → Settings → Environment Variables**):
   - `TURSO_DATABASE_URL`
   - `TURSO_AUTH_TOKEN`
   - `JWT_SECRET` (strong random 32+ char secret)
4. Verify at `/api/health` — it confirms live database connectivity and reports `"database": "turso"`.

## Running Tests

```bash
node --test tests/*.test.js
```
