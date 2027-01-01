/** Memories, achievements and wishlist. */
import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db.js';
import type { AuthedRequest } from '../auth.js';
import { id, nowIso, HttpError } from '../util.js';
import { getRelations, getTags, logActivity, setTags } from '../core.js';
import { attachmentsFor, deleteItemRelations, syncLinks } from '../links.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ================================================================ MEMORIES

const memoryInput = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(30000).optional(),
  date: z.string().regex(DATE_RE).optional(),
  location: z.string().max(200).optional(),
  tags: z.array(z.string()).optional(),
  links: z.array(z.object({ type: z.string(), id: z.string(), kind: z.string().optional() })).optional(),
});

function mapMemory(db: DB, row: Record<string, unknown>, full = false) {
  const m = {
    id: row.id as string,
    title: row.title as string,
    description: row.description as string,
    date: row.date as string,
    location: row.location as string,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    tags: getTags(db, 'memory', row.id as string),
  };
  if (!full) return m;
  const attachments = attachmentsFor(db, 'memory', m.id);
  const people = db
    .prepare(
      `SELECT p.id, p.name FROM relations r JOIN people p ON p.id = CASE WHEN r.source_type='person' THEN r.source_id ELSE r.target_id END
       WHERE r.user_id = ? AND ((r.source_type='memory' AND r.source_id=? AND r.target_type='person') OR (r.target_type='memory' AND r.target_id=? AND r.source_type='person'))`,
    )
    .all(row.user_id as string, m.id, m.id) as { id: string; name: string }[];
  return {
    ...m,
    attachments,
    people,
    coverUrl: attachments.find((a) => a.mime.startsWith('image/'))?.url ?? null,
    links: getRelations(db, row.user_id as string, 'memory', m.id),
  };
}

export function memoriesRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/', (req, res) => {
    const u = uid(req);
    const where = ['m.user_id = ?'];
    const args: unknown[] = [u];
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    if (q) { where.push(`(lower(m.title) LIKE ? OR lower(m.description) LIKE ? OR lower(m.location) LIKE ?)`); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    const tag = typeof req.query.tag === 'string' ? req.query.tag : '';
    if (tag) {
      where.push(`EXISTS (SELECT 1 FROM taggings g JOIN tags t ON t.id = g.tag_id WHERE g.item_type='memory' AND g.item_id=m.id AND t.name = ?)`);
      args.push(tag);
    }
    const personId = typeof req.query.personId === 'string' ? req.query.personId : '';
    if (personId) {
      where.push(`EXISTS (SELECT 1 FROM relations r WHERE r.user_id = ? AND ((r.source_type='memory' AND r.source_id=m.id AND r.target_type='person' AND r.target_id=?) OR (r.target_type='memory' AND r.target_id=m.id AND r.source_type='person' AND r.source_id=?)))`);
      args.push(u, personId, personId);
    }
    const year = Number(req.query.year);
    if (Number.isInteger(year) && year > 1900) { where.push(`substr(m.date, 1, 4) = ?`); args.push(String(year)); }
    const rows = db.prepare(`SELECT m.* FROM memories m WHERE ${where.join(' AND ')} ORDER BY m.date DESC, m.created_at DESC`).all(...args) as Record<string, unknown>[];
    const items = rows.map((row) => {
      const full = mapMemory(db, row, true);
      if (!('attachments' in full)) return full;
      return { ...full, attachments: full.attachments.slice(0, 3) };
    });
    res.json({ items, total: rows.length });
  });

  r.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM memories WHERE id = ? AND user_id = ?').get(req.params.id, uid(req)) as Record<string, unknown> | undefined;
    if (!row) throw new HttpError(404, 'Memory not found');
    res.json({ item: mapMemory(db, row, true) });
  });

  r.post('/', (req, res) => {
    const u = uid(req);
    const body = memoryInput.parse(req.body);
    if (!body.title) throw new HttpError(400, 'A memory needs a title');
    const mid = id();
    const now = nowIso();
    db.prepare('INSERT INTO memories (id, user_id, title, description, date, location, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      mid, u, body.title, body.description ?? '', body.date ?? now.slice(0, 10), body.location ?? '', now, now,
    );
    if (body.tags) setTags(db, u, 'memory', mid, body.tags);
    if (body.links) syncLinks(db, u, 'memory', mid, body.links);
    logActivity(db, u, 'memory', mid, 'created');
    const row = db.prepare('SELECT * FROM memories WHERE id = ?').get(mid) as Record<string, unknown>;
    res.status(201).json({ item: mapMemory(db, row, true) });
  });

  r.patch('/:id', (req, res) => {
    const u = uid(req);
    const body = memoryInput.parse(req.body);
    const cur = db.prepare('SELECT id FROM memories WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Memory not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const set = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };
    if (body.title !== undefined) set('title', body.title);
    if (body.description !== undefined) set('description', body.description);
    if (body.date !== undefined) set('date', body.date);
    if (body.location !== undefined) set('location', body.location);
    set('updated_at', nowIso());
    db.prepare(`UPDATE memories SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...args, req.params.id, u);
    if (body.tags !== undefined) setTags(db, u, 'memory', req.params.id, body.tags);
    if (body.links !== undefined) syncLinks(db, u, 'memory', req.params.id, body.links);
    const row = db.prepare('SELECT * FROM memories WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapMemory(db, row, true) });
  });

  r.delete('/:id', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM memories WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Memory not found');
    db.prepare('DELETE FROM memories WHERE id = ? AND user_id = ?').run(req.params.id, u);
    deleteItemRelations(db, u, 'memory', req.params.id);
    res.json({ ok: true });
  });

  return r;
}

// ============================================================ ACHIEVEMENTS

const achievementInput = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(10000).optional(),
  date: z.string().regex(DATE_RE).optional(),
  category: z.string().max(60).optional(),
  icon: z.string().max(40).optional(),
  links: z.array(z.object({ type: z.string(), id: z.string(), kind: z.string().optional() })).optional(),
});

function mapAchievement(db: DB, row: Record<string, unknown>, full = false) {
  const base = {
    id: row.id as string,
    title: row.title as string,
    description: row.description as string,
    date: row.date as string,
    category: row.category as string,
    icon: row.icon as string,
    source: row.source as string,
    createdAt: row.created_at as string,
  };
  if (!full) return base;
  return {
    ...base,
    links: getRelations(db, row.user_id as string, 'achievement', base.id),
    attachments: attachmentsFor(db, 'achievement', base.id),
  };
}

export function achievementsRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/', (req, res) => {
    const u = uid(req);
    const where = ['user_id = ?'];
    const args: unknown[] = [u];
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    if (q) { where.push(`(lower(title) LIKE ? OR lower(description) LIKE ?)`); args.push(`%${q}%`, `%${q}%`); }
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    if (category) { where.push('category = ?'); args.push(category); }
    const rows = db.prepare(`SELECT * FROM achievements WHERE ${where.join(' AND ')} ORDER BY date DESC, created_at DESC`).all(...args) as Record<string, unknown>[];
    res.json({ items: rows.map((row) => mapAchievement(db, row)), total: rows.length });
  });

  r.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM achievements WHERE id = ? AND user_id = ?').get(req.params.id, uid(req)) as Record<string, unknown> | undefined;
    if (!row) throw new HttpError(404, 'Achievement not found');
    res.json({ item: mapAchievement(db, row, true) });
  });

  r.post('/', (req, res) => {
    const u = uid(req);
    const body = achievementInput.parse(req.body);
    if (!body.title) throw new HttpError(400, 'An achievement needs a title');
    const aid = id();
    const now = nowIso();
    db.prepare('INSERT INTO achievements (id, user_id, title, description, date, category, icon, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, \'manual\', ?)').run(
      aid, u, body.title, body.description ?? '', body.date ?? now.slice(0, 10), body.category ?? '', body.icon ?? 'award', now,
    );
    if (body.links) syncLinks(db, u, 'achievement', aid, body.links);
    logActivity(db, u, 'achievement', aid, 'created');
    const row = db.prepare('SELECT * FROM achievements WHERE id = ?').get(aid) as Record<string, unknown>;
    res.status(201).json({ item: mapAchievement(db, row, true) });
  });

  r.patch('/:id', (req, res) => {
    const u = uid(req);
    const body = achievementInput.parse(req.body);
    const cur = db.prepare('SELECT id FROM achievements WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Achievement not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const set = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };
    if (body.title !== undefined) set('title', body.title);
    if (body.description !== undefined) set('description', body.description);
    if (body.date !== undefined) set('date', body.date);
    if (body.category !== undefined) set('category', body.category);
    if (body.icon !== undefined) set('icon', body.icon);
    if (sets.length) db.prepare(`UPDATE achievements SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...args, req.params.id, u);
    if (body.links !== undefined) syncLinks(db, u, 'achievement', req.params.id, body.links);
    const row = db.prepare('SELECT * FROM achievements WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapAchievement(db, row, true) });
  });

  r.delete('/:id', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM achievements WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Achievement not found');
    db.prepare('DELETE FROM achievements WHERE id = ? AND user_id = ?').run(req.params.id, u);
    deleteItemRelations(db, u, 'achievement', req.params.id);
    res.json({ ok: true });
  });

  return r;
}

// ================================================================ WISHLIST

const wishInput = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(10000).optional(),
  url: z.string().max(2000).optional(),
  price: z.number().min(0).max(10_000_000).nullable().optional(),
  currency: z.string().max(8).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  category: z.string().max(60).optional(),
  kind: z.enum(['product', 'experience']).optional(),
  status: z.enum(['wanted', 'planned', 'acquired', 'dropped']).optional(),
  purchasedAt: z.string().regex(DATE_RE).nullable().optional(),
  notes: z.string().max(10000).optional(),
  links: z.array(z.object({ type: z.string(), id: z.string(), kind: z.string().optional() })).optional(),
});

function mapWish(db: DB, row: Record<string, unknown>, full = false) {
  const base = {
    id: row.id as string,
    name: row.name as string,
    description: row.description as string,
    url: row.url as string,
    price: (row.price as number | null) ?? null,
    currency: row.currency as string,
    priority: row.priority as string,
    category: row.category as string,
    kind: row.kind as string,
    status: row.status as string,
    purchasedAt: (row.purchased_at as string | null) ?? null,
    notes: row.notes as string,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
  if (!full) return base;
  return { ...base, links: getRelations(db, row.user_id as string, 'wishlist', base.id), attachments: attachmentsFor(db, 'wishlist', base.id) };
}

export function wishlistRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/', (req, res) => {
    const u = uid(req);
    const where = ['user_id = ?'];
    const args: unknown[] = [u];
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    if (q) { where.push(`(lower(name) LIKE ? OR lower(description) LIKE ? OR lower(category) LIKE ?)`); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    if (status) { where.push('status = ?'); args.push(status); }
    const rows = db.prepare(`SELECT * FROM wishlist_items WHERE ${where.join(' AND ')} ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, updated_at DESC`).all(...args) as Record<string, unknown>[];
    res.json({ items: rows.map((row) => mapWish(db, row)), total: rows.length });
  });

  r.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM wishlist_items WHERE id = ? AND user_id = ?').get(req.params.id, uid(req)) as Record<string, unknown> | undefined;
    if (!row) throw new HttpError(404, 'Item not found');
    res.json({ item: mapWish(db, row, true) });
  });

  r.post('/', (req, res) => {
    const u = uid(req);
    const body = wishInput.parse(req.body);
    if (!body.name) throw new HttpError(400, 'An item needs a name');
    const wid = id();
    const now = nowIso();
    const status = body.status ?? 'wanted';
    db.prepare(
      `INSERT INTO wishlist_items (id, user_id, name, description, url, price, currency, priority, category, kind, status, purchased_at, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      wid, u, body.name, body.description ?? '', body.url ?? '', body.price ?? null, body.currency || 'EUR',
      body.priority ?? 'medium', body.category ?? '', body.kind ?? 'product', status,
      body.purchasedAt ?? (status === 'acquired' ? now.slice(0, 10) : null), body.notes ?? '', now, now,
    );
    if (body.links) syncLinks(db, u, 'wishlist', wid, body.links);
    logActivity(db, u, 'wishlist', wid, 'created');
    const row = db.prepare('SELECT * FROM wishlist_items WHERE id = ?').get(wid) as Record<string, unknown>;
    res.status(201).json({ item: mapWish(db, row, true) });
  });

  r.patch('/:id', (req, res) => {
    const u = uid(req);
    const body = wishInput.parse(req.body);
    const cur = db.prepare('SELECT * FROM wishlist_items WHERE id = ? AND user_id = ?').get(req.params.id, u) as Record<string, unknown> | undefined;
    if (!cur) throw new HttpError(404, 'Item not found');
    const sets: string[] = [];
    const args: unknown[] = [];
    const set = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };
    if (body.name !== undefined) set('name', body.name);
    if (body.description !== undefined) set('description', body.description);
    if (body.url !== undefined) set('url', body.url);
    if (body.price !== undefined) set('price', body.price);
    if (body.currency !== undefined) set('currency', body.currency || 'EUR');
    if (body.priority !== undefined) set('priority', body.priority);
    if (body.category !== undefined) set('category', body.category);
    if (body.kind !== undefined) set('kind', body.kind);
    if (body.purchasedAt !== undefined) set('purchased_at', body.purchasedAt);
    if (body.notes !== undefined) set('notes', body.notes);
    if (body.status !== undefined) {
      set('status', body.status);
      if (body.status === 'acquired' && !cur.purchased_at && body.purchasedAt === undefined) set('purchased_at', nowIso().slice(0, 10));
    }
    set('updated_at', nowIso());
    db.prepare(`UPDATE wishlist_items SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).run(...args, req.params.id, u);
    if (body.links !== undefined) syncLinks(db, u, 'wishlist', req.params.id, body.links);
    const row = db.prepare('SELECT * FROM wishlist_items WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ item: mapWish(db, row, true) });
  });

  r.delete('/:id', (req, res) => {
    const u = uid(req);
    const cur = db.prepare('SELECT id FROM wishlist_items WHERE id = ? AND user_id = ?').get(req.params.id, u);
    if (!cur) throw new HttpError(404, 'Item not found');
    db.prepare('DELETE FROM wishlist_items WHERE id = ? AND user_id = ?').run(req.params.id, u);
    deleteItemRelations(db, u, 'wishlist', req.params.id);
    res.json({ ok: true });
  });

  return r;
}
