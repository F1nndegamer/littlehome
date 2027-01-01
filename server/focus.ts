/**
 * Focus & Time: timezone helpers, categories, timer, manual/imported entries,
 * project/goal links and analytics.
 *
 * All stored durations are seconds. Timestamps are ISO 8601 UTC strings.
 * `entry_date` is the local calendar day in the user's timezone (Europe/Amsterdam
 * by default, override with LITTLEHOME_TIMEZONE).
 */
import { HttpError } from './util.js';
import type { DB } from './db.js';
import { id, nowIso, parseJson } from './util.js';
import { addRelation, getRelations, getTags, logActivity, setTags } from './core.js';

// ------------------------------------------------------------ timezone helpers

export function userTimezone(): string {
  return process.env.LITTLEHOME_TIMEZONE || 'Europe/Amsterdam';
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function zonedParts(date: Date, timeZone: string): ZonedParts {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const out: Record<string, string> = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = p.value;
  }
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour),
    minute: Number(out.minute),
    second: Number(out.second),
  };
}

/** Local calendar date (YYYY-MM-DD) of an instant in the given timezone. */
export function dateInTz(input: Date | string, timeZone: string = userTimezone()): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Invalid date');
  const p = zonedParts(d, timeZone);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** Today's local date in the user's timezone. */
export function todayInTz(now: Date = new Date(), timeZone: string = userTimezone()): string {
  return dateInTz(now, timeZone);
}

/** Pure calendar-day arithmetic on YYYY-MM-DD keys. */
export function addDaysKey(dateStr: string, n: number): string {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/** Whole days from a to b (b - a), using calendar dates only. */
export function diffDays(a: string, b: string): number {
  const [ay, am, ad] = a.slice(0, 10).split('-').map(Number);
  const [by, bm, bd] = b.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** UTC instant of local midnight at the start of a calendar day in the timezone. */
export function zonedDayStartUtc(dateStr: string, timeZone: string = userTimezone()): Date {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  const desired = Date.UTC(y, m - 1, d, 0, 0, 0);
  let guess = new Date(desired);
  // Two passes handle DST offsets, including days with 23 or 25 hours.
  for (let i = 0; i < 4; i++) {
    const p = zonedParts(guess, timeZone);
    const actualLocalAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = desired - actualLocalAsUtc;
    if (diff === 0) break;
    guess = new Date(guess.getTime() + diff);
  }
  return guess;
}

/** [start, end) UTC instants for a local calendar day. */
export function zonedDayRangeUtc(dateStr: string, timeZone: string = userTimezone()): { start: Date; end: Date } {
  const start = zonedDayStartUtc(dateStr, timeZone);
  const next = addDaysKey(dateStr, 1);
  const end = zonedDayStartUtc(next, timeZone);
  return { start, end };
}

/** Validate a YYYY-MM-DD date key (real calendar date). */
export function isDateKey(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Monday-based week range that contains the given date. */
export function weekRange(dateStr: string): { from: string; to: string } {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0 = Sunday
  const back = (dow + 6) % 7;
  const from = addDaysKey(dateStr, -back);
  return { from, to: addDaysKey(from, 6) };
}

/** Month range (YYYY-MM or date within the month). */
export function monthRange(monthKey: string): { from: string; to: string } {
  const [y, m] = monthKey.slice(0, 7).split('-').map(Number);
  const from = `${y}-${pad2(m)}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from, to: `${y}-${pad2(m)}-${pad2(lastDay)}` };
}

export function isoOrNull(v: unknown): string | null {
  if (typeof v !== 'string' || v.trim() === '') return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Invalid date/time');
  return d.toISOString();
}

// ------------------------------------------------------------------ categories

export const CATEGORY_COLORS = ['sage', 'forest', 'moss', 'clay', 'wood', 'stone', 'gold', 'plum'] as const;

export interface CategorySeed {
  systemKey: string | null;
  name: string;
  icon: string;
  color: string;
  description: string;
}

export const DEFAULT_CATEGORIES: CategorySeed[] = [
  { systemKey: 'coding', name: 'Coding', icon: 'code', color: 'forest', description: 'Writing code — including time imported from Hackatime.' },
  { systemKey: null, name: 'Studying', icon: 'book-open', color: 'gold', description: 'Courses, lessons and revision.' },
  { systemKey: null, name: 'Reading', icon: 'library', color: 'wood', description: 'Books, articles and long reads.' },
  { systemKey: null, name: 'Game development', icon: 'gamepad-2', color: 'plum', description: 'Designing and building games.' },
  { systemKey: null, name: 'Creative work', icon: 'palette', color: 'clay', description: 'Drawing, writing, music and making things.' },
  { systemKey: null, name: 'Exercise', icon: 'dumbbell', color: 'moss', description: 'Movement, sports and training.' },
  { systemKey: null, name: 'Personal', icon: 'heart', color: 'sage', description: 'Errands, admin and everyday life.' },
  { systemKey: null, name: 'Other', icon: 'clock', color: 'stone', description: 'Anything that does not fit elsewhere.' },
];

export const CATEGORY_ICONS = [
  'code', 'book-open', 'library', 'gamepad-2', 'palette', 'dumbbell', 'heart', 'clock',
  'briefcase', 'music', 'pen-line', 'languages', 'flask-conical', 'leaf', 'sparkles', 'compass',
] as const;

export interface CategoryView {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  systemKey: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export function mapCategory(row: Record<string, unknown>): CategoryView {
  return {
    id: row.id as string,
    name: row.name as string,
    icon: row.icon as string,
    color: row.color as string,
    description: row.description as string,
    systemKey: (row.system_key as string | null) ?? null,
    sortOrder: row.sort_order as number,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

/** Create the default categories for a user on first use, and make sure the system "coding" category exists. */
export function ensureCategories(db: DB, userId: string): void {
  const count = (db.prepare('SELECT COUNT(*) AS c FROM time_categories WHERE user_id = ?').get(userId) as { c: number }).c;
  const insert = db.prepare(
    `INSERT INTO time_categories (id, user_id, name, icon, color, description, system_key, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  if (count === 0) {
    const now = nowIso();
    db.transaction(() => {
      DEFAULT_CATEGORIES.forEach((c, i) => {
        insert.run(id(), userId, c.name, c.icon, c.color, c.description, c.systemKey, i, now, now);
      });
    })();
    return;
  }
  const coding = db.prepare('SELECT id FROM time_categories WHERE user_id = ? AND system_key = ?').get(userId, 'coding');
  if (!coding) {
    const now = nowIso();
    insert.run(id(), userId, 'Coding', 'code', 'forest', 'Writing code — including time imported from Hackatime.', 'coding', 0, now, now);
  }
}

export function codingCategory(db: DB, userId: string): CategoryView {
  ensureCategories(db, userId);
  const row = db.prepare('SELECT * FROM time_categories WHERE user_id = ? AND system_key = ?').get(userId, 'coding') as Record<string, unknown>;
  return mapCategory(row);
}

export function listCategories(db: DB, userId: string): CategoryView[] {
  ensureCategories(db, userId);
  return (
    db.prepare('SELECT * FROM time_categories WHERE user_id = ? ORDER BY sort_order, name').all(userId) as Record<string, unknown>[]
  ).map(mapCategory);
}

export function getCategory(db: DB, userId: string, categoryId: string): Record<string, unknown> {
  ensureCategories(db, userId);
  const row = db.prepare('SELECT * FROM time_categories WHERE id = ? AND user_id = ?').get(categoryId, userId) as
    | Record<string, unknown>
    | undefined;
  if (!row) throw new HttpError(400, 'Unknown activity category');
  return row;
}

export function createCategory(
  db: DB,
  userId: string,
  input: { name: string; icon?: string; color?: string; description?: string },
): CategoryView {
  ensureCategories(db, userId);
  const name = input.name.trim();
  if (!name) throw new HttpError(400, 'A category needs a name');
  const dup = db.prepare('SELECT id FROM time_categories WHERE user_id = ? AND name = ?').get(userId, name);
  if (dup) throw new HttpError(409, 'A category with that name already exists');
  const order = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM time_categories WHERE user_id = ?').get(userId) as { m: number }).m + 1;
  const cid = id();
  const now = nowIso();
  db.prepare(
    `INSERT INTO time_categories (id, user_id, name, icon, color, description, system_key, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
  ).run(cid, userId, name, input.icon ?? 'clock', input.color && (CATEGORY_COLORS as readonly string[]).includes(input.color) ? input.color : 'sage', input.description ?? '', order, now, now);
  return mapCategory(db.prepare('SELECT * FROM time_categories WHERE id = ?').get(cid) as Record<string, unknown>);
}

export function updateCategory(
  db: DB,
  userId: string,
  categoryId: string,
  input: { name?: string; icon?: string; color?: string; description?: string },
): CategoryView {
  const cur = getCategory(db, userId, categoryId);
  const sets: string[] = [];
  const args: unknown[] = [];
  const set = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new HttpError(400, 'A category needs a name');
    const dup = db.prepare('SELECT id FROM time_categories WHERE user_id = ? AND name = ? AND id <> ?').get(userId, name, categoryId);
    if (dup) throw new HttpError(409, 'A category with that name already exists');
    set('name', name);
  }
  if (input.icon !== undefined) set('icon', input.icon);
  if (input.color !== undefined) {
    if (!(CATEGORY_COLORS as readonly string[]).includes(input.color)) throw new HttpError(400, 'Unknown colour');
    set('color', input.color);
  }
  if (input.description !== undefined) set('description', input.description);
  set('updated_at', nowIso());
  db.prepare(`UPDATE time_categories SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...args, categoryId, userId);
  return mapCategory(db.prepare('SELECT * FROM time_categories WHERE id = ?').get(categoryId) as Record<string, unknown>);
}

export function deleteCategory(db: DB, userId: string, categoryId: string): void {
  const cur = getCategory(db, userId, categoryId);
  if (cur.system_key === 'coding') {
    throw new HttpError(409, 'The Coding category receives Hackatime imports and cannot be deleted. You can rename it or change its colour.');
  }
  const used = (db.prepare('SELECT COUNT(*) AS c FROM time_entries WHERE user_id = ? AND category_id = ?').get(userId, categoryId) as { c: number }).c;
  if (used > 0) throw new HttpError(409, `This category is used by ${used} time ${used === 1 ? 'entry' : 'entries'}. Move or delete those first.`);
  const timer = db.prepare('SELECT id FROM focus_timers WHERE user_id = ? AND category_id = ?').get(userId, categoryId);
  if (timer) throw new HttpError(409, 'An active focus session uses this category.');
  db.prepare('DELETE FROM time_categories WHERE id = ? AND user_id = ?').run(categoryId, userId);
}

// ------------------------------------------------------------------- validation

function requireProject(db: DB, userId: string, projectId: string | null | undefined): string | null {
  if (projectId === undefined || projectId === null || projectId === '') return null;
  const row = db.prepare('SELECT id FROM projects WHERE id = ? AND user_id = ?').get(projectId, userId);
  if (!row) throw new HttpError(400, 'Unknown project');
  return projectId;
}

function requireGoals(db: DB, userId: string, goalIds: unknown): string[] {
  if (!Array.isArray(goalIds)) return [];
  const out: string[] = [];
  for (const g of goalIds) {
    if (typeof g !== 'string' || !g) continue;
    const row = db.prepare('SELECT id FROM goals WHERE id = ? AND user_id = ?').get(g, userId);
    if (!row) throw new HttpError(400, 'Unknown goal');
    if (!out.includes(g)) out.push(g);
  }
  return out;
}

function goalIdsOfEntry(db: DB, entryId: string): { id: string; title: string }[] {
  return db
    .prepare(
      `SELECT g.id, g.title FROM relations r JOIN goals g ON g.id = r.target_id
       WHERE r.source_type = 'time' AND r.source_id = ? AND r.target_type = 'goal' AND r.kind = 'tracked_for'
       ORDER BY g.title`,
    )
    .all(entryId) as { id: string; title: string }[];
}

function syncEntryGoals(db: DB, userId: string, entryId: string, goalIds: string[]): void {
  db.prepare(
    `DELETE FROM relations WHERE user_id = ? AND source_type = 'time' AND source_id = ? AND target_type = 'goal' AND kind = 'tracked_for'`,
  ).run(userId, entryId);
  for (const g of goalIds) addRelation(db, userId, 'time', entryId, 'goal', g, 'tracked_for');
}

// ----------------------------------------------------------------------- timer

export interface TimerRow extends Record<string, unknown> {
  id: string;
  user_id: string;
  title: string;
  category_id: string;
  project_id: string | null;
  goal_ids: string;
  description: string;
  started_at: string;
  paused_at: string | null;
  paused_seconds: number;
  status: string;
  created_at: string;
  updated_at: string;
}

/** Elapsed milliseconds of a timer row at `now`, derived only from stored timestamps. */
export function timerElapsedMs(t: Pick<TimerRow, 'started_at' | 'paused_at' | 'paused_seconds'>, now: Date = new Date()): number {
  const start = Date.parse(t.started_at);
  const pausedAccum = Number(t.paused_seconds ?? 0) * 1000;
  const pausedAt = t.paused_at ? Date.parse(t.paused_at) : now.getTime();
  return Math.max(0, pausedAt - start - pausedAccum);
}

export function timerElapsedSeconds(t: Pick<TimerRow, 'started_at' | 'paused_at' | 'paused_seconds'>, now: Date = new Date()): number {
  return Math.floor(timerElapsedMs(t, now) / 1000);
}

function activeTimerRow(db: DB, userId: string): TimerRow | undefined {
  return db.prepare('SELECT * FROM focus_timers WHERE user_id = ?').get(userId) as TimerRow | undefined;
}

export function mapTimer(db: DB, row: TimerRow, now: Date = new Date()) {
  const cat = db.prepare('SELECT * FROM time_categories WHERE id = ?').get(row.category_id) as Record<string, unknown> | undefined;
  const project = row.project_id
    ? (db.prepare('SELECT id, name, color FROM projects WHERE id = ?').get(row.project_id) as { id: string; name: string; color: string } | undefined)
    : undefined;
  const goalIds = parseJson<string[]>(row.goal_ids, []);
  const goals = goalIds.length
    ? (db.prepare(`SELECT id, title FROM goals WHERE user_id = ? AND id IN (${goalIds.map(() => '?').join(',')})`).all(row.user_id, ...goalIds) as { id: string; title: string }[])
    : [];
  return {
    id: row.id,
    title: row.title,
    categoryId: row.category_id,
    category: cat ? mapCategory(cat) : null,
    projectId: row.project_id ?? null,
    project: project ?? null,
    goals,
    description: row.description,
    startedAt: row.started_at,
    pausedAt: row.paused_at ?? null,
    pausedSeconds: Number(row.paused_seconds ?? 0),
    status: row.status,
    elapsedSeconds: timerElapsedSeconds(row, now),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getActiveTimer(db: DB, userId: string, now: Date = new Date()) {
  const row = activeTimerRow(db, userId);
  return row ? mapTimer(db, row, now) : null;
}

export interface TimerInput {
  title?: string;
  categoryId?: string;
  projectId?: string | null;
  goalIds?: string[];
  description?: string;
}

export function startTimer(db: DB, userId: string, input: TimerInput, now: Date = new Date()) {
  ensureCategories(db, userId);
  if (!input.categoryId) throw new HttpError(400, 'Choose an activity for this session');
  getCategory(db, userId, input.categoryId);
  const projectId = requireProject(db, userId, input.projectId ?? null);
  const goalIds = requireGoals(db, userId, input.goalIds ?? []);
  const existing = activeTimerRow(db, userId);
  if (existing) throw new HttpError(409, 'You already have an active focus session. Finish or discard it first.');
  const tid = id();
  const nowStr = now.toISOString();
  try {
    db.prepare(
      `INSERT INTO focus_timers (id, user_id, title, category_id, project_id, goal_ids, description, started_at, paused_at, paused_seconds, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, 'running', ?, ?)`,
    ).run(tid, userId, (input.title ?? '').trim().slice(0, 200), input.categoryId, projectId, JSON.stringify(goalIds), (input.description ?? '').slice(0, 10000), nowStr, nowStr, nowStr);
  } catch (err) {
    // Unique index on user_id: a concurrent start created a timer first.
    if (String((err as Error).message).includes('UNIQUE')) {
      throw new HttpError(409, 'You already have an active focus session. Finish or discard it first.');
    }
    throw err;
  }
  logActivity(db, userId, 'time', tid, 'timer_started');
  return mapTimer(db, activeTimerRow(db, userId)!, now);
}

export function updateTimer(db: DB, userId: string, input: TimerInput, now: Date = new Date()) {
  const row = activeTimerRow(db, userId);
  if (!row) throw new HttpError(404, 'No active focus session');
  const sets: string[] = [];
  const args: unknown[] = [];
  const set = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };
  if (input.title !== undefined) set('title', input.title.trim().slice(0, 200));
  if (input.categoryId !== undefined) {
    getCategory(db, userId, input.categoryId);
    set('category_id', input.categoryId);
  }
  if (input.projectId !== undefined) set('project_id', requireProject(db, userId, input.projectId));
  if (input.goalIds !== undefined) set('goal_ids', JSON.stringify(requireGoals(db, userId, input.goalIds)));
  if (input.description !== undefined) set('description', input.description.slice(0, 10000));
  set('updated_at', now.toISOString());
  db.prepare(`UPDATE focus_timers SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...args, row.id, userId);
  return mapTimer(db, activeTimerRow(db, userId)!, now);
}

export function pauseTimer(db: DB, userId: string, now: Date = new Date()) {
  const row = activeTimerRow(db, userId);
  if (!row) throw new HttpError(404, 'No active focus session');
  if (row.status === 'paused') return mapTimer(db, row, now);
  const nowStr = now.toISOString();
  db.prepare(`UPDATE focus_timers SET paused_at = ?, status = 'paused', updated_at = ? WHERE id = ?`).run(nowStr, nowStr, row.id);
  return mapTimer(db, activeTimerRow(db, userId)!, now);
}

export function resumeTimer(db: DB, userId: string, now: Date = new Date()) {
  const row = activeTimerRow(db, userId);
  if (!row) throw new HttpError(404, 'No active focus session');
  if (row.status !== 'paused') return mapTimer(db, row, now);
  const pausedAt = row.paused_at ? Date.parse(row.paused_at) : now.getTime();
  const extra = Math.max(0, Math.floor((now.getTime() - pausedAt) / 1000));
  const nowStr = now.toISOString();
  db.prepare(`UPDATE focus_timers SET paused_at = NULL, paused_seconds = ?, status = 'running', updated_at = ? WHERE id = ?`).run(
    Number(row.paused_seconds ?? 0) + extra,
    nowStr,
    row.id,
  );
  return mapTimer(db, activeTimerRow(db, userId)!, now);
}

/** Convert an active timer into a saved time entry. */
export function finishTimer(db: DB, userId: string, now: Date = new Date()) {
  const row = activeTimerRow(db, userId);
  if (!row) throw new HttpError(404, 'No active focus session');
  const elapsed = timerElapsedSeconds(row, now);
  if (elapsed < 1) throw new HttpError(400, 'This session is shorter than a second. Discard it instead.');
  const goalIds = parseJson<string[]>(row.goal_ids, []);
  const title = row.title.trim();
  const entry = db.transaction(() => {
    const eid = id();
    const nowStr = now.toISOString();
    const entryDate = dateInTz(row.started_at);
    db.prepare(
      `INSERT INTO time_entries (id, user_id, title, category_id, entry_date, start_at, end_at, duration_seconds, source, description, project_id, hackatime_project, source_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'timer', ?, ?, NULL, NULL, ?, ?)`,
    ).run(eid, userId, title, row.category_id, entryDate, row.started_at, nowStr, elapsed, row.description, row.project_id ?? null, nowStr, nowStr);
    syncEntryGoals(db, userId, eid, goalIds);
    db.prepare('DELETE FROM focus_timers WHERE id = ? AND user_id = ?').run(row.id, userId);
    logActivity(db, userId, 'time', eid, 'created');
    return db.prepare('SELECT * FROM time_entries WHERE id = ?').get(eid) as Record<string, unknown>;
  })();
  return mapEntry(db, entry);
}

/** Apply the user's "when I leave" preference to a running timer. */
export function applyLeaveAction(db: DB, userId: string, now: Date = new Date()) {
  const row = activeTimerRow(db, userId);
  if (!row) return { action: 'none' as const, timer: null };
  if (row.status !== 'running') return { action: 'none' as const, timer: mapTimer(db, row, now) };
  const pref = getFocusPrefs(db, userId);
  if (pref.leaveAction === 'pause') {
    return { action: 'paused' as const, timer: pauseTimer(db, userId, now) };
  }
  if (pref.leaveAction === 'finish') {
    try {
      finishTimer(db, userId, now);
      return { action: 'finished' as const, timer: null };
    } catch {
      // Shorter than a second: leave it running rather than losing it.
      return { action: 'none' as const, timer: mapTimer(db, row, now) };
    }
  }
  return { action: 'none' as const, timer: mapTimer(db, row, now) };
}

export function discardTimer(db: DB, userId: string): void {
  const row = activeTimerRow(db, userId);
  if (!row) throw new HttpError(404, 'No active focus session');
  db.prepare('DELETE FROM focus_timers WHERE id = ? AND user_id = ?').run(row.id, userId);
  logActivity(db, userId, 'time', row.id, 'timer_discarded');
}

// -------------------------------------------------------------------- entries

export interface EntryInput {
  title?: string;
  categoryId?: string;
  entryDate?: string;
  startAt?: string | null;
  endAt?: string | null;
  durationSeconds?: number;
  description?: string;
  projectId?: string | null;
  goalIds?: string[];
  tags?: string[];
}

export function mapEntry(db: DB, row: Record<string, unknown>) {
  const cat = db.prepare('SELECT * FROM time_categories WHERE id = ?').get(row.category_id as string) as Record<string, unknown> | undefined;
  const project = row.project_id
    ? (db.prepare('SELECT id, name, color FROM projects WHERE id = ?').get(row.project_id as string) as { id: string; name: string; color: string } | undefined)
    : undefined;
  return {
    id: row.id as string,
    title: row.title as string,
    categoryId: row.category_id as string,
    category: cat ? mapCategory(cat) : null,
    entryDate: row.entry_date as string,
    startAt: (row.start_at as string | null) ?? null,
    endAt: (row.end_at as string | null) ?? null,
    durationSeconds: Number(row.duration_seconds ?? 0),
    source: row.source as string,
    editable: row.source !== 'hackatime',
    description: row.description as string,
    projectId: (row.project_id as string | null) ?? null,
    project: project ?? null,
    hackatimeProject: (row.hackatime_project as string | null) ?? null,
    goals: goalIdsOfEntry(db, row.id as string),
    tags: getTags(db, 'time', row.id as string),
    links: getRelations(db, row.user_id as string, 'time', row.id as string),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

function normalizeEntryInput(db: DB, userId: string, input: EntryInput, existing?: Record<string, unknown>) {
  const categoryId = input.categoryId ?? (existing?.category_id as string | undefined);
  if (!categoryId) throw new HttpError(400, 'Choose an activity for this entry');
  getCategory(db, userId, categoryId);
  const title = (input.title ?? (existing?.title as string | undefined) ?? '').trim().slice(0, 200);
  const description = (input.description ?? (existing?.description as string | undefined) ?? '').slice(0, 10000);
  const projectId = input.projectId !== undefined ? requireProject(db, userId, input.projectId) : ((existing?.project_id as string | null) ?? null);

  const startAt = input.startAt !== undefined ? isoOrNull(input.startAt) : ((existing?.start_at as string | null) ?? null);
  const endAt = input.endAt !== undefined ? isoOrNull(input.endAt) : ((existing?.end_at as string | null) ?? null);
  if ((startAt && !endAt) || (!startAt && endAt)) throw new HttpError(400, 'Add both a start and an end time, or leave both empty and enter a duration.');
  let durationSeconds: number;
  if (startAt && endAt) {
    const span = Math.round((Date.parse(endAt) - Date.parse(startAt)) / 1000);
    if (span <= 0) throw new HttpError(400, 'The end time must be after the start time');
    durationSeconds = input.durationSeconds !== undefined && input.durationSeconds > 0 ? Math.min(Math.round(input.durationSeconds), span) : span;
  } else if (input.durationSeconds !== undefined) {
    durationSeconds = Math.round(Number(input.durationSeconds));
    if (!Number.isFinite(durationSeconds) || durationSeconds < 1) throw new HttpError(400, 'Enter a duration of at least one second');
  } else if (existing) {
    durationSeconds = Number(existing.duration_seconds ?? 0);
    if (durationSeconds < 1) throw new HttpError(400, 'Enter a duration');
  } else {
    throw new HttpError(400, 'Add a start and end time, or enter a duration');
  }
  if (durationSeconds > 366 * 86_400) throw new HttpError(400, 'That duration is too long (maximum is one year)');

  let entryDate: string;
  if (startAt) {
    entryDate = dateInTz(startAt);
  } else if (input.entryDate !== undefined) {
    if (!isDateKey(input.entryDate)) throw new HttpError(400, 'Invalid date');
    entryDate = input.entryDate;
  } else if (existing?.entry_date) {
    entryDate = existing.entry_date as string;
  } else {
    entryDate = todayInTz();
  }
  return { title, categoryId, entryDate, startAt, endAt, durationSeconds, description, projectId };
}

export function getEntry(db: DB, userId: string, entryId: string): Record<string, unknown> {
  const row = db.prepare('SELECT * FROM time_entries WHERE id = ? AND user_id = ?').get(entryId, userId) as Record<string, unknown> | undefined;
  if (!row) throw new HttpError(404, 'Time entry not found');
  return row;
}

export function createManualEntry(db: DB, userId: string, input: EntryInput, now: Date = new Date()) {
  ensureCategories(db, userId);
  const v = normalizeEntryInput(db, userId, input);
  const goalIds = requireGoals(db, userId, input.goalIds ?? []);
  const eid = id();
  const nowStr = now.toISOString();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO time_entries (id, user_id, title, category_id, entry_date, start_at, end_at, duration_seconds, source, description, project_id, hackatime_project, source_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?, NULL, NULL, ?, ?)`,
    ).run(eid, userId, v.title, v.categoryId, v.entryDate, v.startAt, v.endAt, v.durationSeconds, v.description, v.projectId, nowStr, nowStr);
    syncEntryGoals(db, userId, eid, goalIds);
    if (input.tags !== undefined) setTags(db, userId, 'time', eid, input.tags);
    logActivity(db, userId, 'time', eid, 'created');
  })();
  return mapEntry(db, getEntry(db, userId, eid));
}

export function updateEntry(db: DB, userId: string, entryId: string, input: EntryInput, now: Date = new Date()) {
  const existing = getEntry(db, userId, entryId);
  if (existing.source === 'hackatime') {
    throw new HttpError(403, 'This time was imported from Hackatime and cannot be edited here. Change it in Hackatime; the next sync updates LittleHome.');
  }
  const v = normalizeEntryInput(db, userId, input, existing);
  const goalIds = input.goalIds !== undefined ? requireGoals(db, userId, input.goalIds) : undefined;
  db.transaction(() => {
    db.prepare(
      `UPDATE time_entries SET title = ?, category_id = ?, entry_date = ?, start_at = ?, end_at = ?, duration_seconds = ?, description = ?, project_id = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
    ).run(v.title, v.categoryId, v.entryDate, v.startAt, v.endAt, v.durationSeconds, v.description, v.projectId, now.toISOString(), entryId, userId);
    if (goalIds !== undefined) syncEntryGoals(db, userId, entryId, goalIds);
    if (input.tags !== undefined) setTags(db, userId, 'time', entryId, input.tags);
  })();
  return mapEntry(db, getEntry(db, userId, entryId));
}

export function deleteEntry(db: DB, userId: string, entryId: string): void {
  const existing = getEntry(db, userId, entryId);
  if (existing.source === 'hackatime') {
    throw new HttpError(403, 'This time was imported from Hackatime and cannot be deleted here. Disconnect Hackatime or change your activity there.');
  }
  db.transaction(() => {
    db.prepare(`DELETE FROM relations WHERE user_id = ? AND source_type = 'time' AND source_id = ?`).run(userId, entryId);
    db.prepare(`DELETE FROM taggings WHERE item_type = 'time' AND item_id = ?`).run(entryId);
    db.prepare('DELETE FROM time_entries WHERE id = ? AND user_id = ?').run(entryId, userId);
    logActivity(db, userId, 'time', entryId, 'deleted');
  })();
}

export interface EntryListFilters {
  from?: string;
  to?: string;
  categoryId?: string;
  projectId?: string;
  goalId?: string;
  source?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export function listEntries(db: DB, userId: string, filters: EntryListFilters) {
  ensureCategories(db, userId);
  const where = ['e.user_id = ?'];
  const args: unknown[] = [userId];
  if (filters.from) { where.push('e.entry_date >= ?'); args.push(filters.from); }
  if (filters.to) { where.push('e.entry_date <= ?'); args.push(filters.to); }
  if (filters.categoryId) { where.push('e.category_id = ?'); args.push(filters.categoryId); }
  if (filters.projectId) { where.push('e.project_id = ?'); args.push(filters.projectId); }
  if (filters.goalId) {
    where.push(`EXISTS (SELECT 1 FROM relations r WHERE r.user_id = e.user_id AND r.source_type = 'time' AND r.source_id = e.id AND r.target_type = 'goal' AND r.target_id = ?)`);
    args.push(filters.goalId);
  }
  if (filters.source && ['manual', 'timer', 'hackatime'].includes(filters.source)) { where.push('e.source = ?'); args.push(filters.source); }
  if (filters.q) {
    where.push(`(lower(e.title) LIKE ? OR lower(e.description) LIKE ? OR lower(COALESCE(e.hackatime_project,'')) LIKE ?)`);
    const like = `%${filters.q.toLowerCase()}%`;
    args.push(like, like, like);
  }
  const limit = Math.min(500, Math.max(1, filters.limit ?? 200));
  const offset = Math.max(0, filters.offset ?? 0);
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM time_entries e WHERE ${where.join(' AND ')}`).get(...args) as { c: number }).c;
  const totalSeconds = (db.prepare(`SELECT COALESCE(SUM(e.duration_seconds), 0) AS s FROM time_entries e WHERE ${where.join(' AND ')}`).get(...args) as { s: number }).s;
  const rows = db
    .prepare(`SELECT e.* FROM time_entries e WHERE ${where.join(' AND ')} ORDER BY e.entry_date DESC, COALESCE(e.start_at, '') DESC, e.created_at DESC LIMIT ? OFFSET ?`)
    .all(...args, limit, offset) as Record<string, unknown>[];
  const byDay = db
    .prepare(`SELECT e.entry_date AS date, COALESCE(SUM(e.duration_seconds), 0) AS seconds FROM time_entries e WHERE ${where.join(' AND ')} GROUP BY e.entry_date ORDER BY e.entry_date DESC`)
    .all(...args) as { date: string; seconds: number }[];
  return { items: rows.map((r) => mapEntry(db, r)), total, totalSeconds, byDay, limit, offset };
}

// ------------------------------------------------------------------ analytics

interface EntryRow {
  id: string;
  user_id: string;
  title: string;
  category_id: string;
  entry_date: string;
  start_at: string | null;
  end_at: string | null;
  duration_seconds: number;
  source: string;
  description: string;
  project_id: string | null;
  hackatime_project: string | null;
  created_at: string;
  updated_at: string;
  category_name: string;
  category_icon: string;
  category_color: string;
  system_key: string | null;
  project_name: string | null;
  project_color: string | null;
}

function rowsInRange(db: DB, userId: string, from: string, to: string): EntryRow[] {
  return db
    .prepare(
      `SELECT e.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color, c.system_key AS system_key,
              p.name AS project_name, p.color AS project_color
       FROM time_entries e
       JOIN time_categories c ON c.id = e.category_id
       LEFT JOIN projects p ON p.id = e.project_id
       WHERE e.user_id = ? AND e.entry_date >= ? AND e.entry_date <= ?
       ORDER BY e.entry_date ASC, COALESCE(e.start_at, '') ASC, e.created_at ASC`,
    )
    .all(userId, from, to) as EntryRow[];
}

function sumRows(rows: EntryRow[]) {
  let seconds = 0;
  let codingSeconds = 0;
  for (const r of rows) {
    seconds += Number(r.duration_seconds ?? 0);
    if (r.system_key === 'coding') codingSeconds += Number(r.duration_seconds ?? 0);
  }
  return { seconds, codingSeconds, nonCodingSeconds: seconds - codingSeconds };
}

function categoryBreakdown(rows: EntryRow[]) {
  const map = new Map<string, { categoryId: string; name: string; icon: string; color: string; systemKey: string | null; seconds: number; entryCount: number }>();
  for (const r of rows) {
    const cur = map.get(r.category_id) ?? {
      categoryId: r.category_id,
      name: r.category_name,
      icon: r.category_icon,
      color: r.category_color,
      systemKey: r.system_key,
      seconds: 0,
      entryCount: 0,
    };
    cur.seconds += Number(r.duration_seconds ?? 0);
    cur.entryCount += 1;
    map.set(r.category_id, cur);
  }
  return [...map.values()].sort((a, b) => b.seconds - a.seconds);
}

function projectBreakdown(rows: EntryRow[]) {
  const map = new Map<string, { projectId: string; name: string; color: string; seconds: number; entryCount: number }>();
  for (const r of rows) {
    if (!r.project_id) continue;
    const cur = map.get(r.project_id) ?? {
      projectId: r.project_id,
      name: r.project_name ?? 'Project',
      color: r.project_color ?? 'sage',
      seconds: 0,
      entryCount: 0,
    };
    cur.seconds += Number(r.duration_seconds ?? 0);
    cur.entryCount += 1;
    map.set(r.project_id, cur);
  }
  return [...map.values()].sort((a, b) => b.seconds - a.seconds);
}

function daySeries(from: string, to: string, rows: EntryRow[]) {
  const byDay = new Map<string, EntryRow[]>();
  for (const r of rows) {
    const list = byDay.get(r.entry_date) ?? [];
    list.push(r);
    byDay.set(r.entry_date, list);
  }
  const days: { date: string; seconds: number; codingSeconds: number }[] = [];
  const totalDays = diffDays(from, to) + 1;
  if (totalDays <= 0) return days;
  for (let i = 0; i < totalDays; i++) {
    const date = addDaysKey(from, i);
    const list = byDay.get(date) ?? [];
    const s = sumRows(list);
    days.push({ date, seconds: s.seconds, codingSeconds: s.codingSeconds });
  }
  return days;
}

function sourceBreakdown(rows: EntryRow[]) {
  const out = { manual: 0, timer: 0, hackatime: 0 };
  for (const r of rows) {
    if (r.source === 'manual') out.manual += Number(r.duration_seconds ?? 0);
    else if (r.source === 'timer') out.timer += Number(r.duration_seconds ?? 0);
    else if (r.source === 'hackatime') out.hackatime += Number(r.duration_seconds ?? 0);
  }
  return out;
}

export interface AnalyticsRange {
  from: string;
  to: string;
}

export function getAnalytics(db: DB, userId: string, range: AnalyticsRange, now: Date = new Date()) {
  ensureCategories(db, userId);
  let { from, to } = range;
  if (!isDateKey(from) || !isDateKey(to)) throw new HttpError(400, 'from and to must be dates (YYYY-MM-DD)');
  if (from > to) [from, to] = [to, from];
  const spanDays = diffDays(from, to) + 1;
  if (spanDays > 731) throw new HttpError(400, 'Choose a range of at most two years');

  const rows = rowsInRange(db, userId, from, to);
  const totals = sumRows(rows);
  const activeDays = new Set(rows.map((r) => r.entry_date)).size;
  const byDay = daySeries(from, to, rows);

  // Previous period of equal length, directly before `from`.
  const prevTo = addDaysKey(from, -1);
  const prevFrom = addDaysKey(prevTo, -(spanDays - 1));
  const prevRows = rowsInRange(db, userId, prevFrom, prevTo);
  const prevTotals = sumRows(prevRows);

  const timelineRows = rows.filter((r) => r.start_at).slice(-400);
  const timeline = timelineRows.map((r) => mapEntry(db, r as unknown as Record<string, unknown>));

  return {
    from,
    to,
    timezone: userTimezone(),
    days: spanDays,
    totals: {
      ...totals,
      entryCount: rows.length,
      activeDays,
      averagePerDaySeconds: spanDays > 0 ? Math.round(totals.seconds / spanDays) : 0,
      sources: sourceBreakdown(rows),
    },
    previous: {
      from: prevFrom,
      to: prevTo,
      seconds: prevTotals.seconds,
      codingSeconds: prevTotals.codingSeconds,
      nonCodingSeconds: prevTotals.nonCodingSeconds,
      entryCount: prevRows.length,
    },
    byCategory: categoryBreakdown(rows),
    byProject: projectBreakdown(rows),
    byDay,
    timeline,
    hasData: rows.length > 0,
  };
}

export function getOverview(db: DB, userId: string, date?: string, now: Date = new Date()) {
  ensureCategories(db, userId);
  const today = date && isDateKey(date) ? date : todayInTz(now);
  const week = weekRange(today);
  const month = monthRange(today.slice(0, 7));
  const yesterday = addDaysKey(today, -1);

  const weekRows = rowsInRange(db, userId, week.from, week.to);
  const todayRows = rowsInRange(db, userId, today, today);
  const monthRows = rowsInRange(db, userId, month.from, month.to);
  const yesterdayRows = rowsInRange(db, userId, yesterday, yesterday);

  const weekTotals = sumRows(weekRows);
  const todayTotals = sumRows(todayRows);
  const monthTotals = sumRows(monthRows);
  const yesterdayTotals = sumRows(yesterdayRows);

  const weekDays = daySeries(week.from, week.to, weekRows);

  // Recent entries (all sources).
  const recentRows = db
    .prepare('SELECT * FROM time_entries WHERE user_id = ? ORDER BY entry_date DESC, COALESCE(start_at, \'\') DESC, created_at DESC LIMIT 8')
    .all(userId) as Record<string, unknown>[];

  // All-time project totals from tracked entries plus user-confirmed Hackatime project links.
  const topProjects = projectTotals(db, userId).slice(0, 6);

  return {
    date: today,
    timezone: userTimezone(),
    timer: getActiveTimer(db, userId, now),
    today: { date: today, ...todayTotals },
    yesterday: { date: yesterday, ...yesterdayTotals },
    week: { ...week, ...weekTotals, averagePerDaySeconds: Math.round(weekTotals.seconds / 7) },
    month: { ...month, ...monthTotals },
    weekDays,
    todayByCategory: categoryBreakdown(todayRows),
    weekByCategory: categoryBreakdown(weekRows),
    recent: recentRows.map((r) => mapEntry(db, r)),
    topProjects,
  };
}

/** All-time project totals: tracked entries linked to a project + confirmed Hackatime project links. */
export function projectTotals(db: DB, userId: string) {
  const tracked = db
    .prepare(
      `SELECT p.id AS projectId, p.name AS name, p.color AS color,
              COALESCE(SUM(e.duration_seconds), 0) AS trackedSeconds,
              COUNT(e.id) AS entryCount
       FROM projects p LEFT JOIN time_entries e ON e.project_id = p.id AND e.user_id = p.user_id
       WHERE p.user_id = ?
       GROUP BY p.id`,
    )
    .all(userId) as { projectId: string; name: string; color: string; trackedSeconds: number; entryCount: number }[];
  const mapped = db
    .prepare(
      `SELECT l.project_id AS projectId, hp.name AS name, hp.total_seconds AS totalSeconds, hp.most_recent_heartbeat AS mostRecentHeartbeat, hp.languages AS languages
       FROM hackatime_project_links l
       JOIN hackatime_projects hp ON hp.user_id = l.user_id AND hp.name = l.hackatime_project
       WHERE l.user_id = ? AND l.project_id IS NOT NULL`,
    )
    .all(userId) as { projectId: string; name: string; totalSeconds: number; mostRecentHeartbeat: string | null; languages: string }[];
  const byProject = new Map<string, { projectId: string; name: string; color: string; trackedSeconds: number; hackatimeSeconds: number; seconds: number; entryCount: number; hackatimeProjects: string[] }>();
  for (const t of tracked) {
    byProject.set(t.projectId, {
      projectId: t.projectId,
      name: t.name,
      color: t.color,
      trackedSeconds: t.trackedSeconds,
      hackatimeSeconds: 0,
      seconds: t.trackedSeconds,
      entryCount: t.entryCount,
      hackatimeProjects: [],
    });
  }
  for (const m of mapped) {
    const p = byProject.get(m.projectId);
    if (!p) continue;
    p.hackatimeSeconds += Number(m.totalSeconds ?? 0);
    p.seconds += Number(m.totalSeconds ?? 0);
    p.hackatimeProjects.push(m.name);
  }
  return [...byProject.values()].filter((p) => p.seconds > 0 || p.entryCount > 0).sort((a, b) => b.seconds - a.seconds);
}

export function getProjectTime(db: DB, userId: string, projectId: string, now: Date = new Date()) {
  const project = db.prepare('SELECT id, name, color FROM projects WHERE id = ? AND user_id = ?').get(projectId, userId) as
    | { id: string; name: string; color: string }
    | undefined;
  if (!project) throw new HttpError(404, 'Project not found');
  ensureCategories(db, userId);
  const today = todayInTz(now);
  const week = weekRange(today);
  const start28 = addDaysKey(today, -27);

  const allRows = db
    .prepare(
      `SELECT e.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color, c.system_key AS system_key,
              p.name AS project_name, p.color AS project_color
       FROM time_entries e JOIN time_categories c ON c.id = e.category_id LEFT JOIN projects p ON p.id = e.project_id
       WHERE e.user_id = ? AND e.project_id = ? ORDER BY e.entry_date ASC, COALESCE(e.start_at, '') ASC`,
    )
    .all(userId, projectId) as unknown as EntryRow[];
  const totalSeconds = allRows.reduce((a, r) => a + Number(r.duration_seconds ?? 0), 0);
  const weekSeconds = allRows.filter((r) => r.entry_date >= week.from && r.entry_date <= week.to).reduce((a, r) => a + Number(r.duration_seconds ?? 0), 0);
  const recentRows = allRows.slice(-8).reverse();

  const hackatime = db
    .prepare(
      `SELECT hp.name, hp.total_seconds, hp.languages, hp.most_recent_heartbeat, hp.archived
       FROM hackatime_project_links l JOIN hackatime_projects hp ON hp.user_id = l.user_id AND hp.name = l.hackatime_project
       WHERE l.user_id = ? AND l.project_id = ? ORDER BY hp.total_seconds DESC`,
    )
    .all(userId, projectId) as { name: string; total_seconds: number; languages: string; most_recent_heartbeat: string | null; archived: number }[];
  const hackatimeProjects = hackatime.map((h) => ({
    name: h.name,
    totalSeconds: Number(h.total_seconds ?? 0),
    languages: parseJson<string[]>(h.languages, []),
    mostRecentHeartbeat: h.most_recent_heartbeat ?? null,
    archived: !!h.archived,
  }));
  const hackatimeTotalSeconds = hackatimeProjects.reduce((a, h) => a + h.totalSeconds, 0);

  return {
    project,
    totalSeconds,
    weekSeconds,
    entryCount: allRows.length,
    byCategory: categoryBreakdown(allRows),
    recent: recentRows.map((r) => mapEntry(db, r as unknown as Record<string, unknown>)),
    daily: daySeries(start28, today, allRows.filter((r) => r.entry_date >= start28 && r.entry_date <= today)),
    hackatimeProjects,
    hackatimeTotalSeconds,
    combinedTotalSeconds: totalSeconds + hackatimeTotalSeconds,
  };
}

export function getGoalTime(db: DB, userId: string, goalId: string, now: Date = new Date()) {
  const goal = db.prepare('SELECT id, title FROM goals WHERE id = ? AND user_id = ?').get(goalId, userId) as
    | { id: string; title: string }
    | undefined;
  if (!goal) throw new HttpError(404, 'Goal not found');
  ensureCategories(db, userId);
  const today = todayInTz(now);
  const week = weekRange(today);
  const start28 = addDaysKey(today, -27);
  const allRows = db
    .prepare(
      `SELECT e.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color, c.system_key AS system_key,
              p.name AS project_name, p.color AS project_color
       FROM time_entries e
       JOIN time_categories c ON c.id = e.category_id
       LEFT JOIN projects p ON p.id = e.project_id
       WHERE e.user_id = ? AND EXISTS (
         SELECT 1 FROM relations r WHERE r.user_id = e.user_id AND r.source_type = 'time' AND r.source_id = e.id AND r.target_type = 'goal' AND r.target_id = ? AND r.kind = 'tracked_for'
       )
       ORDER BY e.entry_date ASC, COALESCE(e.start_at, '') ASC`,
    )
    .all(userId, goalId) as unknown as EntryRow[];
  const totalSeconds = allRows.reduce((a, r) => a + Number(r.duration_seconds ?? 0), 0);
  const weekSeconds = allRows.filter((r) => r.entry_date >= week.from && r.entry_date <= week.to).reduce((a, r) => a + Number(r.duration_seconds ?? 0), 0);
  const recentRows = allRows.slice(-8).reverse();
  return {
    goal,
    totalSeconds,
    weekSeconds,
    entryCount: allRows.length,
    byCategory: categoryBreakdown(allRows),
    recent: recentRows.map((r) => mapEntry(db, r as unknown as Record<string, unknown>)),
    daily: daySeries(start28, today, allRows.filter((r) => r.entry_date >= start28 && r.entry_date <= today)),
  };
}

// -------------------------------------------------------------------- settings

export interface FocusPrefs {
  leaveAction: 'keep' | 'pause' | 'finish';
  hackatimeAutoSync: boolean;
}

export function getFocusPrefs(db: DB, userId: string): FocusPrefs {
  const row = db.prepare('SELECT value FROM settings WHERE user_id = ? AND key = ?').get(userId, 'focus') as { value: string } | undefined;
  const stored = parseJson<Partial<FocusPrefs>>(row?.value, {});
  return {
    leaveAction: stored.leaveAction === 'pause' || stored.leaveAction === 'finish' ? stored.leaveAction : 'keep',
    hackatimeAutoSync: stored.hackatimeAutoSync !== false,
  };
}

export function setFocusPrefs(db: DB, userId: string, prefs: Partial<FocusPrefs>): FocusPrefs {
  const next = { ...getFocusPrefs(db, userId), ...prefs };
  db.prepare('INSERT INTO settings (user_id, key, value) VALUES (?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value').run(
    userId,
    'focus',
    JSON.stringify(next),
  );
  return next;
}

/** Summaries used by Insights and other modules. */
export function timeSummary(db: DB, userId: string, now: Date = new Date()) {
  const today = todayInTz(now);
  const week = weekRange(today);
  const month = monthRange(today.slice(0, 7));
  const rows = rowsInRange(db, userId, week.from, week.to);
  const monthRows = rowsInRange(db, userId, month.from, month.to);
  const todayTotals = sumRows(rowsInRange(db, userId, today, today));
  return {
    todaySeconds: todayTotals.seconds,
    todayCodingSeconds: todayTotals.codingSeconds,
    weekSeconds: sumRows(rows).seconds,
    weekCodingSeconds: sumRows(rows).codingSeconds,
    monthSeconds: sumRows(monthRows).seconds,
    monthCodingSeconds: sumRows(monthRows).codingSeconds,
    trackedDays: new Set(rowsInRange(db, userId, addDaysKey(today, -29), today).map((r) => r.entry_date)).size,
  };
}
