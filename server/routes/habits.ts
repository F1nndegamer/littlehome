/** Habits: flexible schedules, logs, forgiving streaks and statistics. */
import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db.js';
import type { AuthedRequest } from '../auth.js';
import { id, nowIso, todayIso, HttpError, parseJson } from '../util.js';
import { deleteItemRelations } from '../links.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const COLORS = ['sage', 'forest', 'moss', 'clay', 'wood', 'stone', 'gold', 'plum'] as const;

const habitInput = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
  icon: z.string().max(40).optional(),
  color: z.enum(COLORS).optional(),
  frequency: z.enum(['daily', 'weekly', 'custom']).optional(),
  targetPerPeriod: z.number().int().min(1).max(50).optional(),
  weekdays: z.array(z.number().int().min(0).max(6)).optional(),
  remindAt: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
});

function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function fmtDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return fmtDate(d);
}

/** Monday of the week containing `date`. */
function weekStart(date: string): string {
  const d = parseDate(date);
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);
  return fmtDate(d);
}

interface HabitRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  frequency: string;
  target_per_period: number;
  weekdays: string;
  remind_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

interface LogRow {
  id: string;
  habit_id: string;
  date: string;
  count: number;
  note: string;
  created_at: string;
}

export interface HabitStats {
  period: 'day' | 'week';
  target: number;
  todayCount: number;
  todayMet: boolean;
  currentStreak: number;
  bestStreak: number;
  completionRate: number;
  rateWindowLabel: string;
  logs: { id: string; date: string; count: number; note: string }[];
  calendar: { date: string; count: number; met: boolean }[];
}

export function computeHabitStats(habit: HabitRow, logs: LogRow[], today: string = todayIso()): HabitStats {
  const target = Math.max(1, habit.target_per_period || 1);
  const isDaily = habit.frequency === 'daily';
  const weekdays = parseJson<number[]>(habit.weekdays, [0, 1, 2, 3, 4, 5, 6]).filter((d) => d >= 0 && d <= 6);
  const byDate = new Map<string, LogRow>();
  for (const l of logs) byDate.set(l.date, l);

  const dayCount = (date: string) => byDate.get(date)?.count ?? 0;

  const weekCount = (ws: string) => {
    let sum = 0;
    for (let i = 0; i < 7; i++) sum += dayCount(addDays(ws, i));
    return sum;
  };

  // Is a day a scheduled day? (daily = every day; weekly = any day; custom = listed weekdays)
  const scheduled = (date: string) => {
    if (habit.frequency !== 'custom') return true;
    return weekdays.includes(parseDate(date).getDay());
  };

  const metDay = (date: string) => dayCount(date) >= target;
  const metWeek = (ws: string) => weekCount(ws) >= target;

  // ---- current streak (forgiving: the current unfinished period never breaks it)
  let currentStreak = 0;
  if (isDaily) {
    let cursor = today;
    if (!scheduled(cursor) || !metDay(cursor)) cursor = addDays(cursor, -1);
    for (let guard = 0; guard < 3650; guard++) {
      if (!scheduled(cursor)) { cursor = addDays(cursor, -1); continue; }
      if (metDay(cursor)) { currentStreak++; cursor = addDays(cursor, -1); } else break;
    }
  } else {
    let ws = weekStart(today);
    // Current week only counts when already met; otherwise look back.
    if (metWeek(ws)) currentStreak++;
    ws = addDays(ws, -7);
    for (let guard = 0; guard < 520; guard++) {
      if (metWeek(ws)) { currentStreak++; ws = addDays(ws, -7); } else break;
    }
  }

  // ---- best streak (from earliest log to today)
  const earliest = logs.reduce((min, l) => (min === null || l.date < min ? l.date : min), null as string | null);
  let bestStreak = currentStreak;
  if (earliest) {
    let run = 0;
    if (isDaily) {
      const days = Math.floor((parseDate(today).getTime() - parseDate(earliest).getTime()) / 86_400_000);
      for (let i = 0; i <= Math.min(days, 3650); i++) {
        const d = addDays(earliest, i);
        if (!scheduled(d)) continue;
        if (metDay(d)) { run++; bestStreak = Math.max(bestStreak, run); } else run = 0;
      }
    } else {
      let ws = weekStart(earliest);
      const end = weekStart(today);
      for (let guard = 0; guard < 600 && ws <= end; guard++) {
        if (metWeek(ws)) { run++; bestStreak = Math.max(bestStreak, run); } else run = 0;
        ws = addDays(ws, 7);
      }
    }
  }

  // ---- completion rate over a recent fixed window
  let completionRate = 0;
  let rateWindowLabel = '';
  if (isDaily) {
    const start = addDays(today, -29);
    let sched = 0, met = 0;
    for (let i = 0; i < 30; i++) {
      const d = addDays(start, i);
      sched++;
      if (metDay(d)) met++;
    }
    completionRate = sched ? Math.round((met / sched) * 100) : 0;
    rateWindowLabel = 'last 30 days';
  } else {
    const start = addDays(weekStart(today), -11 * 7);
    let sched = 0, met = 0;
    for (let i = 0; i < 12; i++) {
      const ws = addDays(start, i * 7);
      if (habit.frequency === 'custom') {
        // Only count weeks where at least one scheduled day exists (always true).
        sched++;
      } else sched++;
      if (metWeek(ws)) met++;
    }
    completionRate = sched ? Math.round((met / sched) * 100) : 0;
    rateWindowLabel = 'last 12 weeks';
  }

  // ---- calendar of the last 371 days (53 weeks) for the heatmap
  const calendar: { date: string; count: number; met: boolean }[] = [];
  const calStart = weekStart(addDays(today, -370));
  for (let i = 0; i < 371; i++) {
    const d = addDays(calStart, i);
    calendar.push({ date: d, count: dayCount(d), met: isDaily ? metDay(d) : dayCount(d) > 0 });
  }

  return {
    period: isDaily ? 'day' : 'week',
    target,
    todayCount: dayCount(today),
    todayMet: isDaily ? metDay(today) : dayCount(today) > 0,
    currentStreak,
    bestStreak,
    completionRate,
    rateWindowLabel,
    calendar,
    logs: logs.map((l) => ({ id: l.id, date: l.date, count: l.count, note: l.note })),
  };
}

function mapHabit(habit: HabitRow, logs: LogRow[], today: string, full = true) {
  const stats = computeHabitStats(habit, logs, today);
  return {
    id: habit.id,
    name: habit.name,
    description: habit.description,
    icon: habit.icon,
    color: habit.color,
    frequency: habit.frequency,
    targetPerPeriod: habit.target_per_period,
    weekdays: parseJson<number[]>(habit.weekdays, [0, 1, 2, 3, 4, 5, 6]),
    remindAt: habit.remind_at,
    archivedAt: habit.archived_at,
    createdAt: habit.created_at,
    updatedAt: habit.updated_at,
    stats: full ? stats : { ...stats, calendar: [], logs: [] },
    logs: full ? stats.logs : [],
  };
}

export function habitsRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;
  const today = (req: unknown) => {
    const q = (req as { query?: Record<string, unknown> }).query?.today;
    return typeof q === 'string' && DATE_RE.test(q) ? q : todayIso();
  };
  const loadLogs = (habitId: string) =>
    db.prepare('SELECT * FROM habit_logs WHERE habit_id = ? ORDER BY date').all(habitId) as LogRow[];

  r.get('/', (req, res) => {
    const u = uid(req);
    const day = today(req);
    const where = ['user_id = ?'];
    if (req.query.archived !== 'only') where.push('archived_at IS NULL');
    else where.push('archived_at IS NOT NULL');
    const rows = db.prepare(`SELECT * FROM habits WHERE ${where.join(' AND ')} ORDER BY created_at`).all(u) as HabitRow[];
    res.json({ items: rows.map((h) => mapHabit(h, loadLogs(h.id), day, true)) });
  });

  r.get('/:id', (req, res) => {
    const u = uid(req);
    const row = db.prepare('SELECT * FROM habits WHERE id = ? AND user_id = ?').get(req.params.id, u) as HabitRow | undefined;
    if (!row) throw new HttpError(404, 'Habit not found');
    res.json({ item: mapHabit(row, loadLogs(row.id), today(req), true) });
  });

  r.post('/', (req, res) => {
    const u = uid(req);
    const body = habitInput.parse(req.body);
    if (!body.name) throw new HttpError(400, 'A habit needs a name');
    const hid = id();
    const now = nowIso();
    db.prepare(
      `INSERT INTO habits (id, user_id, name, description, icon, color, frequency, target_per_period, weekdays, remind_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(hid, u, body.name, body.description ?? '', body.icon ?? 'leaf', body.color ?? 'sage', body.frequency ?? 'daily', body.targetPerPeriod ?? 1, JSON.stringify(body.weekdays ?? [0, 1, 2, 3, 4, 5, 6]), body.remindAt ?? null, now, now);
    const row = db.prepare('SELECT * FROM habits WHERE id = ?').get(hid) as HabitRow;
    res.status(201).json({ item: mapHabit(row, [], today(req), true) });
  });

  r.patch('/:id', (req, res) => {
    const u = uid(req);
    const body = habitInput.parse(req.body);
    const cur = db.prepare('SELECT * FROM habits WHERE id = ? AND user_id = ?').get(req.params.id, u) as HabitRow | undefined;
    if (!cur) throw new HttpError(404, 'Habit not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const set = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };
    if (body.name !== undefined) set('name', body.name);
    if (body.description !== undefined) set('description', body.description);
    if (body.icon !== undefined) set('icon', body.icon);
    if (body.color !== undefined) set('color', body.color);
    if (body.frequency !== undefined) set('frequency', body.frequency);
    if (body.targetPerPeriod !== undefined) set('target_per_period', body.targetPerPeriod);
    if (body.weekdays !== undefined) set('weekdays', JSON.stringify(body.weekdays));
    if (body.remindAt !== undefined) set('remind_at', body.remindAt);
    set('updated_at', nowIso());
    db.prepare(`UPDATE habits SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...args, req.params.id, u);
    const row = db.prepare('SELECT * FROM habits WHERE id = ?').get(req.params.id) as HabitRow;
    res.json({ item: mapHabit(row, loadLogs(row.id), today(req), true) });
  });

  r.post('/:id/archive', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM habits WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Habit not found');
    const archived = req.body?.archived !== false;
    db.prepare('UPDATE habits SET archived_at = ?, updated_at = ? WHERE id = ?').run(archived ? nowIso() : null, nowIso(), req.params.id);
    res.json({ ok: true });
  });

  r.delete('/:id', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM habits WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Habit not found');
    db.prepare('DELETE FROM habits WHERE id = ? AND user_id = ?').run(req.params.id, u);
    deleteItemRelations(db, u, 'habit', req.params.id);
    res.json({ ok: true });
  });

  /** Toggle a day: no log -> log one full target; existing log -> remove it. */
  r.post('/:id/toggle', (req, res) => {
    const u = uid(req);
    const habit = db.prepare('SELECT * FROM habits WHERE id = ? AND user_id = ?').get(req.params.id, u) as HabitRow | undefined;
    if (!habit) throw new HttpError(404, 'Habit not found');
    const date = typeof req.body?.date === 'string' && DATE_RE.test(req.body.date) ? req.body.date : todayIso();
    const existing = db.prepare('SELECT * FROM habit_logs WHERE habit_id = ? AND date = ?').get(req.params.id, date) as LogRow | undefined;
    if (existing) {
      db.prepare('DELETE FROM habit_logs WHERE id = ?').run(existing.id);
    } else {
      db.prepare('INSERT INTO habit_logs (id, habit_id, date, count, note, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        id(), req.params.id, date, Math.max(1, habit.target_per_period || 1), '', nowIso(),
      );
    }
    res.json({ item: mapHabit(habit, loadLogs(habit.id), today(req), true) });
  });

  /** Set an exact count (and optional note) for a day; count 0 removes the log. */
  r.put('/:id/logs', (req, res) => {
    const u = uid(req);
    const habit = db.prepare('SELECT * FROM habits WHERE id = ? AND user_id = ?').get(req.params.id, u) as HabitRow | undefined;
    if (!habit) throw new HttpError(404, 'Habit not found');
    const body = z.object({
      date: z.string().regex(DATE_RE),
      count: z.number().int().min(0).max(1000),
      note: z.string().max(1000).optional(),
    }).parse(req.body);
    const existing = db.prepare('SELECT * FROM habit_logs WHERE habit_id = ? AND date = ?').get(req.params.id, body.date) as LogRow | undefined;
    if (body.count === 0) {
      if (existing) db.prepare('DELETE FROM habit_logs WHERE id = ?').run(existing.id);
    } else if (existing) {
      db.prepare('UPDATE habit_logs SET count = ?, note = ? WHERE id = ?').run(body.count, body.note ?? existing.note, existing.id);
    } else {
      db.prepare('INSERT INTO habit_logs (id, habit_id, date, count, note, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        id(), req.params.id, body.date, body.count, body.note ?? '', nowIso(),
      );
    }
    res.json({ item: mapHabit(habit, loadLogs(habit.id), today(req), true) });
  });

  return r;
}
