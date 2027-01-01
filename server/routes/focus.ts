/** Focus & Time routes: categories, focus timer, time entries, analytics, Hackatime. */
import { Router, type Request } from 'express';
import { z } from 'zod';
import type { DB } from '../db.js';
import type { AuthedRequest } from '../auth.js';
import { HttpError } from '../util.js';
import {
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  applyLeaveAction,
  createCategory,
  createManualEntry,
  deleteCategory,
  deleteEntry,
  discardTimer,
  finishTimer,
  getActiveTimer,
  getAnalytics,
  getGoalTime,
  getOverview,
  getProjectTime,
  isDateKey,
  listCategories,
  listEntries,
  monthRange,
  pauseTimer,
  resumeTimer,
  startTimer,
  todayInTz,
  updateCategory,
  updateEntry,
  updateTimer,
  weekRange,
} from '../focus.js';
import {
  disconnectHackatime,
  hackatimeProjects,
  hackatimeStatus,
  hackatimeSummary,
  handleHackatimeCallback,
  setHackatimeProjectMapping,
  startHackatimeConnect,
  syncHackatime,
} from '../hackatime.js';
import { hackatimeRedirectUri } from '../hackatime.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const timerInput = z.object({
  title: z.string().max(200).optional(),
  categoryId: z.string().min(1).optional(),
  projectId: z.string().nullable().optional(),
  goalIds: z.array(z.string()).optional(),
  description: z.string().max(10000).optional(),
});

const categoryInput = z.object({
  name: z.string().trim().min(1).max(60),
  icon: z.enum(CATEGORY_ICONS).optional(),
  color: z.enum(CATEGORY_COLORS).optional(),
  description: z.string().max(500).optional(),
});

const entryInput = z.object({
  title: z.string().max(200).optional(),
  categoryId: z.string().min(1).optional(),
  entryDate: z.string().regex(DATE_RE).optional(),
  startAt: z.string().nullable().optional(),
  endAt: z.string().nullable().optional(),
  durationSeconds: z.number().finite().min(0).max(366 * 86_400).optional(),
  description: z.string().max(10000).optional(),
  projectId: z.string().nullable().optional(),
  goalIds: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
});

function queryStr(req: Request, key: string): string | undefined {
  const v = req.query[key];
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
}

/** OAuth callback lives outside the auth guard: it authenticates through the single-use state value. */
export function focusPublicRouter(db: DB): Router {
  const r = Router();
  r.get('/hackatime/callback', async (req, res) => {
    const outcome = await handleHackatimeCallback(db, {
      code: queryStr(req, 'code'),
      state: queryStr(req, 'state'),
      error: queryStr(req, 'error'),
    });
    if (outcome.ok) {
      res.redirect(302, '/settings?hackatime=connected');
    } else {
      res.redirect(302, `/settings?hackatime=error&message=${encodeURIComponent(outcome.message)}`);
    }
  });
  return r;
}

export function focusRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;
  const now = () => new Date();

  const timerPayload = (req: Request, extra: Record<string, unknown> = {}) => ({
    timer: getActiveTimer(db, uid(req), now()),
    serverNow: now().toISOString(),
    ...extra,
  });

  // ------------------------------------------------------------- categories
  r.get('/categories', (req, res) => {
    res.json({ items: listCategories(db, uid(req)) });
  });

  r.post('/categories', (req, res) => {
    const body = categoryInput.parse(req.body);
    res.status(201).json({ item: createCategory(db, uid(req), body) });
  });

  r.patch('/categories/:id', (req, res) => {
    const body = categoryInput.partial().parse(req.body);
    res.json({ item: updateCategory(db, uid(req), req.params.id, body) });
  });

  r.delete('/categories/:id', (req, res) => {
    deleteCategory(db, uid(req), req.params.id);
    res.json({ ok: true });
  });

  // ------------------------------------------------------------------ timer
  r.get('/timer', (req, res) => {
    res.json(timerPayload(req));
  });

  r.post('/timer/start', (req, res) => {
    const body = timerInput.parse(req.body);
    if (!body.categoryId) throw new HttpError(400, 'Choose an activity for this session');
    const timer = startTimer(db, uid(req), { ...body, categoryId: body.categoryId }, now());
    res.status(201).json(timerPayload(req, { timer }));
  });

  r.patch('/timer', (req, res) => {
    const body = timerInput.parse(req.body);
    const timer = updateTimer(db, uid(req), body, now());
    res.json(timerPayload(req, { timer }));
  });

  r.post('/timer/pause', (req, res) => {
    res.json(timerPayload(req, { timer: pauseTimer(db, uid(req), now()) }));
  });

  r.post('/timer/resume', (req, res) => {
    res.json(timerPayload(req, { timer: resumeTimer(db, uid(req), now()) }));
  });

  r.post('/timer/finish', (req, res) => {
    const entry = finishTimer(db, uid(req), now());
    res.status(201).json(timerPayload(req, { timer: null, entry }));
  });

  r.post('/timer/leave', (req, res) => {
    const result = applyLeaveAction(db, uid(req), now());
    res.json(timerPayload(req, { action: result.action, timer: result.timer }));
  });

  r.delete('/timer', (req, res) => {
    discardTimer(db, uid(req));
    res.json(timerPayload(req, { timer: null }));
  });

  // ---------------------------------------------------------------- entries
  r.get('/entries', (req, res) => {
    const limitRaw = Number(queryStr(req, 'limit') ?? 200);
    const offsetRaw = Number(queryStr(req, 'offset') ?? 0);
    const result = listEntries(db, uid(req), {
      from: queryStr(req, 'from'),
      to: queryStr(req, 'to'),
      categoryId: queryStr(req, 'categoryId'),
      projectId: queryStr(req, 'projectId'),
      goalId: queryStr(req, 'goalId'),
      source: queryStr(req, 'source'),
      q: queryStr(req, 'q'),
      limit: Number.isFinite(limitRaw) ? limitRaw : 200,
      offset: Number.isFinite(offsetRaw) ? offsetRaw : 0,
    });
    res.json(result);
  });

  r.post('/entries', (req, res) => {
    const body = entryInput.parse(req.body);
    if (!body.categoryId) throw new HttpError(400, 'Choose an activity for this entry');
    const entry = createManualEntry(db, uid(req), { ...body, categoryId: body.categoryId }, now());
    res.status(201).json({ item: entry });
  });

  r.patch('/entries/:id', (req, res) => {
    const body = entryInput.partial().parse(req.body);
    const entry = updateEntry(db, uid(req), req.params.id, body, now());
    res.json({ item: entry });
  });

  r.delete('/entries/:id', (req, res) => {
    deleteEntry(db, uid(req), req.params.id);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------- analytics
  r.get('/analytics', (req, res) => {
    const u = uid(req);
    const view = queryStr(req, 'view');
    let from: string | undefined = queryStr(req, 'from');
    let to: string | undefined = queryStr(req, 'to');
    if (!from || !to) {
      const today = todayInTz(now());
      if (view === 'week' || view === 'weekly') {
        const range = weekRange(queryStr(req, 'date') && isDateKey(queryStr(req, 'date')) ? queryStr(req, 'date')! : today);
        from = range.from; to = range.to;
      } else if (view === 'month' || view === 'monthly') {
        const mk = /^\d{4}-\d{2}$/.test(queryStr(req, 'month') ?? '') ? queryStr(req, 'month')! : today.slice(0, 7);
        const range = monthRange(mk);
        from = range.from; to = range.to;
      } else if (view === 'daily') {
        const d = queryStr(req, 'date');
        from = d && isDateKey(d) ? d : today;
        to = from;
      } else {
        const range = monthRange(today.slice(0, 7));
        from = range.from; to = range.to;
      }
    }
    const data = getAnalytics(db, u, { from, to }, now());
    const status = hackatimeStatus(db, u, req, now());
    const summary = status.connected ? hackatimeSummary(db, u) : { projects: [], languages: [], recentHeartbeats: [] };
    res.json({ ...data, hackatime: { status, ...summary } });
  });

  r.get('/overview', (req, res) => {
    const u = uid(req);
    const date = queryStr(req, 'date');
    const data = getOverview(db, u, date && isDateKey(date) ? date : undefined, now());
    const status = hackatimeStatus(db, u, req, now());
    res.json({
      ...data,
      serverNow: now().toISOString(),
      hackatime: {
        status,
        projects: status.connected ? hackatimeProjects(db, u).slice(0, 8) : [],
      },
    });
  });

  r.get('/projects/:id/time', (req, res) => {
    res.json(getProjectTime(db, uid(req), req.params.id, now()));
  });

  r.get('/goals/:id/time', (req, res) => {
    res.json(getGoalTime(db, uid(req), req.params.id, now()));
  });

  // --------------------------------------------------------------- Hackatime
  r.get('/hackatime/status', (req, res) => {
    res.json(hackatimeStatus(db, uid(req), req, now()));
  });

  r.get('/hackatime/connect', (req, res) => {
    const redirectUri = hackatimeRedirectUri(req);
    const url = startHackatimeConnect(db, uid(req), redirectUri);
    res.json({ url, redirectUri });
  });

  r.post('/hackatime/sync', async (req, res) => {
    const body = z.object({ older: z.boolean().optional() }).parse(req.body ?? {});
    const result = await syncHackatime(db, uid(req), { older: !!body.older });
    res.json({ ...result, status: hackatimeStatus(db, uid(req), req, now()) });
  });

  r.post('/hackatime/disconnect', (req, res) => {
    disconnectHackatime(db, uid(req));
    res.json({ ok: true, status: hackatimeStatus(db, uid(req), req, now()) });
  });

  r.get('/hackatime/projects', (req, res) => {
    res.json({ items: hackatimeProjects(db, uid(req)) });
  });

  r.put('/hackatime/projects/mapping', (req, res) => {
    const body = z.object({
      hackatimeProject: z.string().min(1).max(200),
      projectId: z.string().nullable(),
    }).parse(req.body);
    const result = setHackatimeProjectMapping(db, uid(req), body.hackatimeProject, body.projectId);
    res.json({ ...result, items: hackatimeProjects(db, uid(req)) });
  });

  return r;
}
