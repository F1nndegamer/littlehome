/** Date and display helpers used across the app. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

export function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayKey(): string {
  return toDateKey(new Date());
}

export function parseDateKey(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysKey(key: string, n: number): string {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + n);
  return toDateKey(d);
}

export function formatDate(input: string | null | undefined, style: 'long' | 'medium' | 'short' | 'full' = 'medium'): string {
  if (!input) return '';
  const d = input.length > 10 && input.includes('T') || input.includes(':') ? new Date(input) : parseDateKey(input);
  if (Number.isNaN(d.getTime())) return input;
  const opts: Record<string, Intl.DateTimeFormatOptions> = {
    short: { day: 'numeric', month: 'short' },
    medium: { day: 'numeric', month: 'short', year: 'numeric' },
    long: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
    full: { day: 'numeric', month: 'long', year: 'numeric' },
  };
  return d.toLocaleDateString('en-GB', opts[style]);
}

export function formatDateTime(input: string | null | undefined): string {
  if (!input) return '';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return input;
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

export function formatTime(input: string | Date): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function relativeDay(key: string): string {
  const today = todayKey();
  if (key === today) return 'Today';
  if (key === addDaysKey(today, 1)) return 'Tomorrow';
  if (key === addDaysKey(today, -1)) return 'Yesterday';
  return formatDate(key, 'medium');
}

export function daysUntil(key: string): number {
  const a = parseDateKey(todayKey()).getTime();
  const b = parseDateKey(key.slice(0, 10)).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function dueClass(key: string | null | undefined): string {
  if (!key) return '';
  const d = daysUntil(key);
  if (d < 0) return 'overdue';
  if (d <= 2) return 'due-soon';
  return '';
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function monthName(monthIndex: number): string {
  return new Date(2000, monthIndex, 1).toLocaleDateString('en-GB', { month: 'short' });
}

export function toLocalInput(d: Date): string {
  return `${toDateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(s: string): Date {
  return new Date(s);
}

/** Small data-fetching hook with reload support. */
export function useFetch<T = any>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!!url);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const latest = useRef(url);
  latest.current = url;

  useEffect(() => {
    if (!url) { setData(null); setLoading(false); setError(null); return; }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api<T>(url)
      .then((res) => { if (!cancelled) { setData(res); setError(null); } })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, tick, ...deps]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    const onRefresh = () => setTick((t) => t + 1);
    window.addEventListener('lh:refresh', onRefresh);
    return () => window.removeEventListener('lh:refresh', onRefresh);
  }, []);
  return { data, loading, error, reload, setData };
}

/** Debounced value helper (for search boxes). */
export function useDebounced<T>(value: T, delay = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

export const ITEM_ROUTES: Record<string, (id: string) => string> = {
  journal: (id) => `/journal/${id}`,
  goal: (id) => `/goals?open=${id}`,
  project: (id) => `/projects/${id}`,
  task: (id) => `/tasks?open=${id}`,
  habit: (id) => `/habits?open=${id}`,
  memory: (id) => `/memories?open=${id}`,
  achievement: (id) => `/achievements?open=${id}`,
  note: (id) => `/notes/${id}`,
  book: (id) => `/books?open=${id}`,
  person: (id) => `/people?open=${id}`,
  wishlist: (id) => `/wishlist?open=${id}`,
  time: (id) => `/focus?tab=history&entry=${encodeURIComponent(id)}`,
  journal_entries: (id) => `/journal/${id}`,
  goal_plans: (id) => `/goals?open=${id}`,
  letters: () => '/letters',
  letter: () => '/letters',
  calendar_events: () => '/calendar',
};

export const TYPE_LABELS: Record<string, string> = {
  journal: 'Journal', goal: 'Goal', project: 'Project', task: 'Task', habit: 'Habit', memory: 'Memory',
  achievement: 'Achievement', note: 'Note', book: 'Book', person: 'Person', wishlist: 'Wishlist', event: 'Event', time: 'Time entry',
  journal_entries: 'Journal', journal_followups: 'Journal', notes: 'Note', projects: 'Project', tasks: 'Task', goals: 'Goal', habits: 'Habit',
  memories: 'Memory', achievements: 'Achievement', books: 'Book', people: 'Person', book_quotes: 'Book note', personal_letters: 'Letter', calendar_events: 'Calendar',
};

export function itemRoute(type: string, id: string): string {
  return ITEM_ROUTES[type]?.(id) ?? '/';
}

/** Records returned by AI features use plural module names; the app uses singular keys. */
export function sourceRoute(type: string, id: string): string {
  const singular: Record<string, string> = { notes: 'note', projects: 'project', tasks: 'task', goals: 'goal', habits: 'habit', memories: 'memory', achievements: 'achievement', books: 'book', people: 'person', wishlist: 'wishlist', journal_entries: 'journal', letters: 'letter', calendar_events: 'event' };
  return itemRoute(singular[type] ?? type, id);
}

export function friendlyError(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong';
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';
}
