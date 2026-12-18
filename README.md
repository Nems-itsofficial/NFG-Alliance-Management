# Alliance Command — NFG Alliance Management

A zero-cost (**$0/month forever-free**) alliance management dashboard built for **Whiteout Survival** R4/R5 leadership. Powered by **React + Vite** hosted on **GitHub Pages**, backed by **Supabase (PostgreSQL + Auth + RLS)**, with automated **GitHub Actions** CI/CD and keep-alive heartbeats.

---

## Core Modules

- **Dashboard:** Total Alliance Power, Readiness Gauge, Endgame FC1–FC10 troop progress chart, T12 Skill Progress table, rolling 5-event **Unreliable Attendance** watchlist, and recent event turnout.
- **Roster & Leavers:** Active members grouped `R5` → `R1` sorted by power, neon custom role tags, plain-text search tags/aliases for Unicode names, bulk "Mark as left", and automatic retention purging (default 90 days).
- **Player Data & Smart Tracker Importer:** Tracks Power, Furnace level (`F1`–`FC10`), Infantry/Lancer/Marksman tiers/FC/T12 skills, and auto-ranked **Labyrinth Ranks**. Paste raw tracker text to fuzzy-match, flag >35% power swings, retain old names as aliases, and rollback with 1-click undo.
- **Events & Battle Plans:** Track **Score Record** and **Battle Record** events (with Joiner/Sub roles and duration tracking), link directly to **Canyon Clash**, **Foundry Battle**, and **Custom** battle plans, manage/bulk-delete old plans, and export formatted `.xlsx` sheets using surgical `JSZip` XML template injection.
- **Settings, Structured Excel & Lossless Backups:** Tabbed Settings & Exports modal with 7-sheet Full Workbook `.xlsx`, 1-page Executive Summary `.xlsx`, and full-table `.json` backup/restore (with UUID remapping).

---

## Project Structure

```text
├── public/templates/          # Styled .xlsx templates (NFG_Canyon_Template.xlsx, Foundry_Template.xlsx)
├── src/
│   ├── App.jsx                # Auth, data hydration, state mutations & toast host
│   ├── Login.jsx              # Officer sign-in screen
│   ├── supabaseClient.js      # Supabase JS client
│   ├── styles/theme.css       # Frost Command dark UI theme
│   ├── context/               # ReliabilityContext, LabyrinthContext
│   ├── lib/                   # Constants, formatters, reliability engine, tracker parser, API, lazy Excel exports, JSON backup, Vitest tests
│   └── components/            # Modular Dashboard, Roster, Growth, Events, Assignments, Settings & Common UI
├── .github/workflows/
│   ├── deploy.yml             # Automated Vite build -> GitHub Pages deploy on push to main
│   └── keep-alive.yml         # Every-3-days Supabase heartbeat ping to prevent free-tier pausing
└── schema.sql                 # Full 9-table Supabase Postgres schema + RLS policies + indexes
```

---

## Local Development & Testing

```bash
npm install
npm test        # Runs Vitest unit tests (reliability, tracker parser, formatters, XML sanitization)
npm run dev     # Starts local Vite dev server (requires .env with VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY)
npm run build   # Builds production bundle into dist/
```

---

## Deployment (GitHub Pages + Supabase Free Tier)

1. **Database:** Run [schema.sql](./schema.sql) once in Supabase **SQL Editor**, and create officer accounts under **Authentication → Users** (with public/anonymous sign-ups disabled).
2. **GitHub Secrets:** In your repository's **Settings → Secrets and variables → Actions**, configure:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. **Auto-Deploy:** Every push to `main` automatically builds and deploys to GitHub Pages via `.github/workflows/deploy.yml`.
4. **Keep-Alive:** `.github/workflows/keep-alive.yml` pings `public.ping` every 3 days so Supabase's free tier never pauses due to 7-day inactivity.
