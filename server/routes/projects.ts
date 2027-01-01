/** Projects, tasks and subtasks. */
import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db.js';
import type { AuthedRequest } from '../auth.js';
import { id, nowIso, HttpError } from '../util.js';
import { getRelations, getTags, logActivity, setTags } from '../core.js';
import { attachmentsFor, deleteItemRelations, syncLinks } from '../links.js';
import { autoAchievement, getSetting, recomputeGoal, type AutomationSettings } from '../automations.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const COLORS = ['sage', 'forest', 'moss', 'clay', 'wood', 'stone', 'gold', 'plum'] as const;

const projectInput = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  description: z.string().max(30000).optional(),
  color: z.enum(COLORS).optional(),
  status: z.enum(['active', 'paused', 'completed']).optional(),
  startDate: z.string().regex(DATE_RE).nullable().optional(),
  dueDate: z.string().regex(DATE_RE).nullable().optional(),
  tags: z.array(z.string()).optional(),
  links: z.array(z.object({ type: z.string(), id: z.string(), kind: z.string().optional() })).optional(),
});

const taskInput = z.object({
  title: z.string().trim().min(1).max(240).optional(),
  description: z.string().max(20000).optional(),
  projectId: z.string().nullable().optional(),
  status: z.enum(['todo', 'in_progress', 'done']).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  dueDate: z.string().regex(DATE_RE).nullable().optional(),
  sortOrder: z.number().int().optional(),
  links: z.array(z.object({ type: z.string(), id: z.string(), kind: z.string().optional() })).optional(),
  subtasks: z.array(z.object({ title: z.string().trim().min(1).max(240), completed: z.boolean().optional() })).optional(),
});

export function mapTask(db: DB, row: Record<string, unknown>, full = false) {
  const subtasks = (
    db.prepare('SELECT * FROM subtasks WHERE task_id = ? ORDER BY sort_order, rowid').all(row.id as string) as Record<string, unknown>[]
  ).map((s) => ({ id: s.id as string, title: s.title as string, completed: !!s.completed, sortOrder: s.sort_order as number }));
  const task = {
    id: row.id as string,
    title: row.title as string,
    description: row.description as string,
    projectId: (row.project_id as string | null) ?? null,
    status: row.status as string,
    priority: row.priority as string,
    dueDate: (row.due_date as string | null) ?? null,
    completedAt: (row.completed_at as string | null) ?? null,
    sortOrder: row.sort_order as number,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    subtasks,
    links: getRelations(db, row.user_id as string, 'task', row.id as string),
  };
  return full ? { ...task, attachments: attachmentsFor(db, 'task', row.id as string) } : task;
}

function taskCounts(db: DB, projectId: string) {
  const c = db
    .prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END), 0) AS done
       FROM tasks WHERE project_id = ?`,
    )
    .get(projectId) as { total: number; done: number };
  return { total: c.total, done: c.done, progress: c.total ? Math.round((c.done / c.total) * 100) : 0 };
}

function mapProject(db: DB, row: Record<string, unknown>, full = false) {
  const counts = taskCounts(db, row.id as string);
  const base = {
    id: row.id as string,
    name: row.name as string,
    description: row.description as string,
    color: row.color as string,
    status: row.status as string,
    startDate: (row.start_date as string | null) ?? null,
    dueDate: (row.due_date as string | null) ?? null,
    archivedAt: (row.archived_at as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    taskCounts: counts,
    tags: getTags(db, 'project', row.id as string),
    links: getRelations(db, row.user_id as string, 'project', row.id as string),
  };
  if (!full) return base;
  const tasks = (
    db.prepare('SELECT * FROM tasks WHERE project_id = ? ORDER BY sort_order, created_at').all(row.id as string) as Record<string, unknown>[]
  ).map((t) => mapTask(db, t));
  return { ...base, tasks, attachments: attachmentsFor(db, 'project', row.id as string) };
}

export function projectsRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/', (req, res) => {
    const u = uid(req);
    const where = ['user_id = ?'];
    const args: unknown[] = [u];
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    if (status && ['active', 'paused', 'completed'].includes(status)) { where.push('status = ?'); args.push(status); }
    if (req.query.archived === 'only') where.push('archived_at IS NOT NULL');
    else if (req.query.includeArchived !== '1') where.push('archived_at IS NULL');
    if (req.query.archived === '1') where.push('archived_at IS NULL');
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    if (q) { where.push(`(lower(name) LIKE ? OR lower(description) LIKE ?)`); args.push(`%${q}%`, `%${q}%`); }
    const rows = db.prepare(`SELECT * FROM projects WHERE ${where.join(' AND ')} ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, updated_at DESC`).all(...args) as Record<string, unknown>[];
    res.json({ items: rows.map((row) => mapProject(db, row)), total: rows.length });
  });

  r.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?').get(req.params.id, uid(req)) as Record<string, unknown> | undefined;
    if (!row) throw new HttpError(404, 'Project not found');
    res.json({ item: mapProject(db, row, true) });
  });

  r.post('/', (req, res) => {
    const u = uid(req);
    const body = projectInput.parse(req.body);
    if (!body.name) throw new HttpError(400, 'A project needs a name');
    const pid = id();
    const now = nowIso();
    db.prepare(
      `INSERT INTO projects (id, user_id, name, description, color, status, start_date, due_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`,
    ).run(pid, u, body.name, body.description ?? '', body.color ?? 'sage', body.startDate ?? null, body.dueDate ?? null, now, now);
    if (body.tags) setTags(db, u, 'project', pid, body.tags);
    if (body.links) syncLinks(db, u, 'project', pid, body.links);
    logActivity(db, u, 'project', pid, 'created');
    const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(pid) as Record<string, unknown>;
    res.status(201).json({ item: mapProject(db, row, true) });
  });

  r.patch('/:id', (req, res) => {
    const u = uid(req);
    const body = projectInput.parse(req.body);
    const cur = db.prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?').get(req.params.id, u) as Record<string, unknown> | undefined;
    if (!cur) throw new HttpError(404, 'Project not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const set = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };
    if (body.name !== undefined) set('name', body.name);
    if (body.description !== undefined) set('description', body.description);
    if (body.color !== undefined) set('color', body.color);
    if (body.startDate !== undefined) set('start_date', body.startDate);
    if (body.dueDate !== undefined) set('due_date', body.dueDate);
    if (body.status !== undefined) {
      set('status', body.status);
      if (body.status === 'completed' && cur.status !== 'completed') {
        const automation = getSetting<AutomationSettings>(db, u, 'automation');
        if (automation.autoAchievements) {
          autoAchievement(db, u, {
            title: `Finished project: ${String(cur.name)}`,
            description: 'Awarded automatically when this project was marked complete.',
            category: 'Projects',
            icon: 'flag',
            projectId: req.params.id,
          });
        }
      }
    }
    set('updated_at', nowIso());
    db.prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...args, req.params.id, u);
    if (body.tags !== undefined) setTags(db, u, 'project', req.params.id, body.tags);
    if (body.links !== undefined) syncLinks(db, u, 'project', req.params.id, body.links);
    const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapProject(db, row, true) });
  });

  r.post('/:id/archive', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM projects WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Project not found');
    const archived = req.body?.archived !== false;
    db.prepare('UPDATE projects SET archived_at = ?, updated_at = ? WHERE id = ?').run(archived ? nowIso() : null, nowIso(), req.params.id);
    const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapProject(db, row) });
  });

  r.delete('/:id', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM projects WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Project not found');
    db.prepare('UPDATE tasks SET project_id = NULL WHERE project_id = ? AND user_id = ?').run(req.params.id, u);
    db.prepare('DELETE FROM projects WHERE id = ? AND user_id = ?').run(req.params.id, u);
    deleteItemRelations(db, u, 'project', req.params.id);
    res.json({ ok: true });
  });

  return r;
}

export function tasksRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;
  const touchGoals = (u: string, taskId: string) => {
    const rows = db
      .prepare(`SELECT target_id FROM relations WHERE user_id = ? AND source_type = 'task' AND source_id = ? AND target_type = 'goal'`)
      .all(u, taskId) as { target_id: string }[];
    for (const row of rows) recomputeGoal(db, u, row.target_id);
  };

  r.get('/', (req, res) => {
    const u = uid(req);
    const where = ['user_id = ?'];
    const args: unknown[] = [u];
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : '';
    if (projectId === 'none') where.push('project_id IS NULL');
    else if (projectId) { where.push('project_id = ?'); args.push(projectId); }
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    if (status && ['todo', 'in_progress', 'done'].includes(status)) { where.push('status = ?'); args.push(status); }
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    if (q) { where.push(`(lower(title) LIKE ? OR lower(description) LIKE ?)`); args.push(`%${q}%`, `%${q}%`); }
    const dueBefore = typeof req.query.dueBefore === 'string' && req.query.dueBefore ? req.query.dueBefore : '';
    if (dueBefore) { where.push('due_date IS NOT NULL AND due_date <= ?'); args.push(dueBefore); }
    if (req.query.overdue === '1') { where.push(`due_date IS NOT NULL AND due_date < date('now','localtime') AND status <> 'done'`); }
    const linkedGoal = typeof req.query.goalId === 'string' ? req.query.goalId : '';
    if (linkedGoal) {
      where.push(`EXISTS (SELECT 1 FROM relations r WHERE r.source_type='task' AND r.source_id=tasks.id AND r.target_type='goal' AND r.target_id = ?)`);
      args.push(linkedGoal);
    }
    const limit = Math.min(1000, Math.max(1, Number(req.query.limit) || 500));
    const rows = db
      .prepare(
        `SELECT * FROM tasks WHERE ${where.join(' AND ')}
         ORDER BY CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date, sort_order, created_at LIMIT ?`,
      )
      .all(...args, limit) as Record<string, unknown>[];
    res.json({ items: rows.map((row) => mapTask(db, row)), total: rows.length });
  });

  r.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(req.params.id, uid(req)) as Record<string, unknown> | undefined;
    if (!row) throw new HttpError(404, 'Task not found');
    res.json({ item: mapTask(db, row, true) });
  });

  r.post('/', (req, res) => {
    const u = uid(req);
    const body = taskInput.parse(req.body);
    if (!body.title) throw new HttpError(400, 'A task needs a title');
    if (body.projectId) {
      const p = db.prepare('SELECT id FROM projects WHERE id = ? AND user_id = ?').get(body.projectId, u);
      if (!p) throw new HttpError(400, 'Unknown project');
    }
    const tid = id();
    const now = nowIso();
    const maxOrder = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM tasks WHERE user_id = ?').get(u) as { m: number }).m + 1;
    const status = body.status ?? 'todo';
    db.prepare(
      `INSERT INTO tasks (id, user_id, project_id, title, description, status, priority, due_date, completed_at, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(tid, u, body.projectId ?? null, body.title, body.description ?? '', status, body.priority ?? 'medium', body.dueDate ?? null, status === 'done' ? now : null, body.sortOrder ?? maxOrder, now, now);
    if (body.subtasks?.length) {
      const stmt = db.prepare('INSERT INTO subtasks (id, task_id, title, completed, sort_order) VALUES (?, ?, ?, ?, ?)');
      body.subtasks.forEach((s, i) => stmt.run(id(), tid, s.title, s.completed ? 1 : 0, i));
    }
    if (body.links?.length) {
      syncLinks(db, u, 'task', tid, body.links);
      touchGoals(u, tid);
    }
    logActivity(db, u, 'task', tid, 'created');
    const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(tid) as Record<string, unknown>;
    res.status(201).json({ item: mapTask(db, row, true) });
  });

  r.patch('/:id', (req, res) => {
    const u = uid(req);
    const body = taskInput.parse(req.body);
    const cur = db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(req.params.id, u) as Record<string, unknown> | undefined;
    if (!cur) throw new HttpError(404, 'Task not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const set = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };
    if (body.title !== undefined) set('title', body.title);
    if (body.description !== undefined) set('description', body.description);
    if (body.projectId !== undefined) {
      if (body.projectId) {
        const p = db.prepare('SELECT id FROM projects WHERE id = ? AND user_id = ?').get(body.projectId, u);
        if (!p) throw new HttpError(400, 'Unknown project');
      }
      set('project_id', body.projectId);
    }
    if (body.priority !== undefined) set('priority', body.priority);
    if (body.dueDate !== undefined) set('due_date', body.dueDate);
    if (body.sortOrder !== undefined) set('sort_order', body.sortOrder);
    if (body.status !== undefined) {
      set('status', body.status);
      set('completed_at', body.status === 'done' ? (cur.completed_at ?? nowIso()) : null);
    }
    set('updated_at', nowIso());
    db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...args, req.params.id, u);
    if (body.links !== undefined) syncLinks(db, u, 'task', req.params.id, body.links);
    if (body.subtasks !== undefined) {
      db.prepare('DELETE FROM subtasks WHERE task_id = ?').run(req.params.id);
      const stmt = db.prepare('INSERT INTO subtasks (id, task_id, title, completed, sort_order) VALUES (?, ?, ?, ?, ?)');
      body.subtasks.forEach((s, i) => stmt.run(id(), req.params.id, s.title, s.completed ? 1 : 0, i));
    }
    touchGoals(u, req.params.id);
    const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapTask(db, row, true) });
  });

  r.delete('/:id', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Task not found');
    db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').run(req.params.id, u);
    deleteItemRelations(db, u, 'task', req.params.id);
    touchGoals(u, req.params.id);
    res.json({ ok: true });
  });

  return r;
}
