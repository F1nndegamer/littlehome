/**
 * Import memories from ChatGPT, one section at a time.
 *
 * The user copies a section prompt into ChatGPT, pastes the reply here, checks
 * the parsed items, and only then imports them. The prompt asks ChatGPT to
 * report only facts it actually knows, and the parser drops anything that does
 * not fit the section shape. Nothing is written before the user confirms.
 */
import { Router } from 'express';
import { z } from 'zod';
import type { DB } from './db.js';
import type { AuthedRequest } from './auth.js';
import { id, nowIso, HttpError } from './util.js';
import { aiConfig, callAi } from './ai.js';
import { logActivity } from './core.js';
import { sanitizeMarkdown, sanitizeRichText, htmlToText } from './sanitize.js';

const RULES = `You are helping me move what you remember about me into my personal LittleHome app.

Use ONLY facts that you actually know about me from our past conversations and from your saved memories about me.
Rules:
- Do not guess, invent, assume or complete any detail.
- Do not use general knowledge, common examples or typical habits of other people.
- Do not add suggestions, plans, advice or opinions of your own. Keep only things I said, did, plan or feel.
- Leave out every field you do not know. Use null for a single value you do not know.
- If you know nothing for this section, return {"items": []}.
- Reply with JSON only. Put no text before or after the JSON.`;

export type SectionId =
  | 'journal' | 'goals' | 'resolutions' | 'projects' | 'tasks' | 'habits'
  | 'notes' | 'books' | 'people' | 'memories' | 'achievements' | 'wishlist';

interface SectionDef {
  id: SectionId;
  label: string;
  description: string;
  prompt: string;
  table: string;
  keyField: 'title' | 'name';
  normalize: (raw: unknown) => Record<string, unknown> | null;
  dedupe: (db: DB, userId: string, item: Record<string, unknown>) => boolean;
  insert: (db: DB, userId: string, item: Record<string, unknown>, now: string) => void;
}

// ---------------------------------------------------------------- helpers

function str(v: unknown, max = 2000): string {
  if (typeof v === 'string') return v.trim().slice(0, max);
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function isoDate(v: unknown): string {
  const s = str(v, 40);
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (!m) return '';
  const d = new Date(`${m[1]}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== m[1]) return '';
  return m[1];
}

function pick<T extends string>(v: unknown, allowed: readonly T[]): T | '' {
  const s = str(v, 40).toLowerCase();
  return (allowed as readonly string[]).includes(s) ? (s as T) : '';
}

function intIn(v: unknown, min: number, max: number): number | null {
  const n = num(v);
  if (n === null) return null;
  const r = Math.round(n);
  return r >= min && r <= max ? r : null;
}

function textToHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const paras = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  return sanitizeRichText(paras);
}

/** Drop empty values so the preview and the database only show known fields. */
function compact(item: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(item)) {
    if (v === '' || v === null || v === undefined) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = v;
  }
  return out;
}

function existsByTitle(table: string, column: 'title' | 'name', db: DB, userId: string, value: string): boolean {
  const row = db
    .prepare(`SELECT id FROM ${table} WHERE user_id = ? AND lower(${column}) = lower(?) LIMIT 1`)
    .get(userId, value);
  return !!row;
}

// --------------------------------------------------------------- sections

export const SECTIONS: SectionDef[] = [
  {
    id: 'journal',
    label: 'Journal',
    description: 'Things you told ChatGPT about your days, feelings or events.',
    table: 'journal_entries',
    keyField: 'title',
    prompt: `${RULES}

Section: Journal entries.

Return this exact shape:
{"items":[{"title":"short title","date":"YYYY-MM-DD or null","content":"what I told you happened, in plain text","mood":1-5 or null}]}

Field notes:
- "date" is the day the event happened, only if I said it or it is clear from the conversation.
- "mood" is only if I clearly said how I felt (1 = very low, 5 = very good). Otherwise null.
- Do not make up a title if I did not write about an event. A short factual title is fine.`,
    normalize(raw) {
      const o = (raw ?? {}) as Record<string, unknown>;
      const title = str(o.title ?? o.name, 300);
      const content = str(o.content ?? o.description ?? o.text, 20000);
      if (!title && !content) return null;
      return compact({
        title: title || 'ChatGPT memory',
        date: isoDate(o.date ?? o.entryDate),
        content,
        mood: intIn(o.mood, 1, 5),
      });
    },
    dedupe(db, userId, item) {
      return existsByTitle('journal_entries', 'title', db, userId, String(item.title));
    },
    insert(db, userId, item, now) {
      const html = textToHtml(String(item.content ?? ''));
      const entryId = id();
      db.prepare(
        `INSERT INTO journal_entries (id, user_id, title, content_html, content_text, entry_date, mode, mood, is_draft, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'free', ?, 0, ?, ?)`,
      ).run(entryId, userId, String(item.title), html, htmlToText(html), String(item.date ?? now.slice(0, 10)), item.mood ?? null, now, now);
      logActivity(db, userId, 'journal', entryId, 'created');
    },
  },
  {
    id: 'goals',
    label: 'Goals',
    description: 'Short or long term goals you talked about.',
    table: 'goals',
    keyField: 'title',
    prompt: `${RULES}

Section: Goals (short-term or long-term goals, not New Year's resolutions).

Return this exact shape:
{"items":[{"title":"goal","description":"details I gave","category":"area of life or null","targetDate":"YYYY-MM-DD or null","milestones":[{"title":"step I mentioned"}]}]}

Field notes:
- Only include goals I actually said I want to reach. Do not turn wishes or ideas into goals.
- "milestones" only if I named steps. Otherwise use [].
- "type" is not needed here.`,
    normalize(raw) {
      const o = (raw ?? {}) as Record<string, unknown>;
      const title = str(o.title ?? o.name, 200);
      if (!title) return null;
      const msRaw = Array.isArray(o.milestones) ? o.milestones : [];
      const milestones = msRaw
        .map((m) => (typeof m === 'string' ? { title: str(m, 200) } : { title: str((m as Record<string, unknown>)?.title, 200) }))
        .filter((m) => m.title)
        .slice(0, 30);
      return compact({
        title,
        description: str(o.description, 20000),
        category: str(o.category, 60),
        targetDate: isoDate(o.targetDate ?? o.target_date),
        milestones,
      });
    },
    dedupe(db, userId, item) {
      return existsByTitle('goals', 'title', db, userId, String(item.title));
    },
    insert(db, userId, item, now) {
      const gid = id();
      const milestones = (item.milestones as { title: string }[] | undefined) ?? [];
      db.prepare(
        `INSERT INTO goals (id, user_id, title, description, type, category, status, progress, progress_mode, target_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'short', ?, 'active', 0, ?, ?, ?, ?)`,
      ).run(gid, userId, String(item.title), String(item.description ?? ''), String(item.category ?? ''), milestones.length ? 'milestones' : 'manual', item.targetDate ?? null, now, now);
      const stmt = db.prepare('INSERT INTO milestones (id, goal_id, title, sort_order) VALUES (?, ?, ?, ?)');
      milestones.forEach((m, i) => stmt.run(id(), gid, m.title, i));
      logActivity(db, userId, 'goal', gid, 'created');
    },
  },
  {
    id: 'resolutions',
    label: 'Resolutions',
    description: 'New Year resolutions you made for a specific year.',
    table: 'goals',
    keyField: 'title',
    prompt: `${RULES}

Section: New Year's resolutions.

Return this exact shape:
{"items":[{"title":"resolution","description":"details I gave","year":2026 or null}]}

Field notes:
- Only include resolutions I said I made for a New Year. Do not include general goals.
- "year" is the year the resolution is for, only if I said it. Otherwise null.`,
    normalize(raw) {
      const o = (raw ?? {}) as Record<string, unknown>;
      const title = str(o.title ?? o.name, 200);
      if (!title) return null;
      return compact({
        title,
        description: str(o.description, 20000),
        year: intIn(o.year ?? o.resolutionYear, 1900, 2200),
      });
    },
    dedupe(db, userId, item) {
      return existsByTitle('goals', 'title', db, userId, String(item.title));
    },
    insert(db, userId, item, now) {
      const gid = id();
      const year = (item.year as number | undefined) ?? new Date().getFullYear();
      db.prepare(
        `INSERT INTO goals (id, user_id, title, description, type, category, status, progress, progress_mode, resolution_year, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'resolution', '', 'active', 0, 'manual', ?, ?, ?)`,
      ).run(gid, userId, String(item.title), String(item.description ?? ''), year, now, now);
      logActivity(db, userId, 'goal', gid, 'created');
    },
  },
  {
    id: 'projects',
    label: 'Projects',
    description: 'Things you are building, organising or making.',
    table: 'projects',
    keyField: 'name',
    prompt: `${RULES}

Section: Projects (things I am making, building or organising).

Return this exact shape:
{"items":[{"name":"project name","description":"details I gave"}]}

Field notes:
- Only include projects I actually said I am working on or planning. Do not include small one-step tasks.`,
    normalize(raw) {
      const o = (raw ?? {}) as Record<string, unknown>;
      const name = str(o.name ?? o.title, 200);
      if (!name) return null;
      return compact({ name, description: str(o.description, 20000) });
    },
    dedupe(db, userId, item) {
      return existsByTitle('projects', 'name', db, userId, String(item.name));
    },
    insert(db, userId, item, now) {
      const pid = id();
      db.prepare(
        `INSERT INTO projects (id, user_id, name, description, color, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'sage', 'active', ?, ?)`,
      ).run(pid, userId, String(item.name), String(item.description ?? ''), now, now);
      logActivity(db, userId, 'project', pid, 'created');
    },
  },
  {
    id: 'tasks',
    label: 'Tasks',
    description: 'Concrete actions you said you need to do.',
    table: 'tasks',
    keyField: 'title',
    prompt: `${RULES}

Section: Tasks (concrete actions I said I need to do).

Return this exact shape:
{"items":[{"title":"task","description":"details I gave","priority":"low|medium|high or null","dueDate":"YYYY-MM-DD or null"}]}

Field notes:
- Only include tasks I actually said I need or plan to do. Do not invent steps for my goals.
- "priority" only if I said it matters a lot or is urgent. Otherwise null.
- "dueDate" only if I gave a date. Otherwise null.`,
    normalize(raw) {
      const o = (raw ?? {}) as Record<string, unknown>;
      const title = str(o.title ?? o.name, 200);
      if (!title) return null;
      return compact({
        title,
        description: str(o.description, 3000),
        priority: pick(o.priority, ['low', 'medium', 'high'] as const),
        dueDate: isoDate(o.dueDate ?? o.due_date),
      });
    },
    dedupe(db, userId, item) {
      return existsByTitle('tasks', 'title', db, userId, String(item.title));
    },
    insert(db, userId, item, now) {
      const tid = id();
      db.prepare(
        `INSERT INTO tasks (id, user_id, title, description, status, priority, due_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'todo', ?, ?, ?, ?)`,
      ).run(tid, userId, String(item.title), String(item.description ?? ''), String(item.priority || 'medium'), item.dueDate ?? null, now, now);
      logActivity(db, userId, 'task', tid, 'created');
    },
  },
  {
    id: 'habits',
    label: 'Habits',
    description: 'Habits or routines you said you keep or want to keep.',
    table: 'habits',
    keyField: 'name',
    prompt: `${RULES}

Section: Habits (routines I do or said I want to do regularly).

Return this exact shape:
{"items":[{"name":"habit","description":"details I gave","frequency":"daily|weekly|custom or null","targetPerPeriod":number or null}]}

Field notes:
- Only include habits I actually said I do or want to build. Do not suggest healthy habits.
- "frequency" only if I said how often. "targetPerPeriod" is times per day or week, only if I gave a number.`,
    normalize(raw) {
      const o = (raw ?? {}) as Record<string, unknown>;
      const name = str(o.name ?? o.title, 160);
      if (!name) return null;
      return compact({
        name,
        description: str(o.description, 5000),
        frequency: pick(o.frequency, ['daily', 'weekly', 'custom'] as const),
        targetPerPeriod: intIn(o.targetPerPeriod ?? o.target, 1, 100),
      });
    },
    dedupe(db, userId, item) {
      return existsByTitle('habits', 'name', db, userId, String(item.name));
    },
    insert(db, userId, item, now) {
      const hid = id();
      db.prepare(
        `INSERT INTO habits (id, user_id, name, description, icon, color, frequency, target_per_period, weekdays, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'leaf', 'sage', ?, ?, '[0,1,2,3,4,5,6]', ?, ?)`,
      ).run(hid, userId, String(item.name), String(item.description ?? ''), String(item.frequency || 'daily'), Number(item.targetPerPeriod ?? 1), now, now);
      logActivity(db, userId, 'habit', hid, 'created');
    },
  },
  {
    id: 'notes',
    label: 'Notes',
    description: 'Facts, ideas or things you taught or told ChatGPT to remember.',
    table: 'notes',
    keyField: 'title',
    prompt: `${RULES}

Section: Notes (useful facts, ideas, preferences or things I want to remember).

Return this exact shape:
{"items":[{"title":"short title","content":"the fact or idea, in plain text","category":"note|idea|how-to|reference or null"}]}

Field notes:
- Only include facts or ideas I actually shared. Do not include general knowledge you told me.
- Keep each note about one thing.`,
    normalize(raw) {
      const o = (raw ?? {}) as Record<string, unknown>;
      const title = str(o.title ?? o.name, 200);
      const content = str(o.content ?? o.description ?? o.text, 100000);
      if (!title && !content) return null;
      return compact({
        title: title || 'Untitled',
        content,
        category: pick(o.category, ['note', 'idea', 'how-to', 'reference'] as const),
      });
    },
    dedupe(db, userId, item) {
      return existsByTitle('notes', 'title', db, userId, String(item.title));
    },
    insert(db, userId, item, now) {
      const nid = id();
      db.prepare(
        `INSERT INTO notes (id, user_id, title, content, category, pinned, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
      ).run(nid, userId, String(item.title), sanitizeMarkdown(String(item.content ?? '')), String(item.category || 'note'), now, now);
      logActivity(db, userId, 'note', nid, 'created');
    },
  },
  {
    id: 'books',
    label: 'Reading',
    description: 'Books you said you read, are reading or want to read.',
    table: 'books',
    keyField: 'title',
    prompt: `${RULES}

Section: Books (books I read, am reading or want to read).

Return this exact shape:
{"items":[{"title":"book title","author":"author or null","status":"want|reading|finished or null","rating":1-5 or null,"review":"what I said about it or null"}]}

Field notes:
- Only include books I mentioned in connection with myself. Do not add books you recommended unless I said I want to read them.
- "status" only if I said it. "rating" only if I gave one out of five.`,
    normalize(raw) {
      const o = (raw ?? {}) as Record<string, unknown>;
      const title = str(o.title ?? o.name, 300);
      if (!title) return null;
      return compact({
        title,
        author: str(o.author, 200),
        status: pick(o.status, ['want', 'reading', 'finished', 'abandoned'] as const),
        rating: intIn(o.rating, 1, 5),
        review: str(o.review, 30000),
      });
    },
    dedupe(db, userId, item) {
      return existsByTitle('books', 'title', db, userId, String(item.title));
    },
    insert(db, userId, item, now) {
      const bid = id();
      const status = String(item.status || 'want');
      db.prepare(
        `INSERT INTO books (id, user_id, title, author, status, rating, review, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(bid, userId, String(item.title), String(item.author ?? ''), status, item.rating ?? null, String(item.review ?? ''), now, now);
      logActivity(db, userId, 'book', bid, 'created');
    },
  },
  {
    id: 'people',
    label: 'People',
    description: 'People in your life that you told ChatGPT about.',
    table: 'people',
    keyField: 'name',
    prompt: `${RULES}

Section: People (important people in my life).

Return this exact shape:
{"items":[{"name":"person's name","relationship":"how they relate to me or null","description":"facts I told you about them"}]}

Field notes:
- Only include real people I told you about. Do not include public figures or anyone I did not mention.
- Use the name I used for them.`,
    normalize(raw) {
      const o = (raw ?? {}) as Record<string, unknown>;
      const name = str(o.name ?? o.title, 160);
      if (!name) return null;
      return compact({
        name,
        relationship: str(o.relationship, 120),
        description: str(o.description, 10000),
      });
    },
    dedupe(db, userId, item) {
      return existsByTitle('people', 'name', db, userId, String(item.name));
    },
    insert(db, userId, item, now) {
      const pid = id();
      db.prepare(
        `INSERT INTO people (id, user_id, name, relationship, description, notes, contact, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, '', '{}', ?, ?)`,
      ).run(pid, userId, String(item.name), String(item.relationship ?? ''), String(item.description ?? ''), now, now);
      logActivity(db, userId, 'person', pid, 'created');
    },
  },
  {
    id: 'memories',
    label: 'Memories',
    description: 'Events or moments from your life that you shared.',
    table: 'memories',
    keyField: 'title',
    prompt: `${RULES}

Section: Memories (events or moments from my life).

Return this exact shape:
{"items":[{"title":"short title","description":"what happened, from what I told you","date":"YYYY-MM-DD or null","location":"place or null"}]}

Field notes:
- Only include events I actually told you about. Do not include things you only guessed.
- "date" only if I gave a date or it is clearly known from the conversation. Otherwise null.
- "location" only if I said where. Otherwise null.`,
    normalize(raw) {
      const o = (raw ?? {}) as Record<string, unknown>;
      const title = str(o.title ?? o.name, 200);
      if (!title) return null;
      return compact({
        title,
        description: str(o.description, 30000),
        date: isoDate(o.date),
        location: str(o.location, 200),
      });
    },
    dedupe(db, userId, item) {
      return existsByTitle('memories', 'title', db, userId, String(item.title));
    },
    insert(db, userId, item, now) {
      const mid = id();
      db.prepare(
        `INSERT INTO memories (id, user_id, title, description, date, location, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(mid, userId, String(item.title), String(item.description ?? ''), String(item.date ?? now.slice(0, 10)), String(item.location ?? ''), now, now);
      logActivity(db, userId, 'memory', mid, 'created');
    },
  },
  {
    id: 'achievements',
    label: 'Achievements',
    description: 'Things you achieved or are proud of that you told ChatGPT.',
    table: 'achievements',
    keyField: 'title',
    prompt: `${RULES}

Section: Achievements (things I achieved or am proud of).

Return this exact shape:
{"items":[{"title":"achievement","description":"details I gave","date":"YYYY-MM-DD or null","category":"area of life or null"}]}

Field notes:
- Only include achievements I said I reached or am proud of. Do not create achievements from my goals that are not done.
- "date" only if I gave one. Otherwise null.`,
    normalize(raw) {
      const o = (raw ?? {}) as Record<string, unknown>;
      const title = str(o.title ?? o.name, 200);
      if (!title) return null;
      return compact({
        title,
        description: str(o.description, 10000),
        date: isoDate(o.date),
        category: str(o.category, 60),
      });
    },
    dedupe(db, userId, item) {
      return existsByTitle('achievements', 'title', db, userId, String(item.title));
    },
    insert(db, userId, item, now) {
      const aid = id();
      db.prepare(
        `INSERT INTO achievements (id, user_id, title, description, date, category, icon, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'award', 'manual', ?)`,
      ).run(aid, userId, String(item.title), String(item.description ?? ''), String(item.date ?? now.slice(0, 10)), String(item.category ?? ''), now);
      logActivity(db, userId, 'achievement', aid, 'created');
    },
  },
  {
    id: 'wishlist',
    label: 'Wishlist',
    description: 'Things you said you want to buy or do.',
    table: 'wishlist_items',
    keyField: 'name',
    prompt: `${RULES}

Section: Wishlist (things I want to buy or experience).

Return this exact shape:
{"items":[{"name":"item or experience","description":"details I gave","priority":"low|medium|high or null","kind":"product|experience or null","price":number or null}]}

Field notes:
- Only include things I actually said I want. Do not add gift ideas or things you think I would like.
- "price" only if I gave a number. Do not look up prices.`,
    normalize(raw) {
      const o = (raw ?? {}) as Record<string, unknown>;
      const name = str(o.name ?? o.title, 200);
      if (!name) return null;
      return compact({
        name,
        description: str(o.description, 5000),
        priority: pick(o.priority, ['low', 'medium', 'high'] as const),
        kind: pick(o.kind, ['product', 'experience'] as const),
        price: num(o.price),
      });
    },
    dedupe(db, userId, item) {
      return existsByTitle('wishlist_items', 'name', db, userId, String(item.name));
    },
    insert(db, userId, item, now) {
      const wid = id();
      db.prepare(
        `INSERT INTO wishlist_items (id, user_id, name, description, url, price, currency, priority, category, kind, status, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, '', ?, 'EUR', ?, '', ?, 'wanted', '', ?, ?)`,
      ).run(wid, userId, String(item.name), String(item.description ?? ''), item.price ?? null, String(item.priority || 'medium'), String(item.kind || 'product'), now, now);
      logActivity(db, userId, 'wishlist', wid, 'created');
    },
  },
];

const SECTION_MAP = new Map(SECTIONS.map((s) => [s.id, s]));

// ------------------------------------------------------------- JSON parsing

/** Pull the first JSON object or array out of a reply, tolerating code fences and short prose. */
export function extractJson(text: string): unknown {
  let cleaned = String(text ?? '').trim();
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) cleaned = fence[1].trim();
  const firstObj = cleaned.indexOf('{');
  const firstArr = cleaned.indexOf('[');
  let start = -1;
  let end = -1;
  if (firstArr >= 0 && (firstObj < 0 || firstArr < firstObj)) {
    start = firstArr;
    end = cleaned.lastIndexOf(']');
  } else if (firstObj >= 0) {
    start = firstObj;
    end = cleaned.lastIndexOf('}');
  }
  if (start < 0 || end <= start) throw new HttpError(400, 'No JSON found in the answer. Copy the whole JSON reply from ChatGPT.');
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as unknown;
  } catch {
    throw new HttpError(400, 'The answer is not valid JSON. Ask ChatGPT to reply with JSON only, then paste it again.');
  }
}

function normalizeSection(section: SectionDef, raw: unknown): { items: Record<string, unknown>[]; skipped: number } {
  const parsed = raw as { items?: unknown } | unknown[] | null;
  const list = Array.isArray(parsed) ? parsed : Array.isArray((parsed as { items?: unknown })?.items) ? ((parsed as { items: unknown[] }).items) : [];
  const items: Record<string, unknown>[] = [];
  let skipped = 0;
  for (const entry of list.slice(0, 200)) {
    const normalized = section.normalize(entry);
    if (!normalized) { skipped++; continue; }
    items.push(normalized);
  }
  return { items, skipped };
}

// ---------------------------------------------------------------- router

const EXISTING_LIMIT = 300;

/** Titles or names already saved in a section, so ChatGPT does not send them again. */
function existingTitles(db: DB, userId: string, section: SectionDef): string[] {
  const rows = db
    .prepare(
      `SELECT ${section.keyField} AS k FROM ${section.table}
       WHERE user_id = ? AND ${section.keyField} IS NOT NULL AND trim(${section.keyField}) != ''
       LIMIT ${EXISTING_LIMIT}`,
    )
    .all(userId) as { k: string }[];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of rows) {
    const text = String(row.k).replace(/\s+/g, ' ').trim().slice(0, 160);
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

/** Add the saved titles to the prompt so ChatGPT leaves them out. */
export function promptFor(db: DB, userId: string, section: SectionDef): string {
  const existing = existingTitles(db, userId, section);
  if (existing.length === 0) return section.prompt;
  return `${section.prompt}\n\nAlready saved in my LittleHome for this section (do NOT include these again, and do NOT include the same event or fact written in other words):\n${existing.map((t) => `- ${t}`).join('\n')}`;
}

export function chatgptImportRouter(db: DB): Router {
  const r = Router();
  const uid = (req: unknown) => (req as AuthedRequest).userId!;

  r.get('/sections', (req, res) => {
    const u = uid(req);
    res.json({
      items: SECTIONS.map((s) => ({
        id: s.id,
        label: s.label,
        description: s.description,
        prompt: promptFor(db, u, s),
      })),
    });
  });

  /** Read a pasted ChatGPT answer. Never writes to the database. */
  r.post('/parse', async (req, res) => {
    const u = uid(req);
    const body = z.object({
      section: z.string(),
      text: z.string().trim().min(2).max(200000),
    }).parse(req.body);
    const section = SECTION_MAP.get(body.section as SectionId);
    if (!section) throw new HttpError(400, 'Unknown section');
    let parsed: unknown;
    try {
      parsed = extractJson(body.text);
    } catch (err) {
      // Only if the AI helper is on: ask it to reshape the reply without adding facts.
      if (!aiConfig(db, u)) throw err;
      const raw = await callAi(db, u, [
        {
          role: 'system',
          content: 'You reshape text into JSON. Use ONLY facts written in the text. Never add, guess or complete any fact. Never create items that are not in the text. Reply with JSON only.',
        },
        {
          role: 'user',
          content: `Target JSON shape: {"items":[ ... ]}\nSection: ${section.label}\nText to reshape:\n${body.text.slice(0, 12000)}`,
        },
      ], { maxTokens: 1500, temperature: 0 });
      parsed = extractJson(raw);
    }
    const result = normalizeSection(section, parsed);
    res.json({ section: section.id, ...result });
  });

  /** Write the items the user selected. Re-checks the shape and skips duplicates. */
  r.post('/commit', (req, res) => {
    const u = uid(req);
    const body = z.object({
      section: z.string(),
      items: z.array(z.unknown()).max(200),
    }).parse(req.body);
    const section = SECTION_MAP.get(body.section as SectionId);
    if (!section) throw new HttpError(400, 'Unknown section');
    if (body.items.length === 0) throw new HttpError(400, 'Choose at least one item to import');
    const now = nowIso();
    let created = 0;
    let duplicates = 0;
    let skipped = 0;
    db.transaction(() => {
      for (const raw of body.items) {
        const item = section.normalize(raw);
        if (!item) { skipped++; continue; }
        const key = String(item[section.keyField] ?? '').trim();
        if (!key) { skipped++; continue; }
        if (section.dedupe(db, u, item)) { duplicates++; continue; }
        section.insert(db, u, item, now);
        created++;
      }
    })();
    res.status(201).json({ section: section.id, created, duplicates, skipped });
  });

  return r;
}
