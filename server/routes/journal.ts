/** Journal entries (free-form + guided), prompts and guided check-ins. */
import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db.js';
import type { AuthedRequest } from '../auth.js';
import { id, nowIso, todayIso, HttpError } from '../util.js';
import { addRelation, getRelations, getTags, logActivity, setTags, summarizeItem } from '../core.js';
import { attachmentsFor, deleteItemRelations, syncLinks } from '../links.js';
import { htmlToText, sanitizeMarkdown, sanitizeRichText } from '../sanitize.js';
import { aiConfig, callAi, parseAiJson } from '../ai.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const entryInput = z.object({
  title: z.string().max(300).optional(),
  contentHtml: z.string().optional(),
  entryDate: z.string().regex(DATE_RE, 'Use YYYY-MM-DD').optional(),
  mode: z.enum(['free', 'guided']).optional(),
  mood: z.number().int().min(1).max(5).nullable().optional(),
  isDraft: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  links: z.array(z.object({ type: z.string(), id: z.string(), kind: z.string().optional() })).optional(),
});

function mapEntry(db: DB, row: Record<string, unknown>, full = true) {
  const item = {
    id: row.id as string,
    title: row.title as string,
    entryDate: row.entry_date as string,
    mode: row.mode as string,
    mood: (row.mood as number | null) ?? null,
    isDraft: !!row.is_draft,
    archivedAt: (row.archived_at as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    tags: getTags(db, 'journal', row.id as string),
    excerpt: String(row.content_text ?? '').slice(0, 180),
  };
  if (!full) return item;
  return {
    ...item,
    contentHtml: row.content_html as string,
    contentText: row.content_text as string,
    links: getRelations(db, row.user_id as string, 'journal', row.id as string),
    attachments: attachmentsFor(db, 'journal', row.id as string),
    followup: followupFor(db, row.id as string),
    ideas: ideasFor(db, row.user_id as string, row.id as string),
  };
}

interface FollowupRow {
  journal_entry_id: string;
  question: string;
  answer: string;
  status: string;
  created_at: string;
  updated_at: string;
}

function mapFollowup(row: FollowupRow) {
  return { question: row.question, answer: row.answer, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at };
}

function followupFor(db: DB, entryId: string) {
  const row = db.prepare('SELECT * FROM journal_followups WHERE journal_entry_id = ?').get(entryId) as FollowupRow | undefined;
  return row ? mapFollowup(row) : null;
}

const IDEA_KINDS = ['note', 'project', 'task', 'goal'] as const;
type IdeaKind = (typeof IDEA_KINDS)[number];

function mapIdea(row: Record<string, unknown>) {
  return {
    id: row.id as string,
    journalEntryId: row.journal_entry_id as string,
    kind: row.kind as IdeaKind,
    title: row.title as string,
    description: row.description as string,
    status: row.status as string,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

function ideasFor(db: DB, userId: string, entryId: string) {
  return (db.prepare('SELECT * FROM journal_ideas WHERE user_id = ? AND journal_entry_id = ? ORDER BY created_at ASC, rowid ASC').all(userId, entryId) as Record<string, unknown>[]).map(mapIdea);
}

function fingerprint(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 80);
}

const FOLLOWUP_SYSTEM = 'You help someone reflect on their own journal entry. Write ONE short, specific follow-up question (one sentence, max 140 characters) that refers to a concrete detail, person, feeling or idea in THIS entry. It must not be generic: no questions that could apply to any entry. Be warm and non-intrusive. Return only the question, nothing else. Reply in the language of the entry.';

function normalizeQuestion(raw: string): string {
  let q = raw.trim().replace(/^```[\s\S]*?```$/g, (m) => m.replace(/```/g, '').trim());
  q = q.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  q = q.replace(/^(question|follow[- ]?up)\s*:\s*/i, '').replace(/^["'\u201c\u2018]+|["'\u201d\u2019]+$/g, '').trim();
  if (q.length > 200) q = q.slice(0, 197).trimEnd() + '…';
  return q;
}

const GENERIC_QUESTION = /^(how (are|do) you|how did (that|it|this) (make|feel)|what (made|makes) (it|that|this) (so )?(difficult|hard|easy)|what happened(| today)?|how was (your|the) (day|week)|what do you (think|feel)|can you tell me more)\b[^a-z0-9]*[?.!]?$/i;

function questionIsSpecific(question: string, entryText: string): boolean {
  if (!question || question.length < 8) return false;
  if (GENERIC_QUESTION.test(question.replace(/\?+$/, '').trim() + '?')) return false;
  const stop = new Set(['what', 'when', 'where', 'who', 'why', 'how', 'did', 'does', 'do', 'was', 'were', 'are', 'is', 'the', 'this', 'that', 'these', 'those', 'you', 'your', 'about', 'with', 'from', 'have', 'has', 'had', 'and', 'for', 'its', 'it', 'feel', 'felt', 'there', 'they', 'them', 'could', 'would', 'should', 'can', 'one', 'some', 'more', 'into', 'like', 'not', 'but']);
  const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 4 && !stop.has(w));
  const entryWords = new Set(words(entryText));
  return words(question).some((w) => entryWords.has(w) || [...entryWords].some((e) => e.startsWith(w.slice(0, Math.max(4, w.length - 2))) || w.startsWith(e.slice(0, Math.max(4, e.length - 2)))));
}

export function journalRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/entries', (req, res) => {
    const u = uid(req);
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const tag = typeof req.query.tag === 'string' ? req.query.tag : '';
    const from = typeof req.query.from === 'string' ? req.query.from : '';
    const to = typeof req.query.to === 'string' ? req.query.to : '';
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const linkedType = typeof req.query.linkedType === 'string' ? req.query.linkedType : '';
    const linkedId = typeof req.query.linkedId === 'string' ? req.query.linkedId : '';
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const where: string[] = ['e.user_id = ?'];
    const args: unknown[] = [u];
    if (status === 'archived') where.push('e.archived_at IS NOT NULL');
    else where.push('e.archived_at IS NULL');
    if (status === 'draft') where.push('e.is_draft = 1');
    if (status === 'published') where.push('e.is_draft = 0');
    if (q) {
      where.push(`(lower(COALESCE(e.title,'')) LIKE ? OR lower(e.content_text) LIKE ?)`);
      args.push(`%${q}%`, `%${q}%`);
    }
    if (from) { where.push('e.entry_date >= ?'); args.push(from); }
    if (to) { where.push('e.entry_date <= ?'); args.push(to); }
    if (tag) {
      where.push(`EXISTS (SELECT 1 FROM taggings g JOIN tags t ON t.id = g.tag_id WHERE g.item_type='journal' AND g.item_id=e.id AND t.name = ?)`);
      args.push(tag);
    }
    if (linkedType && linkedId) {
      where.push(`EXISTS (SELECT 1 FROM relations r WHERE r.user_id = ? AND r.source_type='journal' AND r.source_id=e.id AND r.target_type = ? AND r.target_id = ?)`);
      args.push(u, linkedType, linkedId);
    }
    const whereSql = where.join(' AND ');
    const total = (db.prepare(`SELECT COUNT(*) AS c FROM journal_entries e WHERE ${whereSql}`).get(...args) as { c: number }).c;
    const rows = db
      .prepare(
        `SELECT e.* FROM journal_entries e WHERE ${whereSql} ORDER BY e.entry_date DESC, e.created_at DESC LIMIT ? OFFSET ?`,
      )
      .all(...args, limit, offset) as Record<string, unknown>[];
    res.json({ items: rows.map((row) => mapEntry(db, row, false)), total });
  });

  r.get('/entries/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM journal_entries WHERE id = ? AND user_id = ?').get(req.params.id, uid(req)) as
      | Record<string, unknown>
      | undefined;
    if (!row) throw new HttpError(404, 'Journal entry not found');
    res.json({ item: mapEntry(db, row) });
  });

  r.post('/entries', (req, res) => {
    const u = uid(req);
    const body = entryInput.parse(req.body);
    const now = nowIso();
    const html = sanitizeRichText(body.contentHtml ?? '');
    const entryId = id();
    db.prepare(
      `INSERT INTO journal_entries (id, user_id, title, content_html, content_text, entry_date, mode, mood, is_draft, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      entryId, u, body.title ?? '', html, htmlToText(html), body.entryDate ?? todayIso(), body.mode ?? 'free',
      body.mood ?? null, body.isDraft ? 1 : 0, now, now,
    );
    if (body.tags) setTags(db, u, 'journal', entryId, body.tags);
    if (body.links) syncLinks(db, u, 'journal', entryId, body.links);
    logActivity(db, u, 'journal', entryId, 'created');
    const row = db.prepare('SELECT * FROM journal_entries WHERE id = ?').get(entryId) as Record<string, unknown>;
    res.status(201).json({ item: mapEntry(db, row) });
  });

  r.patch('/entries/:id', (req, res) => {
    const u = uid(req);
    const body = entryInput.parse(req.body);
    const current = db.prepare('SELECT * FROM journal_entries WHERE id = ? AND user_id = ?').get(req.params.id, u) as
      | Record<string, unknown>
      | undefined;
    if (!current) throw new HttpError(404, 'Journal entry not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const set = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };
    if (body.title !== undefined) set('title', body.title);
    if (body.contentHtml !== undefined) {
      const html = sanitizeRichText(body.contentHtml);
      set('content_html', html);
      set('content_text', htmlToText(html));
    }
    if (body.entryDate !== undefined) set('entry_date', body.entryDate);
    if (body.mode !== undefined) set('mode', body.mode);
    if (body.mood !== undefined) set('mood', body.mood);
    if (body.isDraft !== undefined) set('is_draft', body.isDraft ? 1 : 0);
    set('updated_at', nowIso());
    db.prepare(`UPDATE journal_entries SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...args, req.params.id, u);
    if (body.tags !== undefined) setTags(db, u, 'journal', req.params.id, body.tags);
    if (body.links !== undefined) syncLinks(db, u, 'journal', req.params.id, body.links);
    const row = db.prepare('SELECT * FROM journal_entries WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapEntry(db, row) });
  });

  r.post('/entries/:id/archive', (req, res) => {
    const u = uid(req);
    const archived = req.body?.archived !== false;
    const cur = db.prepare('SELECT id FROM journal_entries WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Journal entry not found');
    db.prepare('UPDATE journal_entries SET archived_at = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
      archived ? nowIso() : null, nowIso(), req.params.id, u,
    );
    res.json({ ok: true });
  });

  r.delete('/entries/:id', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM journal_entries WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Journal entry not found');
    db.prepare('DELETE FROM journal_entries WHERE id = ? AND user_id = ?').run(req.params.id, u);
    deleteItemRelations(db, u, 'journal', req.params.id);
    res.json({ ok: true });
  });

  /** Guided check-in: answers become a single journal entry. Empty answers are skipped. */
  r.post('/guided', (req, res) => {
    const u = uid(req);
    const body = z
      .object({
        entryDate: z.string().regex(DATE_RE).optional(),
        title: z.string().max(300).optional(),
        mood: z.number().int().min(1).max(5).nullable().optional(),
        answers: z.array(z.object({ prompt: z.string().min(1).max(400), answer: z.string().max(20000) })),
        tags: z.array(z.string()).optional(),
        isDraft: z.boolean().optional(),
      })
      .parse(req.body);
    const filled = body.answers.filter((a) => a.answer.trim().length > 0);
    if (filled.length === 0) throw new HttpError(400, 'Write at least one answer first');
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const html = filled
      .map((a) => {
        const paras = a.answer.trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
        return `<h3>${esc(a.prompt)}</h3>${paras}`;
      })
      .join('');
    const now = nowIso();
    const date = body.entryDate ?? todayIso();
    const title = body.title?.trim() || `Check-in · ${new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
    const entryId = id();
    const clean = sanitizeRichText(html);
    db.prepare(
      `INSERT INTO journal_entries (id, user_id, title, content_html, content_text, entry_date, mode, mood, is_draft, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'guided', ?, ?, ?, ?)`,
    ).run(entryId, u, title, clean, htmlToText(clean), date, body.mood ?? null, body.isDraft ? 1 : 0, now, now);
    if (body.tags) setTags(db, u, 'journal', entryId, body.tags);
    logActivity(db, u, 'journal', entryId, 'created');
    const row = db.prepare('SELECT * FROM journal_entries WHERE id = ?').get(entryId) as Record<string, unknown>;
    res.status(201).json({ item: mapEntry(db, row) });
  });

  // ------------------------------------------- AI follow-up & ideas
  const ownedEntry = (u: string, entryId: string) => {
    const row = db.prepare('SELECT * FROM journal_entries WHERE id = ? AND user_id = ?').get(entryId, u) as Record<string, unknown> | undefined;
    if (!row) throw new HttpError(404, 'Journal entry not found');
    return row;
  };

  r.post('/entries/:id/followup', async (req, res) => {
    const u = uid(req);
    const entry = ownedEntry(u, req.params.id);
    const existing = db.prepare('SELECT * FROM journal_followups WHERE journal_entry_id = ? AND user_id = ?').get(req.params.id, u) as FollowupRow | undefined;
    // At most one follow-up question per entry, ever. Dismissed or answered entries never get another.
    if (existing) { res.json({ followup: mapFollowup(existing), created: false }); return; }
    if (!aiConfig(db, u)) throw new HttpError(501, 'AI helper is not configured. Add an OpenAI-compatible endpoint in Settings.');
    const text = String(entry.content_text ?? '').trim();
    if (text.length < 20) throw new HttpError(400, 'Write a little more before asking for a follow-up question');
    let question = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const raw = await callAi(db, u, [
        { role: 'system', content: FOLLOWUP_SYSTEM },
        { role: 'user', content: `Journal entry:\n${text.slice(0, 6000)}` },
      ], { maxTokens: 120, temperature: attempt === 0 ? 0.4 : 0.2 });
      question = normalizeQuestion(raw);
      if (!question.endsWith('?')) question = `${question.replace(/[.!…]+$/, '')}?`;
      if (questionIsSpecific(question, text)) break;
      question = '';
    }
    if (!question) throw new HttpError(502, 'The AI did not return a useful follow-up question. Try again.');
    const now = nowIso();
    db.prepare('INSERT INTO journal_followups (journal_entry_id, user_id, question, answer, status, created_at, updated_at) VALUES (?, ?, ?, \'\', \'suggested\', ?, ?)').run(
      req.params.id, u, question, now, now,
    );
    res.status(201).json({ followup: followupFor(db, req.params.id), created: true });
  });

  r.post('/entries/:id/followup/answer', (req, res) => {
    const u = uid(req);
    const entry = ownedEntry(u, req.params.id);
    const followup = db.prepare('SELECT * FROM journal_followups WHERE journal_entry_id = ? AND user_id = ?').get(req.params.id, u) as FollowupRow | undefined;
    if (!followup) throw new HttpError(404, 'No follow-up question for this entry');
    if (followup.status === 'dismissed') throw new HttpError(409, 'This follow-up was skipped');
    const body = z.object({ answer: z.string().trim().min(1).max(10000) }).parse(req.body);
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const addition = `<blockquote><p><strong>${esc(followup.question)}</strong></p><p>${esc(body.answer).replace(/\n/g, '<br>')}</p></blockquote>`;
    const clean = sanitizeRichText(`${String(entry.content_html ?? '')}${addition}`);
    const now = nowIso();
    db.transaction(() => {
      db.prepare('UPDATE journal_entries SET content_html = ?, content_text = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
        clean, htmlToText(clean), now, req.params.id, u,
      );
      db.prepare('UPDATE journal_followups SET answer = ?, status = \'answered\', updated_at = ? WHERE journal_entry_id = ? AND user_id = ?').run(body.answer, now, req.params.id, u);
    })();
    const row = db.prepare('SELECT * FROM journal_entries WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapEntry(db, row), followup: followupFor(db, req.params.id) });
  });

  r.post('/entries/:id/followup/dismiss', (req, res) => {
    const u = uid(req);
    ownedEntry(u, req.params.id);
    const followup = db.prepare('SELECT * FROM journal_followups WHERE journal_entry_id = ? AND user_id = ?').get(req.params.id, u) as FollowupRow | undefined;
    if (followup && followup.status === 'suggested') {
      db.prepare('UPDATE journal_followups SET status = \'dismissed\', updated_at = ? WHERE journal_entry_id = ? AND user_id = ?').run(nowIso(), req.params.id, u);
    }
    res.json({ followup: followupFor(db, req.params.id) });
  });

  r.get('/entries/:id/ideas', (req, res) => {
    const u = uid(req);
    ownedEntry(u, req.params.id);
    res.json({ items: ideasFor(db, u, req.params.id) });
  });

  r.post('/entries/:id/ideas', async (req, res) => {
    const u = uid(req);
    const entry = ownedEntry(u, req.params.id);
    const existing = ideasFor(db, u, req.params.id);
    // Return stored suggestions instead of calling the AI again for the same entry.
    if (existing.some((i) => i.status === 'suggested')) { res.json({ items: existing }); return; }
    if (!aiConfig(db, u)) throw new HttpError(501, 'AI helper is not configured. Add an OpenAI-compatible endpoint in Settings.');
    const text = String(entry.content_text ?? '').trim();
    if (text.length < 20) throw new HttpError(400, 'Write a little more before looking for ideas');
    const raw = await callAi(db, u, [
      { role: 'system', content: 'You help someone notice ideas in their own journal entry that could become records in their personal life app. Reply with valid JSON only. Never invent facts that are not in the entry.' },
      { role: 'user', content: `Read this journal entry and find up to 4 concrete ideas that could become: a note (a reference, something learned or an idea to keep), a project (something to build or organise), a task (a concrete action), or a goal (something to pursue). Only include ideas clearly present in the entry. Skip routine chores and vague moods.\n\nReturn ONLY JSON: {"ideas":[{"kind":"note|project|task|goal","title":"short title, max 80 characters","description":"one or two plain sentences, max 240 characters"}]}\n\nJournal entry:\n${text.slice(0, 8000)}` },
    ], { maxTokens: 700, temperature: 0.3 });
    const parsed = parseAiJson<unknown>(raw);
    const list = Array.isArray((parsed as { ideas?: unknown })?.ideas) ? (parsed as { ideas: unknown[] }).ideas : Array.isArray(parsed) ? parsed : [];
    const now = nowIso();
    const insert = db.prepare('INSERT OR IGNORE INTO journal_ideas (id, user_id, journal_entry_id, kind, title, description, fingerprint, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, \'suggested\', ?, ?)');
    let added = 0;
    for (const item of list.slice(0, 6)) {
      if (!item || typeof item !== 'object') continue;
      const o = item as Record<string, unknown>;
      const kind = IDEA_KINDS.includes(o.kind as IdeaKind) ? (o.kind as IdeaKind) : null;
      const title = typeof o.title === 'string' ? o.title.trim().slice(0, 120) : '';
      const description = typeof o.description === 'string' ? o.description.trim().slice(0, 600) : '';
      if (!kind || title.length < 3) continue;
      const fp = fingerprint(title);
      if (!fp) continue;
      // Never suggest the same idea twice: skip anything already stored anywhere for this user.
      const dup = db.prepare('SELECT id FROM journal_ideas WHERE user_id = ? AND fingerprint = ? LIMIT 1').get(u, fp);
      if (dup) continue;
      const res = insert.run(id(), u, req.params.id, kind, title, description, fp, now, now);
      added += Number(res.changes ?? 0);
      if (added >= 4) break;
    }
    res.json({ items: ideasFor(db, u, req.params.id), added });
  });

  const ownedIdea = (u: string, ideaId: string) => {
    const row = db.prepare('SELECT * FROM journal_ideas WHERE id = ? AND user_id = ?').get(ideaId, u) as Record<string, unknown> | undefined;
    if (!row) throw new HttpError(404, 'Idea not found');
    return row;
  };

  r.post('/ideas/:id/dismiss', (req, res) => {
    const u = uid(req);
    ownedIdea(u, req.params.id);
    db.prepare('UPDATE journal_ideas SET status = \'dismissed\', updated_at = ? WHERE id = ? AND user_id = ?').run(nowIso(), req.params.id, u);
    res.json({ item: mapIdea(ownedIdea(u, req.params.id) as Record<string, unknown>) });
  });

  /** Explicit user approval: turn one suggested idea into a real record linked to the journal entry. */
  r.post('/ideas/:id/create', (req, res) => {
    const u = uid(req);
    const idea = ownedIdea(u, req.params.id);
    if (idea.status === 'created') throw new HttpError(409, 'This idea was already turned into a record');
    const body = z.object({
      kind: z.enum(IDEA_KINDS).optional(),
      title: z.string().trim().min(1).max(200).optional(),
      description: z.string().max(5000).optional(),
    }).parse(req.body ?? {});
    const kind = body.kind ?? (idea.kind as IdeaKind);
    const title = body.title ?? (idea.title as string);
    const description = body.description ?? (idea.description as string);
    const entryId = idea.journal_entry_id as string;
    const now = nowIso();
    const newId = id();
    db.transaction(() => {
      if (kind === 'note') {
        db.prepare('INSERT INTO notes (id, user_id, title, content, category, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, \'idea\', 0, ?, ?)').run(
          newId, u, title, sanitizeMarkdown(description), now, now,
        );
      } else if (kind === 'project') {
        db.prepare('INSERT INTO projects (id, user_id, name, description, color, status, created_at, updated_at) VALUES (?, ?, ?, ?, \'sage\', \'active\', ?, ?)').run(
          newId, u, title, description, now, now,
        );
      } else if (kind === 'task') {
        db.prepare('INSERT INTO tasks (id, user_id, title, description, status, priority, created_at, updated_at) VALUES (?, ?, ?, ?, \'todo\', \'medium\', ?, ?)').run(
          newId, u, title, description, now, now,
        );
      } else {
        db.prepare('INSERT INTO goals (id, user_id, title, description, type, category, status, progress, progress_mode, created_at, updated_at) VALUES (?, ?, ?, ?, \'short\', \'\', \'active\', 0, \'manual\', ?, ?)').run(
          newId, u, title, description, now, now,
        );
      }
      addRelation(db, u, 'journal', entryId, kind, newId, 'from_idea');
      db.prepare('UPDATE journal_ideas SET kind = ?, title = ?, description = ?, status = \'created\', updated_at = ? WHERE id = ? AND user_id = ?').run(
        kind, title, description, now, req.params.id, u,
      );
      logActivity(db, u, kind, newId, 'created');
    })();
    res.status(201).json({ idea: mapIdea(ownedIdea(u, req.params.id) as Record<string, unknown>), created: { type: kind, id: newId, title } });
  });

  // ------------------------------------------------------------- prompts
  r.get('/prompts', (req, res) => {
    const rows = db
      .prepare('SELECT id, text, category, builtin, active FROM prompts WHERE user_id = ? AND active = 1 ORDER BY builtin DESC, category, text')
      .all(uid(req)) as Record<string, unknown>[];
    res.json({
      items: rows.map((p) => ({
        id: p.id as string, text: p.text as string, category: p.category as string, builtin: !!p.builtin,
      })),
    });
  });

  r.post('/prompts', (req, res) => {
    const u = uid(req);
    const body = z.object({ text: z.string().trim().min(1).max(400), category: z.string().max(40).optional() }).parse(req.body);
    const pid = id();
    db.prepare('INSERT INTO prompts (id, user_id, text, category, builtin) VALUES (?, ?, ?, ?, 0)').run(
      pid, u, body.text, body.category || 'reflection',
    );
    res.status(201).json({ item: { id: pid, text: body.text, category: body.category || 'reflection', builtin: false } });
  });

  r.delete('/prompts/:id', (req, res) => {
    const u = uid(req);
    const row = db.prepare('SELECT builtin FROM prompts WHERE id = ? AND user_id = ?').get(req.params.id, u) as
      | { builtin: number }
      | undefined;
    if (!row) throw new HttpError(404, 'Prompt not found');
    if (row.builtin) {
      db.prepare('UPDATE prompts SET active = 0 WHERE id = ? AND user_id = ?').run(req.params.id, u);
    } else {
      db.prepare('DELETE FROM prompts WHERE id = ? AND user_id = ?').run(req.params.id, u);
    }
    res.json({ ok: true });
  });

  return r;
}

export const BUILTIN_PROMPTS: { text: string; category: string }[] = [
  { text: 'What happened today?', category: 'daily' },
  { text: 'What made today interesting?', category: 'daily' },
  { text: 'What did I learn?', category: 'reflection' },
  { text: 'What am I looking forward to?', category: 'reflection' },
  { text: 'Is anything bothering me?', category: 'reflection' },
  { text: 'What am I grateful for?', category: 'gratitude' },
  { text: 'What would I like to remember?', category: 'memory' },
  { text: 'How am I feeling?', category: 'mood' },
  { text: 'What went well this week?', category: 'weekly' },
  { text: 'What was hard this week, and why?', category: 'weekly' },
  { text: 'What do I want to give more attention next week?', category: 'weekly' },
];

export function seedPrompts(db: DB, userId: string): void {
  const stmt = db.prepare('INSERT INTO prompts (id, user_id, text, category, builtin) VALUES (?, ?, ?, ?, 1)');
  for (const p of BUILTIN_PROMPTS) stmt.run(id(), userId, p.text, p.category);
}

export { summarizeItem };
