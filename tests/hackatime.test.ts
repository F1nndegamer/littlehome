import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import { createHash } from 'node:crypto';
import { makeApp, signedIn } from './helpers.js';
import { addDaysKey, dateInTz, monthRange, todayInTz } from '../server/focus.js';
import { syncDueHackatime } from '../server/hackatime.js';

/**
 * Hackatime tests run against a local stub that imitates the documented
 * Hackatime API shapes. No real Hackatime account or history is ever used.
 */

const TOKEN = 'ht-secret-token-123';
const SECRET = 'test-client-secret';

let server: Server;
let baseUrl = '';
let calls: { method: string; path: string; query: URLSearchParams; auth: string }[] = [];
let tokenBodies: URLSearchParams[] = [];
let daily: Record<string, number> = {};
let projects: any[] = [];
let heartbeats: any[] = [];
let mode: { kind: 'ok' | 'auth' | 'rate' | 'http'; retryAfter?: number } = { kind: 'ok' };
let tokenMode: 'ok' | 'reject' = 'ok';

function resetStub() {
  calls = [];
  tokenBodies = [];
  daily = {};
  heartbeats = [];
  mode = { kind: 'ok' };
  tokenMode = 'ok';
  projects = [
    { name: 'Crops and Crafts', total_seconds: 7200, most_recent_heartbeat: '2027-01-01T10:00:00Z', languages: ['GDScript', 'TypeScript'], archived: false },
    { name: 'Old experiment', total_seconds: 900, most_recent_heartbeat: null, languages: ['Rust'], archived: true },
  ];
}

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const send = (status: number, data: unknown, headers: Record<string, string> = {}) => {
        res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
        res.end(JSON.stringify(data));
      };
      const auth = String(req.headers.authorization ?? '');
      calls.push({ method: req.method ?? 'GET', path: url.pathname, query: url.searchParams, auth });

      if (url.pathname === '/oauth/token' && req.method === 'POST') {
        const params = new URLSearchParams(body);
        tokenBodies.push(params);
        if (tokenMode === 'reject' || params.get('code') !== 'good-code') {
          return send(400, { error: 'invalid_grant' });
        }
        if (params.get('grant_type') !== 'authorization_code' || params.get('client_id') !== 'test-client-id' || params.get('client_secret') !== SECRET || !params.get('code_verifier') || !params.get('redirect_uri')) {
          return send(400, { error: 'invalid_request' });
        }
        return send(200, { access_token: TOKEN, token_type: 'Bearer', expires_in: 504911232, scope: 'profile read', created_at: 1767225600 });
      }

      if (!url.pathname.startsWith('/api/v1/')) return send(404, { error: 'not_found' });
      if (auth !== `Bearer ${TOKEN}`) return send(401, { error: 'unauthorized' });
      if (mode.kind === 'auth') return send(401, { error: 'unauthorized' });
      if (mode.kind === 'rate') return send(429, { error: 'rate_limited' }, mode.retryAfter ? { 'Retry-After': String(mode.retryAfter) } : {});
      if (mode.kind === 'http') return send(500, { error: 'server_error' });

      if (url.pathname === '/api/v1/authenticated/me') {
        return send(200, { id: 42, emails: ['tester@example.com'], github_username: 'tester', slack_id: null, trust_factor: { trust_level: 'green', trust_value: 2 } });
      }
      if (url.pathname === '/api/v1/authenticated/projects') {
        return send(200, { projects });
      }
      if (url.pathname === '/api/v1/authenticated/streak') {
        return send(200, { streak_days: 5, last_heartbeat_at: null });
      }
      if (url.pathname === '/api/v1/authenticated/heartbeats/latest') {
        return send(200, { heartbeat: heartbeats[0] ?? null });
      }
      if (url.pathname === '/api/v1/my/heartbeats') {
        const start = url.searchParams.get('start_time');
        const end = url.searchParams.get('end_time');
        if (!start || !end) return send(400, { error: 'start_time and end_time are required' });
        const startMs = Date.parse(start);
        const endMs = Date.parse(end);
        const fromDay = dateInTz(new Date(startMs).toISOString());
        const toDay = dateInTz(new Date(endMs - 1).toISOString());
        let total = 0;
        const days: string[] = [];
        for (let d = fromDay; d <= toDay; d = addDaysKey(d, 1)) {
          days.push(d);
          total += daily[d] ?? 0;
        }
        const hbs = days.length === 1 ? [] : heartbeats.filter((h) => h.time * 1000 >= startMs && h.time * 1000 < endMs);
        return send(200, { start_time: start, end_time: end, total_seconds: total, heartbeats: hbs });
      }
      return send(404, { error: 'not_found' });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
  process.env.HACKATIME_BASE_URL = baseUrl;
  process.env.HACKATIME_CLIENT_ID = 'test-client-id';
  process.env.HACKATIME_CLIENT_SECRET = SECRET;
  process.env.HACKATIME_BACKFILL_DAYS = '3';
  process.env.HACKATIME_SYNC_DELAY_MS = '0';
  delete process.env.HACKATIME_REDIRECT_URI;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  delete process.env.HACKATIME_BASE_URL;
  delete process.env.HACKATIME_CLIENT_ID;
  delete process.env.HACKATIME_CLIENT_SECRET;
  delete process.env.HACKATIME_BACKFILL_DAYS;
  delete process.env.HACKATIME_SYNC_DELAY_MS;
});

describe('Hackatime OAuth + sync', () => {
  let app: any;
  let agent: any;
  let db: any;
  const today = todayInTz();
  const yesterday = addDaysKey(today, -1);
  const twoDaysAgo = addDaysKey(today, -2);

  beforeEach(async () => {
    resetStub();
    ({ app, db } = await makeApp());
    agent = await signedIn(app);
    const now = Math.floor(Date.now() / 1000);
    heartbeats = [
      { id: 1002, time: now - 300, project: 'Crops and Crafts', language: 'GDScript', category: 'coding', editor: 'VS Code', entity: 'main.gd', operating_system: 'linux' },
      { id: 1001, time: now - 4000, project: 'Crops and Crafts', language: 'TypeScript', category: 'coding', editor: 'VS Code', entity: 'index.ts', operating_system: 'linux' },
    ];
  });

  async function connect(userAgent: any) {
    const start = await userAgent.get('/api/focus/hackatime/connect');
    expect(start.status).toBe(200);
    const url = new URL(start.body.url);
    const state = url.searchParams.get('state')!;
    const challenge = url.searchParams.get('code_challenge')!;
    const cb = await userAgent.get(`/api/focus/hackatime/callback?code=good-code&state=${encodeURIComponent(state)}`);
    return { url, state, challenge, cb };
  }

  it('builds the documented authorization URL with minimal scopes and PKCE', async () => {
    const start = await agent.get('/api/focus/hackatime/connect');
    expect(start.status).toBe(200);
    const url = new URL(start.body.url);
    expect(`${url.origin}${url.pathname}`).toBe(`${baseUrl}/oauth/authorize`);
    expect(url.searchParams.get('client_id')).toBe('test-client-id');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe('profile read');
    expect(url.searchParams.get('scope')).not.toContain('api_keys');
    expect(url.searchParams.get('redirect_uri')).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/api\/focus\/hackatime\/callback$/);
    expect(start.body.redirectUri).toBe(url.searchParams.get('redirect_uri'));
    expect(url.searchParams.get('state')).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);

    // The redirect URI is derived from the deployment origin (home.f1nn.me in production).
    const status = await agent.get('/api/focus/hackatime/status');
    expect(status.body).toMatchObject({ configured: true, connected: false });
    expect(status.body.redirectUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/api\/focus\/hackatime\/callback$/);
    expect(new URL(status.body.redirectUri).pathname).toBe(new URL(url.searchParams.get('redirect_uri')!).pathname);
    expect(status.body.intervalMinutes).toBe(180);
  });

  it('completes OAuth with state + PKCE, keeps the token server-side and never exposes it', async () => {
    const before = await agent.get('/api/focus/hackatime/status');
    expect(before.body.connected).toBe(false);

    const { url, state, challenge, cb } = await connect(agent);
    expect(cb.status).toBe(302);
    expect(cb.headers.location).toBe('/settings?hackatime=connected');

    // Token exchange used the verifier matching the challenge, form encoded, with the client secret.
    expect(tokenBodies.length).toBe(1);
    const body = tokenBodies[0];
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('good-code');
    expect(body.get('redirect_uri')).toBe(url.searchParams.get('redirect_uri'));
    expect(createHash('sha256').update(body.get('code_verifier')!).digest('base64url')).toBe(challenge);

    const status = await agent.get('/api/focus/hackatime/status');
    expect(status.body).toMatchObject({ connected: true, stale: false, syncing: false });
    expect(status.body.account).toMatchObject({ label: 'tester', accountId: '42', needsReauth: false, lastSuccessAt: null, lastError: null });
    expect(status.body.account.scope).toBe('profile read');

    // The single-use state cannot be replayed.
    const replay = await agent.get(`/api/focus/hackatime/callback?code=good-code&state=${encodeURIComponent(state)}`);
    expect(replay.status).toBe(302);
    expect(replay.headers.location).toMatch(/^\/settings\?hackatime=error/);
    expect(tokenBodies.length).toBe(1);

    // The token is stored on the server only and never appears in any response.
    const stored = db.prepare('SELECT access_token FROM hackatime_accounts').get();
    expect(stored.access_token).toBe(TOKEN);
    const responses = [
      await agent.get('/api/focus/hackatime/status'),
      await agent.get('/api/focus/hackatime/projects'),
      await agent.get('/api/focus/overview'),
      await agent.get('/api/focus/analytics'),
      await agent.get('/api/export'),
      await agent.get('/api/settings'),
      await agent.get('/api/links/picker?type=time&q='),
    ];
    for (const r of responses) {
      expect(JSON.stringify(r.body)).not.toContain(TOKEN);
      expect(JSON.stringify(r.body)).not.toContain(SECRET);
    }
  });

  it('rejects invalid, expired and denied callbacks without creating a connection', async () => {
    const invalid = await agent.get('/api/focus/hackatime/callback?code=good-code&state=unknown-state');
    expect(invalid.status).toBe(302);
    expect(invalid.headers.location).toMatch(/^\/settings\?hackatime=error&message=/);

    const denied = await agent.get('/api/focus/hackatime/callback?error=access_denied');
    expect(denied.headers.location).toMatch(/^\/settings\?hackatime=error/);

    // Expired state.
    const start = await agent.get('/api/focus/hackatime/connect');
    const state = new URL(start.body.url).searchParams.get('state')!;
    db.prepare('UPDATE hackatime_oauth_states SET expires_at = ? WHERE state = ?').run(new Date(Date.now() - 1000).toISOString(), state);
    const expired = await agent.get(`/api/focus/hackatime/callback?code=good-code&state=${encodeURIComponent(state)}`);
    expect(expired.headers.location).toMatch(/^\/settings\?hackatime=error/);

    // Token endpoint rejects the code.
    const second = await agent.get('/api/focus/hackatime/connect');
    const state2 = new URL(second.body.url).searchParams.get('state')!;
    tokenMode = 'reject';
    const bad = await agent.get(`/api/focus/hackatime/callback?code=good-code&state=${encodeURIComponent(state2)}`);
    expect(bad.headers.location).toMatch(/^\/settings\?hackatime=error/);

    expect((await agent.get('/api/focus/hackatime/status')).body.connected).toBe(false);
    expect((db.prepare('SELECT COUNT(*) AS c FROM hackatime_accounts').get() as any).c).toBe(0);
  });

  it('reports an unconfigured server without inventing credentials', async () => {
    const saved = process.env.HACKATIME_CLIENT_ID;
    delete process.env.HACKATIME_CLIENT_ID;
    try {
      const status = await agent.get('/api/focus/hackatime/status');
      expect(status.body).toMatchObject({ configured: false, connected: false });
      const connectRes = await agent.get('/api/focus/hackatime/connect');
      expect(connectRes.status).toBe(503);
      expect(connectRes.body.error).toContain('HACKATIME_CLIENT_ID');
    } finally {
      process.env.HACKATIME_CLIENT_ID = saved;
    }
  });

  it('imports aggregated daily coding time idempotently and updates changes without duplicates', async () => {
    await connect(agent);
    daily = { [today]: 3600, [yesterday]: 1800 };

    const first = await agent.post('/api/focus/hackatime/sync').send({});
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ ok: true, daysSynced: 3, entriesWritten: 2, entriesRemoved: 0, projects: 2, streakDays: 5, range: { from: twoDaysAgo, to: today } });
    expect(first.body.status.account.lastSuccessAt).toBeTruthy();
    expect(first.body.status.account.streakDays).toBe(5);

    // Per-day requests use local (Europe/Amsterdam) day boundaries.
    const dayCalls = calls.filter((c) => c.path === '/api/v1/my/heartbeats' && Date.parse(c.query.get('end_time')!) - Date.parse(c.query.get('start_time')!) < 2 * 86_400_000);
    expect(dayCalls.length).toBeGreaterThanOrEqual(3);
    // First day is twoDaysAgo: local midnight in Amsterdam (UTC+1 in winter) is 23:00 UTC the day before.
    expect(dayCalls[0].query.get('start_time')).toBe(`${addDaysKey(twoDaysAgo, -1)}T23:00:00.000Z`);
    expect(dayCalls[0].query.get('end_time')).toBe(`${twoDaysAgo}T23:00:00.000Z`);

    let entries = await agent.get('/api/focus/entries?source=hackatime');
    expect(entries.body.total).toBe(2);
    const todayEntry = entries.body.items.find((e: any) => e.entryDate === today);
    expect(todayEntry).toMatchObject({
      title: 'Coding (Hackatime)', source: 'hackatime', durationSeconds: 3600, startAt: null, endAt: null, editable: false,
      category: { systemKey: 'coding', name: 'Coding' },
    });
    expect(entries.body.items.find((e: any) => e.entryDate === yesterday).durationSeconds).toBe(1800);

    // Re-running sync does not duplicate anything.
    const second = await agent.post('/api/focus/hackatime/sync').send({});
    expect(second.status).toBe(200);
    expect(second.body.entriesWritten).toBe(0);
    entries = await agent.get('/api/focus/entries');
    expect(entries.body.total).toBe(2);
    const rows = db.prepare(`SELECT source_key FROM time_entries WHERE user_id = (SELECT id FROM users) AND source = 'hackatime'`).all();
    expect(rows.map((r: any) => r.source_key).sort()).toEqual([`hackatime:day:${yesterday}`, `hackatime:day:${today}`].sort());

    // Changed totals update the same record; zero totals remove it.
    daily[today] = 5400;
    daily[yesterday] = 0;
    const third = await agent.post('/api/focus/hackatime/sync').send({});
    expect(third.body).toMatchObject({ entriesWritten: 1, entriesRemoved: 1 });
    entries = await agent.get('/api/focus/entries?source=hackatime');
    expect(entries.body.total).toBe(1);
    expect(entries.body.items[0]).toMatchObject({ entryDate: today, durationSeconds: 5400 });

    // Imported rows cannot be edited or deleted from LittleHome.
    expect((await agent.patch(`/api/focus/entries/${entries.body.items[0].id}`).send({ title: 'Edited' })).status).toBe(403);
    expect((await agent.delete(`/api/focus/entries/${entries.body.items[0].id}`)).status).toBe(403);
  });

  it('feeds coding time into analytics, recent activity, languages, projects and confirmed mappings', async () => {
    const cats = (await agent.get('/api/focus/categories')).body.items;
    const reading = cats.find((c: any) => c.name === 'Reading');
    const project = (await agent.post('/api/projects').send({ name: 'Crops and Crafts' })).body.item;
    const otherProject = (await agent.post('/api/projects').send({ name: 'Unrelated' })).body.item;
    await agent.post('/api/focus/entries').send({ categoryId: reading.id, title: 'Book', entryDate: today, durationSeconds: 1200, projectId: project.id });
    await agent.post('/api/focus/entries').send({ categoryId: reading.id, title: 'Other book', entryDate: today, durationSeconds: 300, projectId: otherProject.id });
    await connect(agent);
    daily = { [today]: 3600, [yesterday]: 1800 };
    await agent.post('/api/focus/hackatime/sync').send({});

    // Analytics: coding from Hackatime is separated from non-coding, and timeline keeps only real timestamps.
    const day = await agent.get(`/api/focus/analytics?view=daily&date=${today}`);
    expect(day.body.totals).toMatchObject({ seconds: 3600 + 1200 + 300, codingSeconds: 3600, nonCodingSeconds: 1500 });
    expect(day.body.totals.sources).toMatchObject({ hackatime: 3600, manual: 1500, timer: 0 });
    expect(day.body.timeline.every((e: any) => e.source === 'manual' && e.startAt)).toBe(true);
    expect(day.body.timeline.length).toBe(0); // aggregated entries have no timestamps, so no invented sessions

    const week = await agent.get('/api/focus/analytics?view=week');
    expect(week.body.totals.codingSeconds).toBe(3600 + 1800);
    expect(week.body.hackatime.status.connected).toBe(true);
    expect(week.body.hackatime.projects.length).toBe(2);
    expect(week.body.hackatime.languages.map((l: any) => l.language)).toEqual(['GDScript', 'Rust', 'TypeScript']);
    // No per-language seconds are invented: only project counts.
    expect(week.body.hackatime.languages[0]).toEqual({ language: 'GDScript', projectCount: 1 });
    expect(week.body.hackatime.recentHeartbeats.length).toBe(2);
    expect(week.body.hackatime.recentHeartbeats[0]).toMatchObject({ project: 'Crops and Crafts', language: 'GDScript' });

    const month = await agent.get('/api/focus/analytics?view=month');
    const monthFrom = monthRange(today.slice(0, 7)).from;
    expect(month.body.totals.codingSeconds).toBe(3600 + (yesterday >= monthFrom ? 1800 : 0));

    const overview = await agent.get('/api/focus/overview');
    expect(overview.body.today).toMatchObject({ codingSeconds: 3600, seconds: 5100 });
    expect(overview.body.topProjects.find((p: any) => p.name === 'Unrelated')).toBeTruthy();

    // Project matching is explicit: nothing is auto-merged before the user confirms it.
    const htProjects = await agent.get('/api/focus/hackatime/projects');
    expect(htProjects.body.items[0]).toMatchObject({ name: 'Crops and Crafts', totalSeconds: 7200, languages: ['GDScript', 'TypeScript'], archived: false, mappedProjectId: null });
    expect((await agent.get(`/api/focus/projects/${project.id}/time`)).body).toMatchObject({ combinedTotalSeconds: 1200, hackatimeTotalSeconds: 0 });

    // Bad mappings are rejected.
    expect((await agent.put('/api/focus/hackatime/projects/mapping').send({ hackatimeProject: 'Crops and Crafts', projectId: 'nope' })).status).toBe(400);
    expect((await agent.put('/api/focus/hackatime/projects/mapping').send({ hackatimeProject: 'Not synced', projectId: project.id })).status).toBe(404);

    const mapped = await agent.put('/api/focus/hackatime/projects/mapping').send({ hackatimeProject: 'Crops and Crafts', projectId: project.id });
    expect(mapped.status).toBe(200);
    expect(mapped.body.items.find((p: any) => p.name === 'Crops and Crafts')).toMatchObject({ mappedProjectId: project.id, mappedProjectName: 'Crops and Crafts' });

    const ptime = await agent.get(`/api/focus/projects/${project.id}/time`);
    expect(ptime.body).toMatchObject({ totalSeconds: 1200, combinedTotalSeconds: 1200 + 7200, hackatimeTotalSeconds: 7200 });
    expect(ptime.body.hackatimeProjects[0]).toMatchObject({ name: 'Crops and Crafts', totalSeconds: 7200 });
    expect((await agent.get(`/api/focus/projects/${otherProject.id}/time`)).body).toMatchObject({ combinedTotalSeconds: 300, hackatimeTotalSeconds: 0 });
    const overview2 = await agent.get('/api/focus/overview');
    expect(overview2.body.topProjects[0]).toMatchObject({ projectId: project.id, trackedSeconds: 1200, hackatimeSeconds: 7200, seconds: 8400 });
    expect(overview2.body.topProjects.find((p: any) => p.name === 'Other project')).toBeFalsy();
    expect((await agent.get('/api/stats/overview')).body.time).toMatchObject({ todaySeconds: 5100, todayCodingSeconds: 3600, weekCodingSeconds: expect.any(Number) });

    // Unmapping returns the project to its own tracked time only.
    const unmapped = await agent.put('/api/focus/hackatime/projects/mapping').send({ hackatimeProject: 'Crops and Crafts', projectId: null });
    expect(unmapped.body.items[0].mappedProjectId).toBeNull();
    expect((await agent.get(`/api/focus/projects/${project.id}/time`)).body).toMatchObject({ combinedTotalSeconds: 1200, hackatimeTotalSeconds: 0 });
  });

  it('handles auth expiry, rate limits, HTTP and network errors and recovers on reconnect', async () => {
    await connect(agent);
    daily = { [today]: 3600 };
    expect((await agent.post('/api/focus/hackatime/sync').send({})).status).toBe(200);
    const firstSuccess = (await agent.get('/api/focus/hackatime/status')).body.account.lastSuccessAt;

    // 401: connection marked as needing reauth, old data kept.
    mode = { kind: 'auth' };
    const authRes = await agent.post('/api/focus/hackatime/sync').send({});
    expect(authRes.status).toBe(401);
    expect(authRes.body.error).toContain('Reconnect Hackatime');
    let status = (await agent.get('/api/focus/hackatime/status')).body;
    expect(status.account).toMatchObject({ needsReauth: true, lastSuccessAt: firstSuccess });
    expect(status.stale).toBe(true);
    expect(status.account.lastError).toContain('Reconnect Hackatime');
    expect((await agent.get('/api/focus/entries?source=hackatime')).body.total).toBe(1);

    // Reconnecting clears the reauth flag.
    mode = { kind: 'ok' };
    await connect(agent);
    status = (await agent.get('/api/focus/hackatime/status')).body;
    expect(status.account).toMatchObject({ needsReauth: false, lastError: null });

    // 429 with Retry-After: sync fails gracefully, retry is scheduled and automatic sync backs off.
    mode = { kind: 'rate', retryAfter: 120 };
    const rateRes = await agent.post('/api/focus/hackatime/sync').send({});
    expect(rateRes.status).toBe(429);
    status = (await agent.get('/api/focus/hackatime/status')).body;
    expect(status.account.lastError).toContain('limiting requests');
    expect(Date.parse(status.account.nextRetryAt)).toBeGreaterThan(Date.now() + 60_000);
    expect(status.stale).toBe(true);
    const user = (db.prepare('SELECT id FROM users').get() as any).id;
    db.prepare('UPDATE hackatime_accounts SET last_success_at = ? WHERE user_id = ?').run(new Date(Date.now() - 10 * 3600_000).toISOString(), user);
    const callsBefore = calls.length;
    await syncDueHackatime(db);
    expect(calls.length).toBe(callsBefore); // no API call while backed off

    // 500 → 502 with a clear message.
    mode = { kind: 'http' };
    const httpRes = await agent.post('/api/focus/hackatime/sync').send({});
    expect(httpRes.status).toBe(502);
    expect(httpRes.body.error).toContain('HTTP 500');

    // Network error → friendly message.
    mode = { kind: 'ok' };
    process.env.HACKATIME_BASE_URL = 'http://127.0.0.1:1';
    try {
      const netRes = await agent.post('/api/focus/hackatime/sync').send({});
      expect(netRes.status).toBe(502);
      expect(netRes.body.error).toContain('Could not reach Hackatime');
    } finally {
      process.env.HACKATIME_BASE_URL = baseUrl;
    }

    // Recovery: a normal sync succeeds again and clears the error.
    db.prepare('UPDATE hackatime_accounts SET next_retry_at = NULL WHERE user_id = ?').run(user);
    mode = { kind: 'ok' };
    const okRes = await agent.post('/api/focus/hackatime/sync').send({});
    expect(okRes.status).toBe(200);
    status = (await agent.get('/api/focus/hackatime/status')).body;
    expect(status.account.lastError).toBeNull();
    expect(status.stale).toBe(false);
    expect(status.account.lastSuccessAt).not.toBe(firstSuccess);
  });

  it('synchronizes automatically when due and honours the auto-sync preference', async () => {
    await connect(agent);
    daily = { [today]: 1200 };
    const user = (db.prepare('SELECT id FROM users').get() as any).id;

    // Make the last success older than the interval (180 min).
    db.prepare('UPDATE hackatime_accounts SET last_success_at = ?, last_sync_at = ? WHERE user_id = ?').run(
      new Date(Date.now() - 5 * 3600_000).toISOString(), new Date(Date.now() - 5 * 3600_000).toISOString(), user,
    );
    const before = calls.length;
    await syncDueHackatime(db);
    expect(calls.length).toBeGreaterThan(before);
    const after = (await agent.get('/api/focus/hackatime/status')).body;
    expect(Date.now() - Date.parse(after.account.lastSuccessAt)).toBeLessThan(60_000);
    expect((await agent.get('/api/focus/entries?source=hackatime')).body.total).toBe(1);

    // Not due yet: a second scheduler tick makes no requests.
    const countAfter = calls.length;
    await syncDueHackatime(db);
    expect(calls.length).toBe(countAfter);

    // Auto-sync off: never polls, even when stale.
    await agent.put('/api/settings').send({ focus: { hackatimeAutoSync: false } });
    expect((await agent.get('/api/settings')).body.focus.hackatimeAutoSync).toBe(false);
    db.prepare('UPDATE hackatime_accounts SET last_success_at = ?, next_retry_at = NULL WHERE user_id = ?').run(new Date(Date.now() - 10 * 3600_000).toISOString(), user);
    const countOff = calls.length;
    await syncDueHackatime(db);
    expect(calls.length).toBe(countOff);
    // Manual sync still works while auto-sync is off.
    expect((await agent.post('/api/focus/hackatime/sync').send({})).status).toBe(200);
  });

  it('can load older history explicitly and caps the backfill window', async () => {
    await connect(agent);
    daily = { [today]: 600, [addDaysKey(today, -3)]: 900 };
    const first = await agent.post('/api/focus/hackatime/sync').send({});
    expect(first.body.range).toEqual({ from: twoDaysAgo, to: today, older: false });
    expect((await agent.get('/api/focus/entries?source=hackatime')).body.total).toBe(1);

    const older = await agent.post('/api/focus/hackatime/sync').send({ older: true });
    expect(older.status).toBe(200);
    expect(older.body.range).toEqual({ from: addDaysKey(today, -5), to: addDaysKey(today, -3), older: true });
    expect(older.body.entriesWritten).toBe(1);
    expect((await agent.get('/api/focus/entries?source=hackatime')).body.total).toBe(2);
    expect((await agent.get('/api/focus/hackatime/status')).body.account.historyStart).toBe(addDaysKey(today, -5));

    // A fresh account cannot fetch older history before the first sync.
    const fresh = await agent.post('/api/focus/hackatime/disconnect').send({});
    expect(fresh.body.status.connected).toBe(false);
    expect((await agent.post('/api/focus/hackatime/sync').send({ older: true })).status).toBe(400);
  });

  it('disconnects cleanly: removes imported data and token, keeps manual entries and mappings', async () => {
    const cats = (await agent.get('/api/focus/categories')).body.items;
    const reading = cats.find((c: any) => c.name === 'Reading');
    const project = (await agent.post('/api/projects').send({ name: 'Crops and Crafts' })).body.item;
    await agent.post('/api/focus/entries').send({ categoryId: reading.id, title: 'Keep me', entryDate: today, durationSeconds: 600, projectId: project.id });
    await connect(agent);
    daily = { [today]: 3600 };
    await agent.post('/api/focus/hackatime/sync').send({});
    await agent.put('/api/focus/hackatime/projects/mapping').send({ hackatimeProject: 'Crops and Crafts', projectId: project.id });
    const user = (db.prepare('SELECT id FROM users').get() as any).id;
    db.prepare(`INSERT INTO hackatime_heartbeats (user_id, hackatime_id, time, project, created_at) VALUES (?, '1', ?, 'Crops and Crafts', ?)`).run(user, Math.floor(Date.now() / 1000), new Date().toISOString());

    const res = await agent.post('/api/focus/hackatime/disconnect').send({});
    expect(res.status).toBe(200);
    expect(res.body.status).toMatchObject({ connected: false });
    const entries = await agent.get('/api/focus/entries');
    expect(entries.body.total).toBe(1);
    expect(entries.body.items[0]).toMatchObject({ title: 'Keep me', source: 'manual' });
    expect((db.prepare('SELECT COUNT(*) AS c FROM hackatime_accounts').get() as any).c).toBe(0);
    expect((db.prepare('SELECT COUNT(*) AS c FROM hackatime_heartbeats').get() as any).c).toBe(0);
    expect((db.prepare('SELECT COUNT(*) AS c FROM hackatime_projects').get() as any).c).toBe(0);
    expect((db.prepare('SELECT COUNT(*) AS c FROM hackatime_project_links').get() as any).c).toBe(1);
    // Manual time tracking keeps working normally without Hackatime.
    expect((await agent.post('/api/focus/entries').send({ categoryId: reading.id, title: 'Offline manual', entryDate: today, durationSeconds: 300 })).status).toBe(201);
    expect((await agent.post('/api/focus/timer/start').send({ categoryId: reading.id, title: 'Offline timer' })).status).toBe(201);
  });
});
