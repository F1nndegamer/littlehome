/** Files, dashboard layout, settings, search, stats, retrospectives, export/import, backups, AI. */
import { Router, type Request } from 'express';
import multer from 'multer';
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { z } from 'zod';
import { dataDir, getDb, type DB } from '../db.js';
import type { AuthedRequest } from '../auth.js';
import { id, nowIso, HttpError, parseJson } from '../util.js';
import { allTags } from '../core.js';
import { getSetting, setSetting, DEFAULT_SETTINGS } from '../automations.js';
import { calendarBaseUrl, calendarWritable } from '../calendar.js';
import { getFocusPrefs, setFocusPrefs, timeSummary, userTimezone } from '../focus.js';
import { aiConfig, aiPrivacy, aiStatusPayload, DEFAULT_AI_PRIVACY, CONTEXT_MODULES, type AiPrivacy } from '../ai.js';

const ALLOWED_MIME = /^(image\/(png|jpe?g|gif|webp|avif|heic|heif|svg\+xml)|video\/(mp4|webm|quicktime)|audio\/(mpeg|mp4|ogg|wav)|application\/pdf|text\/plain)$/i;
const MAX_UPLOAD = 40 * 1024 * 1024; // 40 MB

export const DEFAULT_WIDGETS: { type: string; size: string; config: Record<string, unknown> }[] = [
  { type: 'today_calendar', size: 'lg', config: {} },
  { type: 'today_habits', size: 'md', config: {} },
  { type: 'quick_capture', size: 'md', config: {} },
  { type: 'active_goals', size: 'md', config: {} },
  { type: 'upcoming_deadlines', size: 'md', config: {} },
  { type: 'active_projects', size: 'md', config: {} },
  { type: 'recent_journal', size: 'md', config: {} },
  { type: 'reading_progress', size: 'sm', config: {} },
];

export const WIDGET_TYPES = [
  'today_calendar', 'upcoming_events', 'today_habits', 'active_goals', 'resolutions', 'active_projects',
  'recent_journal', 'recent_memories', 'upcoming_deadlines', 'reading_progress', 'recent_achievements',
  'quick_capture', 'stats', 'daily_prompt', 'random_memory',
  'active_focus_session', 'today_tracked_time', 'today_coding_time', 'weekly_tracked_time', 'weekly_coding_time',
  'time_by_category', 'recent_time_activity', 'top_time_projects', 'weekly_time_chart',
];

export function seedDashboard(db: DB, userId: string): void {
  const stmt = db.prepare('INSERT INTO dashboard_widgets (id, user_id, type, title, config, position, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  DEFAULT_WIDGETS.forEach((w, i) => stmt.run(id(), userId, w.type, '', JSON.stringify(w.config), i, w.size, nowIso()));
}

function uploadsDir(): string {
  const dir = join(dataDir(), 'uploads');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

export function filesRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD, files: 1 },
  });

  r.post('/', upload.single('file'), (req, res) => {
    const u = uid(req);
    const file = req.file;
    if (!file) throw new HttpError(400, 'No file was uploaded');
    if (!ALLOWED_MIME.test(file.mimetype)) throw new HttpError(415, 'This file type is not supported');
    const fid = id();
    const ext = (file.originalname.match(/\.[A-Za-z0-9]{1,8}$/)?.[0] ?? '').toLowerCase();
    writeFileSync(join(uploadsDir(), `${fid}${ext}`), file.buffer);
    const itemType = typeof req.body?.itemType === 'string' && req.body.itemType ? req.body.itemType.slice(0, 40) : null;
    const itemId = typeof req.body?.itemId === 'string' && req.body.itemId ? req.body.itemId.slice(0, 80) : null;
    db.prepare('INSERT INTO attachments (id, user_id, item_type, item_id, filename, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      fid, u, itemType, itemId, file.originalname.slice(0, 200), file.mimetype, file.size, nowIso(),
    );
    res.status(201).json({
      item: {
        id: fid, itemType, itemId, filename: file.originalname, mime: file.mimetype, size: file.size,
        url: `/api/files/${fid}`, createdAt: nowIso(),
      },
    });
  });

  r.get('/:id', (req, res) => {
    const u = uid(req);
    const row = db.prepare('SELECT * FROM attachments WHERE id = ? AND user_id = ?').get(req.params.id, u) as Record<string, unknown> | undefined;
    if (!row) throw new HttpError(404, 'File not found');
    const dir = uploadsDir();
    const match = readdirSync(dir).find((f) => f === row.id || f.startsWith(`${row.id as string}.`));
    if (!match) throw new HttpError(404, 'File content is missing');
    const inline = String(row.mime).startsWith('image/') || String(row.mime).startsWith('video/') || String(row.mime).startsWith('audio/') || row.mime === 'application/pdf';
    res.setHeader('Content-Type', row.mime as string);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${String(row.filename).replace(/["\\\r\n]/g, '_')}"`);
    res.sendFile(join(dir, match));
  });

  r.patch('/:id', (req, res) => {
    const u = uid(req);
    const row = db.prepare('SELECT id FROM attachments WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!row) throw new HttpError(404, 'File not found');
    const body = z.object({ itemType: z.string().max(40).nullable(), itemId: z.string().max(80).nullable() }).parse(req.body);
    db.prepare('UPDATE attachments SET item_type = ?, item_id = ? WHERE id = ?').run(body.itemType, body.itemId, req.params.id);
    res.json({ ok: true });
  });

  r.delete('/:id', (req, res) => {
    const u = uid(req);
    const row = db.prepare('SELECT id FROM attachments WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!row) throw new HttpError(404, 'File not found');
    const dir = uploadsDir();
    for (const f of readdirSync(dir)) {
      if (f === req.params.id || f.startsWith(`${req.params.id}.`)) {
        try { unlinkSync(join(dir, f)); } catch { /* ignore */ }
      }
    }
    db.prepare('DELETE FROM attachments WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  return r;
}

export function systemRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  // ------------------------------------------------------------- tags
  r.get('/tags', (req, res) => {
    res.json({ items: allTags(db, uid(req)) });
  });

  // -------------------------------------------------------- dashboard
  r.get('/dashboard', (req, res) => {
    const u = uid(req);
    const rows = db.prepare('SELECT * FROM dashboard_widgets WHERE user_id = ? ORDER BY position, rowid').all(u) as Record<string, unknown>[];
    if (rows.length === 0) {
      seedDashboard(db, u);
      return res.json({ items: readWidgets(db, u) });
    }
    res.json({ items: rows.map(mapWidget) });
  });

  r.put('/dashboard', (req, res) => {
    const u = uid(req);
    const body = z.object({
      items: z.array(z.object({
        type: z.string(),
        size: z.enum(['sm', 'md', 'lg']).optional(),
        title: z.string().max(100).optional(),
        config: z.record(z.string(), z.unknown()).optional(),
      })).max(30),
    }).parse(req.body);
    for (const item of body.items) {
      if (!WIDGET_TYPES.includes(item.type)) throw new HttpError(400, `Unknown widget: ${item.type}`);
    }
    const replace = db.transaction(() => {
      db.prepare('DELETE FROM dashboard_widgets WHERE user_id = ?').run(u);
      const stmt = db.prepare('INSERT INTO dashboard_widgets (id, user_id, type, title, config, position, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      body.items.forEach((item, i) => stmt.run(id(), u, item.type, item.title ?? '', JSON.stringify(item.config ?? {}), i, item.size ?? 'md', nowIso()));
    });
    replace();
    res.json({ items: readWidgets(db, u) });
  });

  // --------------------------------------------------------- settings
  r.get('/settings', (req, res) => {
    const u = uid(req);
    const ai = getSetting<Record<string, unknown>>(db, u, 'ai');
    const envConfigured = !!(process.env.OPENAI_API_KEY && process.env.OPENAI_BASE_URL);
    res.json({
      automation: getSetting(db, u, 'automation'),
      journal: getSetting(db, u, 'journal'),
      calendarPrefs: getSetting(db, u, 'calendar'),
      reminders: getSetting(db, u, 'reminders'),
      focus: getFocusPrefs(db, u),
      ai: {
        enabled: !!ai.enabled,
        baseUrl: String(ai.baseUrl ?? ''),
        model: String(ai.model ?? ''),
        hasKey: !!ai.apiKey || envConfigured,
        keyFromEnv: envConfigured,
        privacy: { ...DEFAULT_AI_PRIVACY, ...aiPrivacy(db, u) },
        modules: CONTEXT_MODULES,
      },
      server: {
        calendarBaseUrl: calendarBaseUrl(),
        calendarWritable: calendarWritable(),
        timezone: userTimezone(),
      },
    });
  });

  r.put('/settings', (req, res) => {
    const u = uid(req);
    const body = z.object({
      automation: z.object({
        autoAchievements: z.boolean(),
        autoCompleteGoals: z.boolean(),
        autoArchiveDays: z.number().int().min(0).max(3650),
        autoLinkSuggestions: z.boolean(),
        dailySummary: z.boolean(),
        weeklySummary: z.boolean(),
      }).optional(),
      journal: z.object({ dailyCheckin: z.boolean(), weeklyCheckin: z.boolean() }).optional(),
      calendarPrefs: z.object({ showTasks: z.boolean() }).optional(),
      reminders: z.object({
        morningEnabled: z.boolean(),
        morningTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        eveningEnabled: z.boolean(),
        eveningTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        weeklyEnabled: z.boolean(),
        weeklyTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      }).optional(),
      focus: z.object({
        leaveAction: z.enum(['keep', 'pause', 'finish']).optional(),
        hackatimeAutoSync: z.boolean().optional(),
      }).optional(),
      ai: z.object({
        enabled: z.boolean(),
        baseUrl: z.string().max(500),
        model: z.string().max(120),
        apiKey: z.string().max(500).optional(),
      }).optional(),
      aiPrivacy: z.object({
        excludedModules: z.array(z.enum(CONTEXT_MODULES)).max(CONTEXT_MODULES.length).optional(),
        journalFollowups: z.boolean().optional(),
        journalIdeas: z.boolean().optional(),
      }).optional(),
    }).parse(req.body);
    if (body.aiPrivacy) {
      const cur = aiPrivacy(db, u);
      const next: AiPrivacy = {
        excludedModules: body.aiPrivacy.excludedModules ?? cur.excludedModules,
        journalFollowups: body.aiPrivacy.journalFollowups ?? cur.journalFollowups,
        journalIdeas: body.aiPrivacy.journalIdeas ?? cur.journalIdeas,
      };
      setSetting(db, u, 'aiPrivacy', next);
    }
    if (body.automation) setSetting(db, u, 'automation', body.automation);
    if (body.journal) setSetting(db, u, 'journal', body.journal);
    if (body.calendarPrefs) setSetting(db, u, 'calendar', body.calendarPrefs);
    if (body.reminders) setSetting(db, u, 'reminders', body.reminders);
    if (body.focus) setFocusPrefs(db, u, body.focus);
    if (body.ai) {
      const current = getSetting<Record<string, unknown>>(db, u, 'ai');
      const next = { enabled: body.ai.enabled, baseUrl: body.ai.baseUrl, model: body.ai.model };
      // An empty apiKey keeps the stored one; a single "-" clears it.
      const key = body.ai.apiKey;
      if (key === '-') setSetting(db, u, 'ai', { ...next, apiKey: '' });
      else if (key) setSetting(db, u, 'ai', { ...next, apiKey: key });
      else setSetting(db, u, 'ai', { ...next, apiKey: current.apiKey ?? '' });
    }
    res.json({ ok: true });
  });

  // ----------------------------------------------------------- search
  r.get('/search', (req, res) => {
    const u = uid(req);
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) return res.json({ results: [] });
    const like = `%${q.toLowerCase()}%`;
    const out: { type: string; id: string; title: string; subtitle?: string; snippet?: string }[] = [];
    const push = (type: string, rows: Record<string, unknown>[], titleCol: string, subCol?: string, snipCol?: string) => {
      for (const row of rows) {
        out.push({
          type,
          id: row.id as string,
          title: String(row[titleCol] ?? '') || '(untitled)',
          subtitle: subCol && row[subCol] ? String(row[subCol]) : undefined,
          snippet: snipCol && row[snipCol] ? makeSnippet(String(row[snipCol]), q) : undefined,
        });
      }
    };
    push('journal', db.prepare(`SELECT id, COALESCE(NULLIF(title,''),'(untitled entry)') AS title, entry_date AS subtitle, content_text AS snippet FROM journal_entries WHERE user_id = ? AND archived_at IS NULL AND (lower(COALESCE(title,'')) LIKE ? OR lower(content_text) LIKE ?) ORDER BY entry_date DESC LIMIT 8`).all(u, like, like) as Record<string, unknown>[], 'title', 'subtitle', 'snippet');
    push('goal', db.prepare(`SELECT id, title, CASE WHEN resolution_year IS NOT NULL THEN 'Resolution ' || resolution_year ELSE type END AS subtitle FROM goals WHERE user_id = ? AND archived_at IS NULL AND (lower(title) LIKE ? OR lower(description) LIKE ?) LIMIT 8`).all(u, like, like) as Record<string, unknown>[], 'title', 'subtitle');
    push('project', db.prepare(`SELECT id, name AS title, status AS subtitle FROM projects WHERE user_id = ? AND archived_at IS NULL AND (lower(name) LIKE ? OR lower(description) LIKE ?) LIMIT 8`).all(u, like, like) as Record<string, unknown>[], 'title', 'subtitle');
    push('task', db.prepare(`SELECT id, title, status AS subtitle FROM tasks WHERE user_id = ? AND (lower(title) LIKE ? OR lower(description) LIKE ?) LIMIT 8`).all(u, like, like) as Record<string, unknown>[], 'title', 'subtitle');
    push('note', db.prepare(`SELECT id, title, category AS subtitle, content AS snippet FROM notes WHERE user_id = ? AND archived_at IS NULL AND (lower(title) LIKE ? OR lower(content) LIKE ?) LIMIT 8`).all(u, like, like) as Record<string, unknown>[], 'title', 'subtitle', 'snippet');
    push('memory', db.prepare(`SELECT id, title, date || COALESCE(' · ' || NULLIF(location,''),'') AS subtitle, description AS snippet FROM memories WHERE user_id = ? AND (lower(title) LIKE ? OR lower(description) LIKE ? OR lower(location) LIKE ?) LIMIT 8`).all(u, like, like, like) as Record<string, unknown>[], 'title', 'subtitle', 'snippet');
    push('achievement', db.prepare(`SELECT id, title, date AS subtitle FROM achievements WHERE user_id = ? AND (lower(title) LIKE ? OR lower(description) LIKE ?) LIMIT 8`).all(u, like, like) as Record<string, unknown>[], 'title', 'subtitle');
    push('book', db.prepare(`SELECT id, title, COALESCE(NULLIF(author,''), status) AS subtitle FROM books WHERE user_id = ? AND (lower(title) LIKE ? OR lower(author) LIKE ?) LIMIT 8`).all(u, like, like) as Record<string, unknown>[], 'title', 'subtitle');
    push('person', db.prepare(`SELECT id, name AS title, COALESCE(NULLIF(relationship,''),'person') AS subtitle FROM people WHERE user_id = ? AND (lower(name) LIKE ? OR lower(description) LIKE ? OR lower(notes) LIKE ?) LIMIT 8`).all(u, like, like, like) as Record<string, unknown>[], 'title', 'subtitle');
    push('wishlist', db.prepare(`SELECT id, name AS title, status AS subtitle FROM wishlist_items WHERE user_id = ? AND (lower(name) LIKE ? OR lower(description) LIKE ?) LIMIT 8`).all(u, like, like) as Record<string, unknown>[], 'title', 'subtitle');
    push('habit', db.prepare(`SELECT id, name AS title, frequency AS subtitle FROM habits WHERE user_id = ? AND archived_at IS NULL AND lower(name) LIKE ? LIMIT 8`).all(u, like) as Record<string, unknown>[], 'title', 'subtitle');
    push('time', db.prepare(`SELECT e.id, COALESCE(NULLIF(e.title,''), c.name) AS title, e.entry_date AS subtitle, e.description AS snippet FROM time_entries e JOIN time_categories c ON c.id = e.category_id WHERE e.user_id = ? AND (lower(COALESCE(e.title,'')) LIKE ? OR lower(e.description) LIKE ? OR lower(c.name) LIKE ? OR lower(COALESCE(e.hackatime_project,'')) LIKE ?) ORDER BY e.entry_date DESC LIMIT 8`).all(u, like, like, like, like) as Record<string, unknown>[], 'title', 'subtitle', 'snippet');
    res.json({ results: out.slice(0, 60) });
  });

  // ------------------------------------------------------ stats + retro
  r.get('/stats/overview', (req, res) => {
    res.json(overviewStats(db, uid(req)));
  });

  r.get('/retrospectives', (req, res) => {
    const u = uid(req);
    const period = req.query.period === 'year' ? 'year' : 'month';
    const key = period === 'year' ? String(Number(req.query.key) || new Date().getFullYear()) : normalizeMonthKey(String(req.query.key ?? ''));
    const data = retrospectiveData(db, u, period, key);
    const saved = db
      .prepare('SELECT reflection, updated_at FROM retrospectives WHERE user_id = ? AND period = ? AND period_key = ?')
      .get(u, period, key) as { reflection: string; updated_at: string } | undefined;
    res.json({ period, key, data, reflection: saved?.reflection ?? '', updatedAt: saved?.updated_at ?? null });
  });

  r.put('/retrospectives', (req, res) => {
    const u = uid(req);
    const body = z.object({
      period: z.enum(['month', 'year']),
      key: z.string().max(20),
      reflection: z.string().max(50000),
    }).parse(req.body);
    db.prepare(
      `INSERT INTO retrospectives (user_id, period, period_key, reflection, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, period, period_key) DO UPDATE SET reflection = excluded.reflection, updated_at = excluded.updated_at`,
    ).run(u, body.period, body.key, body.reflection, nowIso());
    res.json({ ok: true });
  });

  // ------------------------------------------------------ export/import
  r.get('/export', (req, res) => {
    const u = uid(req);
    const user = db.prepare('SELECT username, display_name FROM users WHERE id = ?').get(u) as { username: string; display_name: string };
    const tables = [
      'settings', 'tags', 'dashboard_widgets', 'calendar_links', 'retrospectives', 'journal_entries', 'prompts',
      'goals', 'projects', 'tasks', 'habits', 'memories', 'achievements', 'notes', 'books', 'people',
      'wishlist_items', 'attachments', 'relations',
      // Focus & Time. Hackatime tokens, OAuth states and cached Hackatime data are never exported.
      'time_categories', 'time_entries',
      // Personal context: future letters, daily reflections, journal follow-ups and ideas, Ask conversations.
      'daily_reflections', 'future_letters', 'journal_followups', 'journal_ideas', 'ai_conversations',
    ];
    const data: Record<string, unknown[]> = {};
    for (const t of tables) data[t] = db.prepare(`SELECT * FROM ${t} WHERE user_id = ?`).all(u);
    data.milestones = db.prepare('SELECT m.* FROM milestones m JOIN goals g ON g.id = m.goal_id WHERE g.user_id = ?').all(u);
    data.subtasks = db.prepare('SELECT s.* FROM subtasks s JOIN tasks t ON t.id = s.task_id WHERE t.user_id = ?').all(u);
    data.habit_logs = db.prepare('SELECT l.* FROM habit_logs l JOIN habits h ON h.id = l.habit_id WHERE h.user_id = ?').all(u);
    data.book_notes = db.prepare('SELECT n.* FROM book_notes n JOIN books b ON b.id = n.book_id WHERE b.user_id = ?').all(u);
    data.person_dates = db.prepare('SELECT d.* FROM person_dates d JOIN people p ON p.id = d.person_id WHERE p.user_id = ?').all(u);
    data.note_links = db.prepare('SELECT l.* FROM note_links l JOIN notes n ON n.id = l.source_id WHERE n.user_id = ?').all(u);
    data.taggings = db.prepare('SELECT g.* FROM taggings g JOIN tags t ON t.id = g.tag_id WHERE t.user_id = ?').all(u);
    data.ai_messages = db.prepare('SELECT m.* FROM ai_messages m JOIN ai_conversations c ON c.id = m.conversation_id WHERE c.user_id = ?').all(u);
    res.setHeader('Content-Disposition', `attachment; filename="littlehome-export-${nowIso().slice(0, 10)}.json"`);
    res.json({ version: 1, exportedAt: nowIso(), user: { username: user.username, displayName: user.display_name }, data });
  });

  r.post('/import', (req, res) => {
    const u = uid(req);
    const body = z.object({
      mode: z.enum(['replace', 'merge']),
      data: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
    }).parse(req.body);
    const result = importData(db, u, body.mode, body.data);
    res.json({ ok: true, ...result });
  });

  // ----------------------------------------------------------- backups
  r.get('/backups', (req, res) => {
    const dir = join(dataDir(), 'backups');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const items = readdirSync(dir)
      .filter((f) => f.endsWith('.db'))
      .map((f) => {
        const s = statSync(join(dir, f));
        return { name: f, size: s.size, createdAt: s.mtime.toISOString(), url: `/api/backups/${encodeURIComponent(f)}/download` };
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    res.json({ items });
  });

  r.post('/backups', (req, res) => {
    const dir = join(dataDir(), 'backups');
    mkdirSync(dir, { recursive: true });
    const name = `littlehome-${nowIso().replace(/[:.]/g, '-')}.db`;
    const dest = join(dir, name);
    db.prepare('VACUUM INTO ?').run(dest);
    res.status(201).json({ item: { name, size: statSync(dest).size, createdAt: nowIso(), url: `/api/backups/${encodeURIComponent(name)}/download` } });
  });

  r.get('/backups/:name/download', (req, res) => {
    const name = basename(String(req.params.name));
    const file = join(dataDir(), 'backups', name);
    if (!/^littlehome-[\w.-]+\.db$/.test(name) || !existsSync(file)) throw new HttpError(404, 'Backup not found');
    res.download(file, name);
  });

  r.delete('/backups/:name', (req, res) => {
    const name = basename(String(req.params.name));
    const file = join(dataDir(), 'backups', name);
    if (!/^littlehome-[\w.-]+\.db$/.test(name) || !existsSync(file)) throw new HttpError(404, 'Backup not found');
    unlinkSync(file);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------- AI
  r.get('/ai/status', (req, res) => {
    res.json(aiStatusPayload(db, uid(req), req));
  });

  r.post('/ai', async (req, res) => {
    const u = uid(req);
    const cfg = aiConfig(db, u);
    if (!cfg) throw new HttpError(501, 'AI helper is not configured. Add an OpenAI-compatible endpoint in Settings.');
    const body = z.object({
      task: z.enum(['prompts', 'summarize', 'tags', 'connections', 'retrospective']),
      text: z.string().max(30000).optional(),
      context: z.string().max(30000).optional(),
    }).parse(req.body);
    const prompts: Record<string, string> = {
      prompts: 'Suggest 5 short, gentle journaling prompts about everyday life. Return one per line, no numbering, no extra text.',
      summarize: 'Summarize the journal entry below in 2-3 warm, plain sentences. Do not invent facts.\n\n',
      tags: 'Suggest up to 6 short lowercase tags for the text below. Return a comma-separated list only.\n\n',
      connections: 'You help connect personal notes. Given the note and a list of other note titles, suggest up to 3 titles that are meaningfully related. Return only matching titles, one per line, no extra text.\n\n',
      retrospective: 'Write a short, warm, honest reflection (3-5 sentences) from the personal statistics below. Use only the numbers given. Do not invent events.\n\n',
    };
    const userContent = `${prompts[body.task]}${body.text ?? ''}${body.context ? `\n\n---\n${body.context}` : ''}`;
    try {
      const resp = await fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({
          model: cfg.model,
          messages: [
            { role: 'system', content: 'You are a calm, concise assistant inside a private personal journaling app. Reply in the language of the input.' },
            { role: 'user', content: userContent },
          ],
          temperature: 0.4,
          max_tokens: 600,
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        throw new HttpError(502, `AI endpoint answered ${resp.status}${errText ? `: ${errText.slice(0, 200)}` : ''}`);
      }
      const data = (await resp.json()) as { choices?: { message?: { content?: string } }[] };
      const text = data.choices?.[0]?.message?.content?.trim() ?? '';
      if (!text) throw new HttpError(502, 'The AI endpoint returned an empty answer');
      res.json({ text });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(502, err instanceof Error ? `AI request failed: ${err.message}` : 'AI request failed');
    }
  });

  return r;
}

function makeSnippet(text: string, q: string): string {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text.slice(0, 120);
  const start = Math.max(0, i - 40);
  return `${start > 0 ? '…' : ''}${text.slice(start, start + 150)}${start + 150 < text.length ? '…' : ''}`;
}

function normalizeMonthKey(raw: string): string {
  if (/^\d{4}-\d{2}$/.test(raw)) return raw;
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function readWidgets(db: DB, u: string) {
  return (db.prepare('SELECT * FROM dashboard_widgets WHERE user_id = ? ORDER BY position, rowid').all(u) as Record<string, unknown>[]).map(mapWidget);
}

function mapWidget(row: Record<string, unknown>) {
  return {
    id: row.id as string,
    type: row.type as string,
    title: row.title as string,
    config: parseJson<Record<string, unknown>>(row.config, {}),
    position: row.position as number,
    size: row.size as string,
  };
}

// ------------------------------------------------------------- statistics

function monthKeys(year: number): string[] {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
}

export function overviewStats(db: DB, u: string) {
  const year = new Date().getFullYear();
  const count = (sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as { c: number }).c;

  const journalByMonth = new Map(
    (db.prepare(`SELECT substr(entry_date,1,7) AS m, COUNT(*) AS c FROM journal_entries WHERE user_id = ? AND archived_at IS NULL GROUP BY m`).all(u) as { m: string; c: number }[]).map((r) => [r.m, r.c]),
  );
  const tasksByMonth = new Map(
    (db.prepare(`SELECT substr(completed_at,1,7) AS m, COUNT(*) AS c FROM tasks WHERE user_id = ? AND status = 'done' AND completed_at IS NOT NULL GROUP BY m`).all(u) as { m: string; c: number }[]).map((r) => [r.m, r.c]),
  );
  const habitsByMonth = new Map(
    (db.prepare(`SELECT substr(l.date,1,7) AS m, COUNT(*) AS c FROM habit_logs l JOIN habits h ON h.id = l.habit_id WHERE h.user_id = ? GROUP BY m`).all(u) as { m: string; c: number }[]).map((r) => [r.m, r.c]),
  );
  const memoriesByMonth = new Map(
    (db.prepare(`SELECT substr(date,1,7) AS m, COUNT(*) AS c FROM memories WHERE user_id = ? GROUP BY m`).all(u) as { m: string; c: number }[]).map((r) => [r.m, r.c]),
  );
  const goalsCompletedByMonth = new Map(
    (db.prepare(`SELECT substr(completed_at,1,7) AS m, COUNT(*) AS c FROM goals WHERE user_id = ? AND status='completed' AND completed_at IS NOT NULL GROUP BY m`).all(u) as { m: string; c: number }[]).map((r) => [r.m, r.c]),
  );
  const projectsCompletedByMonth = new Map(
    (db.prepare(`SELECT substr(updated_at,1,7) AS m, COUNT(*) AS c FROM projects WHERE user_id = ? AND status='completed' GROUP BY m`).all(u) as { m: string; c: number }[]).map((r) => [r.m, r.c]),
  );
  const booksFinishedByMonth = new Map(
    (db.prepare(`SELECT substr(finished_at,1,7) AS m, COUNT(*) AS c FROM books WHERE user_id = ? AND status='finished' AND finished_at IS NOT NULL GROUP BY m`).all(u) as { m: string; c: number }[]).map((r) => [r.m, r.c]),
  );

  // Journaling streak (days in a row with at least one entry, today may still be empty).
  const dates = new Set(
    (db.prepare(`SELECT DISTINCT entry_date AS d FROM journal_entries WHERE user_id = ? AND archived_at IS NULL`).all(u) as { d: string }[]).map((r) => r.d),
  );
  let journalStreak = 0;
  const cursor = new Date();
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (!dates.has(fmt(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (dates.has(fmt(cursor))) {
    journalStreak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  const habitRows = db.prepare('SELECT id, name, frequency, target_per_period, weekdays FROM habits WHERE user_id = ? AND archived_at IS NULL').all(u) as {
    id: string; name: string; frequency: string; target_per_period: number; weekdays: string;
  }[];
  const habits = habitRows.map((h) => {
    const logs = db.prepare('SELECT * FROM habit_logs WHERE habit_id = ?').all(h.id) as { id: string; habit_id: string; date: string; count: number; note: string; created_at: string }[];
    // Reuse the same computation as the habits module via dynamic import-free call.
    return { id: h.id, name: h.name, ...habitStatsLite(h, logs) };
  });

  const months = monthKeys(year);
  return {
    year,
    totals: {
      journalEntries: count(`SELECT COUNT(*) AS c FROM journal_entries WHERE user_id = ? AND archived_at IS NULL`, u),
      journalDrafts: count(`SELECT COUNT(*) AS c FROM journal_entries WHERE user_id = ? AND archived_at IS NULL AND is_draft = 1`, u),
      goalsActive: count(`SELECT COUNT(*) AS c FROM goals WHERE user_id = ? AND status = 'active' AND archived_at IS NULL`, u),
      goalsCompleted: count(`SELECT COUNT(*) AS c FROM goals WHERE user_id = ? AND status = 'completed'`, u),
      resolutions: count(`SELECT COUNT(*) AS c FROM goals WHERE user_id = ? AND type = 'resolution' AND archived_at IS NULL`, u),
      projectsActive: count(`SELECT COUNT(*) AS c FROM projects WHERE user_id = ? AND status = 'active' AND archived_at IS NULL`, u),
      projectsCompleted: count(`SELECT COUNT(*) AS c FROM projects WHERE user_id = ? AND status = 'completed'`, u),
      tasksDone: count(`SELECT COUNT(*) AS c FROM tasks WHERE user_id = ? AND status = 'done'`, u),
      tasksOpen: count(`SELECT COUNT(*) AS c FROM tasks WHERE user_id = ? AND status <> 'done'`, u),
      habitsActive: habitRows.length,
      memories: count(`SELECT COUNT(*) AS c FROM memories WHERE user_id = ?`, u),
      achievements: count(`SELECT COUNT(*) AS c FROM achievements WHERE user_id = ?`, u),
      notes: count(`SELECT COUNT(*) AS c FROM notes WHERE user_id = ? AND archived_at IS NULL`, u),
      booksFinished: count(`SELECT COUNT(*) AS c FROM books WHERE user_id = ? AND status = 'finished'`, u),
      booksReading: count(`SELECT COUNT(*) AS c FROM books WHERE user_id = ? AND status = 'reading'`, u),
      booksWanted: count(`SELECT COUNT(*) AS c FROM books WHERE user_id = ? AND status = 'want'`, u),
      people: count(`SELECT COUNT(*) AS c FROM people WHERE user_id = ?`, u),
      wishlistOpen: count(`SELECT COUNT(*) AS c FROM wishlist_items WHERE user_id = ? AND status IN ('wanted','planned')`, u),
    },
    monthly: months.map((m) => ({
      month: m,
      journal: journalByMonth.get(m) ?? 0,
      tasksDone: tasksByMonth.get(m) ?? 0,
      habitLogs: habitsByMonth.get(m) ?? 0,
      memories: memoriesByMonth.get(m) ?? 0,
      goalsCompleted: goalsCompletedByMonth.get(m) ?? 0,
      projectsCompleted: projectsCompletedByMonth.get(m) ?? 0,
      booksFinished: booksFinishedByMonth.get(m) ?? 0,
    })),
    habits,
    time: timeSummary(db, u),
    journalStreak,
    reading: {
      want: count(`SELECT COUNT(*) AS c FROM books WHERE user_id = ? AND status = 'want'`, u),
      reading: count(`SELECT COUNT(*) AS c FROM books WHERE user_id = ? AND status = 'reading'`, u),
      finished: count(`SELECT COUNT(*) AS c FROM books WHERE user_id = ? AND status = 'finished'`, u),
      abandoned: count(`SELECT COUNT(*) AS c FROM books WHERE user_id = ? AND status = 'abandoned'`, u),
    },
    goals: {
      active: count(`SELECT COUNT(*) AS c FROM goals WHERE user_id = ? AND status = 'active' AND archived_at IS NULL`, u),
      paused: count(`SELECT COUNT(*) AS c FROM goals WHERE user_id = ? AND status = 'paused' AND archived_at IS NULL`, u),
      completed: count(`SELECT COUNT(*) AS c FROM goals WHERE user_id = ? AND status = 'completed'`, u),
    },
    topTags: (
      db.prepare(
        `SELECT t.name, COUNT(*) AS count FROM tags t JOIN taggings g ON g.tag_id = t.id
         WHERE t.user_id = ? GROUP BY t.id ORDER BY count DESC, t.name LIMIT 10`,
      ).all(u) as { name: string; count: number }[]
    ),
  };
}

function habitStatsLite(
  h: { frequency: string; target_per_period: number; weekdays: string },
  logs: { date: string; count: number }[],
) {
  const target = Math.max(1, h.target_per_period || 1);
  const isDaily = h.frequency === 'daily';
  const today = new Date();
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const add = (s: string, n: number) => { const [y, m, d] = s.split('-').map(Number); const dt = new Date(y, m - 1, d + n); return fmt(dt); };
  const byDate = new Map(logs.map((l) => [l.date, l.count]));
  const weekStart = (s: string) => { const [y, m, d] = s.split('-').map(Number); const dt = new Date(y, m - 1, d); dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7)); return fmt(dt); };
  const metDay = (d: string) => (byDate.get(d) ?? 0) >= target;
  const weekCount = (ws: string) => { let s = 0; for (let i = 0; i < 7; i++) s += byDate.get(add(ws, i)) ?? 0; return s; };
  const metWeek = (ws: string) => weekCount(ws) >= target;
  const todayStr = fmt(today);
  let streak = 0;
  if (isDaily) {
    let c = todayStr;
    if (!metDay(c)) c = add(c, -1);
    while (metDay(c) && streak < 3650) { streak++; c = add(c, -1); }
  } else {
    let ws = weekStart(todayStr);
    if (metWeek(ws)) streak++;
    ws = add(ws, -7);
    while (metWeek(ws) && streak < 520) { streak++; ws = add(ws, -7); }
  }
  let rate = 0;
  if (isDaily) {
    let met = 0;
    for (let i = 0; i < 30; i++) if (metDay(add(todayStr, -i))) met++;
    rate = Math.round((met / 30) * 100);
  } else {
    let met = 0;
    const ws0 = weekStart(todayStr);
    for (let i = 0; i < 12; i++) if (metWeek(add(ws0, -i * 7))) met++;
    rate = Math.round((met / 12) * 100);
  }
  return { currentStreak: streak, completionRate: rate, todayCount: byDate.get(todayStr) ?? 0, todayMet: isDaily ? metDay(todayStr) : (byDate.get(todayStr) ?? 0) > 0, period: isDaily ? 'day' : 'week', target: h.target_per_period };
}

export function retrospectiveData(db: DB, u: string, period: 'month' | 'year', key: string) {
  const from = period === 'month' ? `${key}-01` : `${key}-01-01`;
  const to = period === 'month' ? `${key}-31` : `${key}-12-31`;
  const count = (sql: string, ...args: unknown[]) => (db.prepare(sql).get(...args) as { c: number }).c;
  const inRange = (col: string) => `${col} >= ? AND ${col} <= ?`;
  const journalCount = count(`SELECT COUNT(*) AS c FROM journal_entries WHERE user_id = ? AND archived_at IS NULL AND ${inRange('entry_date')}`, u, from, to);
  const journalEntries = db.prepare(`SELECT id, COALESCE(NULLIF(title,''),'(untitled entry)') AS title, entry_date AS date FROM journal_entries WHERE user_id = ? AND archived_at IS NULL AND ${inRange('entry_date')} ORDER BY entry_date DESC LIMIT 12`).all(u, from, to) as { id: string; title: string; date: string }[];
  const goalsCompleted = db.prepare(`SELECT id, title FROM goals WHERE user_id = ? AND status = 'completed' AND ${inRange('substr(completed_at,1,10)')} ORDER BY completed_at DESC`).all(u, from, to) as { id: string; title: string }[];
  const projectsCompleted = db.prepare(`SELECT id, name AS title FROM projects WHERE user_id = ? AND status = 'completed' AND ${inRange('substr(updated_at,1,10)')}`).all(u, from, to) as { id: string; title: string }[];
  const tasksDone = count(`SELECT COUNT(*) AS c FROM tasks WHERE user_id = ? AND status = 'done' AND completed_at IS NOT NULL AND ${inRange('substr(completed_at,1,10)')}`, u, from, to);
  const memoriesAdded = count(`SELECT COUNT(*) AS c FROM memories WHERE user_id = ? AND ${inRange('date')}`, u, from, to);
  const memoryList = db.prepare(`SELECT id, title, date FROM memories WHERE user_id = ? AND ${inRange('date')} ORDER BY date DESC LIMIT 10`).all(u, from, to) as { id: string; title: string; date: string }[];
  const achievements = db.prepare(`SELECT id, title, date FROM achievements WHERE user_id = ? AND ${inRange('date')} ORDER BY date DESC`).all(u, from, to) as { id: string; title: string; date: string }[];
  const booksFinished = db.prepare(`SELECT id, title, author, rating FROM books WHERE user_id = ? AND status = 'finished' AND finished_at IS NOT NULL AND ${inRange('finished_at')}`).all(u, from, to) as { id: string; title: string; author: string; rating: number | null }[];
  const habitLogs = count(`SELECT COUNT(*) AS c FROM habit_logs l JOIN habits h ON h.id = l.habit_id WHERE h.user_id = ? AND ${inRange('l.date')}`, u, from, to);
  const habits = db.prepare(
    `SELECT h.id, h.name, h.frequency, h.target_per_period, h.weekdays,
       (SELECT COUNT(*) FROM habit_logs l WHERE l.habit_id = h.id AND ${inRange('l.date')}) AS logs
     FROM habits h WHERE h.user_id = ? AND h.archived_at IS NULL ORDER BY logs DESC LIMIT 8`,
  ).all(from, to, u) as { id: string; name: string; logs: number; frequency: string; target_per_period: number; weekdays: string }[];
  const resolutionsCompleted = db.prepare(`SELECT id, title FROM goals WHERE user_id = ? AND type = 'resolution' AND status = 'completed' AND ${inRange('substr(completed_at,1,10)')}`).all(u, from, to) as { id: string; title: string }[];
  const activeGoals = db.prepare(`SELECT id, title, progress FROM goals WHERE user_id = ? AND status = 'active' AND archived_at IS NULL ORDER BY progress DESC LIMIT 6`).all(u) as { id: string; title: string; progress: number }[];
  return {
    from, to,
    journalCount, journalEntries, goalsCompleted, projectsCompleted, tasksDone, memoriesAdded, memoryList,
    achievements, booksFinished, habitLogs, habits, resolutionsCompleted, activeGoals,
  };
}

// ------------------------------------------------------------- import

const PARENT_TABLES = [
  'journal_entries', 'prompts', 'goals', 'projects', 'tasks', 'habits', 'memories', 'achievements', 'notes',
  'books', 'people', 'wishlist_items', 'time_categories', 'time_entries',
  'future_letters', 'daily_reflections', 'ai_conversations',
];
const USER_TABLES = [
  ...PARENT_TABLES, 'settings', 'tags', 'dashboard_widgets', 'calendar_links', 'retrospectives', 'attachments', 'relations',
  'journal_followups', 'journal_ideas', 'ai_messages',
];
const CHILD_TABLES: { table: string; parent: string; fk: string }[] = [
  { table: 'milestones', parent: 'goals', fk: 'goal_id' },
  { table: 'subtasks', parent: 'tasks', fk: 'task_id' },
  { table: 'habit_logs', parent: 'habits', fk: 'habit_id' },
  { table: 'book_notes', parent: 'books', fk: 'book_id' },
  { table: 'person_dates', parent: 'people', fk: 'person_id' },
  { table: 'note_links', parent: 'notes', fk: 'source_id' },
];

function importData(db: DB, u: string, mode: 'replace' | 'merge', data: Record<string, Record<string, unknown>[]>) {
  const counts: Record<string, number> = {};
  const run = db.transaction(() => {
    if (mode === 'replace') {
      for (const c of CHILD_TABLES) {
        const ids = (db.prepare(`SELECT id FROM ${c.parent} WHERE user_id = ?`).all(u) as { id: string }[]).map((r) => r.id);
        for (const pid of ids) db.prepare(`DELETE FROM ${c.table} WHERE ${c.fk} = ?`).run(pid);
      }
      for (const t of ['taggings']) db.prepare(`DELETE FROM taggings WHERE tag_id IN (SELECT id FROM tags WHERE user_id = ?)`).run(u);
      // time_entries reference time_categories, so remove them first.
      db.prepare('DELETE FROM time_entries WHERE user_id = ?').run(u);
      db.prepare('DELETE FROM time_categories WHERE user_id = ?').run(u);
      // messages belong to conversations; follow-ups and ideas belong to journal entries.
      db.prepare('DELETE FROM ai_messages WHERE user_id = ?').run(u);
      db.prepare('DELETE FROM journal_followups WHERE user_id = ?').run(u);
      db.prepare('DELETE FROM journal_ideas WHERE user_id = ?').run(u);
      for (const t of USER_TABLES) db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(u);
    }
    // Insert parents first, then tags/taggings, then relations/children.
    const insertRows = (table: string, rows: Record<string, unknown>[] | undefined, overrideUser: boolean, ignore: boolean): number => {
      if (!Array.isArray(rows) || rows.length === 0) return 0;
      let n = 0;
      for (const raw of rows) {
        if (!raw || typeof raw !== 'object') continue;
        const row = { ...raw };
        if (overrideUser && 'user_id' in row) row.user_id = u;
        const cols = Object.keys(row).filter((k) => /^[a-z_][a-z0-9_]*$/.test(k));
        if (cols.length === 0) continue;
        const sql = `INSERT ${ignore ? 'OR IGNORE' : 'OR IGNORE'} INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
        try {
          const res = db.prepare(sql).run(...cols.map((c) => normalizeVal(row[c])));
          n += res.changes;
        } catch {
          // Skip rows that do not fit the current schema.
        }
      }
      return n;
    };
    const ignore = true;
    for (const t of PARENT_TABLES) counts[t] = insertRows(t, data[t], true, ignore);
    counts.tags = insertRows('tags', data.tags, true, ignore);
    counts.taggings = insertRows('taggings', data.taggings, false, ignore);
    counts.relations = insertRows('relations', data.relations, true, ignore);
    counts.calendar_links = insertRows('calendar_links', data.calendar_links, true, ignore);
    counts.dashboard_widgets = insertRows('dashboard_widgets', data.dashboard_widgets, true, ignore);
    counts.retrospectives = insertRows('retrospectives', data.retrospectives, true, ignore);
    counts.attachments = insertRows('attachments', data.attachments, true, ignore);
    counts.journal_followups = insertRows('journal_followups', data.journal_followups, true, ignore);
    counts.journal_ideas = insertRows('journal_ideas', data.journal_ideas, true, ignore);
    counts.ai_messages = insertRows('ai_messages', data.ai_messages, true, ignore);
    for (const c of CHILD_TABLES) counts[c.table] = insertRows(c.table, data[c.table], false, ignore);
    if (mode === 'merge') {
      const setRows = data.settings ?? [];
      for (const row of setRows) {
        if (typeof row.key !== 'string' || typeof row.value !== 'string') continue;
        db.prepare('INSERT OR IGNORE INTO settings (user_id, key, value) VALUES (?, ?, ?)').run(u, row.key, row.value);
        counts.settings = (counts.settings ?? 0) + 1;
      }
    } else {
      for (const key of Object.keys(DEFAULT_SETTINGS)) setSetting(db, u, key, getSetting(db, u, key));
    }
  });
  run();
  // Keep the unique settings keys working for merge too.
  return { counts };
}

function normalizeVal(v: unknown): unknown {
  if (v === undefined) return null;
  if (v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

export { getDb, copyFileSync, type Request };
