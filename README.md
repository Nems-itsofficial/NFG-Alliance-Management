# Alliance Command — NFG Alliance Management

A zero-cost (**$0/month forever-free**) alliance command dashboard built for **Whiteout Survival** (NFG · State 713) R4/R5 leadership. Powered by **React + Vite** on **GitHub Pages**, backed by **Supabase (PostgreSQL + Auth + Edge Functions + RLS)**, with automated **GitHub Actions** CI/CD testing, deployment, and free-tier keep-alive heartbeats.

**Live App:** [nems-itsofficial.github.io/NFG-Alliance-Management](https://nems-itsofficial.github.io/NFG-Alliance-Management/)

---

## Key Features

### Command & Design
- **Editorial Slate UI (Dark & Day Mode):** Built with **Plus Jakarta Sans** + **Geist Mono**, architectural blueprint grid backdrop, 1-click **Dark / Day Mode** toggle with zero-flash persistence, collapsible sidebar with centered edge drawer handle (`[`), and full mobile responsiveness.
- **Global Quick Search (`Ctrl+K`):** Instant search across active/former members (including Unicode names, plain-text aliases, and Game IDs), events, and battle plans.
- **Unified Member Profile Drawer:** Click any player anywhere in the app to inspect power, Furnace/FC/T12 breakdown, Labyrinth rank, attendance reliability history, and quick actions.
- **Live Sync:** Manual topbar refresh plus automatic silent re-sync when returning to a tab after 5 minutes.

### Core Modules
- **Dashboard:** Total Alliance Power, Readiness Gauge, Endgame `FC1`–`FC10` troop progress chart, T12 Skill Progress table, rolling 5-event **Unreliable Attendance** watchlist, and clickable recent event cards.
- **Roster & Leavers:** Active members grouped `R5` → `R1` sorted by power, neon custom role tags, plain-text search aliases for Unicode names, quick filter chips (`Missing Game ID`, `Missing Role`), bulk "Mark as left", and automatic retention purging (default 90 days).
- **Player Data & Smart Tracker Importer:** Single-line compact table tracking Power, Furnace level (`F1`–`FC10`), Infantry/Lancer/Marksman tiers/FC/T12 skills, auto-ranked **Labyrinth Ranks**, and quick filter chips (`Flagged`, `Missing FC/T12`, `No Labyrinth`). Paste raw tracker output to fuzzy-match players, flag >35% power swings, retain previous names as aliases, and revert with 1-click undo.
- **Events:** Log **Score Record** and **Battle Record** events (30 Joiners / 10 Subs for Canyon & Foundry, weighted state-wide events for SvS/Tyrant, plus duration tracking). Default **`Order added`** sorting (plus `Role · Lab`, `Power`, `Unattended`, `Name`) and 1-click bulk attendance.
- **Tactical Battle Plans (Canyon Clash, Foundry `LG1`/`LG2`, Custom):**
  - **Canyon Clash:** 1-click **Auto-Fill by Labyrinth Rank** (`Anchor → balanced Harassment 1/2/3 → Wall`), native `+ Sub` seat pairing (`"Primary / Sub"`), and surgical `JSZip` XML export into `NFG_Canyon_Template.xlsx` (preserving exact formatting and hidden `Power` column).
  - **Foundry Battle (`LG1` / `LG2`):** Color-coded 3-phase tactical board supporting multi-facility rotation (`P1·P2·P3` badges), editable per-building **Captain & Team/Filler comments**, **Rally/Garrison hero trios, formations & general notice (`D47`)**, collapsible **Show / Hide Buildings** panel (omitting hidden facilities from PNG/Discord and clearing them in Excel while preserving seated players), and **automatic carry-over** of comments, heroes, formations, notice & hidden buildings to new Foundry plans. Exports cleanly into `Foundry_Template.xlsx` (`FOUNDRY LG1` / `FOUNDRY LG2`), Discord, and high-DPI PNG (including comments & notice).
- **Bear Map Generator (Lazy-Loaded Canvas Engine):**
  - Pre-calibrated **NFG State 713** starter layout (`BT1` + `BT2` + `BT3`, HQ, 22 banners, calibrated `X:Y` coords) plus New Blank Map & Clone Map.
  - **Top-Down Grid & 45° In-Game Diamond View** toggle with exact hit-testing, proportional cursor-anchored zoom, pinch-zoom, fullscreen (`F`), and `Ctrl+Z`/`Ctrl+Y` undo/redo.
  - **Territory Coverage Overlay** rendering exact `15×15` HQ and `7×7` Banner union boundaries in both views.
  - **3-State Lock Modes** (`Cities Only` / `Fixed World` / `Unlock All`), expandable grid (`+4` N/S/E/W up to `80×80`), city pinning, and 3-key cascading **Multi-Sort Auto-Fill** (`Bear Rally Score → Labyrinth Rank → Power`).
  - Exports **High-DPI Bear Map PNG** (respecting 45°/top-down angle, territory overlay & trap filter) and **2-sheet Excel coordinate workbook (`.xlsx`)**.
- **Direct Discord Push (Supabase Edge Function):**
  - Connect one or more Discord Webhooks in **Settings → Discord** (stored in `settings.discord_webhooks`, relayed through the JWT-verified **`discord-push`** Edge Function to bypass browser CORS and validate webhook URLs strictly).
  - Push **Foundry**, **Canyon**, **Custom**, **Bear Map PNGs**, and **custom announcements** directly to any connected Discord channel in **Graphic + Message**, **Graphic Only**, or **Text Only** mode (with automatic 1,950-char chunk splitting).
- **Settings, Structured Excel & Lossless Backups:** Tabbed Settings modal (`General | Ranks | Discord | Exports`) featuring a 7-sheet Full Workbook `.xlsx`, 1-page Executive Summary `.xlsx`, and lossless v3 `.json` backup/restore across all alliance tables (including Bear Maps, Bear Profiles & Discord settings).

---

## Tech Stack

- **Frontend:** React 18, Vite 5, Recharts, Lucide Icons
- **Graphics & Exports:** HTML5 Canvas (Bear Map + high-DPI PNG battle cards), lazy-loaded `xlsx` (SheetJS), `jszip` (OOXML template injection)
- **Backend & Auth:** Supabase (`@supabase/supabase-js`, PostgreSQL 17, Row-Level Security, Deno Edge Functions)
- **Testing & CI/CD:** Vitest (`npm test`), GitHub Actions (`deploy.yml` & `keep-alive.yml`), GitHub Pages

---

## Project Structure

```text
├── public/templates/                  # Styled .xlsx templates (NFG_Canyon_Template.xlsx, Foundry_Template.xlsx)
├── supabase/functions/discord-push/   # JWT-authenticated Discord Webhook proxy Edge Function
├── src/
│   ├── App.jsx                        # Auth, data hydration, global Discord modal, theme & live sync
│   ├── Login.jsx                      # Officer sign-in screen (Dark / Day toggle)
│   ├── supabaseClient.js              # Supabase JS client initialization
│   ├── styles/theme.css               # Editorial Slate Dark & Day UI theme
│   ├── context/AppContexts.jsx        # ReliabilityContext & LabyrinthContext
│   ├── lib/
│   │   ├── constants.js               # Ranks, FC/T12 levels, Canyon/Foundry layouts, default comments/heroes
│   │   ├── formatters.js              # Power/date formatters, Unicode/alias search matcher
│   │   ├── reliability.js             # Rolling 5-event weighted attendance & flagging engine
│   │   ├── trackerParser.js           # Raw tracker text parser & fuzzy matcher
│   │   ├── seats.js                   # Seat pairing, Foundry _meta/carry-over & Canyon auto-fill
│   │   ├── bearMap.js                 # Bear Map geometry, NFG blueprint, lock modes & auto-fill engine
│   │   ├── bearCanvas.js              # Top-Down + 45° isometric renderer & territory overlay
│   │   ├── discordFormat.js           # Discord-formatted battle plan text helpers
│   │   ├── discordPush.js             # Webhook validation, message splitting & Edge Function client
│   │   ├── excelExports.js            # Lazy-loaded SheetJS workbooks & JSZip OOXML template writers
│   │   ├── pngExports.js              # High-DPI Canvas PNG renderers (Foundry, Canyon, Bear Map)
│   │   ├── backup.js                  # Lossless v3 JSON full-table backup & restore
│   │   ├── supabaseApi.js             # Authenticated Supabase CRUD wrappers
│   │   └── __tests__/core.test.js     # Vitest unit & OOXML template integrity test suite
│   └── components/
│       ├── common/                    # Navigation, MemberDrawer, DiscordPushModal, QuickSearchModal, SeatPicker, UI
│       ├── dashboard/Dashboard.jsx    # KPIs, Readiness Gauge, FC/T12 charts & watchlist
│       ├── roster/RosterTab.jsx       # Roster, Leavers, bulk actions & quick filters
│       ├── growth/GrowthTab.jsx       # Player Data table & Smart Tracker Importer
│       ├── events/EventsTab.jsx       # Score & Battle Record events, ordering & bulk attendance
│       ├── assignments/AssignmentsTab.jsx # Canyon, Foundry (comments/heroes/visibility) & Custom builders
│       ├── bearmap/BearMapTab.jsx     # Lazy-loaded Bear Map editor, 45° view, territory & exports
│       └── settings/ConfigModal.jsx   # General, Ranks, Discord webhooks & Exports/Backups
├── .github/workflows/
│   ├── deploy.yml                     # Runs npm ci -> npm test -> npm run build -> GitHub Pages deploy
│   └── keep-alive.yml                 # Every-3-days secret-backed Supabase heartbeat + repo keep-alive
└── schema.sql                         # Full Supabase Postgres schema + hardened RLS + indexes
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

1. **Database & RLS:** Run [schema.sql](./schema.sql) in Supabase **SQL Editor**. All alliance tables enforce initPlan-cached RLS restricting reads/writes to non-anonymous authenticated officers created manually under **Authentication → Users**.
2. **Discord Push Edge Function:** Deploy `supabase/functions/discord-push/index.ts` as `discord-push` with **`verify_jwt = true`**. Requests require a valid non-anonymous officer JWT and strictly validate target URLs against official Discord Webhook domains.
3. **GitHub Secrets:** Under repository **Settings → Secrets and variables → Actions**, set:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. **CI/CD Deploy:** Every push to `main` runs `npm ci` → `npm test` → `npm run build` and deploys to GitHub Pages via `.github/workflows/deploy.yml`.
5. **Keep-Alive:** `.github/workflows/keep-alive.yml` pings `public.ping` every 3 days using repository secrets so Supabase's free tier never pauses due to inactivity.
