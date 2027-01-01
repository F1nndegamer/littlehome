/** Private letters to your future self. Sealed until their unlock date. */
import type { DB } from './db.js';
import { id, nowIso, HttpError } from './util.js';
import { todayInTz, addDaysKey, diffDays } from './focus.js';

export interface LetterRow {
  id: string;
  user_id: string;
  title: string;
  content: string;
  unlock_date: string;
  opened_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Sealed means the unlock date is still in the future (local date, Europe/Amsterdam by default). */
export function isSealed(row: Pick<LetterRow, 'unlock_date'>, today: string = todayInTz()): boolean {
  return row.unlock_date > today;
}

/** Public shape. Sealed letters never include content, not even an excerpt. */
export function mapLetter(row: LetterRow, today: string = todayInTz()) {
  const sealed = isSealed(row, today);
  if (sealed) {
    return {
      id: row.id,
      sealed: true,
      title: row.title,
      unlockDate: row.unlock_date,
      daysUntilUnlock: Math.max(0, diffDays(today, row.unlock_date)),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
  return {
    id: row.id,
    sealed: false,
    title: row.title,
    content: row.content,
    unlockDate: row.unlock_date,
    unlockedAt: row.unlock_date,
    openedAt: row.opened_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listLetters(db: DB, userId: string, today: string = todayInTz()) {
  const rows = db.prepare('SELECT * FROM future_letters WHERE user_id = ? ORDER BY unlock_date ASC, created_at DESC').all(userId) as unknown as LetterRow[];
  const mapped = rows.map((r) => mapLetter(r, today));
  // Unlocked letters for the archive: newest unlocked first; sealed next by nearest unlock date.
  const sealed = mapped.filter((l) => l.sealed).sort((a, b) => String(a.unlockDate).localeCompare(String(b.unlockDate)));
  const unlocked = mapped.filter((l) => !l.sealed).sort((a, b) => String(b.unlockDate).localeCompare(String(a.unlockDate)));
  const waiting = unlocked.filter((l) => !l.openedAt);
  return { sealed, unlocked, waitingCount: waiting.length };
}

export function getLetterRow(db: DB, userId: string, letterId: string): LetterRow {
  const row = db.prepare('SELECT * FROM future_letters WHERE id = ? AND user_id = ?').get(letterId, userId) as LetterRow | undefined;
  if (!row) throw new HttpError(404, 'Letter not found');
  return row;
}

export function createLetter(db: DB, userId: string, input: { title: string; content: string; unlockDate: string }, today: string = todayInTz()) {
  if (input.unlockDate <= today) throw new HttpError(400, 'Pick an unlock date in the future to seal this letter');
  const lid = id();
  const now = nowIso();
  db.prepare('INSERT INTO future_letters (id, user_id, title, content, unlock_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    lid, userId, input.title, input.content, input.unlockDate, now, now,
  );
  return mapLetter(getLetterRow(db, userId, lid), today);
}

/** Editing is only possible while the letter is still sealed. */
export function updateLetter(
  db: DB,
  userId: string,
  letterId: string,
  input: { title?: string; content?: string; unlockDate?: string },
  today: string = todayInTz(),
) {
  const row = getLetterRow(db, userId, letterId);
  if (!isSealed(row, today)) throw new HttpError(409, 'This letter is already unlocked and cannot be edited');
  const nextTitle = input.title ?? row.title;
  const nextContent = input.content ?? row.content;
  const nextUnlock = input.unlockDate ?? row.unlock_date;
  if (nextUnlock <= today) throw new HttpError(400, 'Pick an unlock date in the future to keep this letter sealed');
  db.prepare('UPDATE future_letters SET title = ?, content = ?, unlock_date = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
    nextTitle, nextContent, nextUnlock, nowIso(), letterId, userId,
  );
  return mapLetter(getLetterRow(db, userId, letterId), today);
}

export function deleteLetter(db: DB, userId: string, letterId: string): void {
  getLetterRow(db, userId, letterId);
  db.prepare('DELETE FROM future_letters WHERE id = ? AND user_id = ?').run(letterId, userId);
}

/** Mark an unlocked letter as opened (first time the user opens it). Sealed letters are refused. */
export function markLetterOpened(db: DB, userId: string, letterId: string, today: string = todayInTz()) {
  const row = getLetterRow(db, userId, letterId);
  if (isSealed(row, today)) throw new HttpError(409, 'This letter is still sealed');
  if (!row.opened_at) {
    db.prepare('UPDATE future_letters SET opened_at = ? WHERE id = ? AND user_id = ?').run(nowIso(), letterId, userId);
  }
  return mapLetter(getLetterRow(db, userId, letterId), today);
}

/** Small summary for gentle reminders on the dashboard / letters page. */
export function letterReminders(db: DB, userId: string, today: string = todayInTz()) {
  const unlockedWaiting = db.prepare(
    `SELECT id, title, unlock_date FROM future_letters WHERE user_id = ? AND unlock_date <= ? AND opened_at IS NULL ORDER BY unlock_date ASC`,
  ).all(userId, today) as { id: string; title: string; unlock_date: string }[];
  const next = db.prepare(
    `SELECT title, unlock_date FROM future_letters WHERE user_id = ? AND unlock_date > ? ORDER BY unlock_date ASC LIMIT 1`,
  ).get(userId, today) as { title: string; unlock_date: string } | undefined;
  return {
    waiting: unlockedWaiting.map((l) => ({ id: l.id, title: l.title, unlockDate: l.unlock_date })),
    nextSealed: next ? { title: next.title, unlockDate: next.unlock_date, daysUntil: Math.max(0, diffDays(today, next.unlock_date)) } : null,
  };
}

export { addDaysKey };
