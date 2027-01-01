/** Goals, milestones and New Year's resolutions (with multi-year archive). */
import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db.js';
import type { AuthedRequest } from '../auth.js';
import { id, nowIso, HttpError } from '../util.js';
import { addRelation, getRelations, getTags, logActivity, setTags } from '../core.js';
import { deleteItemRelations, syncLinks } from '../links.js';
import { autoAchievement, getSetting, recomputeGoal, type AutomationSettings } from '../automations.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES = ['short', 'long', 'monthly', 'resolution'] as const;
const STATUSES = ['active', 'completed', 'paused'] as const;

const goalInput = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(20000).optional(),
  type: z.enum(TYPES).optional(),
  category: z.string().max(60).optional(),
  status: z.enum(STATUSES).optional(),
  progress: z.number().int().min(0).max(100).optional(),
  progressMode: z.enum(['manual', 'milestones', 'tasks']).optional(),
  startDate: z.string().regex(DATE_RE).nullable().optional(),
  targetDate: z.string().regex(DATE_RE).nullable().optional(),
  resolutionYear: z.number().int().min(1900).max(2200).nullable().optional(),
  tags: z.array(z.string()).optional(),
  links: z.array(z.object({ type: z.string(), id: z.string(), kind: z.string().optional() })).optional(),
  milestones: z.array(z.object({ title: z.string().trim().min(1).max(200), dueDate: z.string().regex(DATE_RE).nullable().optional() })).optional(),
});

function milestonesFor(db: DB, goalId: string) {
  return (
    db.prepare('SELECT * FROM milestones WHERE goal_id = ? ORDER BY sort_order, rowid').all(goalId) as Record<string, unknown>[]
  ).map((m) => ({
    id: m.id as string,
    goalId: m.goal_id as string,
    title: m.title as string,
    completed: !!m.completed,
    completedAt: (m.completed_at as string | null) ?? null,
    dueDate: (m.due_date as string | null) ?? null,
    sortOrder: m.sort_order as number,
  }));
}

function mapGoal(db: DB, row: Record<string, unknown>) {
  return {
    id: row.id as string,
    title: row.title as string,
    description: row.description as string,
    type: row.type as string,
    category: row.category as string,
    status: row.status as string,
    progress: row.progress as number,
    progressMode: row.progress_mode as string,
    startDate: (row.start_date as string | null) ?? null,
    targetDate: (row.target_date as string | null) ?? null,
    completedAt: (row.completed_at as string | null) ?? null,
    resolutionYear: (row.resolution_year as number | null) ?? null,
    carriedToYear: (row.carried_to_year as number | null) ?? null,
    archivedAt: (row.archived_at as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    milestones: milestonesFor(db, row.id as string),
    tags: getTags(db, 'goal', row.id as string),
    links: getRelations(db, row.user_id as string, 'goal', row.id as string),
  };
}

export function goalsRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/', (req, res) => {
    const u = uid(req);
    const where = ['user_id = ?'];
    const args: unknown[] = [u];
    const type = typeof req.query.type === 'string' ? req.query.type : '';
    if (type && TYPES.includes(type as never)) { where.push('type = ?'); args.push(type); }
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    if (status && STATUSES.includes(status as never)) { where.push('status = ?'); args.push(status); }
    const year = Number(req.query.year);
    if (Number.isInteger(year) && year > 1900) { where.push('resolution_year = ?'); args.push(year); }
    const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : '';
    const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : '';
    if (from) { where.push('(target_date IS NULL OR target_date >= ?)'); args.push(from); }
    if (to) { where.push('(target_date IS NULL OR target_date <= ?)'); args.push(to); }
    const includeArchived = req.query.includeArchived === '1' || req.query.includeArchived === 'true';
    if (req.query.archived === 'only') where.push('archived_at IS NOT NULL');
    else if (!includeArchived) where.push('archived_at IS NULL');
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    if (q) { where.push(`(lower(title) LIKE ? OR lower(description) LIKE ?)`); args.push(`%${q}%`, `%${q}%`); }
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    if (category) { where.push('category = ?'); args.push(category); }
    const rows = db
      .prepare(`SELECT * FROM goals WHERE ${where.join(' AND ')} ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, COALESCE(target_date, '9999-12-31'), created_at DESC`)
      .all(...args) as Record<string, unknown>[];
    res.json({ items: rows.map((row) => mapGoal(db, row)), total: rows.length });
  });

  r.get('/categories', (req, res) => {
    const rows = db
      .prepare(`SELECT DISTINCT category FROM goals WHERE user_id = ? AND category <> '' ORDER BY category`)
      .all(uid(req)) as { category: string }[];
    res.json({ items: rows.map((x) => x.category) });
  });

  r.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM goals WHERE id = ? AND user_id = ?').get(req.params.id, uid(req)) as
      | Record<string, unknown>
      | undefined;
    if (!row) throw new HttpError(404, 'Goal not found');
    res.json({ item: mapGoal(db, row) });
  });

  r.post('/', (req, res) => {
    const u = uid(req);
    const body = goalInput.parse(req.body);
    if (!body.title) throw new HttpError(400, 'A goal needs a title');
    const gid = id();
    const now = nowIso();
    const type = body.type ?? 'short';
    const year = type === 'resolution' ? (body.resolutionYear ?? new Date().getFullYear()) : (body.resolutionYear ?? null);
    db.prepare(
      `INSERT INTO goals (id, user_id, title, description, type, category, status, progress, progress_mode, start_date, target_date, resolution_year, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      gid, u, body.title, body.description ?? '', type, body.category ?? '', body.progress ?? 0,
      body.progressMode ?? (body.milestones?.length ? 'milestones' : 'manual'),
      body.startDate ?? null, body.targetDate ?? null, year, now, now,
    );
    if (body.milestones?.length) {
      const stmt = db.prepare('INSERT INTO milestones (id, goal_id, title, due_date, sort_order) VALUES (?, ?, ?, ?, ?)');
      body.milestones.forEach((m, i) => stmt.run(id(), gid, m.title, m.dueDate ?? null, i));
      recomputeGoal(db, u, gid);
    }
    if (body.tags) setTags(db, u, 'goal', gid, body.tags);
    if (body.links) syncLinks(db, u, 'goal', gid, body.links);
    logActivity(db, u, 'goal', gid, 'created');
    const row = db.prepare('SELECT * FROM goals WHERE id = ?').get(gid) as Record<string, unknown>;
    res.status(201).json({ item: mapGoal(db, row) });
  });

  r.patch('/:id', (req, res) => {
    const u = uid(req);
    const body = goalInput.parse(req.body);
    const cur = db.prepare('SELECT * FROM goals WHERE id = ? AND user_id = ?').get(req.params.id, u) as
      | Record<string, unknown>
      | undefined;
    if (!cur) throw new HttpError(404, 'Goal not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const set = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };
    if (body.title !== undefined) set('title', body.title);
    if (body.description !== undefined) set('description', body.description);
    if (body.type !== undefined) set('type', body.type);
    if (body.category !== undefined) set('category', body.category);
    if (body.status !== undefined) {
      set('status', body.status);
      set('completed_at', body.status === 'completed' ? nowIso() : null);
      if (body.status === 'completed') set('progress', 100);
    }
    if (body.progress !== undefined) set('progress', body.progress);
    if (body.progressMode !== undefined) set('progress_mode', body.progressMode);
    if (body.startDate !== undefined) set('start_date', body.startDate);
    if (body.targetDate !== undefined) set('target_date', body.targetDate);
    if (body.resolutionYear !== undefined) set('resolution_year', body.resolutionYear);
    set('updated_at', nowIso());
    db.prepare(`UPDATE goals SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...args, req.params.id, u);
    if (body.tags !== undefined) setTags(db, u, 'goal', req.params.id, body.tags);
    if (body.links !== undefined) syncLinks(db, u, 'goal', req.params.id, body.links);
    if (body.progressMode !== undefined || body.progress !== undefined || body.status === 'active') {
      recomputeGoal(db, u, req.params.id);
    }
    const row = db.prepare('SELECT * FROM goals WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapGoal(db, row) });
  });

  r.post('/:id/complete', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT * FROM goals WHERE id = ? AND user_id = ?').get(req.params.id, u) as
      | Record<string, unknown>
      | undefined;
    if (!cur) throw new HttpError(404, 'Goal not found');
    const now = nowIso();
    db.prepare(`UPDATE goals SET status = 'completed', progress = 100, completed_at = ?, updated_at = ? WHERE id = ?`).run(now, now, req.params.id);
    const automation = getSetting<AutomationSettings>(db, u, 'automation');
    if (automation.autoAchievements) {
      autoAchievement(db, u, {
        title: `Completed goal: ${String(cur.title)}`,
        description: 'Awarded automatically when this goal was completed.',
        category: 'Goals',
        icon: 'trophy',
        goalId: req.params.id,
      });
    }
    const row = db.prepare('SELECT * FROM goals WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapGoal(db, row) });
  });

  r.post('/:id/reopen', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM goals WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Goal not found');
    db.prepare(`UPDATE goals SET status = 'active', completed_at = NULL, progress = CASE WHEN progress >= 100 THEN 90 ELSE progress END, updated_at = ? WHERE id = ?`).run(nowIso(), req.params.id);
    recomputeGoal(db, u, req.params.id);
    const row = db.prepare('SELECT * FROM goals WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapGoal(db, row) });
  });

  r.post('/:id/archive', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM goals WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Goal not found');
    const archived = req.body?.archived !== false;
    db.prepare('UPDATE goals SET archived_at = ?, updated_at = ? WHERE id = ?').run(archived ? nowIso() : null, nowIso(), req.params.id);
    const row = db.prepare('SELECT * FROM goals WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapGoal(db, row) });
  });

  r.delete('/:id', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM goals WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Goal not found');
    db.prepare('DELETE FROM goals WHERE id = ? AND user_id = ?').run(req.params.id, u);
    deleteItemRelations(db, u, 'goal', req.params.id);
    res.json({ ok: true });
  });

  /** Save an approved plan (milestones + first tasks) to an existing goal. Only called after explicit approval. */
  r.post('/:id/apply-plan', (req, res) => {
    const u = uid(req);
    const goal = db.prepare('SELECT * FROM goals WHERE id = ? AND user_id = ?').get(req.params.id, u) as Record<string, unknown> | undefined;
    if (!goal) throw new HttpError(404, 'Goal not found');
    const body = z.object({
      milestones: z.array(z.object({ title: z.string().trim().min(1).max(200), dueDate: z.string().regex(DATE_RE).nullable().optional() })).max(30).optional(),
      tasks: z.array(z.object({ title: z.string().trim().min(1).max(200), description: z.string().max(2000).optional() })).max(30).optional(),
    }).parse(req.body ?? {});
    const milestones = body.milestones ?? [];
    const tasks = body.tasks ?? [];
    if (milestones.length === 0 && tasks.length === 0) throw new HttpError(400, 'Nothing to add');
    const now = nowIso();
    let createdMilestones = 0;
    let createdTasks = 0;
    db.transaction(() => {
      let order = (db.prepare('SELECT COUNT(*) AS c FROM milestones WHERE goal_id = ?').get(req.params.id) as { c: number }).c;
      const mStmt = db.prepare('INSERT INTO milestones (id, goal_id, title, due_date, sort_order) VALUES (?, ?, ?, ?, ?)');
      for (const m of milestones) {
        mStmt.run(id(), req.params.id, m.title, m.dueDate ?? null, order++);
        createdMilestones++;
      }
      const tStmt = db.prepare('INSERT INTO tasks (id, user_id, title, description, status, priority, created_at, updated_at) VALUES (?, ?, ?, ?, \'todo\', \'medium\', ?, ?)');
      for (const t of tasks) {
        const tid = id();
        tStmt.run(tid, u, t.title, t.description ?? '', now, now);
        addRelation(db, u, 'task', tid, 'goal', req.params.id, 'tracked_for');
        createdTasks++;
      }
      if (createdMilestones > 0) db.prepare("UPDATE goals SET progress_mode = 'milestones', updated_at = ? WHERE id = ?").run(now, req.params.id);
      else db.prepare('UPDATE goals SET updated_at = ? WHERE id = ?').run(now, req.params.id);
    })();
    recomputeGoal(db, u, req.params.id);
    const row = db.prepare('SELECT * FROM goals WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.status(201).json({ item: mapGoal(db, row), created: { milestones: createdMilestones, tasks: createdTasks } });
  });

  // ---------------------------------------------------------- milestones
  r.post('/:id/milestones', (req, res) => {
    const u = uid(req);
    const goal = db.prepare('SELECT id FROM goals WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!goal) throw new HttpError(404, 'Goal not found');
    const body = z.object({ title: z.string().trim().min(1).max(200), dueDate: z.string().regex(DATE_RE).nullable().optional() }).parse(req.body);
    const count = (db.prepare('SELECT COUNT(*) AS c FROM milestones WHERE goal_id = ?').get(req.params.id) as { c: number }).c;
    const mid = id();
    db.prepare('INSERT INTO milestones (id, goal_id, title, due_date, sort_order) VALUES (?, ?, ?, ?, ?)').run(mid, req.params.id, body.title, body.dueDate ?? null, count);
    db.prepare(`UPDATE goals SET progress_mode = 'milestones', updated_at = ? WHERE id = ?`).run(nowIso(), req.params.id);
    recomputeGoal(db, u, req.params.id);
    res.status(201).json({ milestones: milestonesFor(db, req.params.id) });
  });

  r.patch('/:id/milestones/:mid', (req, res) => {
    const u = uid(req);
    const goal = db.prepare('SELECT id FROM goals WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!goal) throw new HttpError(404, 'Goal not found');
    const m = db.prepare('SELECT * FROM milestones WHERE id = ? AND goal_id = ?').get(req.params.mid, req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!m) throw new HttpError(404, 'Milestone not found');
    const body = z.object({
      title: z.string().trim().min(1).max(200).optional(),
      completed: z.boolean().optional(),
      dueDate: z.string().regex(DATE_RE).nullable().optional(),
    }).parse(req.body);
    if (body.title !== undefined) db.prepare('UPDATE milestones SET title = ? WHERE id = ?').run(body.title, req.params.mid);
    if (body.dueDate !== undefined) db.prepare('UPDATE milestones SET due_date = ? WHERE id = ?').run(body.dueDate, req.params.mid);
    if (body.completed !== undefined) {
      db.prepare('UPDATE milestones SET completed = ?, completed_at = ? WHERE id = ?').run(body.completed ? 1 : 0, body.completed ? nowIso() : null, req.params.mid);
    }
    recomputeGoal(db, u, req.params.id);
    const row = db.prepare('SELECT * FROM goals WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapGoal(db, row) });
  });

  r.delete('/:id/milestones/:mid', (req, res) => {
    const u = uid(req);
    const goal = db.prepare('SELECT id FROM goals WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!goal) throw new HttpError(404, 'Goal not found');
    db.prepare('DELETE FROM milestones WHERE id = ? AND goal_id = ?').run(req.params.mid, req.params.id);
    recomputeGoal(db, u, req.params.id);
    res.json({ milestones: milestonesFor(db, req.params.id) });
  });

  return r;
}

export function resolutionsRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/', (req, res) => {
    const u = uid(req);
    const rows = db
      .prepare(`SELECT resolution_year AS year, COUNT(*) AS total,
                SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
                AVG(progress) AS avgProgress
                FROM goals WHERE user_id = ? AND type = 'resolution' AND resolution_year IS NOT NULL AND archived_at IS NULL
                GROUP BY resolution_year ORDER BY resolution_year DESC`)
      .all(u) as { year: number; total: number; completed: number; avgProgress: number }[];
    res.json({
      items: rows.map((x) => ({
        year: x.year,
        total: x.total,
        completed: x.completed ?? 0,
        avgProgress: Math.round(x.avgProgress ?? 0),
      })),
      currentYear: new Date().getFullYear(),
    });
  });

  r.get('/review', (req, res) => {
    const u = uid(req);
    const year = Number(req.query.year) || new Date().getFullYear();
    const row = db
      .prepare(`SELECT reflection, updated_at FROM retrospectives WHERE user_id = ? AND period = 'resolution' AND period_key = ?`)
      .get(u, String(year)) as { reflection: string; updated_at: string } | undefined;
    res.json({ year, reflection: row?.reflection ?? '', updatedAt: row?.updated_at ?? null });
  });

  r.put('/review', (req, res) => {
    const u = uid(req);
    const body = z.object({ year: z.number().int().min(1900).max(2200), reflection: z.string().max(50000) }).parse(req.body);
    db.prepare(
      `INSERT INTO retrospectives (user_id, period, period_key, reflection, updated_at) VALUES (?, 'resolution', ?, ?, ?)
       ON CONFLICT(user_id, period, period_key) DO UPDATE SET reflection = excluded.reflection, updated_at = excluded.updated_at`,
    ).run(u, String(body.year), body.reflection, nowIso());
    res.json({ ok: true });
  });

  r.post('/carry-over', (req, res) => {
    const u = uid(req);
    const body = z
      .object({
        fromYear: z.number().int().min(1900).max(2200),
        toYear: z.number().int().min(1900).max(2200),
        goalIds: z.array(z.string()).optional(),
      })
      .parse(req.body);
    if (body.fromYear === body.toYear) throw new HttpError(400, 'Pick a different target year');
    const source = db
      .prepare(`SELECT * FROM goals WHERE user_id = ? AND type = 'resolution' AND resolution_year = ? AND status <> 'completed' AND carried_to_year IS NULL`)
      .all(u, body.fromYear) as Record<string, unknown>[];
    const chosen = body.goalIds?.length ? source.filter((g) => body.goalIds!.includes(g.id as string)) : source;
    if (chosen.length === 0) throw new HttpError(400, 'No unfinished resolutions to carry over');
    const now = nowIso();
    const created: string[] = [];
    for (const g of chosen) {
      const newId = id();
      db.prepare(
        `INSERT INTO goals (id, user_id, title, description, type, category, status, progress, progress_mode, start_date, target_date, resolution_year, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'resolution', ?, 'active', 0, ?, NULL, ?, ?, ?, ?)`,
      ).run(newId, u, g.title, g.description, g.category, g.progress_mode, g.target_date, body.toYear, now, now);
      const ms = db.prepare('SELECT title, due_date FROM milestones WHERE goal_id = ? ORDER BY sort_order').all(g.id as string) as { title: string; due_date: string | null }[];
      ms.forEach((m, i) => db.prepare('INSERT INTO milestones (id, goal_id, title, due_date, sort_order) VALUES (?, ?, ?, ?, ?)').run(id(), newId, m.title, m.due_date, i));
      for (const t of getTags(db, 'goal', g.id as string)) {
        db.prepare('INSERT OR IGNORE INTO tags (id, user_id, name) VALUES (?, ?, ?)').run(id(), u, t);
      }
      const tags = getTags(db, 'goal', g.id as string);
      if (tags.length) setTags(db, u, 'goal', newId, tags);
      db.prepare('UPDATE goals SET carried_to_year = ? WHERE id = ?').run(body.toYear, g.id);
      created.push(newId);
    }
    res.status(201).json({ created: created.length, ids: created });
  });

  return r;
}
