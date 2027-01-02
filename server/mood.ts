/** Quick mood check-ins: one-click mood logging, at most once every 15 minutes, editable. */
import { Router } from 'express';
import { z } from 'zod';
import type { DB } from './db.js';
import type { AuthedRequest } from './auth.js';
import { id, HttpError } from './util.js';
import { todayInTz } from './focus.js';

export const MOOD_COOLDOWN_MS = 15 * 60 * 1000;

interface MoodRow {
  id: string;
  user_id: string;
  date: string;
  mood: number;
  created_at: string;
  updated_at: string;
}

function mapRow(row: MoodRow) {
  return { id: row.id, mood: row.mood, date: row.date, createdAt: row.created_at, updatedAt: row.updated_at };
}

function latestRow(db: DB, userId: string): MoodRow | undefined {
  return db.prepare('SELECT * FROM mood_checkins WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(userId) as MoodRow | undefined;
}

function retryAfterMs(row: MoodRow | undefined, now: Date): number {
  if (!row) return 0;
  const created = Date.parse(row.created_at);
  if (!Number.isFinite(created)) return 0;
  return Math.max(0, created + MOOD_COOLDOWN_MS - now.getTime());
}

/** Mood state for one user: today's check-ins, the latest one and the remaining cooldown. */
export function buildMoodState(db: DB, userId: string, now: Date = new Date()) {
  const date = todayInTz(now);
  const todayRows = db.prepare('SELECT * FROM mood_checkins WHERE user_id = ? AND date = ? ORDER BY created_at DESC, rowid DESC').all(userId, date) as MoodRow[];
  const latest = latestRow(db, userId);
  const remaining = retryAfterMs(latest, now);
  return {
    date,
    today: todayRows.map(mapRow),
    latest: latest ? mapRow(latest) : null,
    canCheckIn: remaining <= 0,
    retryAfterSeconds: Math.ceil(remaining / 1000),
    cooldownMinutes: MOOD_COOLDOWN_MS / 60_000,
  };
}

const moodInput = z.object({ mood: z.number().int().min(1).max(5) });

export function moodRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/', (req, res) => {
    res.json(buildMoodState(db, uid(req)));
  });

  /** Save a new mood check-in. One value, one click; allowed again after 15 minutes. */
  r.post('/', (req, res) => {
    const u = uid(req);
    const body = moodInput.parse(req.body);
    const now = new Date();
    const stamp = now.toISOString();
    const create = db.transaction(() => {
      const remaining = retryAfterMs(latestRow(db, u), now);
      if (remaining > 0) {
        const minutes = Math.ceil(remaining / 60_000);
        throw new HttpError(429, `You can check in again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`);
      }
      const mid = id();
      db.prepare('INSERT INTO mood_checkins (id, user_id, date, mood, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        mid, u, todayInTz(now), body.mood, stamp, stamp,
      );
      return mid;
    });
    const mid = create();
    const row = db.prepare('SELECT * FROM mood_checkins WHERE id = ?').get(mid) as MoodRow;
    res.status(201).json({ item: mapRow(row), ...buildMoodState(db, u, now) });
  });

  /** Edit the mood of an existing check-in. Editing never creates a new check-in or resets the limit. */
  r.patch('/:id', (req, res) => {
    const u = uid(req);
    const body = moodInput.parse(req.body);
    const existing = db.prepare('SELECT id FROM mood_checkins WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!existing) throw new HttpError(404, 'Mood check-in not found');
    const now = new Date();
    db.prepare('UPDATE mood_checkins SET mood = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(body.mood, now.toISOString(), req.params.id, u);
    const row = db.prepare('SELECT * FROM mood_checkins WHERE id = ? AND user_id = ?').get(req.params.id, u) as MoodRow;
    res.json({ item: mapRow(row), ...buildMoodState(db, u, now) });
  });

  return r;
}
