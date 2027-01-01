/** Authentication: first-run setup, login, logout, sessions, password change. */
import { Router, type Request, type Response, type NextFunction } from 'express';
import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { DB } from './db.js';
import { id, nowIso, token, HttpError } from './util.js';

export const SESSION_COOKIE = 'lh_session';

export interface AuthedRequest extends Request {
  userId?: string;
  username?: string;
}

function hashToken(t: string): string {
  return createHash('sha256').update(t).digest('hex');
}

export function sessionDays(): number {
  const n = Number(process.env.SESSION_DAYS || 30);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: sessionDays() * 24 * 60 * 60 * 1000,
    path: '/',
  };
}

/** Sign in by password alone (used by URL sign-in like /<password>). Returns a raw session token or null. */
export async function passwordLogin(db: DB, candidate: string): Promise<string | null> {
  if (candidate.length < 8 || candidate.length > 200) return null;
  const users = db.prepare('SELECT id, password_hash FROM users').all() as { id: string; password_hash: string }[];
  for (const u of users) {
    if (await bcrypt.compare(candidate, u.password_hash)) return createSession(db, u.id);
  }
  return null;
}

export function authMiddleware(db: DB) {
  return (req: AuthedRequest, _res: Response, next: NextFunction) => {
    const raw = req.cookies?.[SESSION_COOKIE];
    if (typeof raw === 'string' && raw.length > 0) {
      const row = db
        .prepare(
          `SELECT s.user_id, s.expires_at, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
        )
        .get(hashToken(raw)) as { user_id: string; expires_at: string; username: string } | undefined;
      if (row && new Date(row.expires_at).getTime() > Date.now()) {
        req.userId = row.user_id;
        req.username = row.username;
      }
    }
    next();
  };
}

export function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  if (!req.userId) return next(new HttpError(401, 'Sign in required'));
  next();
}

export function authRouter(db: DB, defaultSettings: Record<string, unknown>): Router {
  const r = Router();

  // With SETUP_LOCAL_ONLY=true the first-run account can only be created by a
  // direct loopback request (for example an SSH tunnel to 127.0.0.1:PORT).
  // Requests that arrive through a reverse proxy or tunnel carry forwarding
  // headers, so a public visitor can never claim the first account.
  const setupLocalOnly = process.env.SETUP_LOCAL_ONLY === 'true';
  const isDirectLoopback = (req: Request): boolean => {
    const remote = req.socket.remoteAddress ?? '';
    const loopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
    const forwarded =
      req.headers['x-forwarded-for'] || req.headers['x-forwarded-host'] || req.headers['cf-connecting-ip'];
    return loopback && !forwarded;
  };

  const credentials = z.object({
    username: z.string().trim().min(1).max(60),
    password: z.string().min(8, 'Use at least 8 characters').max(200),
    displayName: z.string().trim().max(80).optional(),
  });

  r.get('/me', (req: AuthedRequest, res) => {
    const users = db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number };
    if (!req.userId) {
      return res.json({ authenticated: false, needsSetup: users.c === 0 });
    }
    const u = db.prepare('SELECT username, display_name FROM users WHERE id = ?').get(req.userId) as {
      username: string;
      display_name: string;
    };
    res.json({
      authenticated: true,
      needsSetup: false,
      user: { username: u.username, displayName: u.display_name },
    });
  });

  r.post('/setup', async (req, res) => {
    const users = db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number };
    if (users.c > 0) throw new HttpError(403, 'Setup is already complete');
    if (setupLocalOnly && !isDirectLoopback(req)) {
      throw new HttpError(403, 'First-run setup is only available locally. Connect over SSH and open http://127.0.0.1:8787.');
    }
    const body = credentials.parse(req.body);
    const uid = id();
    const hash = await bcrypt.hash(body.password, 11);
    db.prepare('INSERT INTO users (id, username, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(
      uid,
      body.username,
      body.displayName || body.username,
      hash,
      nowIso(),
    );
    for (const [key, value] of Object.entries(defaultSettings)) {
      db.prepare('INSERT OR REPLACE INTO settings (user_id, key, value) VALUES (?, ?, ?)').run(
        uid,
        key,
        JSON.stringify(value),
      );
    }
    const raw = createSession(db, uid);
    res.cookie(SESSION_COOKIE, raw, sessionCookieOptions());
    res.status(201).json({ authenticated: true, user: { username: body.username, displayName: body.displayName || body.username } });
  });

  r.post('/login', async (req: AuthedRequest, res) => {
    const body = z.object({ username: z.string().trim().min(1), password: z.string().min(1) }).parse(req.body);
    const user = db.prepare('SELECT id, username, display_name, password_hash FROM users WHERE username = ?').get(
      body.username,
    ) as { id: string; username: string; display_name: string; password_hash: string } | undefined;
    if (!user || !(await bcrypt.compare(body.password, user.password_hash))) {
      throw new HttpError(401, 'Wrong username or password');
    }
    const raw = createSession(db, user.id);
    res.cookie(SESSION_COOKIE, raw, sessionCookieOptions());
    res.json({ authenticated: true, user: { username: user.username, displayName: user.display_name } });
  });

  r.post('/logout', (req: AuthedRequest, res) => {
    const raw = req.cookies?.[SESSION_COOKIE];
    if (typeof raw === 'string') {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(raw));
    }
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  r.post('/password', requireAuth, async (req: AuthedRequest, res) => {
    const body = z.object({ current: z.string().min(1), next: z.string().min(8, 'Use at least 8 characters') }).parse(req.body);
    const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.userId) as { password_hash: string };
    if (!(await bcrypt.compare(body.current, user.password_hash))) {
      throw new HttpError(400, 'Current password is wrong');
    }
    const hash = await bcrypt.hash(body.next, 11);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, req.userId);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.userId);
    const raw = createSession(db, req.userId!);
    res.cookie(SESSION_COOKIE, raw, sessionCookieOptions());
    res.json({ ok: true });
  });

  return r;
}

function createSession(db: DB, userId: string): string {
  const raw = token();
  const expires = new Date(Date.now() + sessionDays() * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(nowIso());
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    hashToken(raw),
    userId,
    expires,
    nowIso(),
  );
  return raw;
}
