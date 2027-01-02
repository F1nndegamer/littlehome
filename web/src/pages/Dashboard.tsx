import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  DndContext, PointerSensor, KeyboardSensor, useSensor, useSensors, closestCenter, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy, useSortable, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  CalendarDays, CalendarClock, Leaf, Target, Flag, FolderKanban, NotebookPen, Image as ImageIcon,
  AlarmClock, BookOpen, Award, Zap, BarChart3, MessageCircleQuestion, Dices, GripVertical, Settings2,
  Trash2, Plus, Check, Sparkles, ArrowRight, Maximize2, Minimize2,
  Timer, Clock, Code2, CalendarRange, PieChart, History, ListOrdered,
} from 'lucide-react';
import {
  ActiveFocusSessionWidget, FocusMetricWidget, TimeByCategoryWidget, RecentTimeActivityWidget, TopTimeProjectsWidget, WeeklyTimeChartWidget,
} from '../focusWidgets';
import { api } from '../api';
import { useAuth } from '../auth';
import { useFetch, todayKey, formatDate, formatTime, relativeDay, dueClass, addDaysKey, daysUntil } from '../utils';
import { EmptyState, ErrorBanner, Loading, Progress, Modal, useConfirm } from '../ui';
import { useToast } from '../toast';
import { QuickCapture } from '../QuickCapture';
import { Fireflies, TreehouseScene, WoodlandDivider, useSkin } from '../woodland';
import { RainScene, RainDivider } from '../rain';
import { ForestScene, ForestDivider } from '../forest';
import { HearthScene, HearthDivider } from '../hearth';
import { DynamicScene, useDynamicStatus } from '../dynamicVisuals';
import { TodayCard, HomeRediscoverCard } from '../TodayFlow';
import { MoodscapeHome } from '../MoodscapeHome';
import { QuickMoodCard } from '../MoodCheckin';

/* ------------------------------------------------------------- widget defs */
export const WIDGET_DEFS: Record<string, { label: string; description: string; icon: React.ReactNode; defaultSize: 'sm' | 'md' | 'lg' }> = {
  today_calendar: { label: "Today's calendar", description: 'Events and due tasks for today', icon: <CalendarDays size={16} />, defaultSize: 'lg' },
  upcoming_events: { label: 'Upcoming events', description: 'The next days from your calendar', icon: <CalendarClock size={16} />, defaultSize: 'md' },
  today_habits: { label: "Today's habits", description: 'Check off habits in one tap', icon: <Leaf size={16} />, defaultSize: 'md' },
  active_goals: { label: 'Active goals', description: 'Goals in progress with progress bars', icon: <Target size={16} />, defaultSize: 'md' },
  resolutions: { label: "New Year's resolutions", description: 'This year’s resolutions and progress', icon: <Flag size={16} />, defaultSize: 'md' },
  active_projects: { label: 'Active projects', description: 'Projects currently underway', icon: <FolderKanban size={16} />, defaultSize: 'md' },
  recent_journal: { label: 'Recent journal entries', description: 'Your latest writing', icon: <NotebookPen size={16} />, defaultSize: 'md' },
  recent_memories: { label: 'Recent memories', description: 'Moments you saved recently', icon: <ImageIcon size={16} />, defaultSize: 'md' },
  upcoming_deadlines: { label: 'Upcoming deadlines', description: 'Tasks, goals and projects due soon', icon: <AlarmClock size={16} />, defaultSize: 'md' },
  reading_progress: { label: 'Reading progress', description: 'Books you are reading now', icon: <BookOpen size={16} />, defaultSize: 'sm' },
  recent_achievements: { label: 'Recent achievements', description: 'Accomplishments worth remembering', icon: <Award size={16} />, defaultSize: 'sm' },
  quick_capture: { label: 'Quick capture', description: 'Shortcuts to add anything fast', icon: <Zap size={16} />, defaultSize: 'md' },
  stats: { label: 'Personal statistics', description: 'A few numbers about your life right now', icon: <BarChart3 size={16} />, defaultSize: 'md' },
  daily_prompt: { label: 'Daily prompt', description: 'A gentle question to write about', icon: <MessageCircleQuestion size={16} />, defaultSize: 'sm' },
  random_memory: { label: 'Random memory', description: 'Rediscover a moment from your archive', icon: <Dices size={16} />, defaultSize: 'sm' },
  active_focus_session: { label: 'Active focus session', description: 'Your running or paused timer with elapsed time', icon: <Timer size={16} />, defaultSize: 'md' },
  today_tracked_time: { label: "Today's tracked time", description: 'All time you tracked today, with yesterday for context', icon: <Clock size={16} />, defaultSize: 'sm' },
  today_coding_time: { label: "Today's coding time", description: 'Coding entries plus coding imported from Hackatime', icon: <Code2 size={16} />, defaultSize: 'sm' },
  weekly_tracked_time: { label: 'Weekly tracked time', description: 'Time tracked this week and the daily average', icon: <CalendarRange size={16} />, defaultSize: 'sm' },
  weekly_coding_time: { label: 'Weekly coding time', description: 'Coding time this week, including Hackatime', icon: <Code2 size={16} />, defaultSize: 'sm' },
  time_by_category: { label: 'Time by category', description: 'This week’s activities with calm share bars', icon: <PieChart size={16} />, defaultSize: 'md' },
  recent_time_activity: { label: 'Recent activities', description: 'The latest timer sessions, entries and imports', icon: <History size={16} />, defaultSize: 'lg' },
  top_time_projects: { label: 'Most active projects', description: 'Projects with the most tracked time', icon: <ListOrdered size={16} />, defaultSize: 'md' },
  weekly_time_chart: { label: 'Weekly time chart', description: 'Time tracked on each day of this week', icon: <BarChart3 size={16} />, defaultSize: 'md' },
};

interface WidgetRow {
  id: string;
  type: string;
  title: string;
  config: Record<string, unknown>;
  size: 'sm' | 'md' | 'lg';
}

/* ------------------------------------------------------------- widgets */

function TodayCalendarWidget() {
  const today = todayKey();
  const { data, loading, error, reload } = useFetch<{ events: any[] }>(`/api/calendar/events?from=${today}&to=${today}`);
  const tasks = useFetch<{ items: any[] }>(`/api/tasks?dueBefore=${today}&limit=50`);
  if (loading) return <Loading label="Checking your calendar…" />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const events = data?.events ?? [];
  const dueTasks = (tasks.data?.items ?? []).filter((t) => t.status !== 'done' && t.dueDate && t.dueDate <= today);
  if (events.length === 0 && dueTasks.length === 0) {
    return (
      <EmptyState
        title="A quiet day"
        text="No events or due tasks for today. Enjoy the calm, or add something to your calendar."
        action={<Link to="/calendar" className="btn btn-outline btn-sm">Open calendar</Link>}
      />
    );
  }
  return (
    <div>
      {events.map((e) => (
        <div className="list-row" key={e.id}>
          <span className="mono small muted" style={{ width: 88, flexShrink: 0 }}>{e.allDay ? 'All day' : `${formatTime(e.start)} – ${formatTime(e.end)}`}</span>
          <span className={`badge-dot cs-${e.color === 'blue' ? 'sage' : e.color === 'green' ? 'moss' : e.color === 'amber' ? 'gold' : e.color === 'red' ? 'clay' : e.color === 'purple' ? 'plum' : 'stone'}`} style={{ background: 'currentColor' }} />
          <span className={`grow truncate ${e.origin === 'task' ? 'muted' : ''}`}>{e.title}</span>
          {e.category && <span className="chip">{e.category}</span>}
        </div>
      ))}
      {dueTasks.map((t) => (
        <div className="list-row" key={t.id}>
          <span className="mono small overdue" style={{ width: 88, flexShrink: 0 }}>Due</span>
          <span className="badge-dot" style={{ background: 'var(--clay)' }} />
          <Link className="grow truncate" to={`/tasks?open=${t.id}`}>{t.title}</Link>
          {t.dueDate < today && <span className="chip chip-danger">Overdue</span>}
        </div>
      ))}
    </div>
  );
}

function UpcomingEventsWidget({ days = 7 }: { days?: number }) {
  const from = todayKey();
  const to = addDaysKey(from, days);
  const { data, loading, error, reload } = useFetch<{ events: any[] }>(`/api/calendar/events?from=${from}&to=${to}`);
  if (loading) return <Loading label="Loading events…" />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const events = (data?.events ?? []).filter((e) => e.origin === 'calendar');
  if (events.length === 0) return <EmptyState title="Nothing coming up" text={`No calendar events in the next ${days} days.`} />;
  const groups = new Map<string, any[]>();
  for (const e of events) {
    const k = e.date;
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  return (
    <div>
      {[...groups.entries()].slice(0, 6).map(([date, list]) => (
        <div key={date} style={{ marginBottom: 10 }}>
          <div className="xs strong" style={{ color: 'var(--moss)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>{relativeDay(date)}</div>
          {list.slice(0, 4).map((e) => (
            <div className="row small" key={e.id} style={{ padding: '2px 0' }}>
              <span className="mono muted" style={{ width: 84, flexShrink: 0 }}>{e.allDay ? 'All day' : formatTime(e.start)}</span>
              <span className="truncate">{e.title}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function TodayHabitsWidget() {
  const { data, loading, error, reload } = useFetch<{ items: any[] }>('/api/habits');
  const { toast } = useToast();
  if (loading) return <Loading label="Loading habits…" />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const items = data?.items ?? [];
  if (items.length === 0) {
    return <EmptyState title="No habits yet" text="Small routines make a home feel lived in." action={<Link to="/habits" className="btn btn-outline btn-sm">Create a habit</Link>} />;
  }
  const toggle = async (h: any) => {
    try {
      await api(`/api/habits/${h.id}/toggle`, { body: { date: todayKey() } });
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save', { error: true });
    }
  };
  const doneCount = items.filter((h) => h.stats.todayMet).length;
  return (
    <div>
      <div className="row-between mb-2">
        <span className="small muted">{doneCount} of {items.length} done today</span>
        <Progress value={(doneCount / items.length) * 100} className="sm" />
      </div>
      {items.map((h) => (
        <div className="list-row" key={h.id}>
          <button type="button" className={`habit-toggle ${h.stats.todayMet ? 'done' : ''}`} style={{ width: 30, height: 30 }} aria-label={`${h.stats.todayMet ? 'Undo' : 'Complete'} ${h.name} for today`} onClick={() => void toggle(h)}>
            {h.stats.todayMet ? <Check size={15} /> : null}
          </button>
          <Link to={`/habits?open=${h.id}`} className={`grow truncate ${h.stats.todayMet ? 'muted' : ''}`} style={{ fontWeight: 500 }}>{h.name}</Link>
          {h.stats.currentStreak > 0 && <span className="chip chip-sage" title="Current streak">{h.stats.currentStreak}🔥</span>}
        </div>
      ))}
    </div>
  );
}

function ActiveGoalsWidget() {
  const { data, loading, error, reload } = useFetch<{ items: any[] }>('/api/goals?status=active');
  if (loading) return <Loading />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const items = (data?.items ?? []).slice(0, 5);
  if (items.length === 0) return <EmptyState title="No active goals" text="Set a direction and watch it grow." action={<Link to="/goals?new=goal" className="btn btn-outline btn-sm">Add a goal</Link>} />;
  return (
    <div className="stack-sm">
      {items.map((g) => (
        <Link key={g.id} to={`/goals?open=${g.id}`} style={{ color: 'inherit', textDecoration: 'none' }} className="card card-soft card-pad-sm card-hover">
          <div className="row-between mb-1">
            <span className="strong truncate">{g.title}</span>
            <span className="small mono muted">{g.progress}%</span>
          </div>
          <Progress value={g.progress} className="sm" />
          {g.targetDate && <div className="xs muted mt-1">Target {formatDate(g.targetDate)}</div>}
        </Link>
      ))}
    </div>
  );
}

function ResolutionsWidget() {
  const year = new Date().getFullYear();
  const { data, loading, error, reload } = useFetch<{ items: any[] }>(`/api/goals?type=resolution&year=${year}`);
  if (loading) return <Loading />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const items = data?.items ?? [];
  if (items.length === 0) {
    return <EmptyState title={`No resolutions for ${year}`} text="New year, new intentions. Add one when you feel ready." action={<Link to="/goals?tab=resolutions" className="btn btn-outline btn-sm">Open resolutions</Link>} />;
  }
  const done = items.filter((g) => g.status === 'completed').length;
  return (
    <div>
      <div className="row-between mb-2"><span className="small muted">{done} of {items.length} kept</span><Link to="/goals?tab=resolutions" className="small">Manage</Link></div>
      <div className="stack-sm">
        {items.slice(0, 5).map((g) => (
          <Link key={g.id} to={`/goals?open=${g.id}`} style={{ color: 'inherit', textDecoration: 'none' }} className="row">
            <span className={`badge-dot ${g.status === 'completed' ? 'cs-moss' : 'cs-gold'}`} style={{ background: g.status === 'completed' ? 'var(--moss)' : 'var(--gold)' }} />
            <span className={`grow truncate ${g.status === 'completed' ? 'muted' : ''}`}>{g.title}</span>
            <span className="xs mono muted">{g.progress}%</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function ActiveProjectsWidget() {
  const { data, loading, error, reload } = useFetch<{ items: any[] }>('/api/projects?status=active');
  if (loading) return <Loading />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const items = (data?.items ?? []).slice(0, 5);
  if (items.length === 0) return <EmptyState title="No projects yet" text="Give a project a name and break it into small tasks." action={<Link to="/projects?new=1" className="btn btn-outline btn-sm">Start a project</Link>} />;
  return (
    <div className="stack-sm">
      {items.map((p) => (
        <Link key={p.id} to={`/projects/${p.id}`} style={{ color: 'inherit', textDecoration: 'none' }} className="row card card-soft card-pad-sm card-hover">
          <span className={`color-stripe cs-${p.color}`} style={{ width: 4, minHeight: 34 }} />
          <span className="grow" style={{ minWidth: 0 }}>
            <div className="row-between"><span className="strong truncate">{p.name}</span><span className="xs mono muted">{p.taskCounts.done}/{p.taskCounts.total}</span></div>
            <Progress value={p.taskCounts.progress} className="sm" />
          </span>
        </Link>
      ))}
    </div>
  );
}

function RecentJournalWidget() {
  const { data, loading, error, reload } = useFetch<{ items: any[] }>('/api/journal/entries?limit=4');
  if (loading) return <Loading />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const items = data?.items ?? [];
  if (items.length === 0) return <EmptyState title="The page is blank" text="Write a few lines about today — no pressure." action={<Link to="/journal/new" className="btn btn-outline btn-sm">Start writing</Link>} />;
  return (
    <div>
      {items.map((e) => (
        <Link key={e.id} to={`/journal/${e.id}`} className="list-row clickable" style={{ color: 'inherit', textDecoration: 'none' }}>
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="row-between"><span className="strong truncate">{e.title || '(untitled entry)'}</span><span className="xs muted" style={{ flexShrink: 0 }}>{relativeDay(e.entryDate)}</span></div>
            <div className="small muted clamp-2">{e.excerpt || 'No text yet'}</div>
          </div>
        </Link>
      ))}
    </div>
  );
}

function RecentMemoriesWidget() {
  const { data, loading, error, reload } = useFetch<{ items: any[] }>('/api/memories');
  if (loading) return <Loading />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const items = (data?.items ?? []).slice(0, 4);
  if (items.length === 0) return <EmptyState title="No memories saved" text="Save a photo and a few words about a moment." action={<Link to="/memories?new=1" className="btn btn-outline btn-sm">Add a memory</Link>} />;
  return (
    <div className="grid grid-2" style={{ gap: 10 }}>
      {items.map((m) => (
        <Link key={m.id} to={`/memories?open=${m.id}`} className="card memory-card card-hover" style={{ color: 'inherit', textDecoration: 'none' }}>
          <div className="memory-cover" style={{ aspectRatio: '16 / 8' }}>{m.coverUrl ? <img src={m.coverUrl} alt="" loading="lazy" /> : <ImageIcon size={22} />}</div>
          <div className="memory-body" style={{ padding: '9px 11px 11px' }}>
            <span className="strong small truncate">{m.title}</span>
            <span className="xs muted">{formatDate(m.date)}</span>
          </div>
        </Link>
      ))}
    </div>
  );
}

function UpcomingDeadlinesWidget({ days = 14 }: { days?: number }) {
  const today = todayKey();
  const until = addDaysKey(today, days);
  const tasks = useFetch<{ items: any[] }>(`/api/tasks?limit=500`);
  const goals = useFetch<{ items: any[] }>('/api/goals?status=active');
  const projects = useFetch<{ items: any[] }>('/api/projects?status=active');
  if (tasks.loading || goals.loading || projects.loading) return <Loading />;
  const err = tasks.error || goals.error || projects.error;
  if (err) return <ErrorBanner message={err} onRetry={() => { tasks.reload(); goals.reload(); projects.reload(); }} />;
  const items: { to: string; title: string; date: string; kind: string }[] = [];
  for (const t of tasks.data?.items ?? []) {
    if (t.status !== 'done' && t.dueDate && t.dueDate <= until) items.push({ to: `/tasks?open=${t.id}`, title: t.title, date: t.dueDate, kind: 'Task' });
  }
  for (const g of goals.data?.items ?? []) {
    if (g.targetDate && g.targetDate <= until) items.push({ to: `/goals?open=${g.id}`, title: g.title, date: g.targetDate, kind: 'Goal' });
    for (const m of g.milestones ?? []) {
      if (!m.completed && m.dueDate && m.dueDate <= until) items.push({ to: `/goals?open=${g.id}`, title: `${g.title} · ${m.title}`, date: m.dueDate, kind: 'Milestone' });
    }
  }
  for (const p of projects.data?.items ?? []) {
    if (p.dueDate && p.dueDate <= until) items.push({ to: `/projects/${p.id}`, title: p.name, date: p.dueDate, kind: 'Project' });
  }
  items.sort((a, b) => (a.date < b.date ? -1 : 1));
  if (items.length === 0) return <EmptyState title="Nothing due soon" text={`No deadlines in the next ${days} days.`} />;
  return (
    <div>
      {items.slice(0, 8).map((it, i) => {
        const d = daysUntil(it.date);
        return (
          <Link key={`${it.to}-${i}`} to={it.to} className="list-row clickable" style={{ color: 'inherit', textDecoration: 'none' }}>
            <span className={`badge-dot cs-${it.kind === 'Task' ? 'sage' : it.kind === 'Goal' ? 'gold' : it.kind === 'Project' ? 'moss' : 'wood'}`} style={{ background: `var(--${it.kind === 'Task' ? 'sage' : it.kind === 'Goal' ? 'gold' : it.kind === 'Project' ? 'moss' : 'wood'})` }} />
            <span className="grow truncate">{it.title}</span>
            <span className={`xs mono ${dueClass(it.date)}`} style={{ flexShrink: 0 }}>{d < 0 ? `${-d} ${-d === 1 ? 'day' : 'days'} overdue` : d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`}</span>
          </Link>
        );
      })}
    </div>
  );
}

function ReadingProgressWidget() {
  const { data, loading, error, reload } = useFetch<{ items: any[] }>('/api/books?status=reading');
  if (loading) return <Loading />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const items = data?.items ?? [];
  if (items.length === 0) return <EmptyState title="Not reading anything" text="Pick up a book?" action={<Link to="/books" className="btn btn-outline btn-sm">Reading list</Link>} />;
  return (
    <div className="stack-sm">
      {items.slice(0, 4).map((b) => (
        <Link key={b.id} to={`/books?open=${b.id}`} style={{ color: 'inherit', textDecoration: 'none' }} className="card card-soft card-pad-sm card-hover">
          <div className="row-between mb-1"><span className="strong small truncate">{b.title}</span>{b.progress !== null && <span className="xs mono muted">{b.progress}%</span>}</div>
          <Progress value={b.progress ?? 0} className="sm" />
          {b.author && <div className="xs muted mt-1 truncate">{b.author}</div>}
        </Link>
      ))}
    </div>
  );
}

function RecentAchievementsWidget() {
  const { data, loading, error, reload } = useFetch<{ items: any[] }>('/api/achievements');
  if (loading) return <Loading />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const items = (data?.items ?? []).slice(0, 4);
  if (items.length === 0) return <EmptyState title="No achievements yet" text="Record something you are proud of." action={<Link to="/achievements?new=1" className="btn btn-outline btn-sm">Add one</Link>} />;
  return (
    <div>
      {items.map((a) => (
        <Link key={a.id} to={`/achievements?open=${a.id}`} className="list-row clickable" style={{ color: 'inherit', textDecoration: 'none' }}>
          <span className="habit-icon c-gold" style={{ width: 30, height: 30, borderRadius: 9 }}><Sparkles size={15} /></span>
          <span className="grow" style={{ minWidth: 0 }}>
            <div className="truncate strong small">{a.title}</div>
            <div className="xs muted">{formatDate(a.date)}{a.category ? ` · ${a.category}` : ''}</div>
          </span>
        </Link>
      ))}
    </div>
  );
}

function QuickCaptureWidget({ onCapture }: { onCapture: () => void }) {
  const navigate = useNavigate();
  const buttons = [
    { label: 'Journal', icon: <NotebookPen size={16} />, run: () => navigate('/journal/new') },
    { label: 'Task', icon: <Check size={16} />, run: onCapture },
    { label: 'Goal', icon: <Target size={16} />, run: onCapture },
    { label: 'Memory', icon: <ImageIcon size={16} />, run: onCapture },
    { label: 'Note', icon: <Sparkles size={16} />, run: () => navigate('/notes/new') },
    { label: 'Event', icon: <CalendarDays size={16} />, run: onCapture },
  ];
  return (
    <div>
      <div className="capture-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        {buttons.map((b) => (
          <button key={b.label} type="button" className="capture-type" style={{ padding: '12px 4px' }} onClick={b.run}>
            <span className="cap-icon">{b.icon}</span>{b.label}
          </button>
        ))}
      </div>
      <p className="xs muted mt-2">Use the full capture menu for ideas, achievements and more.</p>
    </div>
  );
}

function StatsWidget() {
  const { data, loading, error } = useFetch<any>('/api/stats/overview');
  if (loading) return <Loading />;
  if (error) return <ErrorBanner message={error} />;
  const t = data.totals;
  const tiles = [
    { n: t.journalEntries, l: 'journal entries' },
    { n: t.habitsActive, l: 'habits' },
    { n: t.goalsActive, l: 'active goals' },
    { n: data.journalStreak, l: 'day journal streak' },
  ];
  return (
    <div className="grid grid-2" style={{ gap: 10 }}>
      {tiles.map((x) => (
        <div key={x.l} className="stat-tile" style={{ padding: '12px 14px' }}>
          <div className="num" style={{ fontSize: '1.45rem' }}>{x.n}</div>
          <div className="lbl">{x.l}</div>
        </div>
      ))}
      <Link to="/insights" className="small" style={{ gridColumn: '1 / -1' }}>See all insights <ArrowRight size={12} style={{ verticalAlign: -1 }} /></Link>
    </div>
  );
}

function DailyPromptWidget({ onCapture }: { onCapture: () => void }) {
  const { data, loading, error } = useFetch<{ items: any[] }>('/api/journal/prompts');
  const [offset, setOffset] = useState(0);
  if (loading) return <Loading />;
  if (error) return <ErrorBanner message={error} />;
  const prompts = data?.items ?? [];
  if (prompts.length === 0) return <EmptyState title="No prompts" text="Guided prompts will appear here." />;
  const dayIdx = Math.floor(Date.now() / 86_400_000);
  const prompt = prompts[(dayIdx + offset) % prompts.length];
  return (
    <div>
      <p className="serif" style={{ fontSize: '1.08rem', lineHeight: 1.4, marginBottom: 10 }}>“{prompt.text}”</p>
      <div className="row wrap">
        <Link to={`/journal/guided?prompt=${encodeURIComponent(prompt.text)}`} className="btn btn-sm">Write about this</Link>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setOffset((o) => o + 1)}>Another</button>
        <button type="button" className="icon-btn sm" aria-label="Use quick capture" title="Other capture options" onClick={onCapture}><Zap size={14} /></button>
      </div>
    </div>
  );
}

function RandomMemoryWidget() {
  const { data, loading, error, reload } = useFetch<{ items: any[] }>('/api/memories');
  const [seed, setSeed] = useState(1);
  if (loading) return <Loading />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const items = data?.items ?? [];
  if (items.length === 0) return <EmptyState title="No memories yet" text="Your archive is waiting for its first moment." action={<Link to="/memories?new=1" className="btn btn-outline btn-sm">Add a memory</Link>} />;
  const m = items[seed % items.length];
  return (
    <div>
      <Link to={`/memories?open=${m.id}`} style={{ color: 'inherit', textDecoration: 'none' }} className="memory-card card card-hover">
        <div className="memory-cover" style={{ aspectRatio: '16 / 9' }}>{m.coverUrl ? <img src={m.coverUrl} alt="" loading="lazy" /> : <ImageIcon size={24} />}</div>
        <div className="memory-body" style={{ padding: '10px 12px 12px' }}>
          <span className="strong">{m.title}</span>
          <span className="xs muted">{formatDate(m.date)}{m.location ? ` · ${m.location}` : ''}</span>
        </div>
      </Link>
      <button type="button" className="btn btn-outline btn-sm mt-2" onClick={() => setSeed((s) => s + 1)}><Dices size={14} /> Another memory</button>
    </div>
  );
}

/* ------------------------------------------------------------- sortable item */

function WidgetShell({
  widget, editing, onRemove, onResize, onRename, children,
}: {
  widget: WidgetRow;
  editing: boolean;
  onRemove: () => void;
  onResize: () => void;
  onRename: (title: string) => void;
  children: React.ReactNode;
}) {
  const def = WIDGET_DEFS[widget.type];
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: widget.id, disabled: !editing });
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(widget.title);
  const style: React.CSSProperties = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1 };
  const nextSize = widget.size === 'sm' ? 'md' : widget.size === 'md' ? 'lg' : 'sm';
  return (
    <section ref={setNodeRef} style={style} className={`card widget size-${widget.size} ${editing ? 'editing' : ''}`} aria-label={widget.title || def?.label}>
      <div className="widget-head">
        <h3>
          {editing && (
            <button type="button" className="icon-btn sm" aria-label="Drag to reorder" {...attributes} {...listeners} style={{ cursor: 'grab' }}>
              <GripVertical size={15} />
            </button>
          )}
          {def?.icon}
          <span>{title || def?.label}</span>
        </h3>
        {editing && (
          <div className="widget-tools">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRenaming((r) => !r)}><Settings2 size={13} /> Rename</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onResize} title={`Resize to ${nextSize}`}>
              {widget.size === 'lg' ? <Minimize2 size={13} /> : <Maximize2 size={13} />} {nextSize}
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={onRemove} aria-label="Remove widget"><Trash2 size={13} /> Remove</button>
          </div>
        )}
      </div>
      {renaming && editing && (
        <div className="row mb-2">
          <input className="input" value={title} placeholder={def?.label} onChange={(e) => setTitle(e.target.value)} aria-label="Widget title" />
          <button type="button" className="btn btn-sm" onClick={() => { onRename(title.trim()); setRenaming(false); }}>Save</button>
        </div>
      )}
      <div>{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------- dashboard */

export function Dashboard() {
  const { user } = useAuth();
  const skin = useSkin();
  const dyn = useDynamicStatus();
  const { data, loading, error, reload, setData } = useFetch<{ items: WidgetRow[] }>('/api/dashboard');
  const [editing, setEditing] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const { toast } = useToast();
  const confirm = useConfirm();
  const lastRefresh = useRef<number>(0);

  const widgets = useMemo(() => data?.items ?? [], [data]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Refresh widget data when something changes elsewhere.
  useEffect(() => {
    const onRefresh = () => { lastRefresh.current = Date.now(); reload(); };
    window.addEventListener('lh:refresh', onRefresh);
    return () => window.removeEventListener('lh:refresh', onRefresh);
  }, [reload]);

  const save = useCallback(async (items: WidgetRow[]) => {
    try {
      const res = await api<{ items: WidgetRow[] }>('/api/dashboard', { method: 'PUT', body: { items: items.map((w) => ({ type: w.type, size: w.size, title: w.title, config: w.config })) } });
      setData(res);
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save layout', { error: true });
      reload();
    }
  }, [setData, toast, reload]);

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIdx = widgets.findIndex((w) => w.id === active.id);
    const newIdx = widgets.findIndex((w) => w.id === over.id);
    if (oldIdx < 0 || newIdx < 0) return;
    const next = widgets.slice();
    const [moved] = next.splice(oldIdx, 1);
    next.splice(newIdx, 0, moved);
    void save(next);
  };

  const addWidget = (type: string) => {
    const def = WIDGET_DEFS[type];
    void save([...widgets, { id: `new-${type}-${Date.now()}`, type, title: '', config: {}, size: def.defaultSize }]);
    setPickerOpen(false);
    toast(`${def.label} added`);
  };

  const hour = new Date().getHours();
  const greeting = hour < 6 ? 'Still awake?' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const name = user?.displayName || user?.username || '';

  const renderWidget = (w: WidgetRow) => {
    switch (w.type) {
      case 'today_calendar': return <TodayCalendarWidget />;
      case 'upcoming_events': return <UpcomingEventsWidget days={Number(w.config.days) || 7} />;
      case 'today_habits': return <TodayHabitsWidget />;
      case 'active_goals': return <ActiveGoalsWidget />;
      case 'resolutions': return <ResolutionsWidget />;
      case 'active_projects': return <ActiveProjectsWidget />;
      case 'recent_journal': return <RecentJournalWidget />;
      case 'recent_memories': return <RecentMemoriesWidget />;
      case 'upcoming_deadlines': return <UpcomingDeadlinesWidget days={Number(w.config.days) || 14} />;
      case 'reading_progress': return <ReadingProgressWidget />;
      case 'recent_achievements': return <RecentAchievementsWidget />;
      case 'quick_capture': return <QuickCaptureWidget onCapture={() => setCaptureOpen(true)} />;
      case 'stats': return <StatsWidget />;
      case 'daily_prompt': return <DailyPromptWidget onCapture={() => setCaptureOpen(true)} />;
      case 'random_memory': return <RandomMemoryWidget />;
      case 'active_focus_session': return <ActiveFocusSessionWidget />;
      case 'today_tracked_time': return <FocusMetricWidget kind="today" />;
      case 'today_coding_time': return <FocusMetricWidget kind="todayCoding" />;
      case 'weekly_tracked_time': return <FocusMetricWidget kind="week" />;
      case 'weekly_coding_time': return <FocusMetricWidget kind="weekCoding" />;
      case 'time_by_category': return <TimeByCategoryWidget />;
      case 'recent_time_activity': return <RecentTimeActivityWidget />;
      case 'top_time_projects': return <TopTimeProjectsWidget />;
      case 'weekly_time_chart': return <WeeklyTimeChartWidget />;
      default: return <p className="muted small">Unknown widget.</p>;
    }
  };

  const usedTypes = new Set(widgets.map((w) => w.type));

  return (
    <div className="page">
      <div className="hero-hello" data-hero-skin={skin}>
        <div className="wd-hero-art" aria-hidden="true">
          {skin === 'woodland' && <><Fireflies count={6} /><TreehouseScene /></>}
          {skin === 'rain' && <RainScene />}
          {skin === 'forest' && <ForestScene />}
          {skin === 'hearth' && <HearthScene />}
          {skin === 'dynamic' && <DynamicScene className="dash-dynamic-scene" showCaption={false} />}
        </div>
        <div className="hero-text">
          <div className="date">{formatDate(todayKey(), 'long')}</div>
          {skin === 'dynamic' && <div className="dynamic-hero-tag">Moodscape · {dyn.variantName}</div>}
          <h1>{greeting}, {name}<span style={{ color: 'var(--sage)' }}>.</span></h1>
          {skin === 'woodland' && <WoodlandDivider />}
          {skin === 'rain' && <RainDivider />}
          {skin === 'forest' && <ForestDivider />}
          {skin === 'hearth' && <HearthDivider />}
          {skin === 'dynamic' && <div className="dynamic-hero-rule" aria-hidden="true"><span /><span /><span /></div>}
        </div>
        <div className="page-actions">
          <button type="button" className={`btn btn-outline ${editing ? 'active' : ''}`} onClick={() => setEditing((e) => !e)}>
            <Settings2 size={15} /> {editing ? 'Done customizing' : 'Customize'}
          </button>
          <button type="button" className="btn" onClick={() => setCaptureOpen(true)}><Zap size={15} /> Quick capture</button>
        </div>
      </div>

      {skin === 'dynamic' && <MoodscapeHome />}

      {editing && (
        <div className="card card-soft mb-3">
          <p className="small muted">
            Drag the handle to rearrange, rename or resize widgets, and remove the ones you do not need. Layout changes save automatically.
          </p>
        </div>
      )}

      {!editing && (
        <>
          <QuickMoodCard />
          <TodayCard />
          <HomeRediscoverCard />
        </>
      )}

      {loading && !data ? <Loading label="Opening your home…" /> : error ? (
        <ErrorBanner message={error} onRetry={reload} />
      ) : widgets.length === 0 ? (
        <EmptyState icon={<Sparkles size={22} />} title="Your dashboard is empty" text="Add a widget to start shaping your home page." action={<button className="btn" type="button" onClick={() => { setEditing(true); setPickerOpen(true); }}><Plus size={15} /> Add widget</button>} />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={widgets.map((w) => w.id)} strategy={rectSortingStrategy}>
            <div className="widgets">
              {widgets.map((w) => (
                <WidgetShell
                  key={w.id}
                  widget={w}
                  editing={editing}
                  onRemove={async () => {
                    const ok = await confirm({ title: 'Remove widget?', message: `“${w.title || WIDGET_DEFS[w.type]?.label}” will be removed from your dashboard. Your data stays safe.`, confirmLabel: 'Remove', danger: true });
                    if (ok) void save(widgets.filter((x) => x.id !== w.id));
                  }}
                  onResize={() => {
                    const nextSize = w.size === 'sm' ? 'md' : w.size === 'md' ? 'lg' : 'sm';
                    void save(widgets.map((x) => (x.id === w.id ? { ...x, size: nextSize } : x)));
                  }}
                  onRename={(title) => void save(widgets.map((x) => (x.id === w.id ? { ...x, title } : x)))}
                >
                  {renderWidget(w)}
                </WidgetShell>
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {editing && (
        <div className="widget-add-panel">
          <button type="button" className="btn btn-outline" onClick={() => setPickerOpen(true)}><Plus size={15} /> Add a widget</button>
        </div>
      )}

      {pickerOpen && (
        <Modal title="Add a widget" onClose={() => setPickerOpen(false)} size="lg">
          <div className="widget-picker">
            {Object.entries(WIDGET_DEFS).map(([type, def]) => {
              const used = usedTypes.has(type) && type !== 'daily_prompt' && type !== 'random_memory';
              return (
                <button key={type} type="button" className="widget-pick" disabled={used} style={{ opacity: used ? 0.5 : 1 }} onClick={() => addWidget(type)}>
                  <span className="row" style={{ gap: 6 }}>{def.icon} {def.label}</span>
                  <small>{used ? 'Already on your dashboard' : def.description}</small>
                </button>
              );
            })}
          </div>
        </Modal>
      )}

      <QuickCapture open={captureOpen} onClose={() => { setCaptureOpen(false); window.dispatchEvent(new Event('lh:refresh')); }} />
    </div>
  );
}
