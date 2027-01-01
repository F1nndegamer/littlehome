/** Web Push notifications and scheduled daily reminders (morning, evening, weekly review). */
import { Router } from 'express';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import * as webPush from 'web-push';

// web-push is CommonJS; some ESM loaders (tsx, vitest) wrap it with a default key.
const wp = ((webPush as unknown as { default?: typeof webPush }).default ?? webPush);
import { dataDir, type DB } from './db.js';
import type { AuthedRequest } from './auth.js';
import { id, nowIso, HttpError } from './util.js';
import { getSetting, setSetting, type ReminderSettings } from './automations.js';
import { addDaysKey, userTimezone } from './focus.js';
import { getCalendarEvents } from './calendar.js';
import { computeHabitStats } from './routes/habits.js';
import { weeklyData, weekStartOf } from './weekly.js';

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

let cachedKeys: VapidKeys | null = null;

/** VAPID keys come from the environment when set, otherwise a private file in the data folder. */
export function vapidKeys(): VapidKeys {
  const envPublic = process.env.VAPID_PUBLIC_KEY;
  const envPrivate = process.env.VAPID_PRIVATE_KEY;
  if (envPublic && envPrivate) return { publicKey: envPublic, privateKey: envPrivate };
  if (cachedKeys) return cachedKeys;
  const file = join(dataDir(), 'vapid.json');
  if (existsSync(file)) {
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8')) as Partial<VapidKeys>;
      if (saved.publicKey && saved.privateKey) {
        cachedKeys = { publicKey: saved.publicKey, privateKey: saved.privateKey };
        return cachedKeys;
      }
    } catch { /* regenerate below */ }
  }
  const generated = wp.generateVAPIDKeys();
  cachedKeys = { publicKey: generated.publicKey, privateKey: generated.privateKey };
  writeFileSync(file, JSON.stringify(cachedKeys), { mode: 0o600 });
  return cachedKeys;
}

function vapidSubject(): string {
  return process.env.VAPID_SUBJECT || 'mailto:littlehome@localhost';
}

interface SubRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Send one notification to every device the user registered. Expired devices are removed. */
export async function sendPushToUser(
  db: DB,
  userId: string,
  payload: PushPayload,
  sender: typeof webPush.sendNotification = wp.sendNotification,
): Promise<{ sent: number; removed: number; failed: number }> {
  const subs = db.prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?').all(userId) as SubRow[];
  if (subs.length === 0) return { sent: 0, removed: 0, failed: 0 };
  const keys = vapidKeys();
  let sent = 0;
  let removed = 0;
  let failed = 0;
  await Promise.all(subs.map(async (sub) => {
    try {
      await sender(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        { vapidDetails: { subject: vapidSubject(), publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 12 * 3600 },
      );
      sent++;
    } catch (err) {
      const status = Number((err as { statusCode?: number })?.statusCode ?? 0);
      if (status === 404 || status === 410) {
        db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(sub.id);
        removed++;
      } else {
        failed++;
      }
    }
  }));
  return { sent, removed, failed };
}

export function notificationsRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/key', (_req, res) => {
    res.json({ publicKey: vapidKeys().publicKey });
  });

  r.get('/status', (req, res) => {
    const u = uid(req);
    const devices = (db.prepare('SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = ?').get(u) as { c: number }).c;
    res.json({ devices, reminders: getSetting<ReminderSettings>(db, u, 'reminders'), timezone: userTimezone() });
  });

  r.post('/subscribe', (req, res) => {
    const u = uid(req);
    const body = z.object({
      endpoint: z.string().url().max(2000).refine((v) => v.startsWith('https://'), 'A push endpoint must use https'),
      keys: z.object({
        p256dh: z.string().min(16).max(300),
        auth: z.string().min(8).max(300),
      }),
    }).parse(req.body);
    const ua = String(req.headers['user-agent'] ?? '').slice(0, 300);
    db.prepare(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent, created_at = excluded.created_at`,
    ).run(id(), u, body.endpoint, body.keys.p256dh, body.keys.auth, ua, nowIso());
    const devices = (db.prepare('SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = ?').get(u) as { c: number }).c;
    res.json({ ok: true, devices });
  });

  r.post('/unsubscribe', (req, res) => {
    const u = uid(req);
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
    if (endpoint) db.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').run(u, endpoint);
    else if (req.body?.all === true) db.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').run(u);
    const devices = (db.prepare('SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = ?').get(u) as { c: number }).c;
    res.json({ ok: true, devices });
  });

  r.post('/test', async (req, res) => {
    const u = uid(req);
    const result = await sendPushToUser(db, u, {
      title: 'LittleHome',
      body: 'Notifications are on for this device.',
      url: '/',
      tag: 'littlehome-test',
    });
    if (result.sent === 0) throw new HttpError(400, 'No active notification device found. Turn notifications on first.');
    res.json({ ok: true, ...result });
  });

  return r;
}

/* ------------------------------------------------------------ reminder content */

function localParts(now: Date, timeZone: string): { date: string; hhmm: string; weekday: string } {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
  });
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(now)) parts[p.type] = p.value;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hhmm: `${parts.hour}:${parts.minute}`,
    weekday: parts.weekday,
  };
}

function habitSummary(db: DB, userId: string, today: string): { done: number; total: number } {
  const habits = db.prepare('SELECT * FROM habits WHERE user_id = ? AND archived_at IS NULL').all(userId) as Record<string, unknown>[];
  let done = 0;
  for (const h of habits) {
    const logs = db.prepare('SELECT * FROM habit_logs WHERE habit_id = ? ORDER BY date').all(String(h.id)) as Record<string, unknown>[];
    try {
      const stats = computeHabitStats(h as never, logs as never, today);
      if (stats.todayMet) done++;
    } catch { /* ignore a malformed habit in a reminder */ }
  }
  return { done, total: habits.length };
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

async function todayEventCount(date: string): Promise<number> {
  try {
    const events = await getCalendarEvents(date, date);
    return events.length;
  } catch {
    return 0;
  }
}

/** Build the message for one reminder kind, or null when there is nothing to send. */
export async function reminderPayload(
  db: DB,
  userId: string,
  kind: 'morning' | 'evening' | 'weekly',
  date: string,
): Promise<PushPayload | null> {
  if (kind === 'morning') {
    const [events, habits] = await Promise.all([todayEventCount(date), Promise.resolve(habitSummary(db, userId, date))]);
    const due = (db.prepare(
      `SELECT COUNT(*) AS c FROM tasks WHERE user_id = ? AND status <> 'done' AND due_date IS NOT NULL AND due_date <= ?`,
    ).get(userId, date) as { c: number }).c;
    const pieces: string[] = [];
    if (events > 0) pieces.push(`${plural(events, 'event')} today`);
    if (due > 0) pieces.push(`${plural(due, 'task')} due`);
    if (habits.total > 0) pieces.push(`${habits.done} of ${habits.total} habits done`);
    return {
      title: 'Good morning',
      body: pieces.length ? `Today: ${pieces.join(' · ')}.` : 'A quiet day ahead. Open LittleHome to plan it.',
      url: '/',
      tag: 'littlehome-morning',
    };
  }
  if (kind === 'evening') {
    const closed = getSetting<{ date?: string } | null>(db, userId, 'dayClose');
    if (closed && closed.date === date) return null;
    const habits = habitSummary(db, userId, date);
    const lead = habits.total > 0 ? `${habits.done} of ${habits.total} habits done today. ` : '';
    return {
      title: 'Evening nudge',
      body: `${lead}Pick a top task and close the day in LittleHome.`,
      url: '/',
      tag: 'littlehome-evening',
    };
  }
  const data = weeklyData(db, userId, date, date);
  const c = data.counts;
  const row = db.prepare(`SELECT reflection FROM retrospectives WHERE user_id = ? AND period = 'week' AND period_key = ?`).get(userId, data.weekStart) as { reflection: string } | undefined;
  const reviewed = !!row?.reflection?.trim();
  const parts = [
    plural(c.journal, 'journal entry', 'journal entries'),
    `${plural(c.tasksCompleted, 'task')} done`,
    `${plural(c.habitLogs, 'habit check-in')}`,
  ];
  return {
    title: reviewed ? 'Weekly review' : 'Your weekly review is ready',
    body: `This week (${data.from} to ${data.to}): ${parts.join(', ')}. Open your weekly review.`,
    url: '/insights?tab=weekly',
    tag: 'littlehome-weekly',
  };
}

export type PushSender = (db: DB, userId: string, payload: PushPayload) => Promise<unknown>;

export interface ReminderSent {
  userId: string;
  kind: 'morning' | 'evening' | 'weekly';
  date: string;
  payload: PushPayload;
}

/**
 * Check every user once and send due reminders. Each reminder sends at most once per day
 * (weekly at most once per week) and only when the user has a registered device.
 */
export async function runReminderCheck(
  db: DB,
  opts: { now?: Date; send?: PushSender; timeZone?: string } = {},
): Promise<ReminderSent[]> {
  const now = opts.now ?? new Date();
  const tz = opts.timeZone ?? userTimezone();
  const { date, hhmm, weekday } = localParts(now, tz);
  const send = opts.send ?? ((d: DB, u: string, p: PushPayload) => sendPushToUser(d, u, p));
  const sent: ReminderSent[] = [];

  const users = db.prepare('SELECT id FROM users').all() as { id: string }[];
  for (const { id: userId } of users) {
    const settings = getSetting<ReminderSettings>(db, userId, 'reminders');
    const due: { kind: 'morning' | 'evening' | 'weekly'; key: string }[] = [];
    if (settings.morningEnabled && settings.morningTime === hhmm) due.push({ kind: 'morning', key: date });
    if (settings.eveningEnabled && settings.eveningTime === hhmm) due.push({ kind: 'evening', key: date });
    const weekKey = weekStartOf(date);
    if (settings.weeklyEnabled && weekday === 'Sun' && settings.weeklyTime === hhmm) due.push({ kind: 'weekly', key: weekKey });
    if (due.length === 0) continue;

    const devices = (db.prepare('SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = ?').get(userId) as { c: number }).c;
    if (devices === 0) continue;

    const log = getSetting<Record<string, string> | undefined>(db, userId, 'reminderLog') ?? {};
    const nextLog: Record<string, string> = { ...log };
    // Keep the log small: only keep entries from this week.
    for (const k of Object.keys(nextLog)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(nextLog[k]) || nextLog[k] < addDaysKey(date, -14)) delete nextLog[k];
    }
    let changed = false;
    for (const item of due) {
      if (log[item.kind] === item.key) continue;
      const payload = await reminderPayload(db, userId, item.kind, date);
      if (!payload) continue;
      try {
        await send(db, userId, payload);
        nextLog[item.kind] = item.key;
        changed = true;
        sent.push({ userId, kind: item.kind, date, payload });
      } catch { /* try again on the next tick */ }
    }
    if (changed) setSetting(db, userId, 'reminderLog', nextLog);
  }
  return sent;
}

/** Start the once-a-minute reminder loop. Safe to call once per server process. */
export function startReminderScheduler(db: DB): void {
  const tick = () => {
    void runReminderCheck(db).catch((err) => console.error('[littlehome] reminder check failed:', err));
  };
  const timer = setInterval(tick, 60_000);
  timer.unref?.();
  // Run soon after boot, but after the first minute boundary check.
  setTimeout(tick, 5_000).unref?.();
}

