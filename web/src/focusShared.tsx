/** Shared Focus & Time helpers: formatting, category icons, timer context and project/goal time panels. */
import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from 'react';
import { Link } from 'react-router-dom';
import {
  Code2, BookOpen, Library, Gamepad2, Palette, Dumbbell, Heart, Clock, Briefcase, Music, PenLine,
  Languages, FlaskConical, Leaf, Sparkles, Compass, Play, Lock, type LucideIcon,
} from 'lucide-react';
import { api } from './api';
import { useFetch, formatDate, formatDateTime, relativeDay, todayKey } from './utils';
import { EmptyState, ErrorBanner, Loading, Progress } from './ui';

export const CATEGORY_COLORS = ['sage', 'forest', 'moss', 'clay', 'wood', 'stone', 'gold', 'plum'] as const;
export const CATEGORY_ICON_NAMES = [
  'code', 'book-open', 'library', 'gamepad-2', 'palette', 'dumbbell', 'heart', 'clock',
  'briefcase', 'music', 'pen-line', 'languages', 'flask-conical', 'leaf', 'sparkles', 'compass',
] as const;

const ICON_MAP: Record<string, LucideIcon> = {
  code: Code2, 'book-open': BookOpen, library: Library, 'gamepad-2': Gamepad2, palette: Palette,
  dumbbell: Dumbbell, heart: Heart, clock: Clock, briefcase: Briefcase, music: Music, 'pen-line': PenLine,
  languages: Languages, 'flask-conical': FlaskConical, leaf: Leaf, sparkles: Sparkles, compass: Compass,
};

export function CategoryIcon({ name, size = 16 }: { name?: string | null; size?: number }) {
  const C = ICON_MAP[name ?? 'clock'] ?? Clock;
  return <C size={size} />;
}

export function catColor(color?: string | null): string {
  return `var(--${color && (CATEGORY_COLORS as readonly string[]).includes(color) ? color : 'sage'})`;
}

export function catSoft(color?: string | null): string {
  const map: Record<string, string> = {
    sage: 'var(--sage-soft)', forest: 'var(--moss-soft)', moss: 'var(--moss-soft)', clay: 'var(--clay-soft)',
    wood: 'var(--wood-soft)', stone: 'var(--stone-soft)', gold: 'var(--gold-soft)', plum: 'var(--plum-soft)',
  };
  return map[color ?? ''] ?? 'var(--sage-soft)';
}

export function catFg(color?: string | null): string {
  const map: Record<string, string> = {
    sage: 'var(--forest-deep)', forest: 'var(--forest-deep)', moss: 'var(--moss)', clay: 'var(--clay)',
    wood: 'var(--wood)', stone: 'var(--stone)', gold: 'var(--gold)', plum: 'var(--plum)',
  };
  return map[color ?? ''] ?? 'var(--forest-deep)';
}

/* ------------------------------------------------------------- formatting */

export function fmtDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(Number(totalSeconds) || 0));
  if (s < 60) return s === 0 ? '0m' : `${s}s`;
  const minutes = Math.round(s / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function fmtHours(seconds: number): string {
  const h = Math.max(0, Number(seconds) || 0) / 3600;
  if (h === 0) return '0h';
  if (h < 10) return `${(Math.round(h * 10) / 10).toString().replace(/\.0$/, '')}h`;
  return `${Math.round(h)}h`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(s % 60)}`;
}

export function share(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part / total) * 100)));
}

export function sourceLabel(source: string): string {
  return source === 'timer' ? 'Timer' : source === 'hackatime' ? 'Hackatime' : 'Manual';
}

/* ------------------------------------------------------------------ timer */

export interface FocusGoalRef { id: string; title: string }
export interface FocusCategory {
  id: string; name: string; icon: string; color: string; description: string; systemKey: string | null;
}
export interface FocusProjectRef { id: string; name: string; color: string }
export interface FocusTimerView {
  id: string; title: string; categoryId: string; category: FocusCategory | null; projectId: string | null;
  project: FocusProjectRef | null; goals: FocusGoalRef[]; description: string; startedAt: string;
  pausedAt: string | null; pausedSeconds: number; status: 'running' | 'paused'; elapsedSeconds: number;
}
export interface FocusEntryView {
  id: string; title: string; categoryId: string; category: FocusCategory | null; entryDate: string;
  startAt: string | null; endAt: string | null; durationSeconds: number; source: 'manual' | 'timer' | 'hackatime';
  editable: boolean; description: string; projectId: string | null; project: FocusProjectRef | null;
  hackatimeProject: string | null; goals: FocusGoalRef[]; tags: string[]; links: any[];
  createdAt: string; updatedAt: string;
}

interface FocusTimerApi {
  timer: FocusTimerView | null;
  serverNow: number;
  loaded: boolean;
  apply: (res: { timer: FocusTimerView | null; serverNow?: string }) => void;
  refresh: () => Promise<void>;
  elapsed: (t?: FocusTimerView | null) => number;
}

const FocusTimerCtx = createContext<FocusTimerApi | null>(null);

export function FocusTimerProvider({ children }: { children: ReactNode }) {
  const [timer, setTimer] = useState<FocusTimerView | null>(null);
  const [serverNow, setServerNow] = useState<number>(() => Date.now());
  const [loaded, setLoaded] = useState(false);

  const apply = useCallback((res: { timer: FocusTimerView | null; serverNow?: string }) => {
    setTimer(res.timer ?? null);
    setServerNow(res.serverNow ? Date.parse(res.serverNow) : Date.now());
    setLoaded(true);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await api<{ timer: FocusTimerView | null; serverNow: string }>('/api/focus/timer');
      apply(res);
    } catch {
      // Keep the last known state; the next refresh will retry.
    }
  }, [apply]);

  useEffect(() => {
    void refresh();
    const onRefresh = () => { void refresh(); };
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('lh:refresh', onRefresh);
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    // Periodic resync with the server timestamps (the display never relies on counters).
    const iv = window.setInterval(onVisible, 60_000);
    return () => {
      window.removeEventListener('lh:refresh', onRefresh);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(iv);
    };
  }, [refresh]);

  const elapsed = useCallback((t?: FocusTimerView | null) => {
    const target = t === undefined ? timer : t;
    if (!target) return 0;
    if (target.status !== 'running') return target.elapsedSeconds;
    return target.elapsedSeconds + Math.max(0, (Date.now() - serverNow) / 1000);
  }, [timer, serverNow]);

  const value = useMemo<FocusTimerApi>(() => ({ timer, serverNow, loaded, apply, refresh, elapsed }), [timer, serverNow, loaded, apply, refresh, elapsed]);
  return <FocusTimerCtx.Provider value={value}>{children}</FocusTimerCtx.Provider>;
}

export function useFocusTimer(): FocusTimerApi {
  const ctx = useContext(FocusTimerCtx);
  if (!ctx) throw new Error('useFocusTimer must be used inside FocusTimerProvider');
  return ctx;
}

/** Re-render every `ms` while active (for the visual clock only). */
export function useTick(active: boolean, ms = 1000): void {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    const iv = window.setInterval(() => setN((n) => n + 1), ms);
    return () => window.clearInterval(iv);
  }, [active, ms]);
}

/* -------------------------------------------------------------- shared UI */

export function SourceChip({ source }: { source: string }) {
  if (source === 'hackatime') return <span className="chip chip-moss" title="Imported from Hackatime as an aggregated daily total">Hackatime</span>;
  if (source === 'timer') return <span className="chip chip-sage">Timer</span>;
  return <span className="chip">Manual</span>;
}

export function CategoryChip({ category }: { category: FocusCategory | null }) {
  if (!category) return null;
  return (
    <span className="chip" style={{ background: catSoft(category.color), color: catFg(category.color) }}>
      <CategoryIcon name={category.icon} size={12} /> {category.name}
    </span>
  );
}

export function MiniBars({
  data, height = 86, labelEvery = 1, colorFor, ariaLabel,
}: {
  data: { date: string; seconds: number; codingSeconds?: number }[];
  height?: number;
  labelEvery?: number;
  colorFor?: (d: { date: string; seconds: number; codingSeconds?: number }) => string | undefined;
  ariaLabel?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.seconds));
  const step = Math.max(1, Math.ceil(data.length / 14));
  const every = Math.max(1, labelEvery, step);
  return (
    <div className="focus-bars" style={{ height }} role="img" aria-label={ariaLabel ?? 'Time tracked per day'}>
      {data.map((d, i) => {
        const showLabel = i % every === 0 || i === data.length - 1;
        const dayNum = d.date.slice(8, 10).replace(/^0/, '');
        return (
          <div className="bar-col" key={d.date} title={`${formatDate(d.date, 'short')}: ${fmtDuration(d.seconds)}`}>
            <div
              className="bar"
              style={{ height: `${Math.max(2, (d.seconds / max) * 100)}%`, opacity: d.seconds === 0 ? 0.22 : 1, background: colorFor ? colorFor(d) : undefined }}
            />
            <span className="bar-label" style={{ visibility: showLabel ? 'visible' : 'hidden' }}>{dayNum}</span>
          </div>
        );
      })}
    </div>
  );
}

export function CategoryBreakdown({ items, emptyText = 'No time tracked in this period.' }: { items: any[]; emptyText?: string }) {
  if (!items || items.length === 0) return <p className="small muted">{emptyText}</p>;
  const total = items.reduce((a: number, c: any) => a + Number(c.seconds || 0), 0);
  return (
    <div>
      {items.map((c: any) => (
        <div className="breakdown-row" key={c.categoryId ?? c.name}>
          <span className="row truncate" style={{ gap: 7 }}>
            <span className="cat-ico" style={{ width: 22, height: 22, background: catSoft(c.color), color: catFg(c.color) }}>
              <CategoryIcon name={c.icon} size={13} />
            </span>
            <span className="truncate">{c.name}</span>
          </span>
          <span className="breakdown-track"><span style={{ width: `${share(c.seconds, total)}%`, background: catColor(c.color) }} /></span>
          <span className="mono small" style={{ whiteSpace: 'nowrap' }}>{fmtDuration(c.seconds)}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------- project panel */

export function ProjectTimePanel({ projectId }: { projectId: string }) {
  const { data, loading, error, reload } = useFetch<any>(`/api/focus/projects/${projectId}/time`);
  const focusLink = `/focus?project=${encodeURIComponent(projectId)}&tab=timer`;

  if (loading && !data) return <div className="card mb-3"><Loading label="Loading time…" /></div>;
  if (error) return <div className="card mb-3"><ErrorBanner message={error} onRetry={reload} /></div>;
  if (!data) return null;
  const hasAny = data.combinedTotalSeconds > 0 || data.entryCount > 0 || (data.hackatimeProjects ?? []).length > 0;

  return (
    <section className="card mb-3" aria-label="Time spent on this project">
      <div className="card-title">
        <h3><Clock size={16} /> Time spent</h3>
        <Link to={focusLink} className="btn btn-outline btn-sm"><Play size={13} /> Start focus session</Link>
      </div>
      {!hasAny ? (
        <p className="small muted">No time tracked for this project yet. Start a focus session or add a manual entry and link it to this project.</p>
      ) : (
        <>
          <div className="grid grid-3 mb-2">
            <div className="stat-tile">
              <div className="num">{fmtDuration(data.combinedTotalSeconds)}</div>
              <div className="lbl">
                Total time{data.hackatimeTotalSeconds > 0 ? ` · incl. ${fmtDuration(data.hackatimeTotalSeconds)} from Hackatime` : ''}
              </div>
            </div>
            <div className="stat-tile">
              <div className="num">{fmtDuration(data.weekSeconds)}</div>
              <div className="lbl">This week (tracked entries)</div>
            </div>
            <div className="stat-tile">
              <div className="num">{fmtDuration(data.totalSeconds)}</div>
              <div className="lbl">{data.totalSeconds === data.combinedTotalSeconds ? 'Tracked with timer or manually' : 'Timer and manual entries'}</div>
            </div>
          </div>

          {(data.hackatimeProjects ?? []).length > 0 && (
            <div className="mb-2">
              <div className="label mb-1">Linked Hackatime coding</div>
              <div className="stack-sm">
                {data.hackatimeProjects.map((h: any) => (
                  <div className="row wrap small" key={h.name}>
                    <span className="chip chip-moss">{h.name}</span>
                    <span className="mono">{fmtDuration(h.totalSeconds)}</span>
                    <span className="xs muted">all-time in Hackatime{h.languages?.length ? ` · ${h.languages.join(', ')}` : ''}</span>
                  </div>
                ))}
              </div>
              <p className="xs muted mt-1">Hackatime project totals are all-time figures; per-day coding time is included in your overall analytics as aggregated daily activity.</p>
            </div>
          )}

          {data.byCategory?.length > 0 && (
            <div className="mb-2">
              <div className="label mb-1">By activity</div>
              <CategoryBreakdown items={data.byCategory} />
            </div>
          )}

          <div className="mb-2">
            <div className="label mb-1">Last 28 days</div>
            <MiniBars data={data.daily ?? []} height={78} ariaLabel="Time tracked on this project over the last 28 days" />
          </div>

          {(data.recent ?? []).length > 0 && (
            <div>
              <div className="label mb-1">Recent sessions</div>
              {data.recent.map((e: any) => (
                <div className="list-row" key={e.id}>
                  <span className="mono xs muted" style={{ width: 76, flexShrink: 0 }}>{relativeDay(e.entryDate)}</span>
                  <span className="grow truncate">{e.title || e.category?.name || 'Session'}</span>
                  <SourceChip source={e.source} />
                  <span className="mono small" style={{ flexShrink: 0 }}>{fmtDuration(e.durationSeconds)}</span>
                </div>
              ))}
              <Link to={`/focus?tab=history&project=${encodeURIComponent(projectId)}`} className="small" style={{ display: 'inline-block', marginTop: 8 }}>Open in history →</Link>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------- goal panel */

export function GoalTimePanel({ goalId, onStart }: { goalId: string; onStart: () => void }) {
  const { data, loading, error, reload } = useFetch<any>(`/api/focus/goals/${goalId}/time`);
  if (loading && !data) return <div className="mb-3"><Loading label="Loading time…" /></div>;
  if (error) return <div className="mb-3"><ErrorBanner message={error} onRetry={reload} /></div>;
  if (!data) return null;
  return (
    <div className="mb-3">
      <div className="row-between mb-1">
        <span className="label">Time spent on this goal</span>
        <button type="button" className="btn btn-outline btn-sm" onClick={onStart}><Play size={13} /> Start focus session</button>
      </div>
      {data.totalSeconds === 0 ? (
        <p className="small muted">No time tracked for this goal yet. Sessions started here are linked to this goal automatically.</p>
      ) : (
        <>
          <div className="row wrap mb-2" style={{ gap: 8 }}>
            <span className="chip chip-sage">{fmtDuration(data.totalSeconds)} in total</span>
            <span className="chip">{fmtDuration(data.weekSeconds)} this week</span>
            <span className="chip">{data.entryCount} session{data.entryCount === 1 ? '' : 's'}</span>
          </div>
          {data.byCategory?.length > 0 && <CategoryBreakdown items={data.byCategory} />}
          {(data.recent ?? []).length > 0 && (
            <div className="mt-2">
              {data.recent.slice(0, 4).map((e: any) => (
                <div className="list-row" key={e.id}>
                  <span className="mono xs muted" style={{ width: 76, flexShrink: 0 }}>{relativeDay(e.entryDate)}</span>
                  <span className="grow truncate">{e.title || e.category?.name || 'Session'}</span>
                  <SourceChip source={e.source} />
                  <span className="mono small">{fmtDuration(e.durationSeconds)}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------- Hackatime helpers */

export function HackatimeStatusLine({ status }: { status: any }) {
  if (!status) return null;
  if (!status.connected) {
    return (
      <p className="small muted">
        Hackatime is not connected. Manual time tracking and the focus timer work as usual.{' '}
        <Link to="/settings#hackatime">Connect Hackatime in Settings</Link> to add coding time automatically.
      </p>
    );
  }
  return (
    <div className="row wrap small" style={{ gap: 8 }}>
      <span className={`chip ${status.stale ? 'chip-gold' : 'chip-moss'}`}>{status.syncing ? 'Syncing…' : status.stale ? 'Data may be out of date' : 'Hackatime connected'}</span>
      {status.account?.streakDays !== null && status.account?.streakDays !== undefined && (
        <span className="chip">Coding streak: {status.account.streakDays} day{status.account.streakDays === 1 ? '' : 's'}</span>
      )}
      <span className="xs muted">
        {status.account?.lastSuccessAt ? `Last synced ${formatDateTime(status.account.lastSuccessAt)}` : 'Not synced yet'}
      </span>
    </div>
  );
}

export { Lock, Play, EmptyState, Progress, todayKey };
