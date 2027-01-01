/** Today flow: a small guide through the day (habits, journal line, top task, close the day). */
import { Router } from 'express';
import { z } from 'zod';
import type { DB } from './db.js';
import type { AuthedRequest } from './auth.js';
import { id, nowIso, HttpError } from './util.js';
import { getSetting, setSetting } from './automations.js';
import { addDaysKey, todayInTz, weekRange } from './focus.js';
import { getCalendarEvents } from './calendar.js';
import { computeHabitStats } from './routes/habits.js';
import { htmlToText, sanitizeRichText } from './sanitize.js';
import { weeklyData, weekStartOf } from './weekly.js';

interface TodayLine { date: string; entryId: string }
interface TodayTopTask { date: string; taskId: string | null }
interface DayClose { date: string; entryId: string; taskId: string | null }

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function answersHtml(items: { prompt: string; answer: string }[]): string {
  return items
    .filter((a) => a.answer.trim().length > 0)
    .map((a) => {
      const paras = a.answer.trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
      return `<h3>${esc(a.prompt)}</h3>${paras}`;
    })
    .join('');
}

function longDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function weekdayShort(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
}

/** Build the full Today summary for one user. Calendar errors never break the card. */
export async function buildToday(db: DB, userId: string, now: Date = new Date()) {
  const date = todayInTz(now);
  const tomorrow = addDaysKey(date, 1);

  const habitRows = db.prepare('SELECT * FROM habits WHERE user_id = ? AND archived_at IS NULL ORDER BY created_at').all(userId) as Record<string, unknown>[];
  const habits = habitRows.map((h) => {
    const logs = db.prepare('SELECT * FROM habit_logs WHERE habit_id = ? ORDER BY date').all(String(h.id)) as Record<string, unknown>[];
    let done = false;
    try {
      done = computeHabitStats(h as never, logs as never, date).todayMet;
    } catch { /* treat as not done */ }
    return {
      id: String(h.id),
      name: String(h.name),
      icon: String(h.icon ?? 'leaf'),
      color: String(h.color ?? 'sage'),
      done,
    };
  });

  let events: { id: string; title: string; start: string; end: string; allDay: boolean }[] = [];
  try {
    const raw = await getCalendarEvents(date, date);
    events = raw.map((e) => ({ id: e.id, title: e.title, start: e.start, end: e.end, allDay: !!e.allDay }));
  } catch { /* calendar can be offline */ }

  const taskRows = db.prepare(
    `SELECT t.id, t.title, t.due_date, t.priority, p.name AS project
     FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
     WHERE t.user_id = ? AND t.status <> 'done'
     ORDER BY CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END, t.due_date ASC, t.created_at DESC LIMIT 40`,
  ).all(userId) as { id: string; title: string; due_date: string | null; priority: string; project: string | null }[];
  const taskMap = new Map(taskRows.map((t) => [t.id, t]));
  const tasks = taskRows.slice(0, 12).map((t) => ({
    id: t.id, title: t.title, dueDate: t.due_date, priority: t.priority, project: t.project,
    overdue: !!(t.due_date && t.due_date < date),
  }));

  const topMeta = getSetting<TodayTopTask | null>(db, userId, 'todayTopTask');
  const topTask = topMeta && topMeta.date === date && topMeta.taskId ? taskMap.get(topMeta.taskId) ?? null : null;

  const lineMeta = getSetting<TodayLine | null>(db, userId, 'todayLine');
  let journalLine: { entryId: string; text: string } | null = null;
  if (lineMeta && lineMeta.date === date) {
    const row = db.prepare('SELECT id, content_text FROM journal_entries WHERE id = ? AND user_id = ?').get(lineMeta.entryId, userId) as
      | { id: string; content_text: string }
      | undefined;
    if (row) journalLine = { entryId: row.id, text: row.content_text ?? '' };
  }

  const closeMeta = getSetting<DayClose | null>(db, userId, 'dayClose');
  let closed = false;
  if (closeMeta && closeMeta.date === date) {
    const row = db.prepare('SELECT id FROM journal_entries WHERE id = ? AND user_id = ?').get(closeMeta.entryId, userId);
    closed = !!row;
  }

  const weekly = weekdayShort(date) === 'Sun' ? buildWeeklySummary(db, userId, date) : null;

  return {
    date,
    tomorrow,
    habits,
    events,
    tasks,
    topTask: topTask ? { id: topTask.id, title: topTask.title, dueDate: topTask.due_date, project: topTask.project } : null,
    journalLine,
    closed,
    close: closed && closeMeta ? { entryId: closeMeta.entryId, taskId: closeMeta.taskId } : null,
    weekly,
  };
}

function buildWeeklySummary(db: DB, userId: string, date: string) {
  const weekStart = weekStartOf(date);
  const range = weekRange(date);
  const data = weeklyData(db, userId, date, date);
  const row = db.prepare(`SELECT reflection FROM retrospectives WHERE user_id = ? AND period = 'week' AND period_key = ?`).get(userId, weekStart) as
    | { reflection: string }
    | undefined;
  return {
    weekStart,
    from: range.from,
    to: range.to,
    isSunday: true,
    reviewed: !!row?.reflection?.trim(),
    counts: data.counts,
  };
}

export function todayRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;
  const date = () => todayInTz();

  r.get('/', async (req, res) => {
    res.json(await buildToday(db, uid(req)));
  });

  /** Save (or update) today's short journal line. */
  r.post('/journal-line', async (req, res) => {
    const u = uid(req);
    const body = z.object({ text: z.string().trim().max(2000) }).parse(req.body);
    if (!body.text) throw new HttpError(400, 'Write a short line first');
    const today = date();
    const clean = sanitizeRichText(`<p>${esc(body.text).replace(/\n/g, '<br>')}</p>`);
    const meta = getSetting<TodayLine | null>(db, u, 'todayLine');
    const existing = meta && meta.date === today
      ? db.prepare('SELECT id FROM journal_entries WHERE id = ? AND user_id = ?').get(meta.entryId, u)
      : undefined;
    const now = nowIso();
    let entryId: string;
    if (existing) {
      entryId = meta!.entryId;
      db.prepare('UPDATE journal_entries SET content_html = ?, content_text = ?, entry_date = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
        clean, htmlToText(clean), today, now, entryId, u,
      );
    } else {
      entryId = id();
      db.prepare(
        `INSERT INTO journal_entries (id, user_id, title, content_html, content_text, entry_date, mode, mood, is_draft, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'free', NULL, 0, ?, ?)`,
      ).run(entryId, u, `A line for today · ${longDate(today)}`, clean, htmlToText(clean), today, now, now);
    }
    setSetting(db, u, 'todayLine', { date: today, entryId } satisfies TodayLine);
    res.json(await buildToday(db, u));
  });

  /** Pick (or clear) the top task for today. */
  r.put('/top-task', async (req, res) => {
    const u = uid(req);
    const body = z.object({ taskId: z.string().max(80).nullable() }).parse(req.body);
    const today = date();
    if (body.taskId) {
      const task = db.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?').get(body.taskId, u);
      if (!task) throw new HttpError(404, 'Task not found');
    }
    setSetting(db, u, 'todayTopTask', { date: today, taskId: body.taskId } satisfies TodayTopTask);
    res.json(await buildToday(db, u));
  });

  /** End-of-day close: three short questions become one guided journal entry, and a chosen task moves to tomorrow. */
  r.post('/close', async (req, res) => {
    const u = uid(req);
    const body = z.object({
      wentWell: z.string().max(4000).optional().default(''),
      hard: z.string().max(4000).optional().default(''),
      tomorrow: z.string().max(4000).optional().default(''),
      tomorrowTaskId: z.string().max(80).nullable().optional(),
      mood: z.number().int().min(1).max(5).nullable().optional(),
    }).parse(req.body);
    const filled = [
      { prompt: 'What went well today?', answer: body.wentWell },
      { prompt: 'What was hard today?', answer: body.hard },
      { prompt: 'One thing for tomorrow', answer: body.tomorrow },
    ].filter((a) => a.answer.trim().length > 0);
    if (filled.length === 0) throw new HttpError(400, 'Answer at least one question first');

    const today = date();
    const tomorrow = addDaysKey(today, 1);
    const clean = sanitizeRichText(answersHtml(filled));
    const title = `End of day · ${longDate(today)}`;
    const now = nowIso();
    const prev = getSetting<DayClose | null>(db, u, 'dayClose');
    const prevRow = prev && prev.date === today
      ? db.prepare('SELECT id FROM journal_entries WHERE id = ? AND user_id = ?').get(prev.entryId, u)
      : undefined;
    let entryId: string;
    if (prevRow) {
      entryId = prev!.entryId;
      db.prepare('UPDATE journal_entries SET title = ?, content_html = ?, content_text = ?, entry_date = ?, mode = ?, mood = ?, is_draft = 0, updated_at = ? WHERE id = ? AND user_id = ?').run(
        title, clean, htmlToText(clean), today, 'guided', body.mood ?? null, now, entryId, u,
      );
    } else {
      entryId = id();
      db.prepare(
        `INSERT INTO journal_entries (id, user_id, title, content_html, content_text, entry_date, mode, mood, is_draft, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'guided', ?, 0, ?, ?)`,
      ).run(entryId, u, title, clean, htmlToText(clean), today, body.mood ?? null, now, now);
    }

    let chosenTaskId: string | null = null;
    const topMeta = getSetting<TodayTopTask | null>(db, u, 'todayTopTask');
    const requested = body.tomorrowTaskId !== undefined ? body.tomorrowTaskId : (topMeta && topMeta.date === today ? topMeta.taskId : null);
    if (requested) {
      const task = db.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?').get(requested, u);
      if (task) {
        db.prepare('UPDATE tasks SET due_date = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(tomorrow, now, requested, u);
        chosenTaskId = requested;
      }
    }
    setSetting(db, u, 'dayClose', { date: today, entryId, taskId: chosenTaskId } satisfies DayClose);
    res.status(201).json({ ok: true, entryId, taskId: chosenTaskId, tomorrow, today: await buildToday(db, u) });
  });

  return r;
}
