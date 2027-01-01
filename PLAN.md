# LittleHome — design and implementation plan

This is the plan written during development: architecture decisions, data model, relationships,
API contracts, navigation, design tokens and the module plan. The README describes the finished
system; this file records the design it was built from.

## 1. Investigation summary

- **Existing calendar** (`/home/finn/Documents/Apps/personal-calendar`): Node/Express + React app with
  device feed `GET /api/v1/calendar?days=N` (public, 1..62 days, Europe/Amsterdam, returns
  `{version, generatedAt, timezone, range, events:[{id,title,start,end,allDay,date,color,category?,source?,origin}]}`;
  due tasks appear as `id:"task:<id>"`), public `GET /api/calendar.ics` (local events),
  `GET /api/session` → `{required:true, unlocked:false}`, `GET/PUT /api/storage` locked by
  `APP_PASSWORD` (unlock via `POST /api/unlock` with `{password}`; storage is `{events, tasks, feedUrl}`;
  local event shape `{id,title,description?,start,end,color,source?,category?,taskId?}`, ids `ev-…`).
  `/api/v1/tasks` and `/api/google/*` are not usable from outside. Verified live against
  `https://calendar.f1nn.me`.
- **Environment:** Linux (Fedora KDE), Node 22, npm 10. Existing apps live in `/home/finn/Documents/Apps`
  and are served through an existing reverse proxy. A single-process web app with a local SQLite
  file is the simplest robust fit and needs no new infrastructure.
- **Design inspiration:** terra.hackclub.com — earthy minimalism, calm spacing, serif display
  headings, soft papers. LittleHome translates this into sage/forest/moss greens, cream, beige,
  wood brown and muted earthy greys, with Fraunces (display) and Karla (body) via `@fontsource`.

## 2. Architecture

- One npm package, two halves:
  - `server/` — Express 5, better-sqlite3, Zod, multer, bcryptjs, cookie sessions. TypeScript compiled with `tsc -p tsconfig.server.json` to `dist-server/`.
  - `web/` — React 19, Vite 7, react-router-dom 7, lucide-react, marked + DOMPurify, @dnd-kit. Built to `web/dist`, served by the API server with an SPA fallback.
- Dev: `concurrently` runs `tsx watch server/index.ts` (8787) and Vite (5173, proxies `/api`).
- Auth: first-run `POST /api/auth/setup` (username + password ≥ 8, bcrypt). Opaque 32-byte session
  token, SHA-256 hashed in `sessions`, httpOnly SameSite=Lax cookie `lh_session` (30 days,
  `Secure` when `COOKIE_SECURE`/HTTPS). Same-origin check on all mutations. First authenticated
  `/api` call seeds prompts, default dashboard and default settings once (`seededUser`).
- Files: uploads in `data/uploads/` with allow-listed MIME types, images/video/audio/pdf/text; 40 MB limit.
- Frontend data flow: `api()` fetch wrapper JSON, `useFetch()` hook reloads on window event
  `lh:refresh`; 401 dispatches `lh:unauthorized` → auth context shows login.

## 3. Data model

Generic connectivity tables (every item type: `journal | goal | project | task | habit | memory |
achievement | note | book | person | wishlist | event`):

- `tags(id, user_id, name)` + `taggings(tag_id, item_type, item_id)`
- `relations(id, user_id, source_type, source_id, target_type, target_id, kind, created_at)` — one
  row per link, read both ways
- `attachments(id, user_id, item_type, item_id, filename, stored_name, mime, size, created_at)`
- `calendar_links(id, user_id, event_id, event_title, project_id, goal_id, task_id, note, created_at)`
- `note_links(note_id, target_note_id)` derived from `[[Title]]`
- `activity_log(user_id, item_type, item_id, action, created_at)`

Module tables:

- `journal_entries`: title, content_html, content_text, entry_date, mode (`free|guided`), mood, is_draft, archived_at, timestamps
- `prompts`: text, category (`daily|weekly|general`), builtin, active, sort
- `goals`: title, description, type (`short|long|monthly|resolution`), category, status (`active|paused|completed|archived`), progress_mode (`manual|milestones|tasks`), progress, start_date, target_date, completed_at, resolution_year, carried_from_goal_id, carried_to_year, sort
- `milestones(goal_id, title, completed, completed_at, sort)`
- `projects`: name, description, color, status (`active|paused|completed|archived`), start_date, due_date, completed_at, archived_at
- `tasks`: title, notes, project_id, priority (`low|medium|high`), status (`todo|doing|done`), due_date, completed_at, sort, created_at
- `subtasks(task_id, title, completed, sort)`
- `habits`: name, description, icon, color, frequency (`daily|weekly|custom`), target_per_period, weekdays (JSON), remind_at, archived_at
- `habit_logs(habit_id, date, count)` unique per day
- `memories`: title, description, date, location
- `achievements`: title, description, date, category, icon, source (`manual|auto`), source_ref
- `notes`: title, content (markdown), category, pinned, archived_at
- `books`: title, author, status (`want|reading|finished|abandoned`), total_pages, current_page, rating, review, started_at, finished_at, cover_url, tags
- `book_notes(book_id, kind quote|note, content, page)`
- `people`: name, relationship, description, notes, contact (JSON); `person_dates(person_id, label, date, recurring)`
- `wishlist_items`: name, description, url, image, price, priority, kind (`product|experience`), category, status (`wanted|planned|acquired|dropped`), purchased_at
- `dashboard_widgets`: type, size (`sm|md|lg`), title, position, config
- `retrospectives`: period (`month|year`), key (`YYYY-MM` / `YYYY`), reflection
- `settings(user_id, key, value)` JSON per key: `automation`, `journal`, `calendarPrefs`, `ai`, `focus` (`leaveAction`, `hackatimeAutoSync`)

Focus & Time (migration 2 in `server/db.ts`):

- `time_categories`: name (unique per user, case-insensitive), icon, color, description, `system_key` (e.g. `coding` for the default Hackatime category, protected from deletion/rename of key), sort_order
- `time_entries`: title, category, `entry_date` (local day key), `start_at`/`end_at` (nullable), `duration_seconds`, `source` (`manual|timer|hackatime`), description, `project_id` (nullable, single project), `hackatime_project`, `source_key` (unique per user → idempotent imports), timestamps. Goals via `relations` (`source_type='time'`, `target_type='goal'`, `kind='tracked_for'`); tags via shared `taggings` (`item_type='time'`)
- `focus_timers`: one row per user (unique index → no duplicate active timers), title, category, project, `goal_ids` JSON, description, `started_at`, `paused_at`, `paused_seconds`, `status` (`running|paused`); elapsed is always derived on the server from timestamps
- `hackatime_accounts`: access token (server-side only), scope, account id/label, connected/last sync/last success timestamps, `last_error`, `needs_reauth`, `streak_days`, `history_start`, `sync_from`, `consecutive_failures`, `next_retry_at`
- `hackatime_oauth_states`: single-use OAuth state + PKCE verifier + redirect URI, 10 min expiry
- `hackatime_projects`: snapshot of Hackatime projects (all-time `total_seconds`, languages JSON, archived flag)
- `hackatime_project_links`: user-confirmed Hackatime project → LittleHome project mapping (kept on disconnect)
- `hackatime_heartbeats`: recent raw heartbeats (deduped by `hackatime_id`) for the recent-activity list
- Default categories seeded on first Focus & Time use: Coding, Studying, Reading, Game development, Creative work, Exercise, Personal, Other

Migrations: `MIGRATIONS[]` in `server/db.ts`, applied in a transaction, tracked with `PRAGMA user_version`.

## 4. Relationship examples (all through the generic model)

- journal entry → project / goal / memory / person (link picker on every editor)
- project → goal, note, memory, journal, achievement; goal → project, task, journal
- memory → person; journal → memory; person detail also lists journal entries reached through shared memories
- book → note; note ↔ note via `[[wiki links]]` (backlinks + related by tags)
- achievement auto-created with relation to its goal/project
- calendar event (id kept by the calendar app) → project / goal / task + note in `calendar_links`

## 5. API contracts

Conventions: JSON; lists `{items, total}`; single `{item}`; mutations return the fresh item; errors
`{error: "message"}` with 400 validation / 401 auth / 403 origin or forbidden / 404 / 409 / 415
unsupported file / 501 calendar write not configured / 502 calendar unreachable. HTTP methods:
GET read, POST create/action, PATCH partial update, PUT replace-style (settings, logs, dashboard,
links, retrospectives, calendar links), DELETE remove.

| Base | Routes |
| --- | --- |
| `/api/auth` | `GET /me`, `POST /setup`, `POST /login`, `POST /logout`, `POST /password` |
| `/api/journal` | `GET/POST /entries`, `GET/PATCH/DELETE /entries/:id`, `POST /entries/:id/archive`, `POST /entries/:id/restore`, `GET/POST /prompts`, `PATCH/DELETE /prompts/:id`, `POST /guided` |
| `/api/goals` | `GET/POST /`, `GET/PATCH/DELETE /:id`, `POST /:id/complete`, `POST /:id/reopen`, `POST /:id/milestones`, `PATCH/DELETE /:id/milestones/:mid`, `POST /:id/links` (task links) |
| `/api/resolutions` | `GET /` (year collections), `POST /carry-over {fromYear,toYear}`, `GET/PUT /review` |
| `/api/projects` | `GET/POST /`, `GET/PATCH/DELETE /:id`, `POST /:id/archive` |
| `/api/tasks` | `GET /` (filters: q, status, projectId, dueBefore, priority), `POST /`, `GET/PATCH/DELETE /:id` |
| `/api/habits` | `GET/POST /`, `GET/PATCH/DELETE /:id`, `POST /:id/toggle`, `PUT /:id/logs`, `POST /:id/archive` |
| `/api/notes` | `GET/POST /`, `GET/PATCH/DELETE /:id`, `GET /:id/related` etc. (backlinks/related included in detail) |
| `/api/books` | `GET/POST /`, `GET/PATCH/DELETE /:id`, `POST /:id/notes`, `PATCH/DELETE /:id/notes/:nid` |
| `/api/people` | `GET/POST /`, `GET/PATCH/DELETE /:id`, `POST /:id/dates`, `DELETE /:id/dates/:did` |
| `/api/memories`, `/api/achievements`, `/api/wishlist` | `GET/POST /`, `GET/PATCH/DELETE /:id` |
| `/api/calendar` | `GET /status`, `GET /events?from&to`, `POST /events`, `PATCH/DELETE /events/:eventId`, `PUT /links/:eventId` |
| `/api/files` | `POST /` (multipart `file`, optional itemType/itemId), `GET /:id`, `PATCH /:id` (rebind), `DELETE /:id` |
| `/api/links` | `GET /?type&id` (both directions), `POST /`, `DELETE /:id`, `GET /picker?type&q` |
| `/api` (system) | `GET /tags`, `GET/PUT /dashboard`, `GET/PUT /settings`, `GET /search?q`, `GET /stats/overview`, `GET/PUT /retrospectives`, `GET /export`, `POST /import {mode, data}`, `GET/POST /backups`, `GET /backups/:name/download`, `DELETE /backups/:name`, `GET /ai/status`, `POST /ai` |
| `/api/focus` | `GET/POST /categories`, `PATCH/DELETE /categories/:id`, `GET /timer`, `POST /timer/start`, `PATCH /timer`, `POST /timer/pause|resume|finish|leave`, `DELETE /timer`, `GET/POST /entries`, `PATCH/DELETE /entries/:id`, `GET /analytics` (`view=daily|weekly|monthly|custom`, `from/to`, `month`), `GET /overview`, `GET /projects/:id/time`, `GET /goals/:id/time`, `GET /hackatime/status`, `GET /hackatime/connect`, `POST /hackatime/sync`, `POST /hackatime/disconnect`, `GET /hackatime/projects`, `PUT /hackatime/projects/mapping`, public `GET /hackatime/callback` |

Auto-behaviour: goal progress derived from milestones or linked tasks when `progressMode` says so;
completing a goal creates an achievement (if enabled) and is idempotent; carrying resolutions over
copies unfinished ones to the target year, resets progress and milestones, and marks the source
`carried_to_year`.

## 6. Navigation

Sidebar (desktop) / drawer (≤ 900 px):

- Home
- **Daily:** Journal, Habits, Calendar, Focus & Time
- **Plans:** Goals & Resolutions, Projects, Tasks
- **Life:** Memories, Achievements, Reading, People, Wishlist
- **Mind:** Notes
- **Insights:** Statistics
- Footer: Settings, theme toggle, sign out

Top bar: page title, search button (`⌘/Ctrl+K` or `/`), Capture button (quick capture).
Routes: `/`, `/journal`, `/journal/new`, `/journal/guided`, `/journal/:id`, `/goals`, `/projects`,
`/projects/:id`, `/tasks`, `/calendar`, `/habits`, `/focus` (`?tab=timer|history|analytics|categories`,
`&project=`, `&goal=`, `&entry=`), `/memories`, `/achievements`, `/notes`, `/notes/:id`, `/books`,
`/people`, `/wishlist`, `/insights`, `/settings`.

## 7. Design tokens

CSS custom properties in `web/src/styles.css`:

- Surfaces: `--bg` warm cream (`#f4efe3`-family), `--surface` paper, `--surface-2`, `--surface-3`,
  subtle `--border`/`--border-strong`.
- Greens: `--forest` (primary), `--forest-deep`, `--sage`, `--sage-soft`, `--moss`, `--moss-soft`.
- Earth: `--wood`, `--wood-soft`, `--clay`, `--gold`, `--plum`, `--stone` (habit/project colours).
- Text: `--text`, `--text-soft`, `--muted`, `--faint`; feedback `--danger`, `--success`, `--warn`.
- Dark theme via `[data-theme='dark']`: deep warm green surfaces, lighter greens for contrast;
  choice stored in `localStorage` as preference only (`lh_theme`: light / dark / system).
- Type: `--font-display: 'Fraunces'` for headings (h1, widget titles, brand), `--font-body: 'Karla'`.
- Shape: `--radius` 14px cards, soft shadows, no glassmorphism; botanical accents kept subtle (brand
  leaf mark, soft sage highlights).

Reusable components (`web/src/ui.tsx`): PageHeader, Loading, ErrorBanner, EmptyState, Progress,
Modal, ConfirmProvider/useConfirm, Field, TagInput, LinksEditor, AttachmentsEditor, MoodPicker,
Stars, SavedBadge, SearchInput, DeleteButton. Plus Markdown, RichTextEditor, QuickCapture,
SearchPalette, TaskModal.

## 8. Module plan (all implemented)

1. Foundation: db/migrations, auth, core relations/tags, files, settings, dashboard, search, stats, export/import/backups → build + run.
2. Dashboard with widget registry, default 8 widgets, dnd-kit sortable, resize/rename/remove, customize mode.
3. Journal free-form (rich text, autosave, drafts, archive, attachments, links) and guided check-ins/prompts.
4. Goals + resolutions (milestones, carry-over, reviews) with automation hooks.
5. Projects & tasks (list/kanban, subtasks, priorities, archive, quick add on Tasks page).
6. Calendar integration (real feed + ICS, month/week/day, links, optional write-through).
7. Habits (schedules, forgiving streaks, heatmap, log editor, reminder notifications).
8. Memories, achievements, wishlist.
9. Notes (markdown, wiki links, backlinks, related, AI connections).
10. Books, people.
11. Insights + retrospectives (stats cards, bar chart, monthly/yearly pages, reflections, AI draft).
12. Settings (automation, check-ins, calendar, AI, theme, export/import, backups, password).
13. Quick capture (8 types) and global search palette from anywhere.
14. Tests (Vitest + Supertest, mocked calendar stub), browser QA, docs.
15. Focus & Time + Hackatime: time categories, focus timer state machine, manual entries, analytics
    (daily/weekly/monthly/custom, previous-period comparison), 9 dashboard widgets, project/goal time
    panels with preselect start links, global search and relations, Hackatime OAuth (PKCE, state,
    `profile read` scopes) + idempotent daily import + project snapshot + user-confirmed mapping +
    background sync with retry/backoff, export/import for time tables, automated tests with a local
    Hackatime stub, browser QA, docs.

## 9. Decisions and trade-offs

- **Calendar is read-through, never duplicated.** Optional write-through only with the calendar's
  own password and only for local events; ICS fallback covers ranges beyond the 62-day feed.
- **One cozy account.** Multi-user columns exist but there is no public sign-up; it is a private home.
- **Forgiving habits.** Missing days should not wipe progress; today counts as open until done.
- **Automation is opt-out and never destructive.** Archiving instead of deleting; achievements
  idempotent via `source_ref`.
- **AI optional.** Endpoint-agnostic OpenAI-compatible chat completions through the server only.
- **No fabricated data.** Empty states explain what to add; dashboards and statistics only count
  what the user actually recorded. First-run seeds only prompts/dashboard/defaults.
- **Time is stored as timestamps and provenance.** The focus timer keeps `started_at`/`paused_at`/
  `paused_seconds` and the server computes elapsed time, so refreshes and restarts do not corrupt a
  session. Hackatime time is imported as one aggregated row per local day keyed by
  `source_key='hackatime:day:<YYYY-MM-DD>'` (unique index → idempotent re-sync), never as invented
  sessions, and imported rows are read-only. Per-project Hackatime totals are all-time only and
  must be matched to LittleHome projects by the user (no name-based auto-merge); daily imported rows
  have no project so the two figures cannot double count.
- **Analytics only group by local day.** `entry_date` is derived with `Intl.DateTimeFormat` in
  `LITTLEHOME_TIMEZONE` (default Europe/Amsterdam) so DST and midnight boundaries are correct.
  Previous periods are equal-length ranges directly before the selected range; the UI states the
  exact dates compared.
