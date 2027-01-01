/**
 * Shared personal-context retrieval.
 *
 * Finds the few records that are relevant to a question and returns them with
 * reference ids (S1, S2 …). It only reads the modules the user allows in the
 * AI privacy settings. Sealed future letters are never part of this layer.
 */
import type { DB } from './db.js';
import { allowedModules, type ContextModule } from './ai.js';
import { addDaysKey, todayInTz } from './focus.js';

export interface SourceRef {
  ref: string;
  type: ContextModule;
  id: string;
  title: string;
  subtitle: string;
  date: string | null;
  snippet: string;
  score: number;
}

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
];

const STOPWORDS = new Set([
  'what', 'was', 'were', 'when', 'where', 'who', 'why', 'how', 'did', 'do', 'does', 'have', 'has', 'had', 'my', 'i', 'me',
  'the', 'a', 'an', 'on', 'in', 'at', 'about', 'of', 'to', 'for', 'and', 'or', 'with', 'that', 'this', 'these', 'those',
  'it', 'its', 'is', 'are', 'am', 'be', 'been', 'being', 'last', 'year', 'month', 'week', 'day', 'today', 'yesterday',
  'beginning', 'start', 'early', 'mention', 'mentioned', 'write', 'wrote', 'written', 'anything', 'something', 'there',
  'from', 'by', 'as', 'but', 'not', 'so', 'if', 'then', 'than', 'can', 'could', 'would', 'should', 'will', 'just', 'get',
  'got', 'go', 'went', 'still', 'ever', 'never', 'most', 'main', 'some', 'any', 'all', 'more', 'into', 'out', 'up', 'down',
]);

const STEMS: Record<string, string> = {
  working: 'work', worked: 'work', works: 'work',
  reading: 'read', books: 'books',
  writing: 'writ', written: 'writ', writes: 'writ',
  struggling: 'struggl', struggled: 'struggl',
  finishing: 'finish', finished: 'finish', unfinished: 'finish',
  goals: 'goal', resolutions: 'resolution', projects: 'project', tasks: 'task', notes: 'note', memories: 'memory',
  habits: 'habit', people: 'person', friends: 'person', achievements: 'achievement', ideas: 'idea',
};

export interface QueryIntent {
  from?: string;
  to?: string;
  /** MM-DD for "on this day" queries. */
  monthDay?: string;
  onThisDayYear?: string;
  keywords: string[];
  modules: Set<ContextModule>;
  special?: 'unfinished';
  label?: string;
  /** True when the question itself names a time period; module hints are then ignored. */
  explicitDate?: boolean;
}

function monthRange(year: number, monthIndex: number): { from: string; to: string } {
  const from = `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;
  const last = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return { from, to: `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(last).padStart(2, '0')}` };
}

function isoWeekStart(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

/** Turn a natural-language question into date ranges, module hints and search keywords. */
export function parseIntent(question: string, today: string): QueryIntent {
  const q = question.toLowerCase();
  const year = Number(today.slice(0, 4));
  const intent: QueryIntent = { keywords: [], modules: new Set() };
  intent.explicitDate = /\b(?:on this day|last year|this year|beginning of the year|start of the year|last month|this month|last week|this week|yesterday|today)\b|\bin\s+(?:19|20)\d{2}\b/.test(q) || new RegExp(`\\b(${MONTHS.join('|')})\\b`).test(q);

  const hint = (mods: ContextModule[], re: RegExp) => {
    if (intent.explicitDate) return;
    if (re.test(q)) mods.forEach((m) => intent.modules.add(m));
  };
  hint(['books'], /\bbooks?\b|\bread(?:ing)?\b|\bauthor\b/);
  hint(['goals', 'projects'], /\bgoals?\b|\bresolutions?\b/);
  hint(['projects'], /\bprojects?\b/);
  hint(['tasks'], /\btasks?\b|\bto-?do\b|\bunfinished\b|\boverdue\b/);
  hint(['notes'], /\bnotes?\b|\bideas?\b/);
  hint(['memories'], /\bmemor(?:y|ies)\b|\bphotos?\b/);
  hint(['habits'], /\bhabits?\b/);
  hint(['time'], /\btime\b|\bfocus(?:ed)?\b|\bcod(?:ing|ed)\b|\bhours?\b/);
  hint(['journal'], /\bjournal(?:ed|ing)?\b|\bwrote\b|\bwrite\b|\bwrit(?:ing)?\b|\bmentioned\b|\bmention\b/);
  hint(['people'], /\bpeople\b|\bpersons?\b|\bfriends?\b|\bfamily\b/);
  hint(['achievements'], /\bachievements?\b/);

  const setRange = (from: string, to: string, label: string) => {
    intent.from = from;
    intent.to = to;
    intent.label = label;
  };

  // "on this day" (this year's month-day, usually previous years)
  const otd = q.match(/\bon this day\b/);
  if (otd) {
    intent.monthDay = today.slice(5);
    const y = q.match(/\b(20\d{2})\b/);
    if (y) intent.onThisDayYear = y[1];
    else if (!/last year/.test(q)) intent.onThisDayYear = undefined; // all earlier years
  } else if (/\blast year\b/.test(q)) {
    const y = year - 1;
    setRange(`${y}-01-01`, `${y}-12-31`, String(y));
  } else if (/\bthis year\b/.test(q)) {
    setRange(`${year}-01-01`, `${year}-12-31`, String(year));
  } else {
    const begin = q.match(/\b(?:beginning|start|early)(?: of the year| of)?\s*(20\d{2})?\b/);
    const explicitYear = q.match(/\bin\s+(20\d{2})\b/);
    const monthMatch = q.match(new RegExp(`\\b(${MONTHS.join('|')})\\b(?:\\s+(20\\d{2}))?`));
    if (begin && /year/.test(q)) {
      const y = begin[1] ? Number(begin[1]) : year;
      setRange(`${y}-01-01`, `${y}-03-31`, `start of ${y}`);
    } else if (monthMatch) {
      const mi = MONTHS.indexOf(monthMatch[1]);
      const y = monthMatch[2] ? Number(monthMatch[2]) : year;
      const r = monthRange(y, mi);
      setRange(r.from, r.to, `${monthMatch[1][0].toUpperCase()}${monthMatch[1].slice(1)} ${y}`);
    } else if (explicitYear) {
      setRange(`${explicitYear[1]}-01-01`, `${explicitYear[1]}-12-31`, explicitYear[1]);
    } else if (/\blast month\b/.test(q)) {
      const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() - 1);
      const r = monthRange(d.getUTCFullYear(), d.getUTCMonth());
      setRange(r.from, r.to, 'last month');
    } else if (/\bthis month\b/.test(q)) {
      const r = monthRange(year, Number(today.slice(5, 7)) - 1);
      setRange(r.from, r.to, 'this month');
    } else if (/\blast week\b/.test(q)) {
      const ws = addDaysKey(isoWeekStart(today), -7);
      setRange(ws, addDaysKey(ws, 6), 'last week');
    } else if (/\bthis week\b/.test(q)) {
      const ws = isoWeekStart(today);
      setRange(ws, addDaysKey(ws, 6), 'this week');
    } else if (/\byesterday\b/.test(q)) {
      const y = addDaysKey(today, -1);
      setRange(y, y, 'yesterday');
    }
  }

  if (/\bstruggl(?:ing|ed)?\b|\bunfinished\b|\bnot finish(?:ed)?\b|\bstuck\b|\bprocrastinat/.test(q)) {
    intent.special = 'unfinished';
    ['task', 'project', 'goal'].forEach((m) => intent.modules.add(m as ContextModule));
  }

  // Keywords: meaningful words from the question, minus stopwords and date words.
  const cleaned = q
    .replace(/\b(?:on this day|last year|this year|last month|this month|last week|this week|yesterday|today|beginning of the year|start of the year|early)\b/g, ' ')
    .replace(new RegExp(`\\b(?:${MONTHS.join('|')})\\b`, 'g'), ' ')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ');
  const words = cleaned.replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  for (const w of words) {
    if (w.length < 3 || STOPWORDS.has(w)) continue;
    const stem = STEMS[w] ?? w;
    if (seen.has(stem)) continue;
    seen.add(stem);
    intent.keywords.push(stem);
  }
  // Do not search for the word "book"/"books" as keyword when the question is clearly about the reading list.
  if (intent.modules.size === 1 && intent.modules.has('books')) {
    intent.keywords = intent.keywords.filter((k) => k !== 'books' && k !== 'read');
  }
  return intent;
}

interface Row {
  id: string;
  title: string;
  date: string | null;
  text: string;
  subtitle: string;
}

function trimText(s: string, max = 260): string {
  const clean = String(s ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

function rowsForModule(db: DB, userId: string, mod: ContextModule): Row[] {
  switch (mod) {
    case 'journal':
      return (db.prepare(
        `SELECT id, COALESCE(NULLIF(title,''), '(untitled entry)') AS title, entry_date AS date, content_text AS text, '' AS subtitle
         FROM journal_entries WHERE user_id = ? AND archived_at IS NULL AND is_draft = 0
         ORDER BY entry_date DESC, created_at DESC LIMIT 300`,
      ).all(userId) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: String(r.title ?? ''), date: (r.date as string) ?? null, text: String(r.text ?? ''), subtitle: r.date ? String(r.date) : '' }));
    case 'notes':
      return (db.prepare(
        `SELECT id, title, substr(updated_at,1,10) AS date, content AS text, category AS subtitle
         FROM notes WHERE user_id = ? AND archived_at IS NULL ORDER BY updated_at DESC LIMIT 200`,
      ).all(userId) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: String(r.title ?? ''), date: (r.date as string) ?? null, text: String(r.text ?? ''), subtitle: `note · ${String(r.subtitle || 'note')}` }));
    case 'projects':
      return (db.prepare(
        `SELECT id, name AS title, substr(updated_at,1,10) AS date, description AS text, status AS subtitle
         FROM projects WHERE user_id = ? AND archived_at IS NULL ORDER BY updated_at DESC LIMIT 200`,
      ).all(userId) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: String(r.title ?? ''), date: (r.date as string) ?? null, text: String(r.text ?? ''), subtitle: `project · ${String(r.subtitle)}` }));
    case 'tasks':
      return (db.prepare(
        `SELECT t.id, t.title, substr(COALESCE(t.completed_at, t.due_date, t.created_at),1,10) AS date,
                t.description AS text, t.status || CASE WHEN p.name IS NOT NULL THEN ' · ' || p.name ELSE '' END AS subtitle
         FROM tasks t LEFT JOIN projects p ON p.id = t.project_id WHERE t.user_id = ? ORDER BY t.created_at DESC LIMIT 300`,
      ).all(userId) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: String(r.title ?? ''), date: (r.date as string) ?? null, text: String(r.text ?? ''), subtitle: `task · ${String(r.subtitle)}` }));
    case 'goals':
      return (db.prepare(
        `SELECT id, title, substr(COALESCE(completed_at, target_date, updated_at),1,10) AS date,
                description AS text, type || ' · ' || status || ' · ' || progress || '%' AS subtitle
         FROM goals WHERE user_id = ? AND archived_at IS NULL ORDER BY updated_at DESC LIMIT 200`,
      ).all(userId) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: String(r.title ?? ''), date: (r.date as string) ?? null, text: String(r.text ?? ''), subtitle: `goal · ${String(r.subtitle)}` }));
    case 'habits':
      return (db.prepare(
        `SELECT h.id, h.name AS title, substr(h.updated_at,1,10) AS date, h.description AS text,
                h.frequency || ' · ' || (SELECT COUNT(*) FROM habit_logs l WHERE l.habit_id = h.id) || ' check-ins' AS subtitle
         FROM habits h WHERE h.user_id = ? AND h.archived_at IS NULL ORDER BY h.updated_at DESC LIMIT 100`,
      ).all(userId) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: String(r.title ?? ''), date: (r.date as string) ?? null, text: String(r.text ?? ''), subtitle: `habit · ${String(r.subtitle)}` }));
    case 'memories':
      return (db.prepare(
        `SELECT id, title, date, description || CASE WHEN location <> '' THEN ' (' || location || ')' ELSE '' END AS text,
                CASE WHEN location <> '' THEN 'memory · ' || location ELSE 'memory' END AS subtitle
         FROM memories WHERE user_id = ? ORDER BY date DESC LIMIT 200`,
      ).all(userId) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: String(r.title ?? ''), date: (r.date as string) ?? null, text: String(r.text ?? ''), subtitle: String(r.subtitle) }));
    case 'books':
      return (db.prepare(
        `SELECT id, title, substr(COALESCE(finished_at, started_at, updated_at),1,10) AS date,
                COALESCE(author,'') || ' ' || COALESCE(description,'') || ' ' || review AS text, status || CASE WHEN author <> '' THEN ' · ' || author ELSE '' END AS subtitle
         FROM books WHERE user_id = ? ORDER BY updated_at DESC LIMIT 200`,
      ).all(userId) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: String(r.title ?? ''), date: (r.date as string) ?? null, text: String(r.text ?? ''), subtitle: `book · ${String(r.subtitle)}` }));
    case 'people':
      return (db.prepare(
        `SELECT id, name AS title, substr(updated_at,1,10) AS date, description || ' ' || notes || ' ' || contact AS text,
                COALESCE(NULLIF(relationship,''), 'person') AS subtitle
         FROM people WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100`,
      ).all(userId) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: String(r.title ?? ''), date: (r.date as string) ?? null, text: String(r.text ?? ''), subtitle: `person · ${String(r.subtitle)}` }));
    case 'achievements':
      return (db.prepare(
        `SELECT id, title, date, description AS text, COALESCE(NULLIF(category,''),'achievement') AS subtitle
         FROM achievements WHERE user_id = ? ORDER BY date DESC LIMIT 100`,
      ).all(userId) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: String(r.title ?? ''), date: (r.date as string) ?? null, text: String(r.text ?? ''), subtitle: `achievement · ${String(r.subtitle)}` }));
    case 'time':
      return (db.prepare(
        `SELECT t.id, COALESCE(NULLIF(t.title,''), c.name) AS title, t.entry_date AS date,
                t.description AS text, c.name || ' · ' || ROUND(t.duration_seconds / 60.0) || ' min · ' || t.source AS subtitle
         FROM time_entries t JOIN time_categories c ON c.id = t.category_id WHERE t.user_id = ? ORDER BY t.entry_date DESC LIMIT 300`,
      ).all(userId) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: String(r.title ?? ''), date: (r.date as string) ?? null, text: String(r.text ?? ''), subtitle: `time · ${String(r.subtitle)}` }));
    case 'wishlist':
    default:
      return (db.prepare(
        `SELECT id, name AS title, substr(created_at,1,10) AS date, description || ' ' || notes AS text, status AS subtitle
         FROM wishlist_items WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`,
      ).all(userId) as Record<string, unknown>[]).map((r) => ({ id: r.id as string, title: String(r.title ?? ''), date: (r.date as string) ?? null, text: String(r.text ?? ''), subtitle: `wishlist · ${String(r.subtitle)}` }));
  }
}

export interface RetrieveOptions {
  today?: string;
  limit?: number;
  modules?: ContextModule[];
  intent?: QueryIntent;
}

/**
 * Retrieve and rank relevant records for a question. Only records from allowed modules
 * are read. Returns sources with stable refs S1..Sn (best first).
 */
export function retrieveContext(db: DB, userId: string, question: string, opts: RetrieveOptions = {}): SourceRef[] {
  const today = opts.today ?? todayInTz();
  const intent = opts.intent ?? parseIntent(question, today);
  const mods = opts.modules ?? allowedModules(db, userId);
  const limit = opts.limit ?? 14;
  const scored: Omit<SourceRef, 'ref'>[] = [];

  for (const mod of mods) {
    const rows = rowsForModule(db, userId, mod);
    for (const row of rows) {
      const hay = `${row.title} ${row.text}`.toLowerCase();
      let score = 0;

      // "On this day": keep only matching month-day in an earlier year.
      if (intent.monthDay) {
        if (!row.date || row.date.slice(5, 10) !== intent.monthDay) continue;
        if (intent.onThisDayYear && !row.date.startsWith(intent.onThisDayYear)) continue;
        if (!intent.onThisDayYear && Number(row.date.slice(0, 4)) >= Number(today.slice(0, 4))) continue;
        score += 3;
      }

      // Date range filter.
      if (intent.from && intent.to) {
        const d = row.date ?? '';
        if (d && (d < intent.from || d > intent.to)) continue;
        if (d) score += 3;
      }

      const hits = intent.keywords.filter((k) => hay.includes(k));
      if (hits.length > 0) {
        hits.forEach((k) => {
          score += row.title.toLowerCase().includes(k) ? 3 : 1.5;
        });
      } else if (!(intent.from && intent.to) && !intent.monthDay && !intent.special) {
        // Without a date range or special intent, a record must match a keyword.
        continue;
      } else if (intent.keywords.length > 0 && !intent.modules.has(mod)) {
        // A date range is active: keep range items even if the keywords are absent.
        score += 0.5;
      }

      if (intent.modules.has(mod)) score += intent.special === 'unfinished' ? 1.5 : 2;
      if (intent.special === 'unfinished') {
        if (mod === 'tasks' && row.subtitle.includes('done')) continue;
        if (mod === 'goals' && row.subtitle.includes('completed')) continue;
        if (mod === 'projects' && !row.subtitle.includes('active')) continue;
        score += 2;
      }
      if (score <= 0) continue;

      scored.push({
        type: mod,
        id: row.id,
        title: row.title,
        subtitle: row.subtitle,
        date: row.date,
        snippet: trimText(row.text || row.title),
        score,
      });
    }
  }

  // Stable sort: score first, newer date as tiebreaker.
  scored.sort((a, b) => b.score - a.score || String(b.date ?? '').localeCompare(String(a.date ?? '')));
  // Keep at most 5 per module so one module cannot crowd out the rest.
  const perModule = new Map<string, number>();
  const picked: Omit<SourceRef, 'ref'>[] = [];
  for (const item of scored) {
    const n = perModule.get(item.type) ?? 0;
    if (n >= 5) continue;
    perModule.set(item.type, n + 1);
    picked.push(item);
    if (picked.length >= limit) break;
  }
  return picked.map((item, i) => ({ ...item, ref: `S${i + 1}` }));
}

/** Format retrieved records for the model prompt. Truncates each snippet. */
export function formatSourcesForPrompt(sources: SourceRef[]): string {
  if (sources.length === 0) return '(no matching records found)';
  return sources
    .map((s) => `[${s.ref}] ${s.type} · ${s.date ?? 'no date'} · "${trimText(s.title, 140)}"\n${trimText(s.snippet, 320)}`)
    .join('\n\n');
}

/** Safe shape returned to the browser (no internal scores needed, but kept for "why"). */
export function publicSources(sources: SourceRef[]) {
  return sources.map((s) => ({
    ref: s.ref, type: s.type, id: s.id, title: s.title, subtitle: s.subtitle, date: s.date, snippet: s.snippet,
  }));
}

export function citedRefsFromText(text: string): string[] {
  const found = new Set<string>();
  const re = /\[(S\d+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) found.add(m[1]);
  return [...found];
}
