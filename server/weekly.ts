/** Weekly life review: gathers real records for a week and drafts a linked, editable review. */
import type { DB } from './db.js';
import { z } from 'zod';
import { nowIso, parseJson, HttpError } from './util.js';
import { addDaysKey, diffDays, todayInTz } from './focus.js';
import { callAi, parseAiJson, requireAiConfig } from './ai.js';
import { publicSources } from './context.js';

export function weekStartOf(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export interface ReviewSource {
  ref: string;
  type: string;
  id: string;
  title: string;
  subtitle: string;
  date?: string | null;
}

export function weeklyData(db: DB, userId: string, weekDate?: string, today: string = todayInTz()) {
  const weekStart = weekStartOf(weekDate && /^\d{4}-\d{2}-\d{2}$/.test(weekDate) ? weekDate : today);
  const from = weekStart;
  const to = addDaysKey(weekStart, 6);
  const inRange = (col: string) => `${col} >= ? AND ${col} <= ?`;

  const journal = (db.prepare(
    `SELECT id, COALESCE(NULLIF(title,''),'(untitled entry)') AS title, entry_date, substr(content_text,1,220) AS excerpt
     FROM journal_entries WHERE user_id = ? AND archived_at IS NULL AND is_draft = 0 AND ${inRange('entry_date')} ORDER BY entry_date ASC`,
  ).all(userId, from, to) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, title: r.title as string, date: r.entry_date as string, excerpt: r.excerpt as string,
  }));

  const tasksCompleted = (db.prepare(
    `SELECT t.id, t.title, substr(t.completed_at,1,10) AS date, p.name AS project
     FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
     WHERE t.user_id = ? AND t.status = 'done' AND ${inRange('substr(t.completed_at,1,10)')} ORDER BY t.completed_at ASC`,
  ).all(userId, from, to) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, title: r.title as string, date: r.date as string, project: (r.project as string | null) ?? null,
  }));

  // Unfinished / overdue tasks at the end of the week (open now).
  const tasksOpen = (db.prepare(
    `SELECT t.id, t.title, t.status, t.due_date, p.name AS project FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
     WHERE t.user_id = ? AND t.status <> 'done' ORDER BY CASE WHEN t.due_date IS NOT NULL AND t.due_date < ? THEN 0 ELSE 1 END,
     COALESCE(t.due_date, '9999-12-31') ASC LIMIT 20`,
  ).all(userId, today) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, title: r.title as string, status: r.status as string,
    dueDate: (r.due_date as string | null) ?? null, overdue: !!(r.due_date && String(r.due_date) < today),
    project: (r.project as string | null) ?? null,
  }));

  const projects = (db.prepare(
    `SELECT p.id, p.name, p.status, substr(p.updated_at,1,10) AS updated,
            (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'done' AND ${inRange('substr(t.completed_at,1,10)')}) AS done_tasks,
            (SELECT COALESCE(SUM(e.duration_seconds),0) FROM time_entries e WHERE e.project_id = p.id AND ${inRange('e.entry_date')}) AS tracked
     FROM projects p WHERE p.user_id = ? AND p.archived_at IS NULL AND (
       (p.status = 'completed' AND ${inRange('substr(p.updated_at,1,10)')}) OR
       (p.status = 'active' AND (substr(p.updated_at,1,10) >= ?))
     ) ORDER BY p.updated_at DESC LIMIT 10`,
  ).all(from, to, from, to, userId, from, to, from) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, name: r.name as string, status: r.status as string, updated: r.updated as string,
    doneTasks: Number(r.done_tasks ?? 0), trackedSeconds: Number(r.tracked ?? 0),
  }));

  const goals = (db.prepare(
    `SELECT g.id, g.title, g.progress, g.status, g.target_date,
            (SELECT COUNT(*) FROM milestones m WHERE m.goal_id = g.id AND m.completed = 1 AND ${inRange('substr(m.completed_at,1,10)')}) AS milestones_done
     FROM goals g WHERE g.user_id = ? AND g.archived_at IS NULL AND (
       (g.status = 'completed' AND ${inRange('substr(g.completed_at,1,10)')}) OR
       (g.status = 'active' AND ${inRange('substr(g.updated_at,1,10)')})
     ) ORDER BY g.updated_at DESC LIMIT 10`,
  ).all(from, to, userId, from, to, from, to) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, title: r.title as string, progress: Number(r.progress ?? 0), status: r.status as string,
    targetDate: (r.target_date as string | null) ?? null, milestonesDone: Number(r.milestones_done ?? 0),
  }));

  const habits = (db.prepare(
    `SELECT h.id, h.name, h.frequency, h.target_per_period,
            (SELECT COUNT(*) FROM habit_logs l WHERE l.habit_id = h.id AND ${inRange('l.date')}) AS logs
     FROM habits h WHERE h.user_id = ? AND h.archived_at IS NULL ORDER BY h.name COLLATE NOCASE`,
  ).all(from, to, userId) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, name: r.name as string, frequency: r.frequency as string, target: Number(r.target_per_period ?? 1), logs: Number(r.logs ?? 0),
  }));

  const books = {
    started: (db.prepare(`SELECT id, title, author FROM books WHERE user_id = ? AND started_at BETWEEN ? AND ?`).all(userId, from, to) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: r.title as string, author: r.author as string })),
    finished: (db.prepare(`SELECT id, title, author FROM books WHERE user_id = ? AND finished_at BETWEEN ? AND ?`).all(userId, from, to) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: r.title as string, author: r.author as string })),
    notes: Number((db.prepare(`SELECT COUNT(*) AS c FROM book_notes n JOIN books b ON b.id = n.book_id WHERE b.user_id = ? AND substr(n.created_at,1,10) BETWEEN ? AND ?`).get(userId, from, to) as { c: number }).c),
  };

  const memories = (db.prepare(`SELECT id, title, date FROM memories WHERE user_id = ? AND ${inRange('date')} ORDER BY date ASC`).all(userId, from, to) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: r.title as string, date: r.date as string }));
  const achievements = (db.prepare(`SELECT id, title, date FROM achievements WHERE user_id = ? AND ${inRange('date')} ORDER BY date ASC`).all(userId, from, to) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: r.title as string, date: r.date as string }));

  const timeRows = (db.prepare(
    `SELECT e.id, COALESCE(NULLIF(e.title,''), c.name) AS title, c.name AS category, e.entry_date AS date, e.duration_seconds, e.source
     FROM time_entries e JOIN time_categories c ON c.id = e.category_id WHERE e.user_id = ? AND ${inRange('e.entry_date')} ORDER BY e.entry_date ASC`,
  ).all(userId, from, to) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, title: r.title as string, category: r.category as string, date: r.date as string,
    minutes: Math.round(Number(r.duration_seconds ?? 0) / 60), source: r.source as string,
  }));
  const timeTotalMinutes = timeRows.reduce((a, r) => a + r.minutes, 0);
  const byCategory: Record<string, number> = {};
  for (const r of timeRows) byCategory[r.category] = (byCategory[r.category] ?? 0) + r.minutes;

  return {
    weekStart, from, to, today,
    journal, tasksCompleted, tasksOpen, projects, goals, habits, books, memories, achievements,
    time: { entries: timeRows, totalMinutes: timeTotalMinutes, byCategory },
    counts: {
      journal: journal.length, tasksCompleted: tasksCompleted.length, tasksOpen: tasksOpen.length,
      overdueTasks: tasksOpen.filter((t) => t.overdue).length, projects: projects.length, goals: goals.length,
      habitLogs: habits.reduce((a, h) => a + h.logs, 0), memories: memories.length, achievements: achievements.length,
      booksFinished: books.finished.length, trackMinutes: timeTotalMinutes,
    },
  };
}

/** Flatten the week's records into numbered sources for citations. */
export function weeklySources(data: ReturnType<typeof weeklyData>): ReviewSource[] {
  const out: ReviewSource[] = [];
  const add = (type: string, id: string, title: string, subtitle: string, date?: string | null) => {
    out.push({ ref: `S${out.length + 1}`, type, id, title, subtitle, date: date ?? null });
  };
  for (const j of data.journal) add('journal', j.id, j.title, `journal entry · ${j.date}`, j.date);
  for (const t of data.tasksCompleted) add('task', t.id, t.title, `completed task · ${t.date}${t.project ? ` · ${t.project}` : ''}`, t.date);
  for (const t of data.tasksOpen) add('task', t.id, t.title, `open task${t.overdue ? ' · overdue' : ''}${t.project ? ` · ${t.project}` : ''}`, t.dueDate);
  for (const p of data.projects) add('project', p.id, p.name, `project · ${p.status}`, p.updated);
  for (const g of data.goals) add('goal', g.id, g.title, `goal · ${g.progress}% · ${g.status}`, g.targetDate);
  for (const h of data.habits) add('habit', h.id, h.name, `habit · ${h.logs} check-in${h.logs === 1 ? '' : 's'} this week`, null);
  for (const b of data.books.started) add('book', b.id, b.title, `started reading${b.author ? ` · ${b.author}` : ''}`, null);
  for (const b of data.books.finished) add('book', b.id, b.title, `finished reading${b.author ? ` · ${b.author}` : ''}`, null);
  for (const m of data.memories) add('memory', m.id, m.title, `memory · ${m.date}`, m.date);
  for (const a of data.achievements) add('achievement', a.id, a.title, `achievement · ${a.date}`, a.date);
  for (const t of data.time.entries) add('time', t.id, t.title, `time · ${t.date} · ${t.minutes} min · ${t.category}`, t.date);
  return out;
}

/** Compact text block with sources for the model. Journal excerpts are included; nothing else is truncated away. */
function sourceBlock(data: ReturnType<typeof weeklyData>, sources: ReviewSource[]): string {
  const journalById = new Map(data.journal.map((j) => [j.id, j]));
  return sources.map((s) => {
    const excerpt = s.type === 'journal' ? `\n  “${journalById.get(s.id)?.excerpt ?? ''}”` : '';
    return `[${s.ref}] ${s.type} · ${s.title} (${s.subtitle})${excerpt}`;
  }).join('\n');
}

const ReviewSchema = z.object({
  summary: z.string().trim().min(1).max(2000),
  moments: z.array(z.object({ text: z.string().trim().min(1).max(500), refs: z.array(z.string()).default([]) })).max(8).default([]),
  progress: z.array(z.object({ text: z.string().trim().min(1).max(500), refs: z.array(z.string()).default([]) })).max(8).default([]),
  unfinished: z.array(z.object({ text: z.string().trim().min(1).max(500), refs: z.array(z.string()).default([]) })).max(8).default([]),
  connections: z.array(z.object({ text: z.string().trim().min(1).max(700), refs: z.array(z.string()).default([]) })).max(6).default([]),
  questions: z.array(z.string().trim().min(1).max(400)).max(5).default([]),
  priorities: z.array(z.object({ text: z.string().trim().min(1).max(400), refs: z.array(z.string()).default([]) })).max(5).default([]),
});

export function getWeeklyReview(db: DB, userId: string, weekDate?: string, today: string = todayInTz()) {
  const data = weeklyData(db, userId, weekDate, today);
  const row = db.prepare(`SELECT reflection, sources, updated_at FROM retrospectives WHERE user_id = ? AND period = 'week' AND period_key = ?`).get(userId, data.weekStart) as
    | { reflection: string; sources: string; updated_at: string }
    | undefined;
  return {
    ...data,
    review: {
      content: row?.reflection ?? '',
      sources: parseJson<ReviewSource[]>(row?.sources, []),
      updatedAt: row?.updated_at ?? null,
    },
  };
}

function validRefs(refs: string[], known: Set<string>): string[] {
  return [...new Set(refs.filter((r) => known.has(r)))];
}

function renderReview(r: z.infer<typeof ReviewSchema>): string {
  const section = (title: string, items: { text: string; refs: string[] }[]) =>
    items.length ? `\n\n## ${title}\n${items.map((i) => `- ${i.text}${i.refs.length ? ` ${i.refs.map((x) => `[${x}]`).join(' ')}` : ''}`).join('\n')}` : '';
  let md = `## Summary\n${r.summary}`;
  md += section('Notable moments', r.moments);
  md += section('Progress made', r.progress);
  md += section('Still in progress', r.unfinished);
  md += section('Connections', r.connections);
  if (r.questions.length) md += `\n\n## Questions to sit with\n${r.questions.map((q) => `- ${q}`).join('\n')}`;
  md += section('Possible priorities for next week', r.priorities);
  return md.trim();
}

export async function generateWeeklyReview(db: DB, userId: string, weekDate?: string, today: string = todayInTz()) {
  requireAiConfig(db, userId);
  const data = weeklyData(db, userId, weekDate, today);
  const sources = weeklySources(data);
  const known = new Set(sources.map((s) => s.ref));
  const prompt = `Write a gentle weekly life review for the week ${data.from} to ${data.to} using ONLY the numbered records below. Do not invent events, feelings, dates or details. Do not use guilt or failure language: unfinished tasks and missed habits are simply "still in progress" or "not this week". Do not assume how the person felt.

Return ONLY a JSON object with this exact shape:
{
  "summary": "2-4 calm sentences about the week",
  "moments": [{"text": "...", "refs": ["S1"]}],
  "progress": [{"text": "...", "refs": ["S1"]}],
  "unfinished": [{"text": "...", "refs": ["S1"]}],
  "connections": [{"text": "an interesting link between different areas of life, only if the records support it", "refs": ["S1","S2"]}],
  "questions": ["2-4 optional reflection questions grounded in this week"],
  "priorities": [{"text": "a possible priority for next week", "refs": ["S1"]}]
}
Only cite reference ids that exist below. Keep bullets short (max 25 words). Omit a section (empty array) if the records do not support it.

Records (${sources.length}):
${sourceBlock(data, sources) || '(no records this week)'}`;
  const text = await callAi(db, userId, [
    { role: 'system', content: 'You are a calm, honest assistant inside a private personal life app. Reply with valid JSON only. Never invent facts, emotions or events.' },
    { role: 'user', content: prompt },
  ], { maxTokens: 1400, temperature: 0.4 });
  const parsedRaw = parseAiJson<unknown>(text);
  const normalized = normalizeReview(parsedRaw, known);
  const parsed = ReviewSchema.safeParse(normalized);
  if (!parsed.success) throw new HttpError(502, 'The AI returned a review in an unexpected shape. Try again.');
  const markdown = renderReview(parsed.data);
  const now = nowIso();
  db.prepare(
    `INSERT INTO retrospectives (user_id, period, period_key, reflection, sources, updated_at) VALUES (?, 'week', ?, ?, ?, ?)
     ON CONFLICT(user_id, period, period_key) DO UPDATE SET reflection = excluded.reflection, sources = excluded.sources, updated_at = excluded.updated_at`,
  ).run(userId, data.weekStart, markdown, JSON.stringify(sources), now);
  return getWeeklyReview(db, userId, data.weekStart, today);
}

/** Accept small shape differences (e.g. a plain string where an object was asked) and drop unknown citations. */
function normalizeReview(raw: unknown, known: Set<string>): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const r = raw as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  const items = (v: unknown) => list(v).map((x) => {
    if (typeof x === 'string') return { text: x, refs: [] };
    if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>;
      return {
        text: String(o.text ?? o.title ?? o.description ?? '').trim(),
        refs: validRefs(Array.isArray(o.refs) ? o.refs.map(String) : [], known),
      };
    }
    return null;
  }).filter((x): x is { text: string; refs: string[] } => !!x && x.text.length > 0);
  return {
    summary: typeof r.summary === 'string' ? r.summary.trim() : '',
    moments: items(r.moments),
    progress: items(r.progress),
    unfinished: items(r.unfinished ?? r['still_in_progress'] ?? r.unfinishedItems),
    connections: items(r.connections),
    questions: list(r.questions).map((q) => String(q ?? '').trim()).filter(Boolean),
    priorities: items(r.priorities),
  };
}

export function saveWeeklyReview(db: DB, userId: string, weekDate: string, content: string) {
  const weekStart = weekStartOf(weekDate);
  const cur = db.prepare(`SELECT sources FROM retrospectives WHERE user_id = ? AND period = 'week' AND period_key = ?`).get(userId, weekStart) as { sources: string } | undefined;
  db.prepare(
    `INSERT INTO retrospectives (user_id, period, period_key, reflection, sources, updated_at) VALUES (?, 'week', ?, ?, ?, ?)
     ON CONFLICT(user_id, period, period_key) DO UPDATE SET reflection = excluded.reflection, updated_at = excluded.updated_at`,
  ).run(userId, weekStart, content.slice(0, 50000), cur?.sources ?? '[]', nowIso());
  return { ok: true, weekStart };
}

export { publicSources, diffDays };
