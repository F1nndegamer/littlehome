/**
 * Integration with the existing personal calendar (calendar.f1nn.me).
 *
 * Read path (public, no secret needed):
 *   - GET /api/v1/calendar?days=N   → upcoming events, next N days (1..62), plus
 *                                     the calendar's own due tasks as `task:<id>`
 *   - GET /api/calendar.ics         → all LOCAL events as iCalendar
 *
 * Write path (optional, only when CALENDAR_APP_PASSWORD is set):
 *   - POST /api/unlock            → session cookie
 *   - GET/PUT /api/storage        → the calendar's stored { events, tasks, feedUrl }
 * Events are never stored in LittleHome; only links from an event id to a
 * LittleHome project/goal/task are stored.
 */
import type { Request } from 'express';
import { HttpError } from './util.js';

export interface CalEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  date: string;
  color: string;
  category?: string;
  source?: string;
  origin: 'calendar' | 'task';
}

export function calendarBaseUrl(): string {
  return (process.env.CALENDAR_BASE_URL || 'https://calendar.f1nn.me').replace(/\/+$/, '');
}

export function calendarWritable(): boolean {
  return !!process.env.CALENDAR_APP_PASSWORD;
}

interface CacheEntry {
  at: number;
  events: CalEvent[];
}
const cache = new Map<string, CacheEntry>();
const CACHE_MS = 60_000;
const cacheKey = 'feed';

export function clearCalendarCache(): void {
  cache.clear();
}

/**
 * Some imported holidays arrive with the date-only window encoded as UTC
 * midnight boundaries and `allDay: false` (e.g. 2026-12-31T00:00:00.000Z to
 * 2027-01-02T00:00:00.000Z). Treat a whole-day UTC-midnight span as all-day so
 * the UI does not show it as “00:00 – 00:00”.
 */
export function isDateOnlyUtcSpan(start: string, end: string): boolean {
  const s = new Date(start);
  const e = new Date(end);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return false;
  const isUtcMidnight = (d: Date) => d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
  const day = 86_400_000;
  const span = e.getTime() - s.getTime();
  return isUtcMidnight(s) && isUtcMidnight(e) && span >= day && span % day === 0;
}

export async function fetchDeviceFeed(days: number, fetchImpl: typeof fetch = fetch): Promise<CalEvent[]> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (process.env.CALENDAR_DEVICE_TOKEN) headers.Authorization = `Bearer ${process.env.CALENDAR_DEVICE_TOKEN}`;
  const res = await fetchImpl(`${calendarBaseUrl()}/api/v1/calendar?days=${days}`, { headers, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new HttpError(502, `Calendar feed answered ${res.status}`);
  const data = (await res.json()) as { events?: Record<string, unknown>[] };
  const out: CalEvent[] = [];
  for (const e of data.events ?? []) {
    if (typeof e.id !== 'string' || typeof e.title !== 'string' || typeof e.start !== 'string' || typeof e.end !== 'string') continue;
    const isTask = e.id.startsWith('task:');
    out.push({
      id: e.id,
      title: e.title,
      start: e.start,
      end: e.end,
      allDay: e.allDay === true || isDateOnlyUtcSpan(e.start, e.end),
      date: typeof e.date === 'string' ? e.date : e.start.slice(0, 10),
      color: typeof e.color === 'string' ? e.color : 'blue',
      category: typeof e.category === 'string' ? e.category : undefined,
      source: typeof e.source === 'string' ? e.source : undefined,
      origin: isTask ? 'task' : 'calendar',
    });
  }
  return out;
}

/** Minimal iCalendar parser for the calendar app's own export. */
export function parseIcsEvents(ics: string): CalEvent[] {
  const unfolded = ics.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
  const blocks = unfolded.split('BEGIN:VEVENT').slice(1);
  const out: CalEvent[] = [];
  const parseIcsDate = (value: string): Date | null => {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value.trim());
    if (!m) return null;
    const [, y, mo, d, h, mi, s, z] = m;
    if (!h) return new Date(Number(y), Number(mo) - 1, Number(d));
    return z
      ? new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)))
      : new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  };
  for (const block of blocks) {
    const lines = block.split('\n');
    const get = (key: string): string | undefined => {
      const line = lines.find((l) => l.startsWith(`${key}:`) || l.startsWith(`${key};`));
      if (!line) return undefined;
      const idx = line.indexOf(':');
      return line.slice(idx + 1).replace(/\\,/g, ',').replace(/\\n/g, '\n').replace(/\\;/g, ';');
    };
    const uid = get('UID');
    const summary = get('SUMMARY');
    const ds = get('DTSTART');
    const de = get('DTEND');
    if (!uid || !summary || !ds) continue;
    const start = parseIcsDate(ds);
    if (!start) continue;
    const end = (de && parseIcsDate(de)) || new Date(start.getTime() + 60 * 60_000);
    const date = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
    const allDay = !ds.includes('T');
    out.push({
      id: uid,
      title: summary,
      start: start.toISOString(),
      end: end.toISOString(),
      allDay,
      date,
      color: 'green',
      source: 'local',
      origin: 'calendar',
    });
  }
  return out;
}

export async function fetchIcsEvents(fetchImpl: typeof fetch = fetch): Promise<CalEvent[]> {
  const res = await fetchImpl(`${calendarBaseUrl()}/api/calendar.ics`, {
    headers: { Accept: 'text/calendar' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new HttpError(502, `Calendar export answered ${res.status}`);
  return parseIcsEvents(await res.text());
}

/**
 * Unified event feed for a date range. Uses the device feed for the next
 * 62 days (the maximum it offers) and the ICS export for everything else
 * (older local events, and ranges beyond the device window).
 */
export async function getCalendarEvents(fromDate: string, toDate: string, fetchImpl: typeof fetch = fetch): Promise<CalEvent[]> {
  const now = Date.now();
  let cached = cache.get(cacheKey);
  let feedOk = true;
  if (!cached || now - cached.at > CACHE_MS) {
    try {
      const events = await fetchDeviceFeed(62, fetchImpl);
      cached = { at: now, events };
      cache.set(cacheKey, cached);
    } catch {
      feedOk = false;
    }
  }
  let icsEvents: CalEvent[] = [];
  try {
    icsEvents = await fetchIcsEvents(fetchImpl);
  } catch {
    if (!feedOk) throw new HttpError(502, 'The personal calendar is not reachable right now');
  }
  const deviceEvents = cached?.events ?? [];
  const fromMs = new Date(`${fromDate}T00:00:00`).getTime();
  const toMs = new Date(`${toDate}T23:59:59.999`).getTime();
  const deviceRangeStart = deviceEvents.length ? Math.min(...deviceEvents.map((e) => new Date(e.start).getTime())) : Infinity;
  const deviceRangeEnd = deviceEvents.length ? Math.max(...deviceEvents.map((e) => new Date(e.end).getTime())) : -Infinity;
  const inDeviceWindow = (d: Date) => d.getTime() >= deviceRangeStart - 86_400_000 && d.getTime() <= deviceRangeEnd + 86_400_000;

  const merged = new Map<string, CalEvent>();
  // Device feed entries win inside the device window (they carry category + task origin).
  for (const e of deviceEvents) merged.set(e.id, e);
  for (const e of icsEvents) {
    if (merged.has(e.id)) continue;
    const start = new Date(e.start);
    const end = new Date(e.end);
    if (inDeviceWindow(start)) {
      // Inside the window an event absent from the device feed is probably
      // filtered away there; keep the ICS copy but do not duplicate.
      if (deviceEvents.length > 0 && !feedOk) merged.set(e.id, e);
      continue;
    }
    if (end.getTime() < deviceRangeStart) merged.set(e.id, e);
  }
  return [...merged.values()]
    .filter((e) => {
      const s = new Date(e.start).getTime();
      const en = new Date(e.end).getTime();
      return en >= fromMs && s <= toMs;
    })
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
}

// ------------------------------------------------------- optional write path

async function calendarSession(): Promise<string> {
  const password = process.env.CALENDAR_APP_PASSWORD;
  if (!password) throw new HttpError(501, 'Calendar write access is not configured (CALENDAR_APP_PASSWORD is not set)');
  const res = await fetch(`${calendarBaseUrl()}/api/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new HttpError(502, 'The calendar rejected the configured password');
  const setCookie = res.headers.get('set-cookie');
  const cookie = setCookie?.split(';')[0];
  if (!cookie) throw new HttpError(502, 'The calendar did not return a session');
  return cookie;
}

interface CalendarStorage {
  events: Record<string, unknown>[];
  tasks: unknown[];
  feedUrl: string | null;
}

async function readCalendarStorage(cookie: string): Promise<CalendarStorage> {
  const res = await fetch(`${calendarBaseUrl()}/api/storage`, {
    headers: { Cookie: cookie, Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new HttpError(502, `Calendar storage answered ${res.status}`);
  const data = (await res.json()) as Partial<CalendarStorage>;
  return {
    events: Array.isArray(data.events) ? data.events : [],
    tasks: Array.isArray(data.tasks) ? data.tasks : [],
    feedUrl: typeof data.feedUrl === 'string' ? data.feedUrl : null,
  };
}

async function writeCalendarStorage(cookie: string, data: CalendarStorage): Promise<void> {
  const res = await fetch(`${calendarBaseUrl()}/api/storage`, {
    method: 'PUT',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new HttpError(502, `Calendar storage write answered ${res.status}`);
}

const CAL_COLORS = ['blue', 'green', 'amber', 'red', 'purple', 'cyan'];

export interface EventWriteInput {
  title: string;
  start: string;
  end: string;
  description?: string;
  category?: string;
  color?: string;
}

export async function createCalendarEvent(input: EventWriteInput): Promise<Record<string, unknown>> {
  const cookie = await calendarSession();
  const storage = await readCalendarStorage(cookie);
  const eventId = `ev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const event: Record<string, unknown> = {
    id: eventId,
    title: input.title,
    start: input.start,
    end: input.end,
    color: CAL_COLORS.includes(input.color ?? '') ? input.color : 'green',
    source: 'local',
  };
  if (input.description) event.description = input.description;
  if (input.category) event.category = input.category;
  storage.events = [...storage.events, event];
  await writeCalendarStorage(cookie, storage);
  clearCalendarCache();
  return event;
}

export async function updateCalendarEvent(eventId: string, input: Partial<EventWriteInput>): Promise<Record<string, unknown>> {
  const cookie = await calendarSession();
  const storage = await readCalendarStorage(cookie);
  const idx = storage.events.findIndex((e) => e.id === eventId);
  if (idx === -1) throw new HttpError(404, 'That event is not a local event in your calendar, so it cannot be edited here');
  const current = storage.events[idx];
  if (current.source && current.source !== 'local') {
    throw new HttpError(403, 'External calendar events can only be changed in their own calendar');
  }
  const next: Record<string, unknown> = { ...current };
  if (input.title !== undefined) next.title = input.title;
  if (input.start !== undefined) next.start = input.start;
  if (input.end !== undefined) next.end = input.end;
  if (input.description !== undefined) next.description = input.description;
  if (input.category !== undefined) next.category = input.category;
  if (input.color !== undefined) next.color = CAL_COLORS.includes(input.color) ? input.color : 'green';
  storage.events = storage.events.map((e, i) => (i === idx ? next : e));
  await writeCalendarStorage(cookie, storage);
  clearCalendarCache();
  return next;
}

export async function deleteCalendarEvent(eventId: string): Promise<void> {
  const cookie = await calendarSession();
  const storage = await readCalendarStorage(cookie);
  const current = storage.events.find((e) => e.id === eventId);
  if (!current) throw new HttpError(404, 'That event is not a local event in your calendar, so it cannot be deleted here');
  if (current.source && current.source !== 'local') {
    throw new HttpError(403, 'External calendar events can only be removed in their own calendar');
  }
  storage.events = storage.events.filter((e) => e.id !== eventId);
  await writeCalendarStorage(cookie, storage);
  clearCalendarCache();
}

export async function calendarStatus(fetchImpl: typeof fetch = fetch) {
  let reachable = false;
  let error: string | null = null;
  try {
    const res = await fetchImpl(`${calendarBaseUrl()}/api/session`, { signal: AbortSignal.timeout(5000) });
    reachable = res.ok;
    if (!res.ok) error = `Calendar answered ${res.status}`;
  } catch {
    error = 'Could not reach the personal calendar';
  }
  return {
    baseUrl: calendarBaseUrl(),
    reachable,
    writable: calendarWritable(),
    error,
  };
}

export function requestIsSecure(req: Request): boolean {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}
