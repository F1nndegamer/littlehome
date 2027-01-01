/** Configurable automations and settings storage. */
import type { DB } from './db.js';
import { id, nowIso, parseJson } from './util.js';
import { addRelation, getTags } from './core.js';

export interface ReminderSettings {
  morningEnabled: boolean;
  morningTime: string;
  eveningEnabled: boolean;
  eveningTime: string;
  weeklyEnabled: boolean;
  weeklyTime: string;
}

export const DEFAULT_REMINDERS: ReminderSettings = {
  morningEnabled: false,
  morningTime: '08:00',
  eveningEnabled: false,
  eveningTime: '21:00',
  weeklyEnabled: false,
  weeklyTime: '17:00',
};

export interface AutomationSettings {
  autoAchievements: boolean;
  autoCompleteGoals: boolean;
  autoArchiveDays: number;
  autoLinkSuggestions: boolean;
  dailySummary: boolean;
  weeklySummary: boolean;
}

export const DEFAULT_SETTINGS: Record<string, unknown> = {
  automation: {
    autoAchievements: true,
    autoCompleteGoals: true,
    autoArchiveDays: 0,
    autoLinkSuggestions: true,
    dailySummary: true,
    weeklySummary: true,
  } satisfies AutomationSettings,
  journal: { dailyCheckin: false, weeklyCheckin: false },
  ai: { enabled: false, baseUrl: '', apiKey: '', model: '' },
  aiPrivacy: { excludedModules: [], journalFollowups: true, journalIdeas: true },
  calendar: { showTasks: true },
  reflections: {},
  reminders: { ...DEFAULT_REMINDERS },
};

export function getSetting<T>(db: DB, userId: string, key: string): T {
  const row = db.prepare('SELECT value FROM settings WHERE user_id = ? AND key = ?').get(userId, key) as
    | { value: string }
    | undefined;
  const fallback = DEFAULT_SETTINGS[key] as T;
  const stored = row ? parseJson<Partial<T> | undefined>(row.value, undefined) : undefined;
  if (stored && typeof stored === 'object' && !Array.isArray(stored) && fallback && typeof fallback === 'object' && !Array.isArray(fallback)) {
    return { ...(fallback as object), ...(stored as object) } as T;
  }
  return (stored ?? fallback) as T;
}

export function setSetting(db: DB, userId: string, key: string, value: unknown): void {
  db.prepare('INSERT INTO settings (user_id, key, value) VALUES (?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value').run(
    userId,
    key,
    JSON.stringify(value),
  );
}

export function allSettings(db: DB, userId: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_SETTINGS)) out[key] = getSetting(db, userId, key);
  return out;
}

export function autoAchievement(
  db: DB,
  userId: string,
  input: { title: string; description: string; category: string; icon?: string; goalId?: string; projectId?: string },
): string | null {
  // Never invent a duplicate for the same goal/project.
  if (input.goalId) {
    const existing = db
      .prepare(
        `SELECT a.id FROM achievements a JOIN relations r ON r.target_type = 'achievement' AND r.target_id = a.id
         WHERE a.user_id = ? AND a.source = 'auto' AND r.source_type = 'goal' AND r.source_id = ?`,
      )
      .get(userId, input.goalId);
    if (existing) return null;
  }
  const aid = id();
  const now = nowIso();
  db.prepare(
    `INSERT INTO achievements (id, user_id, title, description, date, category, icon, source, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'auto', ?)`,
  ).run(aid, userId, input.title, input.description, now.slice(0, 10), input.category, input.icon ?? 'award', now);
  if (input.goalId) addRelation(db, userId, 'goal', input.goalId, 'achievement', aid, 'awarded');
  if (input.projectId) addRelation(db, userId, 'project', input.projectId, 'achievement', aid, 'awarded');
  return aid;
}

/**
 * Recompute derived progress for a goal and apply the configured automations.
 * Returns the stored goal row fields (progress, status, completed_at).
 */
export function recomputeGoal(db: DB, userId: string, goalId: string): void {
  const goal = db.prepare('SELECT * FROM goals WHERE id = ? AND user_id = ?').get(goalId, userId) as
    | Record<string, unknown>
    | undefined;
  if (!goal) return;
  const automation = getSetting<AutomationSettings>(db, userId, 'automation');
  let progress = Number(goal.progress ?? 0);
  if (goal.progress_mode === 'milestones') {
    const m = db
      .prepare('SELECT COUNT(*) AS total, COALESCE(SUM(completed), 0) AS done FROM milestones WHERE goal_id = ?')
      .get(goalId) as { total: number; done: number };
    if (m.total > 0) progress = Math.round((m.done / m.total) * 100);
  } else if (goal.progress_mode === 'tasks') {
    const t = db
      .prepare(
        `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END), 0) AS done
         FROM tasks t JOIN relations r ON r.source_type = 'task' AND r.source_id = t.id
           AND r.target_type = 'goal' AND r.target_id = ? AND r.user_id = ?`,
      )
      .get(goalId, userId) as { total: number; done: number };
    if (t.total > 0) progress = Math.round((t.done / t.total) * 100);
  }
  progress = Math.max(0, Math.min(100, progress));

  let status = String(goal.status);
  let completedAt = goal.completed_at as string | null;
  if (automation.autoCompleteGoals && status === 'active' && progress >= 100) {
    status = 'completed';
    completedAt = nowIso();
    db.prepare('UPDATE goals SET progress = ?, status = ?, completed_at = ?, updated_at = ? WHERE id = ?').run(
      progress, status, completedAt, nowIso(), goalId,
    );
    if (automation.autoAchievements) {
      autoAchievement(db, userId, {
        title: `Completed goal: ${String(goal.title)}`,
        description: 'Awarded automatically when this goal reached 100%.',
        category: 'Goals',
        icon: 'trophy',
        goalId,
      });
    }
  } else {
    db.prepare('UPDATE goals SET progress = ?, updated_at = ? WHERE id = ?').run(progress, nowIso(), goalId);
  }
}

/** Optional periodic archive of done tasks / completed projects older than N days. */
export function runAutoArchive(db: DB, userId: string): number {
  const automation = getSetting<AutomationSettings>(db, userId, 'automation');
  const days = Number(automation.autoArchiveDays || 0);
  if (!Number.isFinite(days) || days <= 0) return 0;
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  const res = db
    .prepare(
      `UPDATE projects SET archived_at = ? WHERE user_id = ? AND archived_at IS NULL
       AND status = 'completed' AND updated_at < ?`,
    )
    .run(nowIso(), userId, cutoff);
  return res.changes;
}

export function tagsOf(db: DB, itemType: string, itemId: string): string[] {
  return getTags(db, itemType, itemId);
}
