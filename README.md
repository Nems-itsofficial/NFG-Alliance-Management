# Alliance Command — NFG Alliance Management

A zero-cost (**$0/month forever-free**) alliance command dashboard built for **Whiteout Survival** (NFG) R4/R5 leadership. Powered by **React + Vite** on **GitHub Pages**, backed by **Supabase (PostgreSQL + Auth + RLS)**, with automated **GitHub Actions** CI/CD testing, deployment, and free-tier keep-alive heartbeats.

**Live App:** [nems-itsofficial.github.io/NFG-Alliance-Management](https://nems-itsofficial.github.io/NFG-Alliance-Management/)

---

## Key Features

### Command & Navigation
- **Frost Command UI:** Responsive dark-mode interface designed to work consistently across desktop and mobile without a separate app.
- **Global Quick Search (`Ctrl+K`):** Instant search across active/former members (including Unicode names, plain-text aliases, and Game IDs), events, and battle plans.
- **Unified Member Profile Drawer:** Click any player anywhere in the app to inspect power, Furnace/FC/T12 breakdown, Labyrinth rank, attendance reliability history, and quick actions.
- **Live Sync:** Manual topbar refresh plus automatic silent re-sync when returning to a tab after 5 minutes.

### Core Modules
- **Dashboard:** Total Alliance Power, Readiness Gauge, Endgame `FC1`–`FC10` troop progress chart, T12 Skill Progress table, rolling 5-event **Unreliable Attendance** watchlist, and clickable recent event cards.
- **Roster & Leavers:** Active members grouped `R5` → `R1` sorted by power, neon custom role tags, plain-text search aliases for Unicode names, one-tap filter chips (`Missing Game ID`, `Missing Role`), bulk "Mark as left", and automatic retention purging (default 90 days).
- **Player Data & Smart Tracker Importer:** Tracks Power, Furnace level (`F1`–`FC10`), Infantry/Lancer/Marksman tiers/FC/T12 skills, auto-ranked **Labyrinth Ranks**, and quick filter chips (`Flagged`, `Missing FC/T12`, `No Labyrinth`). Paste raw tracker output to fuzzy-match players, flag >35% power swings, retain previous names as aliases, and revert with 1-click undo.
- **Events:** Log **Score Record** and **Battle Record** events (30 Joiners / 10 Subs for Canyon & Foundry, weighted state-wide events for SvS/Tyrant, plus duration tracking). Sort participants by `Role · Lab` (Joiners first, Subs below), `Power`, `Unattended`, or `Name`, and mark all Joiners attended in one click.
- **Tactical Battle Plans (Canyon Clash, Foundry `LG1`/`LG2`, Custom):**
  - **Canyon Clash:** 1-click **Auto-Fill by Labyrinth Rank** (`Anchor → balanced Harassment 1/2/3 → Wall`), native `+ Sub` seat pairing (`"Primary / Sub"`), and surgical `JSZip` XML export into `NFG_Canyon_Template.xlsx` (preserving exact formatting and hidden `Power` column).
  - **Foundry Battle (`LG1` / `LG2`):** Color-coded 3-phase tactical board (`First 15m → 45m → Last 10m`) supporting intentional multi-facility rotation (`P1·P2·P3` badges), `Center / Castle` Captain + `Offensive Group` Rally Lead defaults, and export into the single general `Foundry_Template.xlsx` dynamically stamped per legion (`FOUNDRY LG1` / `FOUNDRY LG2`).
  - **Plan Utilities:** Link to events to pull signed-up Joiners & Subs, **Clone Previous Plan**, live seat-fill progress bars, **Copy for Discord**, **Export PNG** high-DPI battle cards, and card-level or bulk **Manage / Delete** (unlinking safely without touching event attendance).
- **Settings, Structured Excel & Lossless Backups:** Tabbed Settings & Exports modal (`General | Ranks | Exports`) featuring a 7-sheet Full Workbook `.xlsx`, 1-page Executive Summary `.xlsx`, and lossless v2 `.json` backup/restore across all 8 application tables (with UUID remapping).

---

## Tech Stack

- **Frontend:** React 18, Vite 5, Recharts, Lucide Icons
- **Exports & Graphics:** Lazy-loaded `xlsx` (SheetJS), `jszip` (OOXML template injection), HTML5 Canvas (high-DPI PNG battle graphics)
- **Backend & Auth:** Supabase (`@supabase/supabase-js`, PostgreSQL 17, Row-Level Security)
- **Testing & CI/CD:** Vitest (`npm test`), GitHub Actions (`deploy.yml` & `keep-alive.yml`), GitHub Pages

---

## Project Structure

```text
├── public/templates/                  # Styled .xlsx templates (NFG_Canyon_Template.xlsx, Foundry_Template.xlsx)
├── src/
│   ├── App.jsx                        # Auth, data hydration, state mutations, live sync & toast host
│   ├── Login.jsx                      # Officer sign-in screen
│   ├── supabaseClient.js              # Supabase JS client initialization
│   ├── styles/theme.css               # Frost Command dark UI theme & animations
│   ├── context/AppContexts.jsx        # ReliabilityContext & LabyrinthContext
│   ├── lib/
│   │   ├── constants.js               # Ranks, FC/T12 levels, Canyon/Foundry layouts, reliability weights
│   │   ├── formatters.js              # Power/date formatters, Unicode/alias search matcher
│   │   ├── reliability.js             # Rolling 5-event weighted attendance & flagging engine
│   │   ├── trackerParser.js           # Raw tracker text parser & fuzzy matcher
│   │   ├── seats.js                   # Seat pairing, Foundry phase badges & Canyon Labyrinth auto-fill
│   │   ├── discordFormat.js           # Discord-formatted battle plan copy helpers
│   │   ├── excelExports.js            # Lazy-loaded SheetJS workbooks & JSZip OOXML template writers
│   │   ├── pngExports.js              # High-DPI Canvas PNG battle card exporter
│   │   ├── backup.js                  # Lossless v2 JSON full-table backup & restore
│   │   ├── supabaseApi.js             # Authenticated Supabase CRUD wrappers
│   │   └── __tests__/core.test.js     # Vitest unit & OOXML template integrity test suite
│   └── components/
│       ├── common/                    # Navigation, MemberDrawer, QuickSearchModal, SeatPicker, UI primitives
│       ├── dashboard/Dashboard.jsx    # KPIs, Readiness Gauge, FC/T12 charts & watchlist
│       ├── roster/RosterTab.jsx       # Roster, Leavers, bulk actions & quick filters
│       ├── growth/GrowthTab.jsx       # Player Data table & Smart Tracker Importer
│       ├── events/EventsTab.jsx       # Score & Battle Record events, ordering & bulk attendance
│       ├── assignments/AssignmentsTab.jsx # Canyon, Foundry & Custom battle plan builders
│       └── settings/ConfigModal.jsx   # General settings, custom rank labels & exports/backups
├── .github/workflows/
│   ├── deploy.yml                     # Runs npm ci -> npm test -> npm run build -> GitHub Pages deploy
│   └── keep-alive.yml                 # Every-3-days secret-backed Supabase heartbeat + repo keep-alive
└── schema.sql                         # Full 9-table Supabase Postgres schema + hardened RLS + indexes
```

---

## Local Development & Testing

```bash
npm ci          # Install exact locked dependencies
npm test        # Run Vitest unit + Excel template integrity suite
npm run dev     # Start local Vite dev server (requires .env with VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY)
npm run build   # Build production bundle into dist/
```

---

## Deployment & Security (GitHub Pages + Supabase Free Tier)

1. **Database & RLS:** Run [schema.sql](./schema.sql) once in Supabase **SQL Editor**. All 8 alliance tables enforce initPlan-cached RLS restricting reads/writes to non-anonymous authenticated officers created manually under **Authentication → Users**.
2. **GitHub Secrets:** Under repository **Settings → Secrets and variables → Actions**, set:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. **CI/CD Deploy:** Every push to `main` runs `npm ci` → `npm test` → `npm run build` and deploys to GitHub Pages via `.github/workflows/deploy.yml`.
4. **Keep-Alive:** `.github/workflows/keep-alive.yml` pings `public.ping` every 3 days using repository secrets so Supabase's free tier never pauses due to inactivity.
