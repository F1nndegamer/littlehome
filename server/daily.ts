/** Automatic daily pages: computed live from existing records for one date. No duplicate pages. */
import type { DB } from './db.js';
import { nowIso, HttpError } from './util.js';
import { addDaysKey, todayInTz } from './focus.js';
import { attachmentsFor } from './links.js';
import { fetchDeviceFeed, type CalEvent } from './calendar.js';

export function isValidDateKey(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export async function getDailyPage(db: DB, userId: string, date: string, now: Date = new Date(), opts: { calendar?: boolean } = {}) {
  if (!isValidDateKey(date)) throw new HttpError(400, 'Use a date like 2026-01-31');
  const today = todayInTz(now);

  const journal = (db.prepare(
    `SELECT id, COALESCE(NULLIF(title,''),'(untitled entry)') AS title, content_text, mode, mood, is_draft, created_at, updated_at
     FROM journal_entries WHERE user_id = ? AND entry_date = ? AND archived_at IS NULL
     ORDER BY created_at ASC`,
  ).all(userId, date) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, title: r.title as string, excerpt: String(r.content_text ?? '').slice(0, 260),
    mode: r.mode as string, mood: (r.mood as number | null) ?? null, isDraft: !!r.is_draft,
    createdAt: r.created_at as string, updatedAt: r.updated_at as string,
  }));

  const tasksCompleted = (db.prepare(
    `SELECT t.id, t.title, t.completed_at, t.project_id, p.name AS project_name
     FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
     WHERE t.user_id = ? AND t.status = 'done' AND substr(t.completed_at,1,10) = ? ORDER BY t.completed_at ASC`,
  ).all(userId, date) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, title: r.title as string, completedAt: r.completed_at as string,
    projectId: (r.project_id as string | null) ?? null, projectName: (r.project_name as string | null) ?? null,
  }));

  const tasksDue = (db.prepare(
    `SELECT t.id, t.title, t.status, COALESCE(t.due_date,'') AS due_date FROM tasks t
     WHERE t.user_id = ? AND t.due_date = ? AND t.status <> 'done' ORDER BY t.created_at ASC LIMIT 20`,
  ).all(userId, date) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: r.title as string, status: r.status as string }));

  const habitLogs = (db.prepare(
    `SELECT h.id AS habit_id, h.name, h.icon, h.color, l.count, l.note, l.created_at
     FROM habit_logs l JOIN habits h ON h.id = l.habit_id
     WHERE h.user_id = ? AND l.date = ? ORDER BY h.name COLLATE NOCASE`,
  ).all(userId, date) as Record<string, unknown>[]).map((r) => ({
    habitId: r.habit_id as string, name: r.name as string, icon: r.icon as string, color: r.color as string,
    count: Number(r.count ?? 1), note: (r.note as string) ?? '', createdAt: r.created_at as string,
  }));

  const memories = (db.prepare(
    `SELECT id, title, description, location, date, created_at FROM memories WHERE user_id = ? AND date = ? ORDER BY created_at ASC`,
  ).all(userId, date) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, title: r.title as string, description: r.description as string, location: r.location as string,
    date: r.date as string, createdAt: r.created_at as string,
    attachments: attachmentsFor(db, 'memory', r.id as string).filter((a) => a.mime.startsWith('image/') || a.mime.startsWith('video/')),
  }));

  const achievements = (db.prepare(
    `SELECT id, title, description, category, date FROM achievements WHERE user_id = ? AND date = ? ORDER BY created_at ASC`,
  ).all(userId, date) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, title: r.title as string, description: r.description as string, category: r.category as string,
  }));

  const notes = (db.prepare(
    `SELECT id, title, category, substr(content,1,220) AS excerpt, created_at FROM notes
     WHERE user_id = ? AND archived_at IS NULL AND substr(created_at,1,10) = ? ORDER BY created_at ASC`,
  ).all(userId, date) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, title: r.title as string, category: r.category as string, excerpt: r.excerpt as string,
    createdAt: r.created_at as string,
  }));

  const reading: { id: string; title: string; author: string; kind: 'started' | 'finished' | 'note'; text?: string; at: string }[] = [];
  for (const b of db.prepare(`SELECT id, title, author FROM books WHERE user_id = ? AND started_at = ?`).all(userId, date) as Record<string, unknown>[]) {
    reading.push({ id: b.id as string, title: b.title as string, author: b.author as string, kind: 'started', at: `${date}T00:00:00` });
  }
  for (const b of db.prepare(`SELECT id, title, author FROM books WHERE user_id = ? AND finished_at = ?`).all(userId, date) as Record<string, unknown>[]) {
    reading.push({ id: b.id as string, title: b.title as string, author: b.author as string, kind: 'finished', at: `${date}T23:59:59` });
  }
  for (const n of db.prepare(
    `SELECT n.id AS note_id, n.kind, n.content, n.created_at, b.id AS book_id, b.title, b.author
     FROM book_notes n JOIN books b ON b.id = n.book_id WHERE b.user_id = ? AND substr(n.created_at,1,10) = ? ORDER BY n.created_at ASC`,
  ).all(userId, date) as Record<string, unknown>[]) {
    reading.push({
      id: n.book_id as string, title: n.title as string, author: n.author as string,
      kind: 'note', text: `${n.kind === 'quote' ? 'Quote' : 'Note'}: ${String(n.content).slice(0, 220)}`, at: n.created_at as string,
    });
  }

  // Focus and time-tracking sessions that belong to this day (aggregated Hackatime rows stay aggregated).
  const timeEntries = (db.prepare(
    `SELECT e.id, COALESCE(NULLIF(e.title,''), c.name) AS title, c.name AS category_name, c.color AS category_color,
            e.duration_seconds, e.source, e.start_at, e.end_at, e.entry_date, e.description, e.project_id, p.name AS project_name
     FROM time_entries e JOIN time_categories c ON c.id = e.category_id LEFT JOIN projects p ON p.id = e.project_id
     WHERE e.user_id = ? AND e.entry_date = ? ORDER BY COALESCE(e.start_at, e.entry_date) ASC, e.created_at ASC`,
  ).all(userId, date) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, title: r.title as string, category: r.category_name as string, categoryColor: r.category_color as string,
    durationSeconds: Number(r.duration_seconds ?? 0), source: r.source as string,
    startAt: (r.start_at as string | null) ?? null, endAt: (r.end_at as string | null) ?? null,
    description: (r.description as string) ?? '', projectId: (r.project_id as string | null) ?? null, projectName: (r.project_name as string | null) ?? null,
  }));
  const timeTotalSeconds = timeEntries.reduce((a, e) => a + e.durationSeconds, 0);

  // Project activity: projects with time/tasks/completions or edits on this day.
  const projectMap = new Map<string, { id: string; name: string; reasons: string[] }>();
  const addProject = (id: string | null, name: string | null, reason: string) => {
    if (!id || !name) return;
    const cur = projectMap.get(id) ?? { id, name, reasons: [] };
    if (!cur.reasons.includes(reason)) cur.reasons.push(reason);
    projectMap.set(id, cur);
  };
  const projectEdits = db.prepare('SELECT id, name, status, substr(updated_at,1,10) AS updated FROM projects WHERE user_id = ?').all(userId) as { id: string; name: string; status: string; updated: string }[];
  for (const p of projectEdits) {
    if (p.updated.slice(0, 10) === date) addProject(p.id, p.name, 'updated');
  }
  for (const t of tasksCompleted) addProject(t.projectId, t.projectName, 'task completed');
  for (const e of timeEntries) addProject(e.projectId, e.projectName, 'time tracked');
  const projects = [...projectMap.values()];

  // Calendar events: best effort from the existing calendar integration (never stored here).
  let calendarEvents: CalEvent[] = [];
  let calendarAvailable = true;
  if (opts.calendar !== false) {
    try {
      const events = await fetchDeviceFeed(62);
      calendarEvents = events.filter((e) => e.origin === 'calendar' && (e.date === date || e.start.slice(0, 10) === date));
    } catch {
      calendarAvailable = false;
    }
  }

  // Letters that unlocked on this day (only their title is shown; sealed letters never appear).
  const letters = (db.prepare(
    `SELECT id, title, unlock_date, opened_at FROM future_letters WHERE user_id = ? AND unlock_date = ? AND unlock_date <= ?`,
  ).all(userId, date, today) as { id: string; title: string; unlock_date: string; opened_at: string | null }[])
    .map((l) => ({ id: l.id, title: l.title, opened: !!l.opened_at }));

  const reflectionRow = db.prepare('SELECT reflection, updated_at FROM daily_reflections WHERE user_id = ? AND date = ?').get(userId, date) as
    | { reflection: string; updated_at: string }
    | undefined;

  const counts = {
    journal: journal.length, tasksCompleted: tasksCompleted.length, habitLogs: habitLogs.length,
    memories: memories.length, achievements: achievements.length, notes: notes.length,
    reading: reading.length, timeEntries: timeEntries.length, calendarEvents: calendarEvents.length, projects: projects.length,
  };
  const hasActivity = Object.values(counts).some((n) => n > 0) || letters.length > 0;

  return {
    date,
    today,
    isToday: date === today,
    isFuture: date > today,
    prevDate: addDaysKey(date, -1),
    nextDate: addDaysKey(date, 1),
    timezone: process.env.LITTLEHOME_TIMEZONE || 'Europe/Amsterdam',
    counts,
    hasActivity,
    calendar: { available: calendarAvailable, events: calendarEvents },
    journal,
    tasksCompleted,
    tasksDue,
    habitLogs,
    projects,
    memories,
    achievements,
    reading,
    time: { entries: timeEntries, totalSeconds: timeTotalSeconds },
    notes,
    letters,
    reflection: reflectionRow?.reflection ?? '',
    reflectionUpdatedAt: reflectionRow?.updated_at ?? null,
  };
}

export async function getDailyOverview(db: DB, userId: string, monthKey: string, now: Date = new Date()) {
  const mk = /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : todayInTz(now).slice(0, 7);
  const [y, m] = mk.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const from = `${mk}-01`;
  const to = `${mk}-${String(daysInMonth).padStart(2, '0')}`;
  const days: { date: string; counts: Record<string, number>; total: number; hasReflection: boolean }[] = [];
  // One grouped query per module is enough for a calendar-style overview.
  const byDay = (sql: string, extra = '') => {
    const rows = db.prepare(sql).all(userId, from, to) as { d: string; c: number }[];
    const map = new Map<string, number>();
    for (const r of rows) if (r.d) map.set(r.d.slice(0, 10), Number(r.c));
    void extra;
    return map;
  };
  const journal = byDay(`SELECT entry_date AS d, COUNT(*) AS c FROM journal_entries WHERE user_id = ? AND archived_at IS NULL AND entry_date BETWEEN ? AND ? GROUP BY entry_date`);
  const tasks = byDay(`SELECT substr(completed_at,1,10) AS d, COUNT(*) AS c FROM tasks WHERE user_id = ? AND status = 'done' AND substr(completed_at,1,10) BETWEEN ? AND ? GROUP BY d`);
  const habits = byDay(`SELECT l.date AS d, COUNT(*) AS c FROM habit_logs l JOIN habits h ON h.id = l.habit_id WHERE h.user_id = ? AND l.date BETWEEN ? AND ? GROUP BY l.date`);
  const memories = byDay(`SELECT date AS d, COUNT(*) AS c FROM memories WHERE user_id = ? AND date BETWEEN ? AND ? GROUP BY date`);
  const notes = byDay(`SELECT substr(created_at,1,10) AS d, COUNT(*) AS c FROM notes WHERE user_id = ? AND archived_at IS NULL AND substr(created_at,1,10) BETWEEN ? AND ? GROUP BY d`);
  const time = byDay(`SELECT entry_date AS d, SUM(duration_seconds) AS c FROM time_entries WHERE user_id = ? AND entry_date BETWEEN ? AND ? GROUP BY entry_date`);
  const readMap = new Map<string, number>();
  for (const r of db.prepare(`SELECT started_at AS d FROM books WHERE user_id = ? AND started_at BETWEEN ? AND ? UNION ALL SELECT finished_at AS d FROM books WHERE user_id = ? AND finished_at BETWEEN ? AND ?`).all(userId, from, to, userId, from, to) as { d: string }[]) {
    if (r.d) readMap.set(r.d.slice(0, 10), (readMap.get(r.d.slice(0, 10)) ?? 0) + 1);
  }
  const reflections = new Set((db.prepare(`SELECT date FROM daily_reflections WHERE user_id = ? AND date BETWEEN ? AND ? AND reflection <> ''`).all(userId, from, to) as { date: string }[]).map((r) => r.date));
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${mk}-${String(d).padStart(2, '0')}`;
    const counts = {
      journal: journal.get(date) ?? 0, tasksCompleted: tasks.get(date) ?? 0, habitLogs: habits.get(date) ?? 0,
      memories: memories.get(date) ?? 0, notes: notes.get(date) ?? 0, timeSeconds: time.get(date) ?? 0, reading: readMap.get(date) ?? 0,
    };
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    days.push({ date, counts, total, hasReflection: reflections.has(date) });
  }
  const withActivity = days.filter((d) => d.total > 0).length;
  return { month: mk, from, to, daysInMonth, days, withActivity };
}

export function saveDailyReflection(db: DB, userId: string, date: string, reflection: string): void {
  if (!isValidDateKey(date)) throw new HttpError(400, 'Use a date like 2026-01-31');
  const now = nowIso();
  db.prepare(
    `INSERT INTO daily_reflections (user_id, date, reflection, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, date) DO UPDATE SET reflection = excluded.reflection, updated_at = excluded.updated_at`,
  ).run(userId, date, reflection.slice(0, 20000), now, now);
}
