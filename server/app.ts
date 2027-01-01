/** Express application wiring. */
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ZodError } from 'zod';
import multer from 'multer';
import type { DB } from './db.js';
import { unique } from './appHelpers.js';
import { authMiddleware, authRouter, passwordLogin, requireAuth, SESSION_COOKIE, sessionCookieOptions, type AuthedRequest } from './auth.js';
import { HttpError } from './util.js';
import { linksRouter } from './links.js';
import { journalRouter, seedPrompts } from './routes/journal.js';
import { goalsRouter, resolutionsRouter } from './routes/goals.js';
import { projectsRouter, tasksRouter } from './routes/projects.js';
import { habitsRouter } from './routes/habits.js';
import { notesRouter, readingRouter, peopleRouter } from './routes/library.js';
import { memoriesRouter, achievementsRouter, wishlistRouter } from './routes/misc.js';
import { calendarRouter } from './routes/calendar.js';
import { focusPublicRouter, focusRouter } from './routes/focus.js';
import { askRouter, dailyRouter, goalBreakdownRouter, lettersRouter, lifeRouter } from './routes/life.js';
import { filesRouter, seedDashboard, systemRouter } from './routes/system.js';
import { DEFAULT_SETTINGS, setSetting } from './automations.js';

export function createApp(db: DB, options: { staticDir?: string } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });
  app.use(cookieParser());
  app.use(express.json({ limit: '6mb' }));

  // Same-origin check for browser mutations (defence in depth on top of SameSite cookies).
  app.use((req, _res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      const origin = req.headers.origin;
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      if (typeof origin === 'string' && origin !== 'null') {
        try {
          const o = new URL(origin);
          if (host && o.host !== host) return next(new HttpError(403, 'Cross-origin request rejected'));
        } catch {
          return next(new HttpError(403, 'Bad origin'));
        }
      }
    }
    next();
  });

  app.use(authMiddleware(db));

  // Health check (no auth) for deployment probes.
  app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

  // First-run setup also seeds prompts, defaults and the default dashboard.
  const wrappedAuth = authRouter(db, DEFAULT_SETTINGS);
  app.use('/api/auth', wrappedAuth);

  // Seed helper: run once after a successful setup.
  app.use('/api', (req: AuthedRequest, res, next) => {
    if (req.userId) {
      const seeded = db.prepare('SELECT value FROM settings WHERE user_id = ? AND key = ?').get(req.userId, 'seeded');
      if (!seeded) {
        seededUser(db, req.userId);
      }
    }
    next();
  });

  // Hackatime OAuth callback authenticates through its single-use state value.
  app.use('/api/focus', focusPublicRouter(db));

  app.use('/api', requireAuth);
  app.use('/api/journal', journalRouter(db));
  app.use('/api/goals', goalsRouter(db));
  app.use('/api/resolutions', resolutionsRouter(db));
  app.use('/api/projects', projectsRouter(db));
  app.use('/api/tasks', tasksRouter(db));
  app.use('/api/habits', habitsRouter(db));
  app.use('/api/notes', notesRouter(db));
  app.use('/api/books', readingRouter(db));
  app.use('/api/people', peopleRouter(db));
  app.use('/api/memories', memoriesRouter(db));
  app.use('/api/achievements', achievementsRouter(db));
  app.use('/api/wishlist', wishlistRouter(db));
  app.use('/api/calendar', calendarRouter(db));
  app.use('/api/focus', focusRouter(db));
  app.use('/api/ask', askRouter(db));
  app.use('/api/letters', lettersRouter(db));
  app.use('/api/daily', dailyRouter(db));
  app.use('/api/files', filesRouter(db));
  app.use('/api/links', linksRouter(db));
  app.use('/api', goalBreakdownRouter(db));
  app.use('/api', lifeRouter(db));
  app.use('/api', systemRouter(db));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // Sign in by URL: /<password> (for example /12345) signs you in and goes to
  // the home page. Known app routes and file names are left to the frontend.
  const APP_SEGMENTS = new Set([
    'journal', 'goals', 'projects', 'tasks', 'calendar', 'daily', 'letters', 'ask', 'focus',
    'habits', 'memories', 'achievements', 'notes', 'books', 'people', 'wishlist', 'insights',
    'settings', 'password', 'login',
  ]);
  app.get('/:secret', async (req: AuthedRequest, res, next) => {
    try {
      const rawSecret = req.params.secret;
      const secret = typeof rawSecret === 'string' ? rawSecret : '';
      if (secret.length < 8 || secret.length > 200 || APP_SEGMENTS.has(secret) || secret.includes('.')) return next();
      if (req.userId) return res.redirect(302, '/');
      const raw = await passwordLogin(db, secret);
      if (!raw) return next();
      res.cookie(SESSION_COOKIE, raw, sessionCookieOptions());
      return res.redirect(302, '/');
    } catch (err) {
      next(err);
    }
  });

  // Static frontend (built by Vite) with SPA fallback.
  const staticDir = options.staticDir ?? resolve(process.cwd(), 'web/dist');
  if (existsSync(staticDir)) {
    app.use(express.static(staticDir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      // Root-relative so dot-directories in the install path do not trip send's dotfile rule.
      res.sendFile('index.html', { root: staticDir, dotfiles: 'allow' }, (err) => {
        if (err) next(err);
      });
    });
  } else {
    app.get('/', (_req, res) => {
      res
        .status(200)
        .type('text/plain')
        .send('LittleHome API is running. The web interface is not built yet — run "npm run build:web" (or "npm run dev").');
    });
  }

  // Error handler.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    if (err instanceof ZodError) {
      const first = err.issues[0];
      const path = first?.path?.join('.');
      return res.status(400).json({ error: `${path ? `${path}: ` : ''}${first?.message ?? 'Invalid input'}` });
    }
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 40 MB)' : err.message });
    }
    const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 500;
    if (status >= 500) console.error('[littlehome] request failed:', err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server' : (err as Error).message });
  });

  return app;
}

export function seededUser(db: DB, userId: string): void {
  const hasPrompts = db.prepare('SELECT COUNT(*) AS c FROM prompts WHERE user_id = ?').get(userId) as { c: number };
  if (hasPrompts.c === 0) seedPrompts(db, userId);
  const hasWidgets = db.prepare('SELECT COUNT(*) AS c FROM dashboard_widgets WHERE user_id = ?').get(userId) as { c: number };
  if (hasWidgets.c === 0) seedDashboard(db, userId);
  setSetting(db, userId, 'seeded', true);
}

void unique;
