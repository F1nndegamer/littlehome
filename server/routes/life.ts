/**
 * Routes for Ask Your Own Life, future letters, daily pages, rediscovery,
 * weekly reviews, AI goal breakdown and Open Library book lookup.
 */
import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db.js';
import type { AuthedRequest } from '../auth.js';
import { id, nowIso, parseJson, HttpError } from '../util.js';
import { todayInTz } from '../focus.js';
import { getRelations, logActivity } from '../core.js';
import { aiConfig, callAi, parseAiJson } from '../ai.js';
import { citedRefsFromText, formatSourcesForPrompt, publicSources, retrieveContext } from '../context.js';
import {
  createLetter, deleteLetter, listLetters, mapLetter, markLetterOpened, updateLetter, getLetterRow,
} from '../letters.js';
import { getDailyOverview, getDailyPage, isValidDateKey, saveDailyReflection } from '../daily.js';
import { rediscover } from '../rediscover.js';
import { generateWeeklyReview, getWeeklyReview, saveWeeklyReview } from '../weekly.js';
import { lookupBookDetail, lookupBooks } from '../booksLookup.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ================================================================ ASK

interface StoredSources {
  used: ReturnType<typeof publicSources>;
  cited: string[];
}

function mapMessage(row: Record<string, unknown>) {
  const src = parseJson<StoredSources>(row.sources, { used: [], cited: [] });
  return {
    id: row.id as string,
    role: row.role as string,
    content: row.content as string,
    sources: Array.isArray(src.used) ? src.used : [],
    cited: Array.isArray(src.cited) ? src.cited : [],
    createdAt: row.created_at as string,
  };
}

const ASK_SYSTEM = `You are the question-answering helper inside LittleHome, a private personal life app. Answer questions about the user's own records using ONLY the numbered records provided. Each record starts with a reference like [S1]. Cite the records you rely on inline like [S1] (you may cite several: [S1][S2]).
Separate facts from interpretation: first state what the records say, then, only if useful, add one short paragraph that begins with "A thought:" for your own interpretation or suggestion, so the user can tell the two apart.
Never invent events, dates, people, books, feelings or details. If the records do not contain enough information to answer, say so clearly. Keep the answer warm, calm and concise (about 150 words at most). Reply in the language of the question.`;

export function askRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/conversations', (req, res) => {
    const u = uid(req);
    const rows = db.prepare(
      `SELECT c.id, c.title, c.created_at, c.updated_at, (SELECT COUNT(*) FROM ai_messages m WHERE m.conversation_id = c.id) AS message_count
       FROM ai_conversations c WHERE c.user_id = ? ORDER BY c.updated_at DESC LIMIT 50`,
    ).all(u) as Record<string, unknown>[];
    res.json({
      items: rows.map((row) => ({
        id: row.id as string, title: row.title as string, createdAt: row.created_at as string,
        updatedAt: row.updated_at as string, messageCount: Number(row.message_count ?? 0),
      })),
    });
  });

  r.get('/conversations/:id', (req, res) => {
    const u = uid(req);
    const conv = db.prepare('SELECT * FROM ai_conversations WHERE id = ? AND user_id = ?').get(req.params.id, u) as Record<string, unknown> | undefined;
    if (!conv) throw new HttpError(404, 'Conversation not found');
    const rows = db.prepare('SELECT * FROM ai_messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at ASC, rowid ASC').all(req.params.id, u) as Record<string, unknown>[];
    res.json({
      item: {
        id: conv.id as string, title: conv.title as string, createdAt: conv.created_at as string, updatedAt: conv.updated_at as string,
        messages: rows.map(mapMessage),
      },
    });
  });

  r.delete('/conversations/:id', (req, res) => {
    const u = uid(req);
    const conv = db.prepare('SELECT id FROM ai_conversations WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!conv) throw new HttpError(404, 'Conversation not found');
    db.prepare('DELETE FROM ai_conversations WHERE id = ? AND user_id = ?').run(req.params.id, u);
    res.json({ ok: true });
  });

  r.post('/', async (req, res) => {
    const u = uid(req);
    const body = z.object({
      question: z.string().trim().min(2).max(2000),
      conversationId: z.string().min(1).nullable().optional(),
    }).parse(req.body);
    const now = nowIso();
    const today = todayInTz();

    let conv: { id: string; title: string } | null = null;
    if (body.conversationId) {
      const row = db.prepare('SELECT id, title FROM ai_conversations WHERE id = ? AND user_id = ?').get(body.conversationId, u) as { id: string; title: string } | undefined;
      if (!row) throw new HttpError(404, 'Conversation not found');
      conv = row;
    }
    const history = conv
      ? (db.prepare('SELECT role, content FROM ai_messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 8').all(conv.id, u) as { role: string; content: string }[]).reverse()
      : [];
    const lastUser = [...history].reverse().find((m) => m.role === 'user')?.content ?? '';
    // Follow-up questions often use pronouns or are very short: keep the previous topic in the retrieval query.
    const followUp = !!lastUser && (body.question.length < 40 || /^(and|but|what about|how about|when|who|why|where|it|that|those|them|they|he|she|this)\b/i.test(body.question));
    const retrievalQuery = followUp ? `${lastUser} ${body.question}` : body.question;

    const sources = retrieveContext(db, u, retrievalQuery, { today });
    const publishedSources = publicSources(sources);

    const cfg = aiConfig(db, u);
    if (!cfg) {
      // No AI provider: still show the matching records so the page is useful without AI.
      res.json({
        conversationId: null,
        unavailable: true,
        answer: null,
        message: null,
        usedSources: publishedSources,
        cited: [],
        note: 'The AI helper is not configured. These are the records that match your question.',
      });
      return;
    }

    let answer: string;
    let usedSources = publishedSources;
    let cited: string[] = [];

    if (sources.length === 0) {
      answer = 'I could not find anything in your records that answers this yet. Try other words, or add more detail to your journal, notes or plans first.';
      usedSources = [];
      cited = [];
    } else {
      const priorTurns = history.slice(-6).map((m) => ({
        role: m.role === 'assistant' ? 'assistant' as const : 'user' as const,
        content: m.content.slice(0, 1500),
      }));
      const userContent = `Today is ${today}.\n\nRecords:\n${formatSourcesForPrompt(sources)}\n\nQuestion: ${body.question}`;
      const raw = await callAi(db, u, [
        { role: 'system', content: ASK_SYSTEM },
        ...priorTurns,
        { role: 'user', content: userContent },
      ], { maxTokens: 650, temperature: 0.3 });
      answer = raw;
      cited = citedRefsFromText(answer).filter((ref) => sources.some((s) => s.ref === ref));
      // A fresh retrieval may use different refs than earlier turns; keep the citations the model actually made.
      if (cited.length === 0) cited = [];
    }

    const result = db.transaction(() => {
      let conversationId: string;
      let title: string;
      if (conv) {
        conversationId = conv.id;
        title = conv.title;
        db.prepare('UPDATE ai_conversations SET updated_at = ? WHERE id = ? AND user_id = ?').run(now, conversationId, u);
      } else {
        conversationId = id();
        title = body.question.slice(0, 80);
        db.prepare('INSERT INTO ai_conversations (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(conversationId, u, title, now, now);
      }
      const userMsgId = id();
      db.prepare('INSERT INTO ai_messages (id, conversation_id, user_id, role, content, sources, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        userMsgId, conversationId, u, 'user', body.question, JSON.stringify({ used: [], cited: [] }), now,
      );
      const assistantId = id();
      const stored: StoredSources = { used: usedSources, cited };
      const createdAt = nowIso();
      db.prepare('INSERT INTO ai_messages (id, conversation_id, user_id, role, content, sources, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        assistantId, conversationId, u, 'assistant', answer, JSON.stringify(stored), createdAt,
      );
      return { conversationId, title, message: { id: assistantId, role: 'assistant', content: answer, sources: usedSources, cited, createdAt } };
    })();
    res.json({
      ...result,
      unavailable: false,
      insufficient: sources.length === 0,
      usedSources,
      cited,
    });
  });

  return r;
}

// ================================================================ LETTERS

export function lettersRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/', (req, res) => {
    res.json(listLetters(db, uid(req), todayInTz()));
  });

  r.get('/:id', (req, res) => {
    const row = getLetterRow(db, uid(req), req.params.id);
    res.json({ item: mapLetter(row, todayInTz()) });
  });

  r.post('/', (req, res) => {
    const u = uid(req);
    const body = z.object({
      title: z.string().trim().max(200).optional(),
      content: z.string().trim().min(1).max(50000),
      unlockDate: z.string().regex(DATE_RE, 'Use YYYY-MM-DD'),
    }).parse(req.body);
    const item = createLetter(db, u, { title: body.title?.trim() || 'A letter to myself', content: body.content, unlockDate: body.unlockDate });
    logActivity(db, u, 'letter', item.id, 'created');
    res.status(201).json({ item });
  });

  r.patch('/:id', (req, res) => {
    const u = uid(req);
    const body = z.object({
      title: z.string().trim().max(200).optional(),
      content: z.string().trim().min(1).max(50000).optional(),
      unlockDate: z.string().regex(DATE_RE, 'Use YYYY-MM-DD').optional(),
    }).parse(req.body);
    const item = updateLetter(db, u, req.params.id, body);
    res.json({ item });
  });

  r.post('/:id/open', (req, res) => {
    const item = markLetterOpened(db, uid(req), req.params.id, todayInTz());
    res.json({ item });
  });

  r.delete('/:id', (req, res) => {
    deleteLetter(db, uid(req), req.params.id);
    res.json({ ok: true });
  });

  return r;
}

// ================================================================ DAILY

export function dailyRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/', async (req, res) => {
    const u = uid(req);
    const month = typeof req.query.month === 'string' ? req.query.month : undefined;
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    const overview = await getDailyOverview(db, u, month || todayInTz().slice(0, 7));
    if (date) {
      if (!isValidDateKey(date)) throw new HttpError(400, 'Use a date like 2026-01-31');
      res.json({ ...overview, today: todayInTz(), page: await getDailyPage(db, u, date) });
      return;
    }
    res.json({ ...overview, today: todayInTz() });
  });

  r.get('/:date', async (req, res) => {
    const page = await getDailyPage(db, uid(req), req.params.date);
    res.json({ item: page });
  });

  r.put('/:date', (req, res) => {
    const u = uid(req);
    const body = z.object({ reflection: z.string().max(20000) }).parse(req.body);
    saveDailyReflection(db, u, req.params.date, body.reflection);
    res.json({ ok: true });
  });

  return r;
}

// ================================================================ GOAL BREAKDOWN

interface BreakdownSuggestion {
  milestones: { title: string; dueDate: string | null }[];
  steps: string[];
  firstTasks: { title: string; description: string }[];
  obstacles: { title: string; mitigation: string }[];
  timeline: { note: string; suggestedStart: string | null; suggestedTarget: string | null };
}

function normalizeBreakdown(raw: unknown): BreakdownSuggestion {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new HttpError(502, 'The AI returned a plan in an unexpected shape. Try again.');
  const r = raw as Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  const dateOrNull = (v: unknown) => (typeof v === 'string' && DATE_RE.test(v) ? v : null);
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const milestones = arr(r.milestones).map((m) => {
    if (typeof m === 'string') return { title: m.trim().slice(0, 200), dueDate: null };
    const o = (m ?? {}) as Record<string, unknown>;
    return { title: text(o.title).slice(0, 200), dueDate: dateOrNull(o.dueDate) };
  }).filter((m) => m.title).slice(0, 8);
  const steps = arr(r.steps).map((s) => (typeof s === 'string' ? s.trim() : text((s as Record<string, unknown>)?.text ?? (s as Record<string, unknown>)?.title))).filter(Boolean).map((s) => s.slice(0, 300)).slice(0, 10);
  const firstTasks = arr(r.firstTasks ?? r.tasks).map((t) => {
    if (typeof t === 'string') return { title: t.trim().slice(0, 200), description: '' };
    const o = (t ?? {}) as Record<string, unknown>;
    return { title: text(o.title).slice(0, 200), description: text(o.description).slice(0, 1000) };
  }).filter((t) => t.title).slice(0, 8);
  const obstacles = arr(r.obstacles).map((o) => {
    if (typeof o === 'string') return { title: o.trim().slice(0, 200), mitigation: '' };
    const x = (o ?? {}) as Record<string, unknown>;
    return { title: text(x.title ?? x.obstacle).slice(0, 200), mitigation: text(x.mitigation ?? x.idea ?? x.suggestion).slice(0, 400) };
  }).filter((o) => o.title).slice(0, 6);
  const tl = (r.timeline && typeof r.timeline === 'object' ? r.timeline : {}) as Record<string, unknown>;
  const timeline = {
    note: typeof r.timeline === 'string' ? r.timeline.trim().slice(0, 500) : text(tl.note).slice(0, 500),
    suggestedStart: dateOrNull(tl.suggestedStart ?? tl.start),
    suggestedTarget: dateOrNull(tl.suggestedTarget ?? tl.target),
  };
  if (milestones.length === 0 && steps.length === 0 && firstTasks.length === 0) {
    throw new HttpError(502, 'The AI returned an empty plan. Try again with a clearer goal description.');
  }
  return { milestones, steps, firstTasks, obstacles, timeline };
}

export function goalBreakdownRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.post('/ai/goal-breakdown', async (req, res) => {
    const u = uid(req);
    const body = z.object({
      title: z.string().trim().min(2).max(200),
      description: z.string().max(8000).optional(),
      type: z.string().max(40).optional(),
      category: z.string().max(60).optional(),
      targetDate: z.string().regex(DATE_RE).nullable().optional(),
      startDate: z.string().regex(DATE_RE).nullable().optional(),
      goalId: z.string().nullable().optional(),
    }).parse(req.body);
    if (!aiConfig(db, u)) throw new HttpError(501, 'AI helper is not configured. Add an OpenAI-compatible endpoint in Settings.');

    // Relevant existing context: the goal's linked items + a few related records the user allows.
    const contextLines: string[] = [];
    const relatedTitles: { type: string; id: string; title: string }[] = [];
    if (body.goalId) {
      const goal = db.prepare('SELECT id, title, description, type, category, target_date, start_date FROM goals WHERE id = ? AND user_id = ?').get(body.goalId, u) as Record<string, unknown> | undefined;
      if (!goal) throw new HttpError(404, 'Goal not found');
      const links = getRelations(db, u, 'goal', body.goalId);
      for (const l of links.slice(0, 8)) {
        relatedTitles.push({ type: l.item.type, id: l.item.id, title: l.item.title });
        contextLines.push(`- linked ${l.item.type}: ${l.item.title}${l.item.meta?.excerpt ? ` — ${String(l.item.meta.excerpt).slice(0, 120)}` : ''}`);
      }
      const ms = db.prepare('SELECT title, completed, due_date FROM milestones WHERE goal_id = ? ORDER BY sort_order').all(body.goalId) as { title: string; completed: number; due_date: string | null }[];
      for (const m of ms) contextLines.push(`- existing milestone${m.completed ? ' (done)' : ''}: ${m.title}${m.due_date ? ` (due ${m.due_date})` : ''}`);
    }
    const retrieved = retrieveContext(db, u, `${body.title} ${body.description ?? ''}`, { limit: 6 });
    for (const s of retrieved) {
      if (relatedTitles.some((x) => x.id === s.id)) continue;
      relatedTitles.push({ type: s.type, id: s.id, title: s.title });
      contextLines.push(`- related ${s.type} (${s.date ?? 'no date'}): ${s.title} — ${s.snippet.slice(0, 140)}`);
    }

    const today = todayInTz();
    const userContent = `Today is ${today}.
Goal title: ${body.title}
Goal description: ${body.description?.trim() || '(none given)'}
Goal type: ${body.type || 'short'}${body.category ? `\nCategory: ${body.category}` : ''}${body.startDate ? `\nStart date: ${body.startDate}` : ''}${body.targetDate ? `\nTarget date: ${body.targetDate}` : ''}

${contextLines.length ? `Context from the user's records (use only if genuinely relevant):\n${contextLines.join('\n')}` : 'No other context is available.'}

Suggest a practical, specific plan for THIS goal. Return ONLY a JSON object with this exact shape:
{
  "milestones": [{"title": "a meaningful checkpoint (max 6)", "dueDate": "YYYY-MM-DD or null"}],
  "steps": ["smaller achievable steps (max 8)"],
  "firstTasks": [{"title": "a concrete first task you could do in one sitting (max 6)", "description": "short optional detail"}],
  "obstacles": [{"title": "a likely obstacle", "mitigation": "a practical way around it"}],
  "timeline": {"note": "a short realistic timeline note, or empty if there is not enough information", "suggestedStart": "YYYY-MM-DD or null", "suggestedTarget": "YYYY-MM-DD or null"}
}
Only suggest dates when the target date, start date or goal type gives enough information; otherwise use null. Keep every item concrete and grounded in the goal description. Do not invent facts about the user.`;

    const text = await callAi(db, u, [
      { role: 'system', content: 'You are a calm planning assistant inside a private personal life app. Reply with valid JSON only. Be practical and specific; never invent personal details.' },
      { role: 'user', content: userContent },
    ], { maxTokens: 1200, temperature: 0.4 });
    const suggestion = normalizeBreakdown(parseAiJson<unknown>(text));
    res.json({ suggestion, contextUsed: relatedTitles.slice(0, 8), saved: false });
  });

  return r;
}

// ================================================================ REDISCOVER + WEEKLY + BOOKS

export function lifeRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/rediscover', (req, res) => {
    res.json(rediscover(db, uid(req), todayInTz()));
  });

  // ---- weekly life review
  r.get('/weekly-review', (req, res) => {
    const u = uid(req);
    const week = typeof req.query.week === 'string' ? req.query.week : undefined;
    if (week && !DATE_RE.test(week)) throw new HttpError(400, 'Use a date like 2026-01-05');
    res.json(getWeeklyReview(db, u, week));
  });

  r.post('/weekly-review/generate', async (req, res) => {
    const u = uid(req);
    const body = z.object({ week: z.string().regex(DATE_RE).optional() }).parse(req.body ?? {});
    const result = await generateWeeklyReview(db, u, body.week);
    res.json(result);
  });

  r.put('/weekly-review', (req, res) => {
    const u = uid(req);
    const body = z.object({ week: z.string().regex(DATE_RE), content: z.string().max(50000) }).parse(req.body);
    res.json(saveWeeklyReview(db, u, body.week, body.content));
  });

  // ---- Open Library book lookup (no AI)
  r.get('/book-lookup', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2) return res.json({ items: [] });
    res.json({ items: await lookupBooks(q) });
  });

  r.get('/book-lookup/detail', async (req, res) => {
    const key = typeof req.query.key === 'string' ? req.query.key.trim() : '';
    res.json({ item: await lookupBookDetail(key) });
  });

  return r;
}


