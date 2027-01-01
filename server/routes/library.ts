/** Notes (knowledge base), books (reading list) and people. */
import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db.js';
import type { AuthedRequest } from '../auth.js';
import { id, nowIso, HttpError, parseJson } from '../util.js';
import { getRelations, getTags, logActivity, setTags, summarizeItem } from '../core.js';
import { attachmentsFor, deleteItemRelations, syncLinks } from '../links.js';
import { sanitizeMarkdown } from '../sanitize.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ================================================================ NOTES

function extractWikiLinks(content: string): string[] {
  const out = new Set<string>();
  const re = /\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    const title = m[1].trim();
    if (title) out.add(title);
  }
  return [...out];
}

function refreshNoteLinks(db: DB, userId: string, noteId: string, title: string, content: string): void {
  // 1. [[Title]] links to existing notes (create target is handled on the client).
  const targets = new Set<string>();
  for (const linkTitle of extractWikiLinks(content)) {
    const target = db
      .prepare('SELECT id FROM notes WHERE user_id = ? AND lower(title) = lower(?) AND id <> ? LIMIT 1')
      .get(userId, linkTitle, noteId) as { id: string } | undefined;
    if (target) targets.add(target.id);
  }
  // 2. Any explicit relations of type 'note' between notes also count as links.
  const rel = db
    .prepare(`SELECT target_id AS id FROM relations WHERE user_id = ? AND source_type='note' AND source_id = ? AND target_type='note'`)
    .all(userId, noteId) as { id: string }[];
  for (const r of rel) targets.add(r.id);
  db.prepare('DELETE FROM note_links WHERE source_id = ?').run(noteId);
  const stmt = db.prepare('INSERT OR IGNORE INTO note_links (source_id, target_id) VALUES (?, ?)');
  for (const t of targets) if (t !== noteId) stmt.run(noteId, t);
  // 3. Backfill: other notes that already mention this note's title.
  void title;
}

function mapNote(db: DB, row: Record<string, unknown>, full = false) {
  const noteId = row.id as string;
  const userId = row.user_id as string;
  const base = {
    id: noteId,
    title: row.title as string,
    category: row.category as string,
    pinned: !!row.pinned,
    archivedAt: (row.archived_at as string | null) ?? null,
    excerpt: String(row.content ?? '').slice(0, 200),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    tags: getTags(db, 'note', noteId),
  };
  if (!full) return base;
  const outgoingIds = (db.prepare('SELECT target_id AS id FROM note_links WHERE source_id = ?').all(noteId) as { id: string }[]).map((x) => x.id);
  const incomingIds = (db.prepare('SELECT source_id AS id FROM note_links WHERE target_id = ?').all(noteId) as { id: string }[]).map((x) => x.id);
  const summarize = (nid: string) => summarizeItem(db, 'note', nid);
  return {
    ...base,
    content: row.content as string,
    links: getRelations(db, userId, 'note', noteId),
    attachments: attachmentsFor(db, 'note', noteId),
    outgoing: outgoingIds.map(summarize).filter(Boolean),
    backlinks: incomingIds.map(summarize).filter(Boolean),
    related: relatedNotes(db, userId, noteId),
  };
}

function relatedNotes(db: DB, userId: string, noteId: string) {
  // Notes sharing at least one tag, excluding direct links.
  const rows = db
    .prepare(
      `SELECT DISTINCT n.id, n.title, n.category, COUNT(*) AS shared
       FROM taggings g1
       JOIN tags t1 ON t1.id = g1.tag_id AND t1.user_id = ?
       JOIN taggings g2 ON g2.tag_id = t1.id AND g2.item_type = 'note' AND g2.item_id <> g1.item_id
       JOIN notes n ON n.id = g2.item_id AND n.user_id = ? AND n.archived_at IS NULL
       WHERE g1.item_type = 'note' AND g1.item_id = ?
       GROUP BY n.id ORDER BY shared DESC, n.updated_at DESC LIMIT 6`,
    )
    .all(userId, userId, noteId) as { id: string; title: string; category: string; shared: number }[];
  return rows.map((n) => ({ type: 'note', id: n.id, title: n.title || 'Untitled', subtitle: n.category }));
}

const noteInput = z.object({
  title: z.string().max(200).optional(),
  content: z.string().max(500000).optional(),
  category: z.string().max(60).optional(),
  pinned: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  links: z.array(z.object({ type: z.string(), id: z.string(), kind: z.string().optional() })).optional(),
});

export function notesRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/', (req, res) => {
    const u = uid(req);
    const where = ['user_id = ?'];
    const args: unknown[] = [u];
    if (req.query.archived === 'only') where.push('archived_at IS NOT NULL');
    else where.push('archived_at IS NULL');
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    if (q) { where.push(`(lower(title) LIKE ? OR lower(content) LIKE ?)`); args.push(`%${q}%`, `%${q}%`); }
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    if (category) { where.push('category = ?'); args.push(category); }
    const tag = typeof req.query.tag === 'string' ? req.query.tag : '';
    if (tag) {
      where.push(`EXISTS (SELECT 1 FROM taggings g JOIN tags t ON t.id = g.tag_id WHERE g.item_type='note' AND g.item_id=notes.id AND t.name = ?)`);
      args.push(tag);
    }
    const rows = db.prepare(`SELECT * FROM notes WHERE ${where.join(' AND ')} ORDER BY pinned DESC, updated_at DESC`).all(...args) as Record<string, unknown>[];
    res.json({ items: rows.map((row) => mapNote(db, row)), total: rows.length });
  });

  r.get('/categories', (req, res) => {
    const rows = db.prepare(`SELECT DISTINCT category FROM notes WHERE user_id = ? AND category <> '' ORDER BY category`).all(uid(req)) as { category: string }[];
    res.json({ items: rows.map((x) => x.category) });
  });

  r.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM notes WHERE id = ? AND user_id = ?').get(req.params.id, uid(req)) as Record<string, unknown> | undefined;
    if (!row) throw new HttpError(404, 'Note not found');
    res.json({ item: mapNote(db, row, true) });
  });

  r.post('/', (req, res) => {
    const u = uid(req);
    const body = noteInput.parse(req.body);
    const nid = id();
    const now = nowIso();
    const title = body.title?.trim() || 'Untitled';
    const content = sanitizeMarkdown(body.content ?? '');
    db.prepare('INSERT INTO notes (id, user_id, title, content, category, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      nid, u, title, content, body.category || 'note', body.pinned ? 1 : 0, now, now,
    );
    if (body.tags) setTags(db, u, 'note', nid, body.tags);
    if (body.links) syncLinks(db, u, 'note', nid, body.links);
    refreshNoteLinks(db, u, nid, title, content);
    logActivity(db, u, 'note', nid, 'created');
    const row = db.prepare('SELECT * FROM notes WHERE id = ?').get(nid) as Record<string, unknown>;
    res.status(201).json({ item: mapNote(db, row, true) });
  });

  r.patch('/:id', (req, res) => {
    const u = uid(req);
    const body = noteInput.parse(req.body);
    const cur = db.prepare('SELECT * FROM notes WHERE id = ? AND user_id = ?').get(req.params.id, u) as Record<string, unknown> | undefined;
    if (!cur) throw new HttpError(404, 'Note not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const set = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };
    if (body.title !== undefined) set('title', body.title.trim() || 'Untitled');
    if (body.content !== undefined) set('content', sanitizeMarkdown(body.content));
    if (body.category !== undefined) set('category', body.category || 'note');
    if (body.pinned !== undefined) set('pinned', body.pinned ? 1 : 0);
    set('updated_at', nowIso());
    db.prepare(`UPDATE notes SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...args, req.params.id, u);
    if (body.tags !== undefined) setTags(db, u, 'note', req.params.id, body.tags);
    if (body.links !== undefined) syncLinks(db, u, 'note', req.params.id, body.links);
    const row = db.prepare('SELECT * FROM notes WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    refreshNoteLinks(db, u, row.id as string, row.title as string, row.content as string);
    res.json({ item: mapNote(db, row, true) });
  });

  r.post('/:id/archive', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM notes WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Note not found');
    const archived = req.body?.archived !== false;
    db.prepare('UPDATE notes SET archived_at = ?, updated_at = ? WHERE id = ?').run(archived ? nowIso() : null, nowIso(), req.params.id);
    res.json({ ok: true });
  });

  r.delete('/:id', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM notes WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Note not found');
    db.prepare('DELETE FROM notes WHERE id = ? AND user_id = ?').run(req.params.id, u);
    deleteItemRelations(db, u, 'note', req.params.id);
    res.json({ ok: true });
  });

  return r;
}

// ================================================================ READING

const BOOK_STATUSES = ['want', 'reading', 'finished', 'abandoned'] as const;
const bookInput = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  author: z.string().max(200).optional(),
  status: z.enum(BOOK_STATUSES).optional(),
  totalPages: z.number().int().min(1).max(100000).nullable().optional(),
  currentPage: z.number().int().min(0).max(100000).nullable().optional(),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  review: z.string().max(30000).optional(),
  coverUrl: z.string().max(2000).optional(),
  isbn: z.string().max(40).optional(),
  publishYear: z.number().int().min(0).max(3000).nullable().optional(),
  publisher: z.string().max(300).optional(),
  description: z.string().max(20000).optional(),
  startedAt: z.string().regex(DATE_RE).nullable().optional(),
  finishedAt: z.string().regex(DATE_RE).nullable().optional(),
  tags: z.array(z.string()).optional(),
  links: z.array(z.object({ type: z.string(), id: z.string(), kind: z.string().optional() })).optional(),
});

function bookProgress(row: Record<string, unknown>): number | null {
  const total = row.total_pages as number | null;
  const cur = row.current_page as number | null;
  if (row.status === 'finished') return 100;
  if (total && total > 0 && cur !== null && cur !== undefined) return Math.max(0, Math.min(100, Math.round((cur / total) * 100)));
  return null;
}

function mapBook(db: DB, row: Record<string, unknown>, full = false) {
  const base = {
    id: row.id as string,
    title: row.title as string,
    author: row.author as string,
    status: row.status as string,
    totalPages: (row.total_pages as number | null) ?? null,
    currentPage: (row.current_page as number | null) ?? null,
    rating: (row.rating as number | null) ?? null,
    review: row.review as string,
    coverUrl: row.cover_url as string,
    isbn: (row.isbn as string) ?? '',
    publishYear: (row.publish_year as number | null) ?? null,
    publisher: (row.publisher as string) ?? '',
    description: (row.description as string) ?? '',
    startedAt: (row.started_at as string | null) ?? null,
    finishedAt: (row.finished_at as string | null) ?? null,
    progress: bookProgress(row),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    tags: getTags(db, 'book', row.id as string),
  };
  if (!full) return base;
  const notes = (db.prepare('SELECT * FROM book_notes WHERE book_id = ? ORDER BY created_at DESC').all(row.id as string) as Record<string, unknown>[]).map((n) => ({
    id: n.id as string,
    kind: n.kind as string,
    content: n.content as string,
    page: (n.page as number | null) ?? null,
    createdAt: n.created_at as string,
  }));
  return {
    ...base,
    notes,
    links: getRelations(db, row.user_id as string, 'book', row.id as string),
    attachments: attachmentsFor(db, 'book', row.id as string),
  };
}

export function readingRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/', (req, res) => {
    const u = uid(req);
    const where = ['user_id = ?'];
    const args: unknown[] = [u];
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    if (status && BOOK_STATUSES.includes(status as never)) { where.push('status = ?'); args.push(status); }
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    if (q) { where.push(`(lower(title) LIKE ? OR lower(author) LIKE ?)`); args.push(`%${q}%`, `%${q}%`); }
    const tag = typeof req.query.tag === 'string' ? req.query.tag : '';
    if (tag) {
      where.push(`EXISTS (SELECT 1 FROM taggings g JOIN tags t ON t.id = g.tag_id WHERE g.item_type='book' AND g.item_id=books.id AND t.name = ?)`);
      args.push(tag);
    }
    const rows = db.prepare(`SELECT * FROM books WHERE ${where.join(' AND ')} ORDER BY updated_at DESC`).all(...args) as Record<string, unknown>[];
    res.json({ items: rows.map((row) => mapBook(db, row)), total: rows.length });
  });

  r.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM books WHERE id = ? AND user_id = ?').get(req.params.id, uid(req)) as Record<string, unknown> | undefined;
    if (!row) throw new HttpError(404, 'Book not found');
    res.json({ item: mapBook(db, row, true) });
  });

  r.post('/', (req, res) => {
    const u = uid(req);
    const body = bookInput.parse(req.body);
    if (!body.title) throw new HttpError(400, 'A book needs a title');
    const bid = id();
    const now = nowIso();
    const status = body.status ?? 'want';
    const today = now.slice(0, 10);
    db.prepare(
      `INSERT INTO books (id, user_id, title, author, status, total_pages, current_page, rating, review, cover_url, isbn, publish_year, publisher, description, started_at, finished_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      bid, u, body.title, body.author ?? '', status, body.totalPages ?? null, body.currentPage ?? null, body.rating ?? null,
      body.review ?? '', body.coverUrl ?? '', body.isbn ?? '', body.publishYear ?? null, body.publisher ?? '', body.description ?? '',
      body.startedAt ?? (status === 'reading' ? today : null),
      body.finishedAt ?? (status === 'finished' ? today : null), now, now,
    );
    if (body.tags) setTags(db, u, 'book', bid, body.tags);
    if (body.links) syncLinks(db, u, 'book', bid, body.links);
    logActivity(db, u, 'book', bid, 'created');
    const row = db.prepare('SELECT * FROM books WHERE id = ?').get(bid) as Record<string, unknown>;
    res.status(201).json({ item: mapBook(db, row, true) });
  });

  r.patch('/:id', (req, res) => {
    const u = uid(req);
    const body = bookInput.parse(req.body);
    const cur = db.prepare('SELECT * FROM books WHERE id = ? AND user_id = ?').get(req.params.id, u) as Record<string, unknown> | undefined;
    if (!cur) throw new HttpError(404, 'Book not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const set = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };
    const today = nowIso().slice(0, 10);
    if (body.title !== undefined) set('title', body.title);
    if (body.author !== undefined) set('author', body.author);
    if (body.totalPages !== undefined) set('total_pages', body.totalPages);
    if (body.currentPage !== undefined) set('current_page', body.currentPage);
    if (body.rating !== undefined) set('rating', body.rating);
    if (body.review !== undefined) set('review', body.review);
    if (body.coverUrl !== undefined) set('cover_url', body.coverUrl);
    if (body.isbn !== undefined) set('isbn', body.isbn);
    if (body.publishYear !== undefined) set('publish_year', body.publishYear);
    if (body.publisher !== undefined) set('publisher', body.publisher);
    if (body.description !== undefined) set('description', body.description);
    if (body.startedAt !== undefined) set('started_at', body.startedAt);
    if (body.finishedAt !== undefined) set('finished_at', body.finishedAt);
    if (body.status !== undefined) {
      set('status', body.status);
      if (body.status === 'reading' && !cur.started_at) set('started_at', today);
      if (body.status === 'finished') {
        if (!cur.finished_at && body.finishedAt === undefined) set('finished_at', today);
        if (body.currentPage === undefined && body.totalPages === undefined && cur.total_pages) set('current_page', cur.total_pages);
      }
    }
    set('updated_at', nowIso());
    db.prepare(`UPDATE books SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...args, req.params.id, u);
    if (body.tags !== undefined) setTags(db, u, 'book', req.params.id, body.tags);
    if (body.links !== undefined) syncLinks(db, u, 'book', req.params.id, body.links);
    const row = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapBook(db, row, true) });
  });

  r.delete('/:id', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM books WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Book not found');
    db.prepare('DELETE FROM books WHERE id = ? AND user_id = ?').run(req.params.id, u);
    deleteItemRelations(db, u, 'book', req.params.id);
    res.json({ ok: true });
  });

  r.post('/:id/notes', (req, res) => {
    const u = uid(req);
    const book = db.prepare('SELECT id FROM books WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!book) throw new HttpError(404, 'Book not found');
    const body = z.object({
      kind: z.enum(['note', 'quote']).optional(),
      content: z.string().trim().min(1).max(20000),
      page: z.number().int().min(0).max(100000).nullable().optional(),
    }).parse(req.body);
    const nid = id();
    db.prepare('INSERT INTO book_notes (id, book_id, kind, content, page, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      nid, req.params.id, body.kind ?? 'note', body.content, body.page ?? null, nowIso(),
    );
    db.prepare('UPDATE books SET updated_at = ? WHERE id = ?').run(nowIso(), req.params.id);
    res.status(201).json({ item: { id: nid, kind: body.kind ?? 'note', content: body.content, page: body.page ?? null, createdAt: nowIso() } });
  });

  r.delete('/:id/notes/:noteId', (req, res) => {
    const u = uid(req);
    const book = db.prepare('SELECT id FROM books WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!book) throw new HttpError(404, 'Book not found');
    db.prepare('DELETE FROM book_notes WHERE id = ? AND book_id = ?').run(req.params.noteId, req.params.id);
    res.json({ ok: true });
  });

  return r;
}

// ================================================================ PEOPLE

const personInput = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  relationship: z.string().max(120).optional(),
  description: z.string().max(10000).optional(),
  notes: z.string().max(30000).optional(),
  contact: z.record(z.string(), z.string().max(300)).optional(),
  tags: z.array(z.string()).optional(),
  links: z.array(z.object({ type: z.string(), id: z.string(), kind: z.string().optional() })).optional(),
});

function datesFor(db: DB, personId: string) {
  return (db.prepare('SELECT * FROM person_dates WHERE person_id = ? ORDER BY date').all(personId) as Record<string, unknown>[]).map((d) => ({
    id: d.id as string,
    label: d.label as string,
    date: d.date as string,
    recurring: !!d.recurring,
  }));
}

function mapPerson(db: DB, row: Record<string, unknown>, full = false) {
  const pid = row.id as string;
  const avatar = db
    .prepare(`SELECT id FROM attachments WHERE item_type = 'person_avatar' AND item_id = ? ORDER BY created_at DESC LIMIT 1`)
    .get(pid) as { id: string } | undefined;
  const base = {
    id: pid,
    name: row.name as string,
    relationship: row.relationship as string,
    description: row.description as string,
    notes: row.notes as string,
    contact: parseJson<Record<string, string>>(row.contact, {}),
    avatarUrl: avatar ? `/api/files/${avatar.id}` : null,
    dates: datesFor(db, pid),
    tags: getTags(db, 'person', pid),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
  if (!full) return base;
  const userId = row.user_id as string;
  const links = getRelations(db, userId, 'person', pid);
  // Journal entries linked to this person's memories also count as linked entries.
  const memoryIds = links.filter((l) => l.item.type === 'memory').map((l) => l.item.id);
  if (memoryIds.length) {
    const seen = new Set(links.filter((l) => l.item.type === 'journal').map((l) => l.item.id));
    const marks = memoryIds.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT id, source_type, source_id, target_type, target_id FROM relations
         WHERE user_id = ? AND (
           (source_type = 'journal' AND target_type = 'memory' AND target_id IN (${marks})) OR
           (source_type = 'memory' AND source_id IN (${marks}) AND target_type = 'journal')
         )`,
      )
      .all(userId, ...memoryIds, ...memoryIds) as Record<string, unknown>[];
    for (const r of rows) {
      const journalId = (r.source_type === 'journal' ? r.source_id : r.target_id) as string;
      if (seen.has(journalId)) continue;
      const item = summarizeItem(db, 'journal', journalId);
      if (!item) continue;
      seen.add(journalId);
      links.push({ relationId: r.id as string, kind: 'via memory', direction: 'incoming', item });
    }
  }
  return {
    ...base,
    links,
    attachments: attachmentsFor(db, 'person', pid),
  };
}

export function peopleRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/', (req, res) => {
    const u = uid(req);
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const tag = typeof req.query.tag === 'string' ? req.query.tag : '';
    const where = ['user_id = ?'];
    const args: unknown[] = [u];
    if (q) { where.push(`(lower(name) LIKE ? OR lower(description) LIKE ? OR lower(notes) LIKE ?)`); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    if (tag) {
      where.push(`EXISTS (SELECT 1 FROM taggings g JOIN tags t ON t.id = g.tag_id WHERE g.item_type='person' AND g.item_id=people.id AND t.name = ?)`);
      args.push(tag);
    }
    const rows = db.prepare(`SELECT * FROM people WHERE ${where.join(' AND ')} ORDER BY name COLLATE NOCASE`).all(...args) as Record<string, unknown>[];
    res.json({ items: rows.map((row) => mapPerson(db, row)), total: rows.length });
  });

  r.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM people WHERE id = ? AND user_id = ?').get(req.params.id, uid(req)) as Record<string, unknown> | undefined;
    if (!row) throw new HttpError(404, 'Person not found');
    res.json({ item: mapPerson(db, row, true) });
  });

  r.post('/', (req, res) => {
    const u = uid(req);
    const body = personInput.parse(req.body);
    if (!body.name) throw new HttpError(400, 'A person needs a name');
    const pid = id();
    const now = nowIso();
    const contact: Record<string, string> = {};
    for (const [k, v] of Object.entries(body.contact ?? {})) {
      if (typeof v === 'string' && v.trim()) contact[k.slice(0, 30)] = v.trim().slice(0, 300);
    }
    db.prepare('INSERT INTO people (id, user_id, name, relationship, description, notes, contact, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      pid, u, body.name, body.relationship ?? '', body.description ?? '', body.notes ?? '', JSON.stringify(contact), now, now,
    );
    if (body.tags) setTags(db, u, 'person', pid, body.tags);
    if (body.links) syncLinks(db, u, 'person', pid, body.links);
    logActivity(db, u, 'person', pid, 'created');
    const row = db.prepare('SELECT * FROM people WHERE id = ?').get(pid) as Record<string, unknown>;
    res.status(201).json({ item: mapPerson(db, row, true) });
  });

  r.patch('/:id', (req, res) => {
    const u = uid(req);
    const body = personInput.parse(req.body);
    const cur = db.prepare('SELECT * FROM people WHERE id = ? AND user_id = ?').get(req.params.id, u) as Record<string, unknown> | undefined;
    if (!cur) throw new HttpError(404, 'Person not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const set = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };
    if (body.name !== undefined) set('name', body.name);
    if (body.relationship !== undefined) set('relationship', body.relationship);
    if (body.description !== undefined) set('description', body.description);
    if (body.notes !== undefined) set('notes', body.notes);
    if (body.contact !== undefined) {
      const contact: Record<string, string> = {};
      for (const [k, v] of Object.entries(body.contact)) {
        if (typeof v === 'string' && v.trim()) contact[k.slice(0, 30)] = v.trim().slice(0, 300);
      }
      set('contact', JSON.stringify(contact));
    }
    set('updated_at', nowIso());
    db.prepare(`UPDATE people SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...args, req.params.id, u);
    if (body.tags !== undefined) setTags(db, u, 'person', req.params.id, body.tags);
    if (body.links !== undefined) syncLinks(db, u, 'person', req.params.id, body.links);
    const row = db.prepare('SELECT * FROM people WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapPerson(db, row, true) });
  });

  r.delete('/:id', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM people WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Person not found');
    db.prepare('DELETE FROM people WHERE id = ? AND user_id = ?').run(req.params.id, u);
    deleteItemRelations(db, u, 'person', req.params.id);
    res.json({ ok: true });
  });

  r.post('/:id/dates', (req, res) => {
    const u = uid(req);
    const person = db.prepare('SELECT id FROM people WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!person) throw new HttpError(404, 'Person not found');
    const body = z.object({
      label: z.string().trim().min(1).max(80),
      date: z.string().regex(DATE_RE),
      recurring: z.boolean().optional(),
    }).parse(req.body);
    const did = id();
    db.prepare('INSERT INTO person_dates (id, person_id, label, date, recurring) VALUES (?, ?, ?, ?, ?)').run(
      did, req.params.id, body.label, body.date, body.recurring === false ? 0 : 1,
    );
    res.status(201).json({ dates: datesFor(db, req.params.id) });
  });

  r.delete('/:id/dates/:dateId', (req, res) => {
    const u = uid(req);
    const person = db.prepare('SELECT id FROM people WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!person) throw new HttpError(404, 'Person not found');
    db.prepare('DELETE FROM person_dates WHERE id = ? AND person_id = ?').run(req.params.dateId, req.params.id);
    res.json({ dates: datesFor(db, req.params.id) });
  });

  return r;
}
