/** Calendar routes: read-through integration, optional writes, event links. */
import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db.js';
import type { AuthedRequest } from '../auth.js';
import { id, nowIso, HttpError } from '../util.js';
import {
  calendarStatus,
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarEvents,
  updateCalendarEvent,
} from '../calendar.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const eventInput = z.object({
  title: z.string().trim().min(1).max(200),
  start: z.string().min(1),
  end: z.string().min(1),
  description: z.string().max(5000).optional(),
  category: z.string().max(60).optional(),
  color: z.string().max(20).optional(),
});

export function calendarRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/status', async (_req, res) => {
    res.json(await calendarStatus());
  });

  r.get('/events', async (req, res) => {
    const u = uid(req);
    const today = localDate(new Date());
    const from = typeof req.query.from === 'string' && DATE_RE.test(req.query.from) ? req.query.from : today;
    const toDefault = new Date();
    toDefault.setDate(toDefault.getDate() + 30);
    const to = typeof req.query.to === 'string' && DATE_RE.test(req.query.to) ? req.query.to : localDate(toDefault);
    const events = await getCalendarEvents(from, to);
    const links = db.prepare('SELECT * FROM calendar_links WHERE user_id = ?').all(u) as Record<string, unknown>[];
    const linkMap = new Map(
      links.map((l) => [
        l.event_id as string,
        {
          id: l.id as string,
          eventId: l.event_id as string,
          eventTitle: l.event_title as string,
          projectId: (l.project_id as string | null) ?? null,
          goalId: (l.goal_id as string | null) ?? null,
          taskId: (l.task_id as string | null) ?? null,
          note: l.note as string,
        },
      ]),
    );
    res.json({ events: events.map((e) => ({ ...e, link: linkMap.get(e.id) ?? null })), from, to });
  });

  r.post('/events', async (req, res) => {
    const body = eventInput.parse(req.body);
    if (Number.isNaN(new Date(body.start).getTime()) || Number.isNaN(new Date(body.end).getTime())) {
      throw new HttpError(400, 'start and end must be valid dates');
    }
    if (new Date(body.end).getTime() <= new Date(body.start).getTime()) {
      throw new HttpError(400, 'The end must be after the start');
    }
    const event = await createCalendarEvent(body);
    res.status(201).json({ event });
  });

  r.patch('/events/:eventId', async (req, res) => {
    const body = eventInput.partial().parse(req.body);
    const event = await updateCalendarEvent(req.params.eventId, body);
    res.json({ event });
  });

  r.delete('/events/:eventId', async (req, res) => {
    await deleteCalendarEvent(req.params.eventId);
    db.prepare('DELETE FROM calendar_links WHERE user_id = ? AND event_id = ?').run(uid(req), req.params.eventId);
    res.json({ ok: true });
  });

  /** Link an external calendar event to LittleHome items. */
  r.put('/links/:eventId', (req, res) => {
    const u = uid(req);
    const body = z
      .object({
        eventTitle: z.string().max(300).optional(),
        projectId: z.string().nullable().optional(),
        goalId: z.string().nullable().optional(),
        taskId: z.string().nullable().optional(),
        note: z.string().max(2000).optional(),
      })
      .parse(req.body);
    const existing = db.prepare('SELECT * FROM calendar_links WHERE user_id = ? AND event_id = ?').get(u, req.params.eventId) as
      | Record<string, unknown>
      | undefined;
    const projectId = body.projectId === undefined ? (existing?.project_id ?? null) : body.projectId;
    const goalId = body.goalId === undefined ? (existing?.goal_id ?? null) : body.goalId;
    const taskId = body.taskId === undefined ? (existing?.task_id ?? null) : body.taskId;
    const note = body.note === undefined ? (existing?.note ?? '') : body.note;
    const eventTitle = body.eventTitle ?? (existing?.event_title as string | undefined) ?? '';
    // Drop the link row when nothing is attached anymore.
    if (!projectId && !goalId && !taskId && !note) {
      db.prepare('DELETE FROM calendar_links WHERE user_id = ? AND event_id = ?').run(u, req.params.eventId);
      return res.json({ link: null });
    }
    if (projectId) {
      if (!db.prepare('SELECT id FROM projects WHERE id = ? AND user_id = ?').get(projectId, u)) throw new HttpError(400, 'Unknown project');
    }
    if (goalId && !db.prepare('SELECT id FROM goals WHERE id = ? AND user_id = ?').get(goalId, u)) throw new HttpError(400, 'Unknown goal');
    if (taskId && !db.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?').get(taskId, u)) throw new HttpError(400, 'Unknown task');
    if (existing) {
      db.prepare('UPDATE calendar_links SET event_title = ?, project_id = ?, goal_id = ?, task_id = ?, note = ? WHERE id = ?').run(
        eventTitle, projectId, goalId, taskId, note, existing.id as string,
      );
    } else {
      db.prepare('INSERT INTO calendar_links (id, user_id, event_id, event_title, project_id, goal_id, task_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
        id(), u, req.params.eventId, eventTitle, projectId, goalId, taskId, note, nowIso(),
      );
    }
    const row = db.prepare('SELECT * FROM calendar_links WHERE user_id = ? AND event_id = ?').get(u, req.params.eventId) as Record<string, unknown>;
    res.json({
      link: {
        id: row.id as string,
        eventId: row.event_id as string,
        eventTitle: row.event_title as string,
        projectId: row.project_id ?? null,
        goalId: row.goal_id ?? null,
        taskId: row.task_id ?? null,
        note: row.note as string,
      },
    });
  });

  return r;
}
