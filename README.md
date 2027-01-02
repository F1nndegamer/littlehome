# LittleHome

A cozy, private, self-hosted personal life platform. It brings a dashboard, journal, goals and
New Year's resolutions, projects and tasks, your existing calendar, habits, memories,
achievements, notes, reading list, people, wishlist and retrospectives into one wooden cabin of
an app.

- **Stack:** Express 5 + SQLite (better-sqlite3) + Zod on the server; React 19 + Vite + TypeScript on the client.
- **Data:** one SQLite file, WAL mode, versioned migrations. No external database or cloud service is needed.
- **Calendar:** reads your real calendar at `calendar.f1nn.me`; it never copies events into LittleHome.
- **AI:** fully optional (OpenAI-compatible endpoint). Every feature works without it.

See [`PLAN.md`](./PLAN.md) for the data model, API contracts, navigation and design tokens.

---

## 1. Features

| Area | What you can do |
| --- | --- |
| **Home / Dashboard** | A one-click **Quick mood** card comes first: pick a face and your mood is saved right away. Check in again every 15 minutes; a day can hold many check-ins, and each check-in from today can be edited. A guided **Today** card walks through the day: check habits, write a short journal line, pick a top task, then close the day with three short questions (saved as a guided journal entry; the chosen task moves to tomorrow). On Sundays it shows a weekly review nudge with real week numbers. A small **Rediscover** card shows resting projects, stale goals and old notes. Below that: 24 widget types (today's calendar, upcoming events, today's habits, active goals, resolutions, projects, deadlines, recent journal, reading, achievements, quick capture, stats, daily prompt, recent/random memories, plus: active focus session, today's tracked time, today's coding time, weekly tracked time, weekly coding time, time by category, recent time activities, most active projects, weekly time chart). Add, remove, rename, resize (small/medium/large) and drag-reorder widgets. Layout saves automatically. Default layout has 8 widgets. |
| **Journal** | Free-form rich-text editor (headings, lists, quotes, links, images, bold/italic…) with autosave, drafts, archive, mood, tags, attachments, cross-module links. Guided check-ins with built-in prompts (daily/weekly/general), skippable questions, custom prompts, and answers saved as an entry. |
| **Goals & Resolutions** | Short, long, monthly goals and yearly resolutions. Milestones, categories, deadlines, manual / milestone / linked-task progress, completion with automatic achievements (configurable). Dedicated Resolutions tab with year collections, carry-over to a new year (copies unfinished resolutions, keeps milestones, links the old one to the new year), per-year reviews and historical archive. |
| **Projects & Tasks** | Projects with list and kanban board views, tasks, subtasks, priorities, due dates, statuses, archive, tags, notes, files and links. A global Tasks page with quick add, filters and due/overdue views. |
| **Calendar** | Day / week / month views backed by your real calendar (`GET /api/v1/calendar?days=N` + `GET /api/calendar.ics`). Event details, linking events to projects/goals/tasks + a note, task deadlines overlaid on the calendar. Optional write-through (create/edit/delete **local** events) when `CALENDAR_APP_PASSWORD` is set. |
| **Habits** | Daily, weekly ("N times per week") and custom-weekday habits. Forgiving streaks (today never breaks a streak; weekly goals count in weeks), heatmap, per-day log editor, 30-day / 12-week completion rates, optional browser reminders (while a tab is open; use Settings → Notifications for push reminders while the app is closed), archive. |
| **Memories** | Gallery and timeline views, photos/videos, date, location, people, tags, links to journal/goals/projects, search. |
| **Achievements** | Manual achievements with date, category, description, icon and links; automatic ones when a goal completes or a project finishes (can be switched off; never duplicated). |
| **Notes (knowledge base)** | Markdown notes with categories, tags, pinning, attachments, `[[wiki links]]`, automatic backlinks, related notes by shared tags, cross-module links and optional AI connection suggestions. |
| **Reading list** | Books with status (want / reading / finished / abandoned), progress (pages or %), rating, review, quotes & notes, dates, search and filters. Only a title is required. Optional *Look up* fills title, author, cover and pages from Open Library (no AI needed). |
| **People** | Private directory with photo, relationship, description, notes, contact fields, important dates (with recurring birthday countdown), tags, shared memories and linked journal entries (including entries linked through shared memories). |
| **Wishlist** | Products and experiences with price, priority, category, URL, image, status, purchase date and notes. |
| **Statistics & retrospectives** | Real counts from your data: activity chart per month, streak, habits, reading, goals, projects, tags, life-at-a-glance totals and a *Time & focus* card (tracked today/this week/this month, coding this week). Monthly and yearly retrospective pages with live data, saved reflection, and an optional AI draft. Project pages show total time, time this week, time by category, a 28-day chart, recent sessions, linked Hackatime totals and a *Start focus session* link that preselects the project; goal pages show a matching time panel with the goal preselected. |
| **Focus & Time** | A focus timer (start, pause, resume, finish, discard with confirmation, edit details; survives page refresh and server restarts because elapsed time is computed from stored timestamps on the server), manual time entries, activity categories (8 defaults incl. Coding, plus custom ones with icon, colour and description), activity history with filters and search, and analytics with daily, weekly, monthly and custom-range views (real stored data only; no estimates). Time entries can be linked to a project, to several goals and to tags. |
| **Hackatime** | Optional OAuth 2.0 connection (`profile read` scopes only, never `api_keys`) in Settings → Hackatime. Imports coding time as one aggregated row per local day (Europe/Amsterdam), a read-only Hackatime snapshot (projects with all-time totals and languages, coding streak, recent heartbeats), shown as Hackatime rows in history and in analytics. Background sync about every 3 hours, manual *Sync now*, *Load older history*, retry/backoff, stale indicator. User-confirmed mapping of Hackatime projects to LittleHome projects; linked Hackatime time counts towards project totals. Timer and manual entries keep working when Hackatime is disconnected. |
| **Ask your own life** | Ask a question about your own records ("what was I working on last month?"). The server retrieves only related records from modules you allow, sends those with the question to your AI endpoint, and answers with `[S1]` source chips that link to each record. Saved conversation history. Without AI, it lists the matching records instead. |
| **Daily pages** | A calendar of days with activity, and a page per day built live from your records: calendar, journal, focus and time, tasks, habits, projects, memories and photos, reading, notes, achievements, unlocked letters. One personal reflection per day. Nothing is copied. |
| **Future letters** | Write a letter to your future self with an unlock date. While sealed, the content never appears in search, daily pages, AI context or previews; editing and deleting stay possible. On the unlock date it moves to the unlocked archive and is marked opened. |
| **Weekly review & rediscover** | Insights → Weekly review shows the real numbers of a week and lets you write or save a review, with an optional AI draft. Insights → Rediscover surfaces on-this-day items, notes related to current work, resting projects, stale goals, forgotten notes and waiting letters, each with a reason. |
| **Journal follow-ups & ideas** | One optional AI follow-up question per entry (answer it or skip it; answers are added inside a quote), and AI-suggested ideas (note, task, project, goal) that only become records when you press Save. |
| **Goal breakdown** | In a goal, *Break it down with AI* suggests milestones, first tasks, steps, obstacles and a timeline. You can edit, reorder and remove items first; nothing is saved until you approve. |
| **Quick capture** | Available from every page: journal entry, task, idea, note, memory, achievement, event, goal. |
| **Global search** | `Ctrl/⌘+K` or `/` opens a palette that searches across every module, including time entries (opens the entry in Focus & Time history). |
| **Settings** | Automation switches, journal/calendar preferences, optional AI helper, AI privacy (allowed modules, follow-ups, ideas), visual theme (Classic / Cozy Woodland / Cozy Rain / Forest / Hearthside / Moodscape / your own theme / random each visit), theme (light / dark / system), export, import, backups, password change. |

**Themes.** Settings → Appearance has six handmade looks, Moodscape, a custom theme editor and a random mode for the six handmade looks:
- **Classic** — the original cream, sage and forest-green look.
- **Cozy Woodland** — a decorated woodland treehouse with deep forest green, timber, botanicals, a
  treehouse welcome scene, wooden-sign headings and per-module character.
- **Cozy Rain** — a rain-streaked window, soft blue-grey paper, a warm mug and lamplight, with subtle
  falling drops and an illustrated rainy-window welcome scene.
- **Forest** — a cabin clearing among layered gradient pines, with a branch ornament, mini grove above
  the sidebar footer, fern header art and a fern-and-mushroom forest hero scene.
- **Hearthside** — a warm fireplace reading nook: oat paper, terracotta and amber accents, a dark
  walnut sidebar with a hanging pendant lamp and mantel shelf, a glowing fireplace room scene with an
  armchair, mug, string lights and a sleeping cat, plus drifting embers in the background.
- **Moodscape** — one dynamic theme with 100 complete cozy recipes: 20 illustrated scenes crossed
  with five times of day. Every recipe has its own name, scene composition, backdrop pattern, frame
  treatment, corner shape, typeface and light/dark palette. It picks a fitting recipe from the local
  time of day, season, weekday/weekend and temperature, the newest journal mood from the last seven
  days (or a manual mood pick), and weather from a private same-origin helper. A recipe stays while
  it still fits and Moodscape never swaps it more than once every 10 minutes; the hold and recipe
  survive reloads in `localStorage`. Weather uses an approximate connection location by default, an
  optional city search, or precise browser location only after pressing the button; the page never
  calls a weather service directly. With no weather or mood available it still chooses a fitting
  recipe without errors. Settings includes a scrollable gallery of all 100 recipes with scene,
  backdrop, frame, shape, typeface, moment, light/dark palette swatches and a Current badge. Home
  adds a compact weather/mood status widget and a mood-history chart with a plain-language list of
  the signals shaping the active recipe. The chart keeps the last ten unique journal mood days
  (dates and scores only, cached in `lh-dynamic-mood-history`); a manual mood is drawn as an
  override without changing that history.
- **Your own theme** — choose light and dark palettes, typeface, corner roundness and a backdrop
  pattern in the built-in editor; edits save in `localStorage`.
- **Random each visit** — picks a different concrete theme on each page load or new tab from the six
  handmade looks above (Classic, Cozy Woodland, Cozy Rain, Forest, Hearthside and Your own theme),
  without repeating the immediately previous pick in the same browser session.

Every theme works in light and dark mode, and the choice applies immediately, is saved in the browser
(`localStorage`) and persists across sessions. Built-in themes are isolated under their own
`[data-skin='...']` selectors in `web/src/styles.css`; illustrated assets live in `woodland.tsx`,
`rain.tsx`, `forest.tsx` and `hearth.tsx`, the custom editor lives in `CustomThemeEditor.tsx`, and
Moodscape's catalogue, runtime, artwork and server weather helper live in `dynamicCatalog.ts`,
`dynamicTheme.ts`, `dynamicVisuals.tsx`, `MoodscapeHome.tsx` and `server/routes/weather.ts`.
Layout is desktop-first and works on tablet and phone (drawer navigation).

---

## 2. Quick start (development)

Requirements: Node.js 22+ and npm. Tested on Node 22.23.

```bash
cd littlehome
npm install
cp .env.example .env        # optional in development; defaults are fine
npm run dev                 # API on http://127.0.0.1:8787, web on http://127.0.0.1:5173
```

Open `http://127.0.0.1:5173` and create your account (first-run setup). The Vite dev server proxies
`/api` to the API server.

Production-style run (one server, one port):

```bash
npm run build               # builds web/dist and dist-server/
npm start                   # http://127.0.0.1:8787 serves API + web UI
```

Other scripts:

| Script | Purpose |
| --- | --- |
| `npm run typecheck` | Typecheck server and web |
| `npm test` | Run the automated test suite (Vitest + Supertest) |
| `npm run build:web` / `npm run build:server` | Build one side only |
| `npm run backup` | Create a consistent snapshot of the database in `data/backups/` |
| `npm run restore -- <backup>` | Replace the live database with a backup (stop the server first) |

---

## 3. Configuration (environment variables)

All variables are read by the server only. Nothing secret is sent to the browser bundle.

| Variable | Default | Meaning |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Listen address. Keep on loopback and use a TLS reverse proxy. |
| `PORT` | `8787` | Listen port. |
| `LITTLEHOME_DATA_DIR` | `./data` | Folder for `littlehome.db`, `uploads/` and `backups/`. |
| `SESSION_DAYS` | `30` | Session cookie lifetime. |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS so the session cookie is `Secure`. |
| `SETUP_LOCAL_ONLY` | `false` | Set `true` on a public server: first-run setup is then only accepted from a direct loopback request (SSH tunnel); requests with forwarding headers are refused. |
| `CALENDAR_BASE_URL` | `https://calendar.f1nn.me` | Base URL of your personal calendar. |
| `CALENDAR_DEVICE_TOKEN` | empty | Optional Bearer token, only if the calendar sets `DEVICE_TOKEN`. |
| `CALENDAR_APP_PASSWORD` | empty | Optional. The calendar app's password. When set, LittleHome can unlock `/api/storage` and create/edit/delete **local** calendar events. Leave empty for read-only. |
| `OPENAI_BASE_URL` / `OPENAI_API_KEY` / `OPENAI_MODEL` | empty | Optional AI helper. Can also be entered in Settings (stored server-side in the database). |
| `AI_TIMEOUT_MS` | `30000` | Timeout for one AI request. |
| `OPEN_LIBRARY_BASE_URL` / `OPEN_LIBRARY_COVERS_URL` | `https://openlibrary.org` / `https://covers.openlibrary.org` | Open Library endpoints used by the book lookup. Only change them for tests. |
| `LITTLEHOME_TIMEZONE` | `Europe/Amsterdam` | Local timezone used to group time entries and Hackatime imports by day and to build analytics ranges. |
| `HACKATIME_CLIENT_ID` | empty | OAuth client id of your Hackatime OAuth app. When empty, the Hackatime connect button is hidden with instructions and manual tracking still works. |
| `HACKATIME_CLIENT_SECRET` | empty | OAuth client secret of your Hackatime app (sent only from the server, never to the browser). |
| `HACKATIME_REDIRECT_URI` | derived from request (`https://home.f1nn.me/api/focus/hackatime/callback` in production) | Exact callback URL registered in the Hackatime OAuth app. Set it explicitly in production. |
| `HACKATIME_BASE_URL` | `https://hackatime.hackclub.com` | Hackatime API base. Only change it for tests (a local stub). |
| `HACKATIME_BACKFILL_DAYS` | `90` | Days of coding history loaded at connect and per *Load older history* click. |
| `HACKATIME_SYNC_INTERVAL_MINUTES` | `180` | Background sync interval (min 15). |
| `HACKATIME_SYNC_DELAY_MS` | `120` | Pause between Hackatime requests during a sync (0 in tests). |

`.env` is read in the project folder; `.env.local` is read when `.env` does not exist. Both are git-ignored.

---

## 4. Deployment

### Current production deployment

| Item | Value |
| --- | --- |
| Public URL | `https://home.f1nn.me` |
| Host | Raspberry Pi `virabot`, `192.168.1.254`, Debian 12 (bookworm), aarch64, Node 22.23.3 |
| App folder | `/home/finn/littlehome` (runtime files: `dist-server/`, `web/dist/`, production `node_modules/`, `deploy/`) |
| Service | user systemd unit `littlehome.service`, runs as `finn`, `WorkingDirectory=/home/finn/littlehome`, enabled in `default.target`. Lingering is on for `finn` (`Linger=yes`), so it starts at boot without a login. |
| Listen address | `127.0.0.1:8787` only |
| Data folder | `/home/finn/.local/share/littlehome` (mode 700, files 600) |
| Environment file | `/home/finn/.config/littlehome/littlehome.env` (mode 600; no real secrets in it at present) |
| Reverse proxy / TLS | existing Cloudflare Tunnel (`cloudflared.service`, token in `/etc/cloudflared/token`, managed from the Cloudflare dashboard). Public hostname `home.f1nn.me` → `http://127.0.0.1:8787`. Cloudflare terminates TLS with a valid certificate. |
| Upload limits | LittleHome enforces 40 MB per uploaded file and 6 MB JSON bodies. Cloudflare allows 100 MB per request on the Free plan. nginx is not in the LittleHome path. |

The unit files are kept in `deploy/` in this repository and installed in
`/home/finn/.config/systemd/user/`:

- `littlehome.service` — the app. Hardened with `NoNewPrivileges=true`, `PrivateTmp=true`,
  `ProtectSystem=strict`, `ProtectHome=read-only`, `ReadWritePaths=/home/finn/.local/share/littlehome`
  and `UMask=0077`. `Restart=always`, `RestartSec=5`.
- `littlehome-backup.service` and `littlehome-backup.timer` — daily backup (see section 5).

Nothing else was changed for LittleHome: the existing calendar proxy, nginx sites, tunnel service and
other services are untouched. No port forwarding is needed or wanted. The app does not use
WebSockets, so no special proxy upgrade handling is required.

### First-run setup (do this before using the public site)

Production sets `SETUP_LOCAL_ONLY=true`. `POST /api/auth/setup` then accepts only a direct loopback
request and refuses any request that carries forwarding headers (Cloudflare Tunnel or a reverse
proxy). A public visitor cannot claim the first account. Create the account through an SSH tunnel:

```bash
ssh -N -L 8787:127.0.0.1:8787 finn@192.168.1.254
# in another terminal open http://127.0.0.1:8787 and finish "Create your account"
```

`COOKIE_SECURE=true` marks the session cookie `Secure`. If the browser does not keep the session
over the plain `http://127.0.0.1:8787` tunnel right after setup, the account still exists: sign in
at `https://home.f1nn.me` once the public hostname is live.

### Cloudflare Tunnel hostname (manual dashboard step)

`home.f1nn.me` had no DNS record when this deployment was prepared. The tunnel runs with a token and
is managed in the Cloudflare dashboard (the Pi holds no Cloudflare API token), so add the public
hostname once in the dashboard:

1. Open **Cloudflare dashboard → Zero Trust → Networks → Tunnels**.
2. Open the existing tunnel (the one that serves `calendar.f1nn.me`).
3. Choose **Public Hostname → Add a public hostname**:
   - Subdomain: `home`, Domain: `f1nn.me`
   - Service: `HTTP`, URL: `127.0.0.1:8787`
4. Save. Cloudflare creates the proxied DNS record for `home.f1nn.me` itself. Do not add an A
   record, and do not edit the existing `calendar` hostname.

Also check the zone SSL/TLS mode is **Full** or **Full (strict)** (Cloudflare-to-origin for a tunnel
is over the tunnel, and the edge certificate for `home.f1nn.me` is issued automatically).

### Service management on the Pi

These are user units of `finn`. Run them over SSH as `finn` (no `sudo` needed):

```bash
systemctl --user status littlehome.service
systemctl --user restart littlehome.service
systemctl --user stop littlehome.service
systemctl --user start littlehome.service
journalctl --user -u littlehome.service -n 100 --no-pager
systemctl --user list-timers littlehome-backup.timer
curl -s http://127.0.0.1:8787/api/health
```

### Update / deploy procedure (automated)

GitHub is the source of truth. The Pi has a Git checkout at `/home/finn/littlehome` with a
read-only GitHub deploy key. A user timer, `littlehome-deploy.timer`, runs `deploy/auto-deploy.sh`
every 2 minutes. When `origin/main` has a new commit, the script:

1. Resets the checkout to that commit.
2. Installs changed unit files from `deploy/` and reloads systemd.
3. Runs `npm ci` (build tools included) and `npm run build` on the Pi.
4. Restarts `littlehome.service` and checks `/api/health` for 20 seconds.
5. If health fails, it rolls back to the previous commit, rebuilds, restarts and exits with an error.

So the normal update is: commit and push to `main`. No manual copy step. Never push `.env` or
the data folder; both are git-ignored.

The deploy script writes its log to `/home/finn/.local/state/littlehome/auto-deploy.log`.

```bash
# watch deploys on the Pi
ssh finn@192.168.1.254 'tail -n 50 ~/.local/state/littlehome/auto-deploy.log'
# run a deploy check now
ssh finn@192.168.1.254 'systemctl --user start littlehome-deploy.service'
```

For a manual deploy or rollback, use the same script:

```bash
ssh finn@192.168.1.254 '~/littlehome/deploy/auto-deploy.sh'
# rollback to a specific commit
ssh finn@192.168.1.254 'cd ~/littlehome && git reset --hard <commit> && npm ci --no-audit --no-fund && npm run build && systemctl --user restart littlehome.service'
```

If an update adds environment variables, edit `/home/finn/.config/littlehome/littlehome.env` and
restart. Never put real secrets into Git or into `deploy/littlehome.env.example`.

### Troubleshooting

| Symptom | Check |
| --- | --- |
| Service not running | `systemctl --user status littlehome.service`; `journalctl --user -u littlehome.service -n 50 --no-pager` |
| Local health fails | `ss -tln \| grep 8787`; service status; data folder owner and mode (`stat -c '%a %U %n' ~/.local/share/littlehome`) |
| 502 / 1033 / 530 from Cloudflare | `systemctl status cloudflared --no-pager`; the tunnel public hostname must point to `http://127.0.0.1:8787`; on the Pi `curl -s http://127.0.0.1:8787/api/health` |
| "First-run setup is only available locally" | Use the SSH tunnel from the setup section. Setup stays local-only by design. |
| Calendar view shows an error | `curl -s https://calendar.f1nn.me/api/session`; on the Pi `systemctl is-active personal-calendar-proxy.service` |
| Uploads fail | App limit is 40 MB per file; Cloudflare limit is 100 MB per request |
| App is down after a reboot | `loginctl show-user finn -p Linger` must be `yes`; `systemctl --user is-enabled littlehome.service` |
| Restore a backup | See *Backup and restore* in section 5 |

---

## 5. Database, migrations and data safety

- **File:** `<LITTLEHOME_DATA_DIR>/littlehome.db` (SQLite, WAL mode, foreign keys on).
- **Migrations:** versioned, applied automatically at startup (`PRAGMA user_version`). See `MIGRATIONS` in `server/db.ts`.
- **Schema overview:** `users`, `sessions`, `settings`, `tags`/`taggings`, generic `relations`
  (source type+id → target type+id + kind), `attachments`, `calendar_links`, `dashboard_widgets`,
  `activity_log`, and per-module tables: `journal_entries`, `prompts`, `goals`, `milestones`,
  `projects`, `tasks`, `subtasks`, `habits`, `habit_logs`, `memories`, `achievements`, `notes`,
  `note_links`, `books`, `book_notes`, `people`, `person_dates`, `wishlist_items`, `retrospectives`.
  Focus & Time (migration 2) adds: `time_categories`, `time_entries`, `focus_timers` (one row per user,
  unique index → no duplicate active timers; stores `started_at`, `paused_at`, `paused_seconds`, `status`),
  `hackatime_accounts` (token, scopes, sync timestamps, error, `needs_reauth`, streak, history window,
  failure count, `next_retry_at`), `hackatime_oauth_states` (single-use state + PKCE verifier, 10 min expiry),
  `hackatime_projects` (snapshot per Hackatime project: all-time seconds, languages, archived),
  `hackatime_project_links` (user-confirmed mapping → `projects.id`, kept on disconnect),
  `hackatime_heartbeats` (recent raw heartbeats, deduplicated by `hackatime_id`).
  Goals are attached through `relations` (`source_type='time'`, `target_type='goal'`, `kind='tracked_for'`),
  tags through `taggings` (`item_type='time'`), and a project through `time_entries.project_id`.
  Every table is scoped by `user_id`.
- **Uploads:** stored in `<LITTLEHOME_DATA_DIR>/uploads/` with random names. Only image, video, audio,
  PDF and plain-text types are accepted; HTML/SVG/executables are rejected. Served by id with
  `X-Content-Type-Options: nosniff` and an auth check.
- **Sanitising:** rich text is sanitized on the server (sanitize-html), note markdown is rendered
  client-side with DOMPurify.
- **Safety:** nothing is hard-deleted by automations. Archiving keeps records. Completing a goal or
  project never edits your writing. Import/export uses a documented JSON format.

### Backup and restore

**Automatic backups on the Pi**

`littlehome-backup.timer` runs `littlehome-backup.service` every day at 03:30 (plus up to 10 minutes
random delay; `Persistent=true` catches up after downtime). It runs `deploy/backup.sh` as `finn`:

1. a consistent SQLite snapshot via `VACUUM INTO` → `backups/littlehome-<UTC timestamp>.db`
   (a 10 s busy timeout waits for concurrent writes);
2. an archive of uploaded files → `backups/uploads-<UTC timestamp>.tar.gz`;
3. retention: database snapshots older than 30 days and uploads archives older than 14 days are
   deleted from `backups/`.

Everything goes to `/home/finn/.local/share/littlehome/backups/` (mode 700). Run one by hand with
`systemctl --user start littlehome-backup.service`. Check with:

```bash
ls -la ~/.local/share/littlehome/backups
systemctl --user list-timers littlehome-backup.timer
```

**Restore on the Pi** (database first, then uploads if needed):

```bash
cd ~/littlehome
systemctl --user stop littlehome.service
# pick a snapshot; a bare file name is also looked up in backups/
LITTLEHOME_DATA_DIR=$HOME/.local/share/littlehome node dist-server/cli/restore.js littlehome-<timestamp>.db
# optional: uploads from an archive (creates uploads/ in the current directory)
# tar -xzf ~/.local/share/littlehome/backups/uploads-<timestamp>.tar.gz -C /tmp/lh-uploads
# cp -a /tmp/lh-uploads/uploads/. ~/.local/share/littlehome/uploads/
systemctl --user start littlehome.service
curl -s http://127.0.0.1:8787/api/health
```

The restore command validates the backup, saves the current database as
`backups/pre-restore-<timestamp>.db` and keeps existing uploads. Restart the service after it.

**Backups in development / manual**
- In the app: *Settings → Your data → Create backup now*. Download it from the list.
- CLI: `npm run backup` → writes `data/backups/littlehome-<timestamp>.db` using `VACUUM INTO` (safe while running).
- Or copy `littlehome.db` while the server is stopped. Include `uploads/` for a full copy.
- *JSON export:* in *Settings → Your data*, choose *Merge* (adds missing records) or *Replace*
  (rewrites your records from the export) and upload the JSON file.

---

## 6. Architecture

```
littlehome/
├─ server/                 Express API + SQLite
│  ├─ index.ts             entry: dotenv, listen, graceful shutdown
│  ├─ app.ts               app wiring, security headers, same-origin check, error handler, SPA fallback
│  ├─ db.ts                SQLite open + migrations (PRAGMA user_version)
│  ├─ auth.ts              bcrypt setup/login/logout/password, opaque session tokens hashed in DB
│  ├─ core.ts              generic relations, tags, item summaries
│  ├─ links.ts             link sync + /api/links router
│  ├─ automations.ts       settings defaults, auto-achievements, goal auto-complete, auto-archive
│  ├─ calendar.ts          calendar.f1nn.me read integration + optional write-through
│  ├─ focus.ts             time categories, focus timer state machine, entries, analytics (timezone-aware)
│  ├─ hackatime.ts         Hackatime OAuth (PKCE) + sync, project snapshot, mapping, scheduler, disconnect
│  ├─ ai.ts, context.ts    optional AI client, privacy prefs, retrieval of relevant records
│  ├─ letters.ts, daily.ts, rediscover.ts, weekly.ts, booksLookup.ts
│  │                       future letters, daily pages, rediscovery, weekly review, Open Library lookup
│  ├─ sanitize.ts          HTML / markdown sanitising
│  ├─ routes/              journal, goals (+resolutions), projects (+tasks), habits, library (notes, books, people),
│  │                       misc (memories, achievements, wishlist), calendar, focus (incl. public OAuth callback),
│  │                       weather (same-origin approximate location + Open-Meteo proxy),
│  │                       system (dashboard, settings, search, stats, retrospectives, export/import, backups,
│  │                       AI, files, tags)
│  └─ cli/                 backup and restore scripts
├─ web/                    React + Vite frontend
│  └─ src/
│     ├─ main.tsx, App.tsx shell, routing, keyboard shortcuts, theme
│     ├─ styles.css        design tokens + components (light/dark)
│     ├─ api.ts, utils.ts, ui.tsx, toast.tsx, auth.tsx, theme.ts (light/dark, skins, custom theme, random picker)
│     ├─ woodland.tsx, rain.tsx, forest.tsx, hearth.tsx  inline SVG artwork for the themed looks
│     ├─ dynamicCatalog.ts, dynamicTheme.ts, dynamicVisuals.tsx, MoodscapeHome.tsx  Moodscape's 100 recipes, selector/runtime, artwork/gallery and Home cards
│     ├─ CustomThemeEditor.tsx  live editor for the user-defined theme
│     ├─ AiPanels.tsx     weekly review, rediscover, goal plan modal, on-this-day mini
│     ├─ Markdown.tsx, RichText.tsx, QuickCapture.tsx, SearchPalette.tsx, TaskModal.tsx
│     ├─ focusShared.tsx   timer context/provider, formatting, category chips, time panels, Hackatime line
│     ├─ focusWidgets.tsx  the 9 Focus & Time dashboard widgets
│     ├─ FocusSettings.tsx Settings → Focus & Time and Hackatime connection UI
│     └─ pages/            one file per module (incl. Focus.tsx)
├─ tests/                  Vitest + Supertest API tests (api, calendar, focus, hackatime with a local stub)
├─ PLAN.md                 design + data model + API plan
└─ README.md
```

**Request flow:** browser → `/api/*` JSON (session cookie `lh_session`, httpOnly, SameSite=Lax) →
route handler → Zod validation → SQLite → JSON `{item}` / `{items,total}` / `{error}`. A 401
triggers `lh:unauthorized` in the client; mutations dispatch `lh:refresh` so every visible page
reloads its data.

**Modules are connected, not isolated.** `relations` stores typed links between any two items
(journal ↔ goal ↔ project ↔ task ↔ note ↔ memory ↔ person ↔ achievement ↔ book ↔ event link),
`tags`/`taggings` are shared across modules, `notes` derive backlinks from `[[wiki links]]`, and
`calendar_links` map external event ids to projects/goals/tasks + a note. Each item page has a
"Linked items" panel with an item picker; the other side updates instantly.

**Automations** (Settings → Automation, all transparent):
- journal entries get timestamps; drafts and editors autosave;
- goal progress is derived from milestones or linked tasks when chosen;
- goals auto-complete at 100% and projects can be auto-archived after N days (0 = off);
- achievements are created on goal completion / project finish (switchable, never duplicated);
- daily summary and weekly prompts are computed live, never stored as fake data;
- habit statistics and due/overdue indicators are computed on request;
- nothing is silently deleted or rewritten.

**AI (optional):** when enabled with an OpenAI-compatible endpoint, the server exposes
`/api/ai` actions used for prompt suggestions, entry summaries, tag suggestions, note connection
suggestions and retrospective drafts, plus `/api/ask` (Ask your own life), `/api/weekly-review`,
`/api/journal/entries/:id/followup`, `/api/journal/entries/:id/ideas` and `/api/ai/goal-breakdown`.
The API key stays on the server and is never returned to the client (`/api/ai/status` only reports
whether a key exists).

- **Privacy:** the server never sends the whole database. `server/context.ts` retrieves only the
  records related to the question or feature, from modules the user allows. Settings → AI privacy
  lets the user exclude any module and switch journal follow-ups and ideas off. Sealed future
  letters are always excluded from search, AI context, daily pages and previews.
- **Approval:** AI never changes records on its own. Answers, follow-up answers, ideas, goal plans,
  weekly reviews and reflections are shown for review first; records are created only after an
  explicit button press.
- **Safety:** structured AI responses are validated and normalised (Zod / shape checks); provider
  errors, timeouts, rate limits, network failures and invalid JSON return clear error messages. If
  AI is off, Ask shows matching records from local search and all other features work without it.
- **Migrations:** migration 3 adds `daily_reflections`, `future_letters`, `journal_followups`,
  `journal_ideas`, `ai_conversations`, `ai_messages`, retrospective sources and extra book columns.

---

## 7. Calendar integration (existing app at `calendar.f1nn.me`)

LittleHome does not store events and has no competing event database. It uses only the real
endpoints of your existing calendar (verified in `/home/finn/Documents/Apps/personal-calendar`):

| Endpoint | Use |
| --- | --- |
| `GET /api/v1/calendar?days=N` (public, 1..62) | Next N days of events incl. `task:<id>` entries. Read with a 60 s cache. |
| `GET /api/calendar.ics` (public) | All local events as iCalendar; used for older ranges beyond the device window. |
| `GET /api/session` | Connectivity check for Settings → Calendar and `/api/calendar/status`. |
| `POST /api/unlock` → `GET/PUT /api/storage` | **Only when `CALENDAR_APP_PASSWORD` is set:** write-through for creating, editing and deleting local events. |

Rules:
- Merged feed: device feed wins inside its window, ICS fills older local events, duplicates removed.
- Editing/deleting is only allowed for local events (`source` empty or `local`). External events
  (e.g. Google) and calendar tasks are refused with a clear message (403 / 404).
- The calendar app is never modified by LittleHome; no files or configuration of it are touched.
- When the password is not set the UI clearly says *Read-only calendar* and the New event button is
  disabled with an explanation. Writes through `/api/storage` send the whole stored `{events,tasks,feedUrl}`
  back, exactly as the calendar app expects.

UI: month / week / day views, event details modal with links to projects, goals, tasks and a note,
"New event" when writable, task deadlines overlay from LittleHome tasks.

---

## 8. Focus & Time and Hackatime

Everything lives under one navigation item, **Focus & Time** (`/focus`), with four tabs:
**Timer**, **History**, **Analytics** and **Activities**. Settings has a *Focus & Time* block and a
*Hackatime* block.

### Timer and entries

- `focus_timers` has at most one row per user (unique index → no accidental duplicate active timers).
  The server stores `started_at`, `paused_at`, `status` and `paused_seconds`, and computes elapsed time
  from timestamps on every request (`elapsed = now - started_at - paused_seconds - current pause`).
  The browser clock is only a display: it syncs from `serverNow` and refreshes every 60 s and on
  visibility/focus, so a closed tab or a browser interval never decides the duration.
- The running session is shown on the Timer tab and in the *Active focus session* dashboard widget.
  *Leaving the Focus & Time page with a running timer* uses the preference in Settings → Focus & Time:
  pause (default), finish & save, or keep running. `pagehide` / hidden tab sends a `keepalive` leave
  request, so closing the browser tab applies the same choice.
- Manual entries have either a duration or start/end timestamps; `entry_date` is derived from the
  local (Europe/Amsterdam) date of the start (or the chosen day). Editing and deleting works for
  `manual` and `timer` entries. Imported Hackatime rows have no edit/delete actions.
- Default categories: Coding (system key `coding`, used for Hackatime imports and not deletable),
  Studying, Reading, Game development, Creative work, Exercise, Personal, Other. Custom categories
  can have an icon (fixed set), a colour token (sage, forest, gold, clay, plum, stone, wood, moss)
  and a description.

### Hackatime OAuth app (manual step in your Hackatime account)

LittleHome cannot create the Hackatime OAuth app for you. Do this once:

1. Open your Hackatime account settings and create a new OAuth application under
   `https://hackatime.hackclub.com` (OAuth apps: `/settings/oauth` or the *OAuth apps* page in the
   Hackatime dashboard).
2. **Name:** anything you like, e.g. `LittleHome`.
3. **Redirect URI (exact):** `https://home.f1nn.me/api/focus/hackatime/callback`
   (for local testing use `http://127.0.0.1:8787/api/focus/hackatime/callback` and set
   `HACKATIME_REDIRECT_URI` to the same value).
4. **Scopes:** `profile` and `read` only. Do **not** request `api_keys`.
5. Copy the client id and client secret into the server environment
   (`/home/finn/.config/littlehome/littlehome.env` on the Pi):
   ```
   HACKATIME_CLIENT_ID=...
   HACKATIME_CLIENT_SECRET=...
   HACKATIME_REDIRECT_URI=https://home.f1nn.me/api/focus/hackatime/callback
   ```
   Then restart the service (`systemctl --user restart littlehome.service`).
6. In LittleHome go to **Settings → Hackatime → Connect Hackatime**, approve access, and you are
   brought back to `/settings?hackatime=connected`, which runs the first sync automatically.

If `HACKATIME_CLIENT_ID` is not set, Settings shows the same instructions with the exact redirect
URI and scopes, and hides the connect button. The client secret and access token are stored on the
server only; the status API returns only the account label, timestamps, scopes, errors and sync
state. Tokens are never logged, exported or sent to the browser.

### Documented Hackatime endpoints used

Base URL `https://hackatime.hackclub.com` (OpenAPI at `/openapi.json`, docs at `/docs/`):

| Endpoint | Use |
| --- | --- |
| `POST /oauth/token` (authorization code + PKCE S256, optional client secret) | exchange code, refresh token |
| `GET /api/v1/authenticated/me` | account label (profile) |
| `GET /api/v1/my/heartbeats?start_time&end_time` | daily coding totals (`total_seconds` per day) and recent heartbeats |
| `GET /api/v1/authenticated/projects?include_archived=true` | all-time seconds per project and project languages |
| `GET /api/v1/authenticated/streak` | coding streak |
| `GET /api/v1/authenticated/heartbeats/latest` | latest heartbeat for the recent-activity list |

`GET /api/v1/authenticated/hours` exists in older docs; the current API exposes the same totals
through `/api/v1/my/heartbeats` (`total_seconds`), which is what LittleHome uses. The API response
shapes were taken from the live OpenAPI spec; no endpoint or field was invented.

### Import, provenance and duplicate prevention

- Each sync creates or refreshes **one row per local day** with coding time: `source='hackatime'`,
  title `Coding (Hackatime)`, category Coding, `start_at`/`end_at` empty, `duration_seconds` = that
  day's `total_seconds`, `source_key='hackatime:day:<YYYY-MM-DD>'`. There is a unique index on
  `(user_id, source_key)`, so repeated syncs never duplicate rows. Days that disappear upstream are
  removed. If a day's total becomes 0, its row is deleted. No start/end times are invented for
  aggregated data; the History row shows *aggregated daily coding total* and the UI lists it as a
  read-only Hackatime row.
- The Hackatime project snapshot (`hackatime_projects`) stores all-time seconds per project name +
  languages. `PUT /api/focus/hackatime/projects/mapping` stores a user-confirmed link from a
  Hackatime project to a LittleHome project (`hackatime_project_links`). Nothing is matched
  automatically. Imported daily rows are not attached to a project (their `project_id` is NULL), so
  linking a Hackatime project cannot double count: a project page shows tracked entries +
  confirmed Hackatime all-time totals separately and as a combined total.
- Manual edits cannot touch Hackatime rows: `PATCH/DELETE /api/focus/entries/:id` refuses entries
  with `source='hackatime'` (409/403 in the service layer) and the UI hides edit/delete.
- Disconnect deletes the token, imported Hackatime rows, the snapshot and recent heartbeats, but
  keeps confirmed project matches and all timer/manual entries.
- Timezone: day keys are computed with `Intl.DateTimeFormat` in `LITTLEHOME_TIMEZONE`
  (Europe/Amsterdam), so DST changes and local midnight boundaries are handled. Analytics group by
  `entry_date`; *previous period* is the same number of days directly before the range (not aligned
  to calendar months).

### Synchronization behaviour

- Scheduler in `server/index.ts`: first tick 60 s after start, then every 10 min (unref'd timer).
  Due accounts are connected accounts with auto-sync on (`settings.focus.hackatimeAutoSync`, default
  on) whose `last_success_at` is older than `HACKATIME_SYNC_INTERVAL_MINUTES` (default 180, min 15)
  or whose `next_retry_at` has passed. It does not poll when nothing is due.
- Sync window: first sync loads `today-(backfill-1) .. today` (default 90 days); later syncs load
  `min(lastSuccessDay-1, today-13) .. today`, clamped to the backfill window, and `POST
  /api/focus/hackatime/sync {older:true}` (button *Load older history*) extends from `history_start`
  one more backfill window (floor: 3 years).
- Errors: `auth` (401/403 or invalid refresh) sets `needs_reauth` and shows *Reconnect*; `rate_limit`
  (429) stores the error and retries after `Retry-After` (or 15 min); HTTP/network errors use
  exponential backoff (5 min, 10 min, 20 min … capped at 6 h) tracked in `next_retry_at`; each
  consecutive failure is counted. The last error is shown in Settings and a *stale data* note appears
  when the last successful sync is older than twice the interval or after repeated failures.
- `POST /api/focus/hackatime/sync` runs a manual sync now (with the same error handling) and returns
  the fresh status; `GET /api/focus/hackatime/status` reports connection, last attempt, last success,
  next retry, stale and `needsReauth`.
- Daily and weekly summaries (tracked time, coding time, averages, category/project breakdowns) come
  from `GET /api/focus/overview` and `GET /api/focus/analytics?view=daily|weekly|monthly|custom`
  and from the dashboard widgets; nothing is computed from fake timers.

### Analytics API

`GET /api/focus/analytics?view=weekly` (also `view=week`), `view=monthly` (`month=YYYY-MM`),
`view=daily&date=YYYY-MM-DD`, or `from=YYYY-MM-DD&to=YYYY-MM-DD` for historical ranges. Response:
`{from,to,timezone,days,hasData,totals:{seconds,codingSeconds,nonCodingSeconds,entryCount,activeDays,
averagePerDaySeconds,sources:{manual,timer,hackatime}},previous:{...},byCategory,byProject,byDay,timeline,
hackatime:{status,projects,languages,recentHeartbeats}}`. `timeline` only contains entries with real
start and end times. Coding seconds include Hackatime rows; the UI labels aggregated rows as such
and never invents sessions.

### Focus & Time API routes

| Method & path | Purpose |
| --- | --- |
| `GET /api/focus/categories`, `POST /api/focus/categories`, `PATCH/DELETE /api/focus/categories/:id` | list, create, update, delete categories (system Coding is protected) |
| `GET /api/focus/timer`, `POST /api/focus/timer/start`, `PATCH /api/focus/timer`, `POST /api/focus/timer/pause|resume|finish|leave`, `DELETE /api/focus/timer` | active timer state and lifecycle (all return `{timer, serverNow}` plus `entry`/`action`) |
| `GET /api/focus/entries` (`from,to,categoryId,projectId,goalId,source,q,limit,offset`), `POST /api/focus/entries`, `PATCH/DELETE /api/focus/entries/:id` | history and manual entries (Hackatime rows are read-only) |
| `GET /api/focus/analytics`, `GET /api/focus/overview` | analytics and dashboard summary |
| `GET /api/focus/projects/:id/time`, `GET /api/focus/goals/:id/time` | per-project and per-goal time panels |
| `GET /api/focus/hackatime/status`, `GET /api/focus/hackatime/connect`, `POST /api/focus/hackatime/sync`, `POST /api/focus/hackatime/disconnect` | connection state, OAuth start URL, sync, disconnect |
| `GET /api/focus/hackatime/projects`, `PUT /api/focus/hackatime/projects/mapping` | Hackatime project snapshot and user-confirmed project mapping |
| `GET /api/focus/hackatime/callback` | public OAuth callback (verified through single-use state, redirects to `/settings?hackatime=...`) |

---

## 9. Testing

```bash
npm test
```

Result at the time of writing: **56 tests pass** in 4 files (`tests/api.test.ts` 24, `tests/calendar.test.ts` 7,
`tests/focus.test.ts` 15, `tests/hackatime.test.ts` 10), each test on a fresh temporary database and
data directory. `tests/hackatime.test.ts` starts a local HTTP stub that imitates the documented
Hackatime OAuth + API responses; no real Hackatime account or history is used.

Covered by automated tests:
- auth: setup required, password rules, session cookie, logout, password change invalidates other sessions, 401s;
- journal: create/PATCH autosave, sanitising, drafts, search, tag filter, archive, delete, guided check-in → entry, prompts;
- goals: milestone progress, auto-complete, auto-achievement (no duplicates), automation switch, task-driven progress;
- resolutions: year collections, carry-over, review save/read;
- projects/tasks: progress from tasks, subtasks, archive, deletion keeps tasks, achievement on finish;
- habits: forgiving streak (today open), toggle, calendar length, weekly target, custom weekdays, log editing;
- notes: wiki links, backlinks, related by tags, pin ordering, search/category;
- books: progress, started/finished dates, quotes; people: dates, memories, linked journal via memory; memories/achievements/wishlist CRUD;
- links both ways, search across modules, file upload/serve/delete + type rejection, dashboard validation, stats, retrospectives, export → import merge/replace, backups + traversal rejection, input validation, cross-origin write rejection;
- calendar with a local stub of the real calendar API: session status, device+ICS merge without duplicates, links, read-only refusal (501), create/edit/delete through `/api/storage`, external event protection, wrong password error, input validation;
- focus (`tests/focus.test.ts`): timezone + DST day keys, default and custom categories, timer start/pause/resume/finish/discard, elapsed-time maths with pauses, one-active-timer rule, leave preference, timer persistence across a server restart, manual entries (duration and start/end, validation, filters/search, edit/delete), Hackatime rows read-only, daily/weekly/monthly/custom analytics and previous-period comparison (including `view=weekly`/`view=monthly` aliases), overview, dashboard widget list, search/relations/stats integration, export/import;
- Hackatime (`tests/hackatime.test.ts`, local stub): authorize URL with PKCE S256 + state + `profile read` scopes (no `api_keys`), callback token exchange, token never exposed by status/UI payloads, invalid/expired/replayed state and denied callback, unconfigured server, idempotent repeated sync, updated and removed daily totals, mapping + project totals, 401/429/500/network errors with `needs_reauth`/Retry-After/backoff and recovery, auto-sync preference and due logic, older-history backfill, disconnect cleanup.

Manual browser QA (local preview browser against the QA server, real data seeded through the API):
- every route rendered with real data and no horizontal overflow at 1440 px and 390 px; mobile drawer opens;
- journal editor loads saved HTML and autosave persisted an edit (verified through the API);
- guided check-in created an entry from the UI; quick capture created a task; search palette returned cross-module results;
- habits toggle updated the day counter; calendar event details modal and view switch work with the live `calendar.f1nn.me` feed (real events were returned);
- dashboard customize mode: add widget, remove widget with confirmation (cancel keeps it), layout persisted;
- forms for memory, achievement, person, book, wishlist, goal, project and task quick add created records.

Not verified visually: pixel-level screenshot review was not possible because the preview window was
not drawn in this session; drag-and-drop gestures, the notification permission prompt and the
calendar write buttons were verified by API tests, not by pointer interaction.

Also run: `npm run typecheck` (server + web, clean) and `npm run build` (clean).

Deployment checks on the Pi (production build, synthetic data in a temporary data directory; the
production data directory was not touched):

- the user systemd service starts, listens on `127.0.0.1:8787` only, and `GET /api/health` returns 200;
- `POST /api/auth/setup` with `X-Forwarded-For` or `CF-Connecting-IP` returns 403 and creates nothing;
  a direct loopback request returns 201, so the SSH-tunnel setup path works;
- login, logout, and 401 after logout work; sessions, journal entries and an uploaded PNG all
  survive an application restart; the file needs auth (401 without the cookie) and its bytes match;
- an unsupported upload type is rejected (415);
- the calendar integration returns `reachable: true`, `writable: false` and 80 real events from
  `calendar.f1nn.me`;
- `kill -9` on the process: systemd restarted it (`Restart=always`) and health returned 200 again;
- the backup service ran successfully (database snapshot + uploads archive in `backups/`), and the
  restore CLI was tested in a throwaway folder;
- `calendar.f1nn.me` stayed operational (page 200, `/api/session` 200, ICS 200; its proxy was not
  restarted).

Not verified on the Pi: the public HTTPS URL (the Cloudflare public hostname is still to be added in
the dashboard), production first-run setup (left for the owner), and a physical reboot.

---

## 10. Honest limitations

- **Single account.** The schema carries `user_id` and the auth layer is complete, but first-run
  setup creates the only account and there is no sign-up screen for more users. It is built for one
  person's private instance.
- **Calendar is read-only by default.** Creating, editing and deleting events needs
  `CALENDAR_APP_PASSWORD`. Only local events can be changed; Google/external events and calendar
  tasks are read-only by design. Imported holidays that the calendar API returns with
  `allDay: false` are shown as all-day when their start and end are whole-day UTC-midnight
  boundaries; other events appear with the times the API gives. The device feed only covers the
  next 62 days; older ranges come from the ICS export (local events only).
- **Installable app and reminders:** LittleHome is a PWA (web app manifest, icons and service worker).
  You can install it from the browser on a phone or desktop; it opens full screen. The service worker
  caches only static assets and the app shell, never `/api` responses or uploads. Optional Web Push
  reminders (morning summary, evening nudge, Sunday weekly review) are sent by the server even when the
  site is closed. They need a registered device (permission granted once) and VAPID keys, which the
  server generates into `vapid.json` in the data folder on first use, or you can set
  `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`. On iPhone and iPad, push works only
  after adding LittleHome to the Home Screen (iOS 16.4+). Habit reminder times still use the
  browser Notification API and only fire while a tab is open. Real push delivery to a phone or
  desktop browser was not tested in this environment; server logic and endpoints are covered by tests.
- **AI** is optional and off by default. It needs an OpenAI-compatible endpoint; nothing works
  worse without it. AI suggestions are unverified text from that provider and never saved until you save them. Real provider calls were not exercised in this environment: tests use a local stub server for OpenAI and Open Library, so live provider behaviour (latency, model quality, rate limits) is unverified. Ask answers depend on retrieval quality; answers can still miss records that were not retrieved. Follow-up questions are limited to one per entry by design.
- **Book lookup** uses the public Open Library API; cover images load from covers.openlibrary.org in the browser. Results depend on that service and need network access from the server.
- **Themes:** Classic, Cozy Woodland, Cozy Rain, Forest, Hearthside, Moodscape, the custom theme
  editor and the random picker were checked in the local Chromium preview at desktop and mobile
  widths in light and dark mode, including persistence across reloads and no-repeat random picks.
  Moodscape's browser check used mocked journal and weather responses plus a controlled clock to
  verify the 10-minute hold and handoff, reload persistence, mood override, city lookup, sign-in
  scene and responsive layout. A second browser pass checked all 100 gallery cards and phase
  filters, the Current badge, light/dark gallery repaints, the Home status widget, mood-history
  chart, signal list, manual override line, empty-history state and mobile overflow. Checks were
  done from screenshots and DOM measurements; reduced-motion rendering is covered by CSS rules
  rather than a dedicated motion-emulation run.
- **Moodscape weather:** the server's `/api/weather` route uses ipwho.is for approximate connection
  location, Open-Meteo geocoding for city search and Open-Meteo for current conditions. Those public
  services may be unavailable or rate-limited; the route then returns HTTP 200 with
  `{ available: false }` and Moodscape keeps working with weather treated as unknown. The sandbox
  could reach ipwho.is but Open-Meteo was rate-limited, so live weather values were verified with
  mocked browser responses rather than a live upstream forecast. Moodscape does not send mood,
  journal text or precise location to those services.
- **Backups** on the Pi are automatic: a daily systemd timer at 03:30 keeps 30 days of database snapshots and 14 days of uploads archives in the data folder. Elsewhere backups are manual (button/CLI). Off-site copies are not configured.
- **Search** is case-insensitive substring matching per module (no fuzzy ranking or stemming).
- **Habit statistics:** daily streaks skip a still-open today. Weekly habits count weeks where the
  weekly target was met. Custom-weekday habits count a day as scheduled in the streak; completion
  percentages for weekly/custom habits use the same 12-week window and are approximate.
- **Import** is intended for exports from LittleHome itself (not third-party formats). Replace mode
  overwrites the current user's records with the file contents; make a backup first.
- **Kanban drag-and-drop** is implemented with dnd-kit and also offers move buttons on each card;
  reorder via drag on touch devices was not exercised in this environment.
- **Focus & Time / Hackatime limits:** Hackatime is imported as **one aggregated row per local day** (from `total_seconds`), with no invented start/end times. Per-project figures from Hackatime are **all-time** totals only (the documented API has no per-day or per-project daily breakdown), and languages are only known per project — there is no per-language seconds figure, so the UI says so rather than estimating. The project page therefore shows *tracked entries* (timer + manual) separately from *linked Hackatime all-time totals* and their combined total; analytics by project counts only tracked entries. Recent heartbeats shown under *Recent coding activity* are raw Hackatime heartbeats from the last few days, not sessions. Hackatime OAuth needs a manually created OAuth app (section 8); automated tests use a local stub, and the real Hackatime API could not be exercised in this environment. Background sync runs inside the single Node process (first run 60 s after start, checked every 10 min); if the process is stopped, syncing pauses until it is back. *Export* includes `time_categories` and `time_entries` (manual/timer rows); Hackatime tables (tokens, snapshot, heartbeats) and imported Hackatime rows are deliberately not exported, and repeating Hackatime sync after import restores them. Browser QA of the Focus & Time UI used DOM-triggered clicks and accessibility checks because the preview window could not be screenshotted; no pixel-level visual review was done.
- **Email/password reset** does not exist: there is no mail server. Password changes happen in Settings.
- Not containerised. Production runs as a user-level systemd service on the Raspberry Pi behind the existing Cloudflare Tunnel. The `home.f1nn.me` public hostname and DNS record are a manual Cloudflare dashboard step (section 4); the Pi has no Cloudflare API token. A physical reboot test was not performed because rebooting would disrupt other services on the Pi; startup at boot relies on lingering plus the enabled user unit. The production account has not been created by the deployer: first-run setup is local-only and must be done by the owner over an SSH tunnel.
