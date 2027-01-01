/** Shared cross-module logic: tags, relations, item summaries and search. */
import type { DB } from './db.js';
import { id, nowIso, parseJson } from './util.js';

export type ItemType =
  | 'journal'
  | 'goal'
  | 'project'
  | 'task'
  | 'habit'
  | 'memory'
  | 'achievement'
  | 'note'
  | 'book'
  | 'person'
  | 'wishlist'
  | 'event'
  | 'time';

export const ITEM_TYPES: ItemType[] = [
  'journal',
  'goal',
  'project',
  'task',
  'habit',
  'memory',
  'achievement',
  'note',
  'book',
  'person',
  'wishlist',
  'event',
  'time',
];

// ------------------------------------------------------------------ tags

export function getTags(db: DB, itemType: string, itemId: string): string[] {
  return (
    db
      .prepare(
        `SELECT t.name FROM taggings g JOIN tags t ON t.id = g.tag_id
         WHERE g.item_type = ? AND g.item_id = ? ORDER BY t.name`,
      )
      .all(itemType, itemId) as { name: string }[]
  ).map((r) => r.name);
}

export function setTags(db: DB, userId: string, itemType: string, itemId: string, names: unknown): string[] {
  const list: string[] = Array.isArray(names)
    ? [...new Set(names.filter((n): n is string => typeof n === 'string').map((n) => n.trim()).filter(Boolean).map((n) => n.slice(0, 40)))]
    : [];
  db.prepare('DELETE FROM taggings WHERE item_type = ? AND item_id = ?').run(itemType, itemId);
  for (const name of list) {
    let row = db.prepare('SELECT id FROM tags WHERE user_id = ? AND name = ?').get(userId, name) as
      | { id: string }
      | undefined;
    if (!row) {
      row = { id: id() };
      db.prepare('INSERT INTO tags (id, user_id, name) VALUES (?, ?, ?)').run(row.id, userId, name);
    }
    db.prepare('INSERT OR IGNORE INTO taggings (tag_id, item_type, item_id) VALUES (?, ?, ?)').run(
      row.id,
      itemType,
      itemId,
    );
  }
  return list;
}

export function allTags(db: DB, userId: string): { name: string; count: number }[] {
  return db
    .prepare(
      `SELECT t.name AS name, COUNT(g.item_id) AS count FROM tags t
       JOIN taggings g ON g.tag_id = t.id WHERE t.user_id = ? GROUP BY t.id ORDER BY t.name`,
    )
    .all(userId) as { name: string; count: number }[];
}

// -------------------------------------------------------------- relations

export function addRelation(
  db: DB,
  userId: string,
  sourceType: string,
  sourceId: string,
  targetType: string,
  targetId: string,
  kind = 'related',
): void {
  if (sourceType === targetType && sourceId === targetId) return;
  db.prepare(
    `INSERT OR IGNORE INTO relations (id, user_id, source_type, source_id, target_type, target_id, kind, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id(), userId, sourceType, sourceId, targetType, targetId, kind, nowIso());
}

export function removeRelationById(db: DB, userId: string, relationId: string): boolean {
  const r = db.prepare('DELETE FROM relations WHERE id = ? AND user_id = ?').run(relationId, userId);
  return r.changes > 0;
}

export function removeRelation(
  db: DB,
  sourceType: string,
  sourceId: string,
  targetType: string,
  targetId: string,
  kind = 'related',
): void {
  db.prepare(
    `DELETE FROM relations WHERE source_type = ? AND source_id = ? AND target_type = ? AND target_id = ? AND kind = ?`,
  ).run(sourceType, sourceId, targetType, targetId, kind);
}

export function clearRelationsFor(db: DB, itemType: string, itemId: string): void {
  db.prepare(
    `DELETE FROM relations WHERE (source_type = ? AND source_id = ?) OR (target_type = ? AND target_id = ?)`,
  ).run(itemType, itemId, itemType, itemId);
}

export interface RelationView {
  relationId: string;
  kind: string;
  direction: 'outgoing' | 'incoming';
  item: ItemSummaryView;
}

export interface ItemSummaryView {
  type: string;
  id: string;
  title: string;
  subtitle?: string;
  meta?: Record<string, unknown>;
  missing?: boolean;
}

export function summarizeItem(db: DB, type: string, itemId: string): ItemSummaryView | null {
  const q = (sql: string) => db.prepare(sql).get(itemId) as Record<string, unknown> | undefined;
  switch (type) {
    case 'journal': {
      const r = q('SELECT id, title, entry_date, content_text, is_draft FROM journal_entries WHERE id = ?');
      if (!r) return null;
      return {
        type,
        id: r.id as string,
        title: (r.title as string) || '(untitled entry)',
        subtitle: r.entry_date as string,
        meta: { excerpt: String(r.content_text ?? '').slice(0, 140), is_draft: !!r.is_draft },
      };
    }
    case 'goal': {
      const r = q('SELECT id, title, type, status, progress, resolution_year FROM goals WHERE id = ?');
      if (!r) return null;
      return {
        type,
        id: r.id as string,
        title: r.title as string,
        subtitle: r.resolution_year ? `Resolution ${r.resolution_year}` : String(r.type),
        meta: { status: r.status, progress: r.progress },
      };
    }
    case 'project': {
      const r = q('SELECT id, name, status, color FROM projects WHERE id = ?');
      if (!r) return null;
      return { type, id: r.id as string, title: r.name as string, subtitle: r.status as string, meta: { color: r.color } };
    }
    case 'task': {
      const r = q('SELECT id, title, status, priority, due_date, project_id FROM tasks WHERE id = ?');
      if (!r) return null;
      return {
        type,
        id: r.id as string,
        title: r.title as string,
        subtitle: r.due_date ? `Due ${String(r.due_date).slice(0, 10)}` : String(r.status),
        meta: { status: r.status, priority: r.priority, project_id: r.project_id },
      };
    }
    case 'habit': {
      const r = q('SELECT id, name, frequency FROM habits WHERE id = ?');
      if (!r) return null;
      return { type, id: r.id as string, title: r.name as string, subtitle: r.frequency as string };
    }
    case 'memory': {
      const r = q('SELECT id, title, date, location FROM memories WHERE id = ?');
      if (!r) return null;
      return {
        type,
        id: r.id as string,
        title: r.title as string,
        subtitle: [r.date, r.location].filter(Boolean).join(' · '),
      };
    }
    case 'achievement': {
      const r = q('SELECT id, title, date, category FROM achievements WHERE id = ?');
      if (!r) return null;
      return { type, id: r.id as string, title: r.title as string, subtitle: [r.date, r.category].filter(Boolean).join(' · ') };
    }
    case 'note': {
      const r = q('SELECT id, title, category, content FROM notes WHERE id = ?');
      if (!r) return null;
      return {
        type,
        id: r.id as string,
        title: r.title as string,
        subtitle: r.category as string,
        meta: { excerpt: String(r.content ?? '').slice(0, 140) },
      };
    }
    case 'book': {
      const r = q('SELECT id, title, author, status FROM books WHERE id = ?');
      if (!r) return null;
      return { type, id: r.id as string, title: r.title as string, subtitle: [r.author, r.status].filter(Boolean).join(' · ') };
    }
    case 'person': {
      const r = q('SELECT id, name, relationship FROM people WHERE id = ?');
      if (!r) return null;
      return { type, id: r.id as string, title: r.name as string, subtitle: (r.relationship as string) || 'person' };
    }
    case 'wishlist': {
      const r = q('SELECT id, name, status, price FROM wishlist_items WHERE id = ?');
      if (!r) return null;
      return { type, id: r.id as string, title: r.name as string, subtitle: r.status as string, meta: { price: r.price } };
    }
    case 'time': {
      const r = db
        .prepare(
          `SELECT e.id, e.title, e.entry_date, e.duration_seconds, e.source, c.name AS category_name
           FROM time_entries e LEFT JOIN time_categories c ON c.id = e.category_id WHERE e.id = ?`,
        )
        .get(itemId) as Record<string, unknown> | undefined;
      if (!r) return null;
      const mins = Math.round(Number(r.duration_seconds ?? 0) / 60);
      return {
        type,
        id: r.id as string,
        title: (r.title as string) || (r.category_name as string) || '(time session)',
        subtitle: `${String(r.entry_date)} · ${mins} min · ${String(r.source)}`,
        meta: { source: r.source, durationSeconds: r.duration_seconds, entryDate: r.entry_date },
      };
    }
    default:
      return null;
  }
}

export function getRelations(db: DB, userId: string, type: string, itemId: string): RelationView[] {
  const rows = db
    .prepare(
      `SELECT * FROM relations WHERE user_id = ?
       AND ((source_type = ? AND source_id = ?) OR (target_type = ? AND target_id = ?))`,
    )
    .all(userId, type, itemId, type, itemId) as Record<string, unknown>[];
  const out: RelationView[] = [];
  for (const r of rows) {
    const outgoing = r.source_type === type && r.source_id === itemId;
    const otherType = (outgoing ? r.target_type : r.source_type) as string;
    const otherId = (outgoing ? r.target_id : r.source_id) as string;
    const item = summarizeItem(db, otherType, otherId);
    if (!item) continue;
    out.push({
      relationId: r.id as string,
      kind: r.kind as string,
      direction: outgoing ? 'outgoing' : 'incoming',
      item,
    });
  }
  return out;
}

/** Store which external calendar events are linked to internal items. */
export function logActivity(db: DB, userId: string, itemType: string, itemId: string, action: string): void {
  db.prepare('INSERT INTO activity_log (user_id, item_type, item_id, action, created_at) VALUES (?, ?, ?, ?, ?)').run(
    userId,
    itemType,
    itemId,
    action,
    nowIso(),
  );
}

export function getLinkedIds(
  db: DB,
  userId: string,
  sourceType: string,
  sourceId: string,
  targetType: string,
): string[] {
  const rows = db
    .prepare(
      `SELECT target_id AS id FROM relations WHERE user_id = ? AND source_type = ? AND source_id = ? AND target_type = ?
       UNION
       SELECT source_id AS id FROM relations WHERE user_id = ? AND target_type = ? AND target_id = ? AND source_type = ?`,
    )
    .all(userId, sourceType, sourceId, targetType, userId, sourceType, sourceId, targetType) as { id: string }[];
  return rows.map((r) => r.id);
}

export function parseJsonArray(raw: unknown): string[] {
  const v = parseJson<unknown>(raw, []);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}
