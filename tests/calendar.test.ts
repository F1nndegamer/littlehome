import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import http from 'node:http';
import { makeApp, signedIn } from './helpers.js';
import { clearCalendarCache, isDateOnlyUtcSpan } from '../server/calendar.js';

interface CalStub {
  events: Record<string, unknown>[];
  feedEvents?: Record<string, unknown>[];
  tasks: unknown[];
  feedUrl: string | null;
  writable: boolean;
  puts: number;
}

const stub: CalStub = { events: [], tasks: [], feedUrl: null, writable: false, puts: 0 };
let server: http.Server;
let baseUrl = '';
let app: any;
let agent: any;

function startStub(): Promise<string> {
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname === '/api/session') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ required: true, unlocked: stub.writable }));
        return;
      }
      if (url.pathname === '/api/v1/calendar') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({
          version: 1,
          timezone: 'Europe/Amsterdam',
          events: stub.feedEvents ?? [
            { id: 'ev-1', title: 'Dentist', start: '2026-06-10T09:00:00.000Z', end: '2026-06-10T10:00:00.000Z', allDay: false, date: '2026-06-10', color: 'blue', category: 'health', source: 'local' },
            { id: 'ev-ext', title: 'Festival', start: '2026-06-12T12:00:00.000Z', end: '2026-06-12T20:00:00.000Z', allDay: false, date: '2026-06-12', color: 'red', source: 'google' },
            { id: 'task:abc', title: 'Pay rent', start: '2026-06-15T09:00:00.000Z', end: '2026-06-15T09:00:00.000Z', allDay: true, date: '2026-06-15', color: 'blue', source: 'local' },
          ],
        }));
        return;
      }
      if (url.pathname === '/api/calendar.ics') {
        res.setHeader('Content-Type', 'text/calendar');
        res.end([
          'BEGIN:VCALENDAR',
          'BEGIN:VEVENT',
          'UID:ev-1@personal-calendar.app',
          'SUMMARY:Dentist',
          'DTSTART:20260610T090000Z',
          'DTEND:20260610T100000Z',
          'END:VEVENT',
          'BEGIN:VEVENT',
          'UID:ev-old@personal-calendar.app',
          'SUMMARY:Old memory\\, 2019',
          'DTSTART;VALUE=DATE:20190401',
          'DTEND;VALUE=DATE:20190402',
          'END:VEVENT',
          'END:VCALENDAR',
        ].join('\r\n'));
        return;
      }
      if (url.pathname === '/api/unlock' && req.method === 'POST') {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          let password = '';
          try { password = JSON.parse(body).password; } catch { /* empty */ }
          if (password !== 'cal-secret') {
            res.statusCode = 401;
            res.end(JSON.stringify({ error: 'bad password' }));
            return;
          }
          res.setHeader('Set-Cookie', 'cal_session=ok; Path=/; HttpOnly');
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true }));
        });
        return;
      }
      if (url.pathname === '/api/storage') {
        if (!(req.headers.cookie ?? '').includes('cal_session=ok')) {
          res.statusCode = 401;
          res.end(JSON.stringify({ error: 'locked' }));
          return;
        }
        if (req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ events: stub.events, tasks: stub.tasks, feedUrl: stub.feedUrl }));
          return;
        }
        if (req.method === 'PUT') {
          let body = '';
          req.on('data', (c) => (body += c));
          req.on('end', () => {
            const parsed = JSON.parse(body);
            stub.events = parsed.events;
            stub.tasks = parsed.tasks;
            stub.feedUrl = parsed.feedUrl;
            stub.puts += 1;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true }));
          });
          return;
        }
      }
      res.statusCode = 404;
      res.end('not found');
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve(baseUrl);
    });
  });
}

beforeAll(async () => {
  await startStub();
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(async () => {
  process.env.CALENDAR_BASE_URL = baseUrl;
  stub.writable = false;
  stub.puts = 0;
  stub.feedEvents = undefined;
  stub.events = [
    { id: 'ev-1', title: 'Dentist', start: '2026-06-10T09:00:00.000Z', end: '2026-06-10T10:00:00.000Z', color: 'blue', source: 'local' },
    { id: 'ev-ext', title: 'Festival', start: '2026-06-12T12:00:00.000Z', end: '2026-06-12T20:00:00.000Z', color: 'red', source: 'google' },
  ];
  const made = await makeApp();
  process.env.CALENDAR_BASE_URL = baseUrl;
  process.env.CALENDAR_APP_PASSWORD = '';
  app = made.app;
  agent = await signedIn(app);
});

describe('calendar integration (mocked calendar server)', () => {
  it('reports status from the real session endpoint', async () => {
    const status = await agent.get('/api/calendar/status');
    expect(status.body).toMatchObject({ baseUrl, reachable: true, writable: false, error: null });
    delete process.env.CALENDAR_APP_PASSWORD;
    const writableStatus = await agent.get('/api/calendar/status');
    expect(writableStatus.body.writable).toBe(false);
  });

  it('reads the device feed and ICS, merges without duplicates, and orders by start', async () => {
    const res = await agent.get('/api/calendar/events?from=2026-06-01&to=2026-06-30');
    expect(res.status).toBe(200);
    const events = res.body.events;
    expect(events.map((e: any) => e.id)).toEqual(['ev-1', 'ev-ext', 'task:abc']);
    expect(events[2].origin).toBe('task');
    expect(events[0].link).toBeNull();
    expect(events[0].category).toBe('health');

    // Far past range comes from the ICS export.
    const old = await agent.get('/api/calendar/events?from=2019-03-25&to=2019-04-05');
    expect(old.body.events.map((e: any) => e.title)).toEqual(['Old memory, 2019']);
    expect(old.body.events[0].allDay).toBe(true);
  });

  it('shows imported date-only holidays as all-day even when the feed says allDay: false', async () => {
    stub.feedEvents = [
      { id: 'holiday', title: "New Year's Day", start: '2027-01-01T00:00:00.000Z', end: '2027-01-03T00:00:00.000Z', allDay: false, date: '2027-01-01', color: 'green', source: 'google' },
      { id: 'late', title: 'Late dinner', start: '2027-01-01T22:00:00.000Z', end: '2027-01-01T23:00:00.000Z', allDay: false, date: '2027-01-01', color: 'blue', source: 'local' },
    ];
    clearCalendarCache();
    try {
      const res = await agent.get('/api/calendar/events?from=2027-01-01&to=2027-01-02');
      expect(res.status).toBe(200);
      const holiday = res.body.events.find((e: any) => e.id === 'holiday');
      const late = res.body.events.find((e: any) => e.id === 'late');
      expect(holiday.allDay).toBe(true);
      expect(late.allDay).toBe(false);
      expect(isDateOnlyUtcSpan('2027-01-01T00:00:00.000Z', '2027-01-01T12:00:00.000Z')).toBe(false);
      expect(isDateOnlyUtcSpan('2027-01-01T00:00:00.000Z', '2027-01-02T00:00:00.000Z')).toBe(true);
    } finally {
      stub.feedEvents = undefined;
      clearCalendarCache();
    }
  });

  it('links an event to LittleHome items and removes the link when empty', async () => {
    const project = (await agent.post('/api/projects').send({ name: 'Room makeover' })).body.item;
    const link = await agent.put('/api/calendar/links/ev-1').send({ eventTitle: 'Dentist', projectId: project.id, note: 'Ask about the shelf' });
    expect(link.status).toBe(200);
    expect(link.body.link).toMatchObject({ eventId: 'ev-1', projectId: project.id, note: 'Ask about the shelf' });
    const events = await agent.get('/api/calendar/events?from=2026-06-01&to=2026-06-30');
    expect(events.body.events[0].link.projectId).toBe(project.id);
    const cleared = await agent.put('/api/calendar/links/ev-1').send({ projectId: null, note: '' });
    expect(cleared.body.link).toBeNull();
  });

  it('refuses writes while CALENDAR_APP_PASSWORD is unset and does not mutate the calendar', async () => {
    delete process.env.CALENDAR_APP_PASSWORD;
    const res = await agent.post('/api/calendar/events').send({ title: 'New thing', start: '2026-06-20T10:00:00.000Z', end: '2026-06-20T11:00:00.000Z' });
    expect(res.status).toBe(501);
    expect(stub.puts).toBe(0);
  });

  it('creates, edits and deletes local events through the calendar storage API', async () => {
    process.env.CALENDAR_APP_PASSWORD = 'cal-secret';
    const created = await agent.post('/api/calendar/events').send({ title: 'Summer walk', start: '2026-06-20T10:00:00.000Z', end: '2026-06-20T11:00:00.000Z', description: 'Bring water', color: 'green' });
    expect(created.status).toBe(201);
    const id = created.body.event.id;
    expect(id).toMatch(/^ev-/);
    expect(stub.events.some((e) => e.id === id)).toBe(true);

    const edited = await agent.patch(`/api/calendar/events/${id}`).send({ title: 'Long summer walk' });
    expect(edited.status).toBe(200);
    expect(stub.events.find((e) => e.id === id)?.title).toBe('Long summer walk');

    // External events and calendar tasks cannot be changed here.
    expect((await agent.patch('/api/calendar/events/ev-ext').send({ title: 'Hacked' })).status).toBe(403);
    expect((await agent.delete('/api/calendar/events/task:abc')).status).toBe(404);
    expect((await agent.patch('/api/calendar/events/ev-ext').send({ title: 'x' })).status).toBe(403);

    const removed = await agent.delete(`/api/calendar/events/${id}`);
    expect(removed.status).toBe(200);
    expect(stub.events.some((e) => e.id === id)).toBe(false);
  });

  it('turns a wrong calendar password into a clear error', async () => {
    process.env.CALENDAR_APP_PASSWORD = 'wrong-password';
    const res = await agent.post('/api/calendar/events').send({ title: 'X', start: '2026-06-20T10:00:00.000Z', end: '2026-06-20T11:00:00.000Z' });
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/rejected/i);
  });

  it('validates event input', async () => {
    process.env.CALENDAR_APP_PASSWORD = 'cal-secret';
    const bad = await agent.post('/api/calendar/events').send({ title: 'X', start: '2026-06-20T11:00:00.000Z', end: '2026-06-20T10:00:00.000Z' });
    expect(bad.status).toBe(400);
    expect((await agent.post('/api/calendar/events').send({ title: '', start: '2026-06-20T10:00:00.000Z', end: '2026-06-20T11:00:00.000Z' })).status).toBe(400);
  });
});
