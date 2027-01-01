/**
 * Hackatime integration: OAuth 2.0 (authorization code + PKCE) and activity sync.
 *
 * Documented endpoints used (https://hackatime.hackclub.com/docs/ and /openapi.json):
 *   GET  /oauth/authorize                 — authorization (scope: profile read)
 *   POST /oauth/token                     — token exchange
 *   GET  /api/v1/authenticated/me        — account label (profile)
 *   GET  /api/v1/authenticated/projects   — per-project all-time totals + languages (read)
 *   GET  /api/v1/authenticated/streak     — coding streak (read)
 *   GET  /api/v1/authenticated/heartbeats/latest — latest heartbeat (read)
 *   GET  /api/v1/my/heartbeats            — heartbeats + total_seconds for a time range (read)
 *
 * Imported coding time is stored as aggregated per-day rows in time_entries
 * (source = 'hackatime', timestamps NULL). We never invent individual session
 * start/end times. Access tokens stay in the hackatime_accounts table and are
 * never returned by any API response or log line.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { Request } from 'express';
import type { DB } from './db.js';
import { HttpError, id, nowIso, parseJson } from './util.js';
import {
  addDaysKey,
  codingCategory,
  dateInTz,
  ensureCategories,
  getFocusPrefs,
  todayInTz,
  zonedDayRangeUtc,
  diffDays,
} from './focus.js';

export type HackatimeErrorKind = 'auth' | 'rate_limit' | 'http' | 'network' | 'invalid';

export class HackatimeError extends Error {
  kind: HackatimeErrorKind;
  retryAfterSeconds?: number;
  status?: number;
  constructor(kind: HackatimeErrorKind, message: string, extra: { retryAfterSeconds?: number; status?: number } = {}) {
    super(message);
    this.kind = kind;
    this.retryAfterSeconds = extra.retryAfterSeconds;
    this.status = extra.status;
  }
}

function envInt(name: string, fallback: number, min: number, max: number): number {
  const n = Number(process.env[name]);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function hackatimeBaseUrl(): string {
  return (process.env.HACKATIME_BASE_URL || 'https://hackatime.hackclub.com').replace(/\/+$/, '');
}

export function hackatimeBackfillDays(): number {
  return envInt('HACKATIME_BACKFILL_DAYS', 90, 1, 366);
}

export function hackatimeSyncIntervalMinutes(): number {
  return envInt('HACKATIME_SYNC_INTERVAL_MINUTES', 180, 15, 1440);
}

export function hackatimeConfigured(): boolean {
  return !!process.env.HACKATIME_CLIENT_ID;
}

/** OAuth callback URL. Production should use https://home.f1nn.me unless HACKATIME_REDIRECT_URI says otherwise. */
export function hackatimeRedirectUri(req?: Request): string {
  if (process.env.HACKATIME_REDIRECT_URI) return process.env.HACKATIME_REDIRECT_URI;
  if (req) {
    const forwardedProto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim();
    const proto = forwardedProto || req.protocol;
    const host = String(req.headers['x-forwarded-host'] ?? '') || req.get('host') || 'localhost';
    return `${proto}://${host}/api/focus/hackatime/callback`;
  }
  return 'https://home.f1nn.me/api/focus/hackatime/callback';
}

// ------------------------------------------------------------------ OAuth

export function startHackatimeConnect(db: DB, userId: string, redirectUri: string): string {
  if (!hackatimeConfigured()) {
    throw new HttpError(503, 'Hackatime is not configured on this server. Add HACKATIME_CLIENT_ID and HACKATIME_CLIENT_SECRET first.');
  }
  const state = randomBytes(24).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const now = new Date();
  db.prepare('DELETE FROM hackatime_oauth_states WHERE expires_at < ?').run(now.toISOString());
  db.prepare(
    'INSERT INTO hackatime_oauth_states (state, user_id, code_verifier, redirect_uri, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(state, userId, verifier, redirectUri, now.toISOString(), new Date(now.getTime() + 10 * 60_000).toISOString());
  const url = new URL(`${hackatimeBaseUrl()}/oauth/authorize`);
  url.searchParams.set('client_id', process.env.HACKATIME_CLIENT_ID ?? '');
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'profile read');
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

export interface CallbackOutcome {
  ok: boolean;
  message: string;
}

/** Exchange the authorization code and store the account. Never returns or logs the token. */
export async function handleHackatimeCallback(
  db: DB,
  params: { code?: string; state?: string; error?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<CallbackOutcome> {
  if (params.error) return { ok: false, message: 'Hackatime access was not granted.' };
  if (!params.code || !params.state) return { ok: false, message: 'Hackatime did not return an authorization code.' };
  const stateRow = db.prepare('SELECT * FROM hackatime_oauth_states WHERE state = ?').get(params.state) as
    | { state: string; user_id: string; code_verifier: string; redirect_uri: string; expires_at: string }
    | undefined;
  if (!stateRow) return { ok: false, message: 'This Hackatime sign-in link is invalid or has already been used. Please try connecting again.' };
  db.prepare('DELETE FROM hackatime_oauth_states WHERE state = ?').run(params.state);
  if (Date.parse(stateRow.expires_at) < Date.now()) {
    return { ok: false, message: 'This Hackatime sign-in link has expired. Please try connecting again.' };
  }
  if (!hackatimeConfigured()) return { ok: false, message: 'Hackatime is not configured on this server.' };

  // --- token exchange (form-encoded, as documented).
  const form = new URLSearchParams();
  form.set('grant_type', 'authorization_code');
  form.set('code', params.code);
  form.set('redirect_uri', stateRow.redirect_uri);
  form.set('client_id', process.env.HACKATIME_CLIENT_ID ?? '');
  if (process.env.HACKATIME_CLIENT_SECRET) form.set('client_secret', process.env.HACKATIME_CLIENT_SECRET);
  form.set('code_verifier', stateRow.code_verifier);

  let res: Response;
  try {
    res = await fetchImpl(`${hackatimeBaseUrl()}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: form.toString(),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { ok: false, message: 'Could not reach Hackatime to finish connecting. Please try again.' };
  }
  if (!res.ok) {
    return { ok: false, message: `Hackatime rejected the sign-in (HTTP ${res.status}). Please try connecting again.` };
  }
  let tokenData: Record<string, unknown>;
  try {
    tokenData = (await res.json()) as Record<string, unknown>;
  } catch {
    return { ok: false, message: 'Hackatime returned an unexpected token response.' };
  }
  const accessToken = tokenData.access_token;
  if (typeof accessToken !== 'string' || !accessToken) {
    return { ok: false, message: 'Hackatime did not return an access token.' };
  }
  const scope = typeof tokenData.scope === 'string' ? tokenData.scope : '';
  if (scope && !/\bread\b/.test(scope)) {
    return { ok: false, message: 'Hackatime did not grant the "read" permission. Please reconnect and allow reading coding activity.' };
  }

  // --- account label (profile scope). A failure here does not block the connection.
  let accountId: string | null = null;
  let label = 'Hackatime account';
  try {
    const meRes = await fetchImpl(`${hackatimeBaseUrl()}/api/v1/authenticated/me`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (meRes.ok) {
      const me = (await meRes.json()) as Record<string, unknown>;
      if (me.id !== undefined && me.id !== null) accountId = String(me.id);
      const github = typeof me.github_username === 'string' && me.github_username ? me.github_username : '';
      const email = Array.isArray(me.emails) && typeof me.emails[0] === 'string' ? me.emails[0] : '';
      label = github || email || (accountId ? `Hackatime user ${accountId}` : 'Hackatime account');
    } else if (meRes.status === 401) {
      return { ok: false, message: 'Hackatime did not accept the new token. Please try again.' };
    }
  } catch {
    // Keep the generic label when the profile lookup fails.
  }

  const now = nowIso();
  db.prepare(
    `INSERT INTO hackatime_accounts (user_id, access_token, token_scope, token_created_at, account_id, account_label, connected_at, last_sync_at, last_success_at, last_error, needs_reauth, streak_days, history_start, sync_from, consecutive_failures, next_retry_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, 0, NULL, NULL, NULL, 0, NULL, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       access_token = excluded.access_token, token_scope = excluded.token_scope, token_created_at = excluded.token_created_at,
       account_id = excluded.account_id, account_label = excluded.account_label, connected_at = excluded.connected_at,
       last_error = NULL, needs_reauth = 0, history_start = NULL, sync_from = NULL, consecutive_failures = 0, next_retry_at = NULL, updated_at = excluded.updated_at`,
  ).run(
    stateRow.user_id,
    accessToken,
    scope,
    typeof tokenData.created_at === 'number' ? tokenData.created_at : Math.floor(Date.now() / 1000),
    accountId,
    label,
    now,
    now,
  );
  return { ok: true, message: `Connected to Hackatime as ${label}.` };
}

// ------------------------------------------------------------- API requests

async function htGet(cfg: { baseUrl: string }, token: string, path: string, query: Record<string, string> = {}, fetchImpl: typeof fetch = fetch): Promise<unknown> {
  const url = new URL(`${cfg.baseUrl}${path}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new HackatimeError('network', 'Could not reach Hackatime. LittleHome will try again later.');
  }
  if (res.status === 401 || res.status === 403) {
    throw new HackatimeError(
      'auth',
      res.status === 403
        ? 'Hackatime refused the request. The connection may lack the "read" permission or the account is restricted. Reconnect Hackatime.'
        : 'Hackatime says the connection has expired or was revoked. Reconnect Hackatime in Settings.',
      { status: res.status },
    );
  }
  if (res.status === 429) {
    const header = res.headers.get('retry-after');
    const retry = header ? Number(header) : NaN;
    throw new HackatimeError('rate_limit', 'Hackatime is limiting requests right now. LittleHome will try again later.', {
      retryAfterSeconds: Number.isFinite(retry) && retry > 0 ? Math.min(retry, 86_400) : undefined,
    });
  }
  if (!res.ok) {
    throw new HackatimeError('http', `Hackatime answered with an error (HTTP ${res.status}).`, { status: res.status });
  }
  try {
    return await res.json();
  } catch {
    throw new HackatimeError('invalid', 'Hackatime returned an unexpected response.');
  }
}

// ------------------------------------------------------------------ status

interface AccountRow {
  user_id: string;
  access_token: string;
  token_scope: string;
  token_created_at: number | null;
  account_id: string | null;
  account_label: string;
  connected_at: string;
  last_sync_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  needs_reauth: number;
  streak_days: number | null;
  history_start: string | null;
  sync_from: string | null;
  consecutive_failures: number;
  next_retry_at: string | null;
  updated_at: string;
}

const syncingUsers = new Set<string>();

function accountRow(db: DB, userId: string): AccountRow | undefined {
  return db.prepare('SELECT * FROM hackatime_accounts WHERE user_id = ?').get(userId) as AccountRow | undefined;
}

export function hackatimeStatus(db: DB, userId: string, req?: Request, now: Date = new Date()) {
  const configured = hackatimeConfigured();
  const row = accountRow(db, userId);
  const base = {
    configured,
    redirectUri: hackatimeRedirectUri(req),
    intervalMinutes: hackatimeSyncIntervalMinutes(),
    backfillDays: hackatimeBackfillDays(),
    syncing: syncingUsers.has(userId),
  };
  if (!row) {
    return {
      ...base,
      connected: false,
      stale: false,
      staleReason: null as string | null,
      account: null,
    };
  }
  const intervalMs = hackatimeSyncIntervalMinutes() * 60_000;
  let stale = false;
  let staleReason: string | null = null;
  if (row.needs_reauth) {
    stale = true;
    staleReason = 'Reconnect Hackatime to resume syncing.';
  } else if (row.last_success_at) {
    const age = now.getTime() - Date.parse(row.last_success_at);
    if (age > Math.max(intervalMs * 2, 24 * 60 * 60_000)) {
      stale = true;
      staleReason = 'Hackatime has not synced recently. The numbers below may be out of date.';
    } else if (row.last_error) {
      stale = true;
      staleReason = 'The last sync failed. Showing the last successful data.';
    }
  } else if (!row.last_success_at && now.getTime() - Date.parse(row.connected_at) > 60 * 60_000) {
    stale = true;
    staleReason = 'No successful sync yet. Try syncing again.';
  }
  return {
    ...base,
    connected: true,
    stale,
    staleReason,
    account: {
      label: row.account_label,
      accountId: row.account_id,
      connectedAt: row.connected_at,
      lastSyncAt: row.last_sync_at,
      lastSuccessAt: row.last_success_at,
      lastError: row.last_error,
      needsReauth: !!row.needs_reauth,
      streakDays: row.streak_days,
      historyStart: row.history_start,
      scope: row.token_scope,
      nextRetryAt: row.next_retry_at,
    },
  };
}

// ------------------------------------------------------------------- sync

export interface SyncOutcome {
  ok: true;
  daysSynced: number;
  entriesWritten: number;
  entriesRemoved: number;
  projects: number;
  streakDays: number | null;
  recentHeartbeats: number;
  range: { from: string; to: string; older: boolean };
  lastSuccessAt: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function recordFailure(db: DB, userId: string, err: HackatimeError, now: Date): void {
  const row = accountRow(db, userId);
  if (!row) return;
  const failures = Number(row.consecutive_failures ?? 0) + 1;
  const auth = err.kind === 'auth';
  const rate = err.kind === 'rate_limit';
  const delaySeconds = rate
    ? (err.retryAfterSeconds ?? 15 * 60)
    : Math.min(6 * 60 * 60, 5 * 60 * 2 ** Math.min(failures - 1, 7));
  const nextRetry = auth ? null : new Date(now.getTime() + delaySeconds * 1000).toISOString();
  db.prepare(
    `UPDATE hackatime_accounts SET last_sync_at = ?, last_error = ?, needs_reauth = ?, consecutive_failures = ?, next_retry_at = ?, updated_at = ? WHERE user_id = ?`,
  ).run(now.toISOString(), err.message.slice(0, 500), auth ? 1 : row.needs_reauth, failures, nextRetry, nowIso(), userId);
}

export async function syncHackatime(
  db: DB,
  userId: string,
  opts: { older?: boolean; fetchImpl?: typeof fetch; now?: Date } = {},
): Promise<SyncOutcome> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const now = opts.now ?? new Date();
  const row = accountRow(db, userId);
  if (!row) throw new HttpError(400, 'Hackatime is not connected');
  if (syncingUsers.has(userId)) throw new HttpError(409, 'A Hackatime sync is already running.');
  syncingUsers.add(userId);
  try {
    ensureCategories(db, userId);
    const cat = codingCategory(db, userId);
    const cfg = { baseUrl: hackatimeBaseUrl() };
    const token = row.access_token;
    const today = todayInTz(now);
    const backfill = hackatimeBackfillDays();
    const delayMs = Math.max(0, Number(process.env.HACKATIME_SYNC_DELAY_MS ?? 120) || 0);

    let from: string;
    let to: string;
    if (opts.older) {
      if (!row.history_start) throw new HttpError(400, 'Run a normal sync first, then you can load older history.');
      const earliest = addDaysKey(today, -3 * 366);
      const candidate = addDaysKey(row.history_start, -backfill);
      if (candidate < earliest) {
        to = addDaysKey(row.history_start, -1);
        from = earliest;
        if (from > to) throw new HttpError(400, 'Hackatime history already reaches back to the supported limit.');
      } else {
        from = candidate;
        to = addDaysKey(row.history_start, -1);
      }
    } else if (!row.history_start) {
      from = addDaysKey(today, -(backfill - 1));
      to = today;
    } else {
      const lastSuccessDay = row.last_success_at ? dateInTz(row.last_success_at) : today;
      from = addDaysKey(lastSuccessDay, -1);
      const recent = addDaysKey(today, -13);
      if (from > recent) from = recent;
      const oldest = addDaysKey(today, -Math.max(backfill, 180));
      if (from < oldest) from = oldest;
      to = today;
    }
    if (from > to) [from, to] = [to, from];
    const span = diffDays(from, to) + 1;

    let daysSynced = 0;
    let entriesWritten = 0;
    let entriesRemoved = 0;
    const existingStmt = db.prepare('SELECT id, duration_seconds FROM time_entries WHERE user_id = ? AND source_key = ?');
    const insertStmt = db.prepare(
      `INSERT INTO time_entries (id, user_id, title, category_id, entry_date, start_at, end_at, duration_seconds, source, description, project_id, hackatime_project, source_key, created_at, updated_at)
       VALUES (?, ?, 'Coding (Hackatime)', ?, ?, NULL, NULL, ?, 'hackatime', '', NULL, NULL, ?, ?, ?)`,
    );
    const updateStmt = db.prepare(
      `UPDATE time_entries SET duration_seconds = ?, category_id = ?, entry_date = ?, updated_at = ? WHERE id = ? AND source = 'hackatime'`,
    );
    const deleteStmt = db.prepare(`DELETE FROM time_entries WHERE id = ? AND source = 'hackatime'`);

    for (let i = 0; i < span; i++) {
      const day = addDaysKey(from, i);
      const { start, end } = zonedDayRangeUtc(day);
      const data = (await htGet(cfg, token, '/api/v1/my/heartbeats', { start_time: start.toISOString(), end_time: end.toISOString() }, fetchImpl)) as Record<string, unknown>;
      const raw = Number(data?.total_seconds);
      if (!Number.isFinite(raw) || raw < 0) throw new HackatimeError('invalid', 'Hackatime returned an unexpected response.');
      const seconds = Math.round(raw);
      const key = `hackatime:day:${day}`;
      const existing = existingStmt.get(userId, key) as { id: string; duration_seconds: number } | undefined;
      const nowStr = nowIso();
      if (seconds >= 1) {
        if (!existing) {
          insertStmt.run(id(), userId, cat.id, day, seconds, key, nowStr, nowStr);
          entriesWritten += 1;
        } else if (Number(existing.duration_seconds) !== seconds) {
          updateStmt.run(seconds, cat.id, day, nowStr, existing.id);
          entriesWritten += 1;
        }
      } else if (existing) {
        deleteStmt.run(existing.id);
        entriesRemoved += 1;
      }
      daysSynced += 1;
      if (delayMs > 0 && i < span - 1) await sleep(delayMs);
    }

    // Projects snapshot (all-time per Hackatime project + languages).
    const projectsData = (await htGet(cfg, token, '/api/v1/authenticated/projects', { include_archived: 'true' }, fetchImpl)) as Record<string, unknown>;
    const rawProjects = Array.isArray(projectsData?.projects) ? (projectsData.projects as Record<string, unknown>[]) : null;
    if (!rawProjects) throw new HackatimeError('invalid', 'Hackatime returned an unexpected projects response.');
    const cleanProjects = rawProjects
      .filter((p) => typeof p?.name === 'string' && p.name)
      .map((p) => ({
        name: p.name as string,
        totalSeconds: Math.max(0, Math.round(Number(p.total_seconds) || 0)),
        languages: Array.isArray(p.languages) ? p.languages.filter((l): l is string => typeof l === 'string') : [],
        archived: p.archived === true,
        mostRecent: typeof p.most_recent_heartbeat === 'string' ? p.most_recent_heartbeat : null,
      }));

    // Streak.
    let streakDays: number | null = row.streak_days;
    const streakData = (await htGet(cfg, token, '/api/v1/authenticated/streak', {}, fetchImpl)) as Record<string, unknown>;
    if (typeof streakData?.streak_days === 'number') streakDays = Math.round(streakData.streak_days);

    // Latest heartbeat + heartbeats from the last 7 days (recent activity).
    const recent = new Map<string, { hackatimeId: string | null; time: number; project: string | null; language: string | null; category: string | null; editor: string | null; entity: string | null; os: string | null }>();
    const addHeartbeat = (hb: unknown) => {
      if (!hb || typeof hb !== 'object') return;
      const h = hb as Record<string, unknown>;
      const time = Number(h.time);
      if (!Number.isFinite(time)) return;
      const hid = h.id !== undefined && h.id !== null ? String(h.id) : null;
      const key = hid ?? `${time}:${String(h.project ?? '')}:${String(h.entity ?? '')}`;
      recent.set(key, {
        hackatimeId: hid,
        time,
        project: typeof h.project === 'string' ? h.project : null,
        language: typeof h.language === 'string' ? h.language : null,
        category: typeof h.category === 'string' ? h.category : null,
        editor: typeof h.editor === 'string' ? h.editor : null,
        entity: typeof h.entity === 'string' ? h.entity : null,
        os: typeof h.operating_system === 'string' ? h.operating_system : null,
      });
    };
    const latestData = (await htGet(cfg, token, '/api/v1/authenticated/heartbeats/latest', {}, fetchImpl)) as Record<string, unknown>;
    if (latestData && latestData.heartbeat) addHeartbeat(latestData.heartbeat);
    const weekStart = zonedDayRangeUtc(addDaysKey(today, -6)).start;
    const hbData = (await htGet(cfg, token, '/api/v1/my/heartbeats', { start_time: weekStart.toISOString(), end_time: now.toISOString() }, fetchImpl)) as Record<string, unknown>;
    if (Array.isArray(hbData?.heartbeats)) for (const hb of hbData.heartbeats) addHeartbeat(hb);

    const nowStr = nowIso();
    db.transaction(() => {
      db.prepare('DELETE FROM hackatime_projects WHERE user_id = ?').run(userId);
      const insP = db.prepare(
        'INSERT INTO hackatime_projects (user_id, name, total_seconds, languages, archived, most_recent_heartbeat, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      );
      for (const p of cleanProjects) {
        insP.run(userId, p.name.slice(0, 200), p.totalSeconds, JSON.stringify(p.languages.slice(0, 50)), p.archived ? 1 : 0, p.mostRecent, nowStr);
      }
      const newHistoryStart = row.history_start && row.history_start < from ? row.history_start : from;
      db.prepare(
        `UPDATE hackatime_accounts SET last_sync_at = ?, last_success_at = ?, last_error = NULL, needs_reauth = 0, streak_days = ?,
           history_start = ?, consecutive_failures = 0, next_retry_at = NULL, updated_at = ? WHERE user_id = ?`,
      ).run(nowStr, nowStr, streakDays, newHistoryStart, nowStr, userId);
      // Replace the cached recent heartbeats (real raw data from the documented endpoint).
      db.prepare('DELETE FROM hackatime_heartbeats WHERE user_id = ?').run(userId);
      const insHb = db.prepare(
        'INSERT INTO hackatime_heartbeats (user_id, hackatime_id, time, project, language, category, editor, entity, operating_system, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      );
      const list = [...recent.values()].sort((a, b) => b.time - a.time).slice(0, 200);
      for (const h of list) {
        insHb.run(userId, h.hackatimeId, h.time, h.project, h.language, h.category, h.editor, h.entity, h.os, nowStr);
      }
    })();

    return {
      ok: true,
      daysSynced,
      entriesWritten,
      entriesRemoved,
      projects: cleanProjects.length,
      streakDays,
      recentHeartbeats: recent.size,
      range: { from, to, older: !!opts.older },
      lastSuccessAt: nowStr,
    };
  } catch (err) {
    const he = err instanceof HackatimeError ? err : new HackatimeError('http', err instanceof Error ? err.message : 'Hackatime sync failed.');
    recordFailure(db, userId, he, now);
    if (he.kind === 'auth') throw new HttpError(401, he.message);
    if (he.kind === 'rate_limit') throw new HttpError(429, he.message);
    throw new HttpError(502, he.message);
  } finally {
    syncingUsers.delete(userId);
  }
}

/** Scheduler helper: sync accounts that are due. Never throws. */
export async function syncDueHackatime(db: DB, fetchImpl: typeof fetch = fetch, now: Date = new Date()): Promise<void> {
  const accounts = db.prepare('SELECT * FROM hackatime_accounts').all() as AccountRow[];
  const intervalMs = hackatimeSyncIntervalMinutes() * 60_000;
  for (const acc of accounts) {
    try {
      if (acc.needs_reauth) continue;
      if (acc.next_retry_at && Date.parse(acc.next_retry_at) > now.getTime()) continue;
      if (!getFocusPrefs(db, acc.user_id).hackatimeAutoSync) continue;
      if (acc.last_success_at && now.getTime() - Date.parse(acc.last_success_at) < intervalMs) continue;
      if (!acc.last_success_at && acc.last_sync_at && now.getTime() - Date.parse(acc.last_sync_at) < intervalMs) continue;
      await syncHackatime(db, acc.user_id, { fetchImpl, now });
    } catch {
      // Failure details are stored on the account row and shown in the UI.
    }
  }
}

export function startHackatimeScheduler(db: DB): void {
  const tick = () => {
    void syncDueHackatime(db).catch(() => {});
  };
  const first = setTimeout(tick, 60_000);
  first.unref?.();
  const timer = setInterval(tick, 10 * 60_000);
  timer.unref?.();
}

// ---------------------------------------------------------- projects + data

export function hackatimeProjects(db: DB, userId: string) {
  const rows = db
    .prepare(
      `SELECT hp.*, l.project_id AS mapped_project_id, p.name AS mapped_project_name, p.color AS mapped_project_color
       FROM hackatime_projects hp
       LEFT JOIN hackatime_project_links l ON l.user_id = hp.user_id AND l.hackatime_project = hp.name
       LEFT JOIN projects p ON p.id = l.project_id AND p.user_id = hp.user_id
       WHERE hp.user_id = ? ORDER BY hp.total_seconds DESC, hp.name`,
    )
    .all(userId) as Record<string, unknown>[];
  return rows.map((r) => ({
    name: r.name as string,
    totalSeconds: Number(r.total_seconds ?? 0),
    languages: parseJson<string[]>(r.languages, []),
    archived: !!r.archived,
    mostRecentHeartbeat: (r.most_recent_heartbeat as string | null) ?? null,
    updatedAt: r.updated_at as string,
    mappedProjectId: (r.mapped_project_id as string | null) ?? null,
    mappedProjectName: (r.mapped_project_name as string | null) ?? null,
    mappedProjectColor: (r.mapped_project_color as string | null) ?? null,
  }));
}

export function setHackatimeProjectMapping(db: DB, userId: string, hackatimeProject: string, projectId: string | null) {
  const name = hackatimeProject.trim();
  const exists = db.prepare('SELECT name FROM hackatime_projects WHERE user_id = ? AND name = ?').get(userId, name);
  if (!exists) throw new HttpError(404, 'That Hackatime project has not been synced yet');
  if (projectId === null || projectId === '') {
    db.prepare('DELETE FROM hackatime_project_links WHERE user_id = ? AND hackatime_project = ?').run(userId, name);
    return { hackatimeProject: name, projectId: null };
  }
  const project = db.prepare('SELECT id FROM projects WHERE id = ? AND user_id = ?').get(projectId, userId);
  if (!project) throw new HttpError(400, 'Unknown project');
  const now = nowIso();
  db.prepare(
    `INSERT INTO hackatime_project_links (user_id, hackatime_project, project_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, hackatime_project) DO UPDATE SET project_id = excluded.project_id, updated_at = excluded.updated_at`,
  ).run(userId, name, projectId, now, now);
  return { hackatimeProject: name, projectId };
}

export function recentHeartbeats(db: DB, userId: string, limit = 12) {
  return (
    db
      .prepare('SELECT * FROM hackatime_heartbeats WHERE user_id = ? ORDER BY time DESC LIMIT ?')
      .all(userId, Math.max(1, Math.min(100, limit))) as Record<string, unknown>[]
  ).map((h) => ({
    id: h.id as number,
    hackatimeId: (h.hackatime_id as string | null) ?? null,
    time: Number(h.time),
    at: new Date(Number(h.time) * 1000).toISOString(),
    project: (h.project as string | null) ?? null,
    language: (h.language as string | null) ?? null,
    category: (h.category as string | null) ?? null,
    editor: (h.editor as string | null) ?? null,
    entity: (h.entity as string | null) ?? null,
  }));
}

export function disconnectHackatime(db: DB, userId: string): void {
  db.transaction(() => {
    const imported = db.prepare(`SELECT id FROM time_entries WHERE user_id = ? AND source = 'hackatime'`).all(userId) as { id: string }[];
    for (const e of imported) {
      db.prepare(`DELETE FROM relations WHERE user_id = ? AND source_type = 'time' AND source_id = ?`).run(userId, e.id);
      db.prepare(`DELETE FROM taggings WHERE item_type = 'time' AND item_id = ?`).run(e.id);
    }
    db.prepare(`DELETE FROM time_entries WHERE user_id = ? AND source = 'hackatime'`).run(userId);
    db.prepare('DELETE FROM hackatime_heartbeats WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM hackatime_projects WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM hackatime_oauth_states WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM hackatime_accounts WHERE user_id = ?').run(userId);
  })();
}

/** Aggregated view of imported coding time by Hackatime project + languages (no invented per-language seconds). */
export function hackatimeSummary(db: DB, userId: string) {
  const projects = hackatimeProjects(db, userId);
  const langMap = new Map<string, { language: string; projectCount: number }>();
  for (const p of projects) {
    for (const l of p.languages) {
      const cur = langMap.get(l) ?? { language: l, projectCount: 0 };
      cur.projectCount += 1;
      langMap.set(l, cur);
    }
  }
  return {
    projects,
    languages: [...langMap.values()].sort((a, b) => b.projectCount - a.projectCount || a.language.localeCompare(b.language)),
    recentHeartbeats: recentHeartbeats(db, userId, 12),
  };
}
