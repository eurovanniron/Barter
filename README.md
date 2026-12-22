# Barter — Cashless Skill Exchange Platform

**Barter** is a mobile-first, installable PWA (Progressive Web App), zero-dependency full-stack platform for cashless peer-to-peer skill exchange, team formation, and student competitions across 180+ Bangladeshi universities.

## Highlights

- **12 Curated Color Themes** — Default crisp Orange, Black & White (`ember-light`), switchable anytime from Profile Settings.
- **Minimalist Mobile-First PWA** — Fixed bottom tab bar, native bottom-sheet modals, 1-tap installable mobile web app (`manifest.json` + `sw.js`), and a responsive 3-zone desktop layout.
- **100% Cashless Skill Bartering** — Direct 1-to-1 skill swaps + **Barter Time Credits** (1 credit = 1 hour) with atomic escrow, refunds, and credit ledger.
- **Dual-Mode Zero-Dependency Database** — Runs locally on built-in `node:sqlite` out of the box, and switches automatically to **Turso Cloud SQLite** over native HTTPS (`fetch`) when `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` are set.

## Quick Local Run

Requires **Node.js 22.5+** (tested on Node v24):

```bash
node server/index.js
```

Open **http://127.0.0.1:5000** (demo login: `rahim@buet.ac.bd` / `barter123`).

---

## Permanent Cloud Database (Free Turso SQLite — Recommended)

Render Free and Vercel Free reset local files on sleep/redeploy. Connect a free **Turso** cloud database (5GB free, no credit card, never pauses) in 2 minutes:

1. Sign up free at [app.turso.tech](https://app.turso.tech) with GitHub.
2. Create a database (e.g. `barter`, nearest region like Mumbai / Singapore).
3. Copy the **Database URL** (`libsql://...`) and create a **Read & Write** Auth Token (never expires).
4. Add both environment variables in Render (**Dashboard → Your Service → Environment**) or Vercel (**Project Settings → Environment Variables**):
   - `TURSO_DATABASE_URL` = `libsql://...`
   - `TURSO_AUTH_TOKEN` = `<your-token>`
5. Save & redeploy, then open `/api/health` — it will show `"database": "turso"`.

---

## Publish for FREE (No Credit Card Required)

### Option 1: Render.com Free (Recommended — Full Node.js + Real-Time SSE Chat)
1. Push this project to a **GitHub** repository.
2. Go to [render.com](https://render.com) and sign in with GitHub.
3. Click **New + → Web Service** (or Blueprint) and select your repo (`render.yaml` is pre-configured).
4. Add `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` under **Environment** for permanent data storage.

### Option 2: Vercel Free Hobby Plan
1. Import the GitHub repo at [vercel.com/new](https://vercel.com/new) (`vercel.json` + `api/index.js` included).
2. Set **Node.js Version = 24.x** and add `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, and `JWT_SECRET` in Environment Variables.

## Running Tests

```bash
node --test tests/*.test.js
```
