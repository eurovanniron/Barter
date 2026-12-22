# Barter — Cashless Skill Exchange Platform

**Barter** is a mobile-first, installable PWA (Progressive Web App), zero-dependency full-stack platform for cashless peer-to-peer skill exchange, team formation, and student competitions.

## Highlights

- **Warm Terracotta & Botanical Sage Theme** — Soothing, high-contrast Warm Linen (default Light Mode) & Warm Charcoal (Dark Mode) designed for zero eye fatigue.
- **Mobile-First App Experience (PWA)** — Fixed thumb-friendly bottom tab bar, native bottom-sheet modals, edge-to-edge chat, iOS/Android safe-area insets, and **"Add to Home Screen"** installable support (`manifest.json` + `sw.js`).
- **100% Cashless Skill Bartering** — Direct 1-to-1 skill swaps + **Barter Time Credits** (1 credit = 1 hour) with escrow, refunds, and transparent credit ledger.
- **Smart Mutual Matching, Teams, Competitions, Real-Time Chat & Reviews** — Powered by Node.js v24 + built-in SQLite (`node:sqlite`), zero external npm dependencies.

## Quick Local Run

Requires **Node.js 22.5+** (tested on Node v24):

```bash
node server/index.js
```

Open **http://127.0.0.1:5000** (demo login: `rahim@buet.ac.bd` / `barter123`).

---

## Publish for FREE (No Credit Card Required!)

### Option 1: Render.com Free (Recommended — Full Node.js + Real-Time SSE Chat)
1. Push this project to a **GitHub** repository.
2. Go to [render.com](https://render.com) and sign in with GitHub (no credit card needed).
3. Click **New + → Blueprint** (or **Web Service**) and select your repo.
4. `render.yaml` is already configured — click **Deploy**!
5. In ~1 minute, you get a free live HTTPS URL (`https://barter-skill-exchange.onrender.com`) installable on phones!

### Option 2: Hugging Face Spaces Free (Free Docker — 16GB RAM, Always-Ready)
1. Create a free account at [huggingface.co/spaces](https://huggingface.co/spaces).
2. Click **New Space** → SDK: **Docker** → Hardware: **CPU Basic (Free)**.
3. Push or upload this repo (`Dockerfile` is already configured for port `7860`!).
4. Your live HTTPS web app launches automatically!

### Option 3: Vercel Free Hobby Plan (Fastest Global CDN)
1. Push this project to **GitHub**.
2. Go to [vercel.com/new](https://vercel.com/new), import the repo, set **Node.js Version = 24.x** in Project Settings, and click **Deploy**.
3. `vercel.json` + `api/index.js` are already included!
> Note: On free serverless/ephemeral tiers (Render Free / Vercel Free), SQLite resets when the server sleeps or redeploys. For permanent multi-month production storage later, you can connect a free **Supabase** or **Turso** database.

## Running Tests

```bash
node --test tests/*.test.js
```
