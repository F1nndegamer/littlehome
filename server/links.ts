/** Cross-module link helpers: outgoing link sync and attachment listing. */
import { Router } from 'express';
import type { DB } from './db.js';
import type { AuthedRequest } from './auth.js';
import { ITEM_TYPES, addRelation, clearRelationsFor, getRelations, summarizeItem, type ItemSummaryView } from './core.js';
import { id as newId, nowIso, HttpError } from './util.js';

export interface LinkInput {
  type: string;
  id: string;
  kind?: string;
}

/**
 * Replace the outgoing links of one item with the given list. Incoming links
 * (created from the other side) are kept only if they are re-supplied, so the
 * relation stays symmetric from the user's point of view.
 */
export function syncLinks(db: DB, userId: string, sourceType: string, sourceId: string, links: unknown): void {
  if (!Array.isArray(links)) return;
  const wanted = new Map<string, LinkInput>();
  for (const raw of links) {
    if (!raw || typeof raw !== 'object') continue;
    const l = raw as Record<string, unknown>;
    if (typeof l.type !== 'string' || typeof l.id !== 'string') continue;
    if (!ITEM_TYPES.includes(l.type as never)) continue;
    if (!l.id) continue;
    const kind = typeof l.kind === 'string' && l.kind ? l.kind.slice(0, 40) : 'related';
    wanted.set(`${l.type}:${l.id}:${kind}`, { type: l.type, id: l.id, kind });
  }
  const existing = db
    .prepare(
      `SELECT id, target_type, target_id, kind FROM relations
       WHERE user_id = ? AND source_type = ? AND source_id = ?`,
    )
    .all(userId, sourceType, sourceId) as { id: string; target_type: string; target_id: string; kind: string }[];
  const keep = new Set<string>();
  for (const w of wanted.values()) keep.add(`${w.type}:${w.id}:${w.kind ?? 'related'}`);
  for (const e of existing) {
    const key = `${e.target_type}:${e.target_id}:${e.kind}`;
    if (!keep.has(key)) {
      db.prepare('DELETE FROM relations WHERE id = ?').run(e.id);
    }
  }
  for (const w of wanted.values()) {
    addRelation(db, userId, sourceType, sourceId, w.type, w.id, w.kind ?? 'related');
  }
}

export function deleteItemRelations(db: DB, userId: string, itemType: string, itemId: string): void {
  db.prepare(
    `DELETE FROM relations WHERE user_id = ? AND ((source_type = ? AND source_id = ?) OR (target_type = ? AND target_id = ?))`,
  ).run(userId, itemType, itemId, itemType, itemId);
  db.prepare(
    `DELETE FROM taggings WHERE item_type = ? AND item_id = ?
     OR tag_id IN (SELECT id FROM tags WHERE user_id = ? AND name = '__none__')`,
  ).run(itemType, itemId, userId);
}

export function attachmentsFor(db: DB, itemType: string, itemId: string) {
  return (
    db
      .prepare(
        `SELECT id, item_type, item_id, filename, mime, size, created_at FROM attachments
         WHERE item_type = ? AND item_id = ? ORDER BY created_at`,
      )
      .all(itemType, itemId) as Record<string, unknown>[]
  ).map((a) => ({
    id: a.id as string,
    itemType: a.item_type as string,
    itemId: a.item_id as string,
    filename: a.filename as string,
    mime: a.mime as string,
    size: a.size as number,
    url: `/api/files/${a.id}`,
    createdAt: a.created_at as string,
  }));
}

export function linksRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/', (req, res) => {
    const type = String(req.query.type ?? '');
    const itemId = String(req.query.id ?? '');
    if (!ITEM_TYPES.includes(type as never) || !itemId) throw new HttpError(400, 'type and id are required');
    res.json({ links: getRelations(db, uid(req), type, itemId) });
  });

  r.post('/', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const { sourceType, sourceId, targetType, targetId, kind } = body;
    if (
      typeof sourceType !== 'string' || typeof sourceId !== 'string' ||
      typeof targetType !== 'string' || typeof targetId !== 'string'
    ) {
      throw new HttpError(400, 'source and target are required');
    }
    if (!ITEM_TYPES.includes(sourceType as never) || !ITEM_TYPES.includes(targetType as never)) {
      throw new HttpError(400, 'Unknown item type');
    }
    const a = summarizeItem(db, sourceType, sourceId);
    const b = summarizeItem(db, targetType, targetId);
    if (!a || !b) throw new HttpError(404, 'Item not found');
    addRelation(
      db,
      uid(req),
      sourceType,
      sourceId,
      targetType,
      targetId,
      typeof kind === 'string' && kind ? kind.slice(0, 40) : 'related',
    );
    res.status(201).json({ links: getRelations(db, uid(req), sourceType, sourceId) });
  });

  r.delete('/:id', (req, res) => {
    const found = db.prepare('SELECT id FROM relations WHERE id = ? AND user_id = ?').get(req.params.id, uid(req));
    if (!found) throw new HttpError(404, 'Link not found');
    db.prepare('DELETE FROM relations WHERE id = ? AND user_id = ?').run(req.params.id, uid(req));
    res.json({ ok: true });
  });

  /** Search items to link to (type optional -> all types). */
  r.get('/picker', (req, res) => {
    const type = typeof req.query.type === 'string' ? req.query.type : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const excludeId = typeof req.query.excludeId === 'string' ? req.query.excludeId : '';
    const results: ItemSummaryView[] = [];
    const types = type && ITEM_TYPES.includes(type as never) ? [type] : ITEM_TYPES.filter((t) => t !== 'event');
    for (const t of types) {
      const rows = pickerRows(db, uid(req), t, q);
      for (const row of rows) {
        if (t === type && row.id === excludeId) continue;
        results.push(row);
      }
    }
    res.json({ items: results.slice(0, 60) });
  });

  r.post('/log', (req, res) => {
    const { itemType, itemId, action } = req.body as Record<string, unknown>;
    if (typeof itemType !== 'string' || typeof itemId !== 'string' || typeof action !== 'string') {
      throw new HttpError(400, 'itemType, itemId and action are required');
    }
    db.prepare('INSERT INTO activity_log (user_id, item_type, item_id, action, created_at) VALUES (?, ?, ?, ?, ?)').run(
      uid(req), itemType, itemId, action.slice(0, 40), nowIso(),
    );
    res.status(201).json({ ok: true });
  });

  return r;
}

export function pickerRows(db: DB, userId: string, type: string, q: string): ItemSummaryView[] {
  const like = `%${q}%`;
  const map = (rows: Record<string, unknown>[]): ItemSummaryView[] =>
    rows.map((row) => ({
      type,
      id: row.id as string,
      title: String(row.title ?? '(untitled)'),
      subtitle: row.subtitle ? String(row.subtitle) : undefined,
    }));
  switch (type) {
    case 'journal':
      return map(db.prepare(
        `SELECT id, COALESCE(NULLIF(title,''), '(untitled entry)') AS title, entry_date AS subtitle
         FROM journal_entries WHERE user_id = ? AND archived_at IS NULL AND lower(COALESCE(title,'') || ' ' || content_text) LIKE ?
         ORDER BY entry_date DESC LIMIT 15`).all(userId, like) as Record<string, unknown>[]);
    case 'goal':
      return map(db.prepare(
        `SELECT id, title, CASE WHEN resolution_year IS NOT NULL THEN 'Resolution ' || resolution_year ELSE type END AS subtitle
         FROM goals WHERE user_id = ? AND lower(title) LIKE ? ORDER BY created_at DESC LIMIT 15`).all(userId, like) as Record<string, unknown>[]);
    case 'project':
      return map(db.prepare(
        `SELECT id, name AS title, status AS subtitle FROM projects WHERE user_id = ? AND lower(name) LIKE ? ORDER BY created_at DESC LIMIT 15`).all(userId, like) as Record<string, unknown>[]);
    case 'task':
      return map(db.prepare(
        `SELECT id, title, status AS subtitle FROM tasks WHERE user_id = ? AND lower(title) LIKE ? ORDER BY created_at DESC LIMIT 15`).all(userId, like) as Record<string, unknown>[]);
    case 'habit':
      return map(db.prepare(
        `SELECT id, name AS title, frequency AS subtitle FROM habits WHERE user_id = ? AND lower(name) LIKE ? ORDER BY created_at DESC LIMIT 15`).all(userId, like) as Record<string, unknown>[]);
    case 'memory':
      return map(db.prepare(
        `SELECT id, title, date || COALESCE(' · ' || NULLIF(location,''), '') AS subtitle FROM memories WHERE user_id = ? AND lower(title || ' ' || description) LIKE ? ORDER BY date DESC LIMIT 15`).all(userId, like) as Record<string, unknown>[]);
    case 'achievement':
      return map(db.prepare(
        `SELECT id, title, date AS subtitle FROM achievements WHERE user_id = ? AND lower(title) LIKE ? ORDER BY date DESC LIMIT 15`).all(userId, like) as Record<string, unknown>[]);
    case 'note':
      return map(db.prepare(
        `SELECT id, title, category AS subtitle FROM notes WHERE user_id = ? AND lower(title || ' ' || content) LIKE ? ORDER BY updated_at DESC LIMIT 15`).all(userId, like) as Record<string, unknown>[]);
    case 'book':
      return map(db.prepare(
        `SELECT id, title, COALESCE(NULLIF(author,''), status) AS subtitle FROM books WHERE user_id = ? AND lower(title || ' ' || author) LIKE ? ORDER BY created_at DESC LIMIT 15`).all(userId, like) as Record<string, unknown>[]);
    case 'person':
      return map(db.prepare(
        `SELECT id, name AS title, COALESCE(relationship, 'person') AS subtitle FROM people WHERE user_id = ? AND lower(name) LIKE ? ORDER BY name LIMIT 15`).all(userId, like) as Record<string, unknown>[]);
    case 'wishlist':
      return map(db.prepare(
        `SELECT id, name AS title, status AS subtitle FROM wishlist_items WHERE user_id = ? AND lower(name) LIKE ? ORDER BY created_at DESC LIMIT 15`).all(userId, like) as Record<string, unknown>[]);
    case 'time':
      return map(db.prepare(
        `SELECT e.id, COALESCE(NULLIF(e.title, ''), c.name) AS title, e.entry_date AS subtitle
         FROM time_entries e JOIN time_categories c ON c.id = e.category_id
         WHERE e.user_id = ? AND lower(COALESCE(e.title, '') || ' ' || e.description || ' ' || c.name) LIKE ?
         ORDER BY e.entry_date DESC LIMIT 15`).all(userId, like) as Record<string, unknown>[]);
    default:
      return [];
  }
}

export { clearRelationsFor };
