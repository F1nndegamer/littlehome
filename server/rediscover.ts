/** Gentle personal rediscovery: things worth revisiting, with the reason why. */
import type { DB } from './db.js';
import { todayInTz, addDaysKey, diffDays } from './focus.js';
import { letterReminders } from './letters.js';

export interface RediscoverItem {
  type: string;
  id: string;
  title: string;
  subtitle: string;
  date: string | null;
  reason: string;
  snippet?: string;
}

export interface RediscoverResult {
  today: string;
  onThisDay: RediscoverItem[];
  forgottenNotes: RediscoverItem[];
  inactiveProjects: RediscoverItem[];
  staleGoals: RediscoverItem[];
  relatedIdeas: RediscoverItem[];
  letters: ReturnType<typeof letterReminders>;
}

function daysSince(dateStr: string | null | undefined, today: string): number {
  if (!dateStr) return 0;
  return Math.max(0, diffDays(dateStr.slice(0, 10), today));
}

export function rediscover(db: DB, userId: string, today: string = todayInTz()): RediscoverResult {
  const md = today.slice(5);
  const year = Number(today.slice(0, 4));

  // --- On this day: earlier years, same month-day.
  const onThisDay: RediscoverItem[] = [];
  const jRows = db.prepare(
    `SELECT id, COALESCE(NULLIF(title,''),'(untitled entry)') AS title, entry_date, substr(content_text,1,180) AS excerpt
     FROM journal_entries WHERE user_id = ? AND archived_at IS NULL AND substr(entry_date,6,5) = ? AND substr(entry_date,1,4) < ?
     ORDER BY entry_date DESC LIMIT 3`,
  ).all(userId, md, String(year)) as { id: string; title: string; entry_date: string; excerpt: string }[];
  for (const r of jRows) {
    const yearsAgo = year - Number(r.entry_date.slice(0, 4));
    onThisDay.push({
      type: 'journal', id: r.id, title: r.title, subtitle: r.entry_date, date: r.entry_date,
      reason: `You wrote this on this day ${yearsAgo} year${yearsAgo === 1 ? '' : 's'} ago.`, snippet: r.excerpt,
    });
  }
  const mRows = db.prepare(
    `SELECT id, title, date, location FROM memories WHERE user_id = ? AND substr(date,6,5) = ? AND substr(date,1,4) < ? ORDER BY date DESC LIMIT 2`,
  ).all(userId, md, String(year)) as { id: string; title: string; date: string; location: string }[];
  for (const r of mRows) {
    const yearsAgo = year - Number(r.date.slice(0, 4));
    onThisDay.push({
      type: 'memory', id: r.id, title: r.title, subtitle: [r.date, r.location].filter(Boolean).join(' · '), date: r.date,
      reason: `A memory from this day ${yearsAgo} year${yearsAgo === 1 ? '' : 's'} ago.`,
    });
  }
  const aRows = db.prepare(
    `SELECT id, title, date FROM achievements WHERE user_id = ? AND substr(date,6,5) = ? AND substr(date,1,4) < ? ORDER BY date DESC LIMIT 2`,
  ).all(userId, md, String(year)) as { id: string; title: string; date: string }[];
  for (const r of aRows) {
    const yearsAgo = year - Number(r.date.slice(0, 4));
    onThisDay.push({
      type: 'achievement', id: r.id, title: r.title, subtitle: r.date, date: r.date,
      reason: `Something you marked on this day ${yearsAgo} year${yearsAgo === 1 ? '' : 's'} ago.`,
    });
  }
  // Unlocked letters only (never sealed ones) that were opened/unlocked on this month-day.
  const lRows = db.prepare(
    `SELECT id, title, unlock_date FROM future_letters WHERE user_id = ? AND unlock_date <= ? AND substr(unlock_date,6,5) = ? AND substr(unlock_date,1,4) < ? ORDER BY unlock_date DESC LIMIT 2`,
  ).all(userId, today, md, String(year)) as { id: string; title: string; unlock_date: string }[];
  for (const r of lRows) {
    onThisDay.push({
      type: 'letter', id: r.id, title: r.title, subtitle: `Unlocked ${r.unlock_date}`, date: r.unlock_date,
      reason: 'A letter you wrote to yourself became available on this day.',
    });
  }

  // --- Notes not revisited in a long time (gentle: oldest 3 beyond 90 days).
  const forgottenNotes = (db.prepare(
    `SELECT id, title, category, substr(updated_at,1,10) AS updated FROM notes
     WHERE user_id = ? AND archived_at IS NULL AND substr(updated_at,1,10) <= ? ORDER BY updated_at ASC LIMIT 12`,
  ).all(userId, addDaysKey(today, -90)) as { id: string; title: string; category: string; updated: string }[])
    .slice(0, 3)
    .map((r): RediscoverItem => ({
      type: 'note', id: r.id, title: r.title, subtitle: `${r.category} · last edited ${r.updated}`, date: r.updated,
      reason: `You have not edited this note for ${daysSince(r.updated, today)} days. It may still hold something useful.`,
    }));

  // --- Projects with no activity for a while.
  const inactiveProjects = (db.prepare(
    `SELECT id, name, status, substr(updated_at,1,10) AS updated,
            (SELECT COUNT(*) FROM tasks t WHERE t.project_id = projects.id AND t.status = 'done') AS done_tasks
     FROM projects WHERE user_id = ? AND archived_at IS NULL AND status = 'active' AND substr(updated_at,1,10) <= ?
     ORDER BY updated_at ASC LIMIT 3`,
  ).all(userId, addDaysKey(today, -30)) as { id: string; name: string; updated: string; done_tasks: number }[])
    .map((r): RediscoverItem => ({
      type: 'project', id: r.id, title: r.name, subtitle: `Last activity ${r.updated}`, date: r.updated,
      reason: `No updates for ${daysSince(r.updated, today)} days. A small next step might be enough to pick it up again.`,
    }));

  // --- Goals not reviewed recently.
  const staleGoals = (db.prepare(
    `SELECT id, title, progress, status, substr(updated_at,1,10) AS updated FROM goals
     WHERE user_id = ? AND archived_at IS NULL AND status = 'active' AND substr(updated_at,1,10) <= ?
     ORDER BY updated_at ASC LIMIT 3`,
  ).all(userId, addDaysKey(today, -30)) as { id: string; title: string; progress: number; updated: string }[])
    .map((r): RediscoverItem => ({
      type: 'goal', id: r.id, title: r.title, subtitle: `${r.progress}% · last touched ${r.updated}`, date: r.updated,
      reason: `You have not updated this goal for ${daysSince(r.updated, today)} days. Does it still fit where you are now?`,
    }));

  // --- Older journal entries or notes that relate to what you are working on right now.
  const relatedIdeas: RediscoverItem[] = [];
  const recentProjects = db.prepare(
    `SELECT id, name FROM projects WHERE user_id = ? AND archived_at IS NULL AND status = 'active' ORDER BY updated_at DESC LIMIT 3`,
  ).all(userId) as { id: string; name: string }[];
  for (const p of recentProjects) {
    const token = p.name.trim().toLowerCase();
    if (token.length < 3) continue;
    const rows = db.prepare(
      `SELECT id, COALESCE(NULLIF(title,''),'(untitled entry)') AS title, entry_date, substr(content_text,1,180) AS excerpt
       FROM journal_entries WHERE user_id = ? AND archived_at IS NULL AND entry_date <= ?
         AND lower(COALESCE(title,'') || ' ' || content_text) LIKE ?
       ORDER BY entry_date DESC LIMIT 2`,
    ).all(userId, addDaysKey(today, -14), `%${token}%`) as { id: string; title: string; entry_date: string; excerpt: string }[];
    for (const r of rows) {
      relatedIdeas.push({
        type: 'journal', id: r.id, title: r.title, subtitle: r.entry_date, date: r.entry_date, snippet: r.excerpt,
        reason: `Mentions “${p.name}”, a project you are working on now.`,
      });
    }
    if (relatedIdeas.length >= 4) break;
  }
  if (relatedIdeas.length === 0) {
    const recentTags = db.prepare(
      `SELECT t.name, MAX(j.entry_date) AS last_date FROM tags t
       JOIN taggings g ON g.tag_id = t.id AND g.item_type = 'journal'
       JOIN journal_entries j ON j.id = g.item_id AND j.archived_at IS NULL
       WHERE t.user_id = ? GROUP BY t.id HAVING last_date >= ? ORDER BY last_date DESC LIMIT 3`,
    ).all(userId, addDaysKey(today, -14)) as { name: string }[];
    for (const tag of recentTags) {
      const row = db.prepare(
        `SELECT j.id, COALESCE(NULLIF(j.title,''),'(untitled entry)') AS title, j.entry_date
         FROM journal_entries j JOIN taggings g ON g.item_id = j.id AND g.item_type = 'journal'
         JOIN tags t ON t.id = g.tag_id WHERE t.user_id = ? AND t.name = ? AND j.archived_at IS NULL AND j.entry_date <= ?
         ORDER BY j.entry_date DESC LIMIT 1`,
      ).get(userId, tag.name, addDaysKey(today, -14)) as { id: string; title: string; entry_date: string } | undefined;
      if (row) {
        relatedIdeas.push({
          type: 'journal', id: row.id, title: row.title, subtitle: row.entry_date, date: row.entry_date,
          reason: `Tagged “${tag.name}”, which you have used recently.`,
        });
      }
    }
  }

  return {
    today,
    onThisDay: onThisDay.slice(0, 6),
    forgottenNotes,
    inactiveProjects,
    staleGoals,
    relatedIdeas: relatedIdeas.slice(0, 4),
    letters: letterReminders(db, userId, today),
  };
}
