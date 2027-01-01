import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Play, Pause, Square, Trash2, Pencil, Plus, Clock, Timer, History, BarChart3, Settings2, Lock, Check,
  CalendarDays, Flame, Code2, ListChecks, ArrowRight, Hourglass, X, RefreshCw,
} from 'lucide-react';
import { api, qs } from '../api';
import {
  useFetch, todayKey, addDaysKey, formatDate, formatTime, formatDateTime, relativeDay, toLocalInput, friendlyError, useDebounced,
} from '../utils';
import { PageHeader, Loading, ErrorBanner, EmptyState, Field, Modal, TagInput, useConfirm } from '../ui';
import { useToast } from '../toast';
import {
  CATEGORY_COLORS, CATEGORY_ICON_NAMES, CategoryIcon, CategoryChip, SourceChip, MiniBars, CategoryBreakdown,
  HackatimeStatusLine, catColor, catSoft, catFg, fmtDuration, fmtHours, fmtClock, share,
  useFocusTimer, useTick, type FocusCategory, type FocusEntryView, type FocusTimerView,
} from '../focusShared';

type Tab = 'timer' | 'history' | 'analytics' | 'categories';

export function FocusPage() {
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab: Tab = tabParam === 'history' || tabParam === 'analytics' || tabParam === 'categories' ? tabParam : 'timer';
  const [entryModal, setEntryModal] = useState<{ entry?: FocusEntryView; projectId?: string; goalId?: string } | null>(null);
  const categoriesFetch = useFetch<{ items: FocusCategory[] }>('/api/focus/categories');
  const projectsFetch = useFetch<{ items: any[] }>('/api/projects');
  const goalsFetch = useFetch<{ items: any[] }>('/api/goals?status=active');
  const categories = categoriesFetch.data?.items ?? [];
  const projects = projectsFetch.data?.items ?? [];
  const goals = goalsFetch.data?.items ?? [];

  const setTab = (next: Tab) => {
    const p = new URLSearchParams(params);
    p.set('tab', next);
    setParams(p, { replace: true });
  };

  const refreshAll = () => {
    categoriesFetch.reload();
    projectsFetch.reload();
    goalsFetch.reload();
    window.dispatchEvent(new Event('lh:refresh'));
  };

  return (
    <div className="page">
      <PageHeader
        title="Focus & Time"
        subtitle="A calm record of where your time goes — a focus timer, manual entries and coding time from Hackatime."
        actions={(
          <button type="button" className="btn" onClick={() => setEntryModal({})}>
            <Plus size={15} /> Add time entry
          </button>
        )}
      />

      <div className="row wrap mb-3" style={{ justifyContent: 'space-between' }}>
        <div className="btn-group" role="tablist" aria-label="Focus & Time views">
          <button type="button" role="tab" aria-selected={tab === 'timer'} className={tab === 'timer' ? 'active' : ''} onClick={() => setTab('timer')}><Timer size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Timer</button>
          <button type="button" role="tab" aria-selected={tab === 'history'} className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}><History size={13} style={{ verticalAlign: -2, marginRight: 4 }} />History</button>
          <button type="button" role="tab" aria-selected={tab === 'analytics'} className={tab === 'analytics' ? 'active' : ''} onClick={() => setTab('analytics')}><BarChart3 size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Analytics</button>
          <button type="button" role="tab" aria-selected={tab === 'categories'} className={tab === 'categories' ? 'active' : ''} onClick={() => setTab('categories')}><Settings2 size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Activities</button>
        </div>
      </div>

      {categoriesFetch.error && <ErrorBanner message={categoriesFetch.error} onRetry={categoriesFetch.reload} />}

      {categoriesFetch.loading && !categoriesFetch.data ? <Loading label="Opening your activities…" /> : (
        <>
          {tab === 'timer' && (
            <TimerTab categories={categories} projects={projects} goals={goals} onManual={(preset) => setEntryModal(preset ?? {})} />
          )}
          {tab === 'history' && (
            <HistoryTab
              categories={categories}
              projects={projects}
              goals={goals}
              onEdit={(entry) => setEntryModal({ entry })}
              onChanged={refreshAll}
            />
          )}
          {tab === 'analytics' && <AnalyticsTab />}
          {tab === 'categories' && <CategoriesTab categories={categories} onChanged={refreshAll} />}
        </>
      )}

      {entryModal && (
        <EntryModal
          entry={entryModal.entry}
          categories={categories}
          projects={projects}
          goals={goals}
          defaultProjectId={entryModal.projectId}
          defaultGoalId={entryModal.goalId}
          onClose={() => setEntryModal(null)}
          onSaved={() => { refreshAll(); window.dispatchEvent(new Event('lh:refresh')); }}
        />
      )}
    </div>
  );
}

/* ================================================================ timer tab */

function TimerTab({
  categories, projects, goals, onManual,
}: {
  categories: FocusCategory[];
  projects: any[];
  goals: any[];
  onManual: (preset?: { projectId?: string; goalId?: string }) => void;
}) {
  const { toast } = useToast();
  const confirm = useConfirm();
  const ft = useFocusTimer();
  const { timer, apply, refresh, elapsed } = ft;
  const [params] = useSearchParams();
  const presetProject = params.get('project');
  const presetGoal = params.get('goal');
  const overview = useFetch<any>('/api/focus/overview');
  const settings = useFetch<any>('/api/settings');

  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState(presetProject ?? '');
  const [goalIds, setGoalIds] = useState<string[]>(presetGoal ? [presetGoal] : []);
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [extraGoal, setExtraGoal] = useState<{ id: string; title: string } | null>(null);

  // Preselect the relation passed from a project or goal page (also when the page is already open).
  useEffect(() => {
    if (presetProject) setProjectId(presetProject);
    if (presetGoal) {
      setGoalIds((ids) => (ids.includes(presetGoal) ? ids : [presetGoal]));
      if (!goals.some((g) => g.id === presetGoal)) {
        api<{ item: { id: string; title: string } }>(`/api/goals/${presetGoal}`)
          .then((r) => setExtraGoal({ id: r.item.id, title: r.item.title }))
          .catch(() => {});
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetProject, presetGoal, goals.length]);

  useTick(!!timer && timer.status === 'running');

  const goalOptions = useMemo(() => {
    const list = goals.map((g) => ({ id: g.id as string, title: g.title as string }));
    if (extraGoal && !list.some((g) => g.id === extraGoal.id)) list.push(extraGoal);
    return list;
  }, [goals, extraGoal]);

  const start = async () => {
    if (!categoryId) { toast('Choose an activity first', { error: true }); return; }
    setBusy(true);
    try {
      const res = await api<{ timer: FocusTimerView | null; serverNow: string }>('/api/focus/timer/start', {
        body: { categoryId, title: title.trim(), projectId: projectId || null, goalIds, description },
      });
      apply(res);
      setTitle('');
      setDescription('');
      toast('Focus session started');
      overview.reload();
    } catch (err) {
      toast(friendlyError(err), { error: true });
      void refresh();
    } finally { setBusy(false); }
  };

  const act = async (path: string, method: 'POST' | 'DELETE', okMsg?: string) => {
    setBusy(true);
    try {
      if (method === 'DELETE') {
        const res = await api<{ timer: null; serverNow: string }>(path, { method: 'DELETE' });
        apply(res);
      } else {
        const res = await api<{ timer: FocusTimerView | null; serverNow: string; entry?: FocusEntryView; action?: string }>(path, { method: 'POST', body: {} });
        apply(res);
        if (res.action === 'paused') okMsg = 'Session paused';
        if (res.action === 'finished' && res.entry) okMsg = `Session saved · ${fmtDuration(res.entry.durationSeconds)}`;
      }
      if (okMsg) toast(okMsg);
      overview.reload();
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) {
      toast(friendlyError(err), { error: true });
      void refresh();
    } finally { setBusy(false); }
  };

  const finish = async () => {
    setBusy(true);
    try {
      const res = await api<{ timer: null; serverNow: string; entry: FocusEntryView }>('/api/focus/timer/finish', { method: 'POST', body: {} });
      apply(res);
      toast(`Session saved · ${fmtDuration(res.entry.durationSeconds)}`);
      overview.reload();
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) {
      toast(friendlyError(err), { error: true });
      void refresh();
    } finally { setBusy(false); }
  };

  const discard = async () => {
    const ok = await confirm({
      title: 'Discard this focus session?',
      message: 'The time from this session will not be saved. This cannot be undone.',
      confirmLabel: 'Discard',
      danger: true,
    });
    if (!ok) return;
    await act('/api/focus/timer', 'DELETE', 'Session discarded');
  };

  const leaveAction = settings.data?.focus?.leaveAction ?? 'keep';
  const leaveText = leaveAction === 'pause'
    ? 'When you leave this page, a running session is paused automatically.'
    : leaveAction === 'finish'
      ? 'When you leave this page, a running session is saved as a completed entry.'
      : 'When you leave this page, a running session keeps running.';

  const ov = overview.data;

  return (
    <div>
      {timer ? (
        <ActiveTimerCard
          timer={timer}
          elapsedSeconds={elapsed(timer)}
          categories={categories}
          projects={projects}
          goals={goalOptions}
          busy={busy}
          onPause={() => void act('/api/focus/timer/pause', 'POST', 'Session paused')}
          onResume={() => void act('/api/focus/timer/resume', 'POST', 'Session resumed')}
          onFinish={() => void finish()}
          onDiscard={() => void discard()}
          onSaved={(res) => { apply(res); overview.reload(); window.dispatchEvent(new Event('lh:refresh')); toast('Session details saved'); }}
        />
      ) : (
        <div className="card mb-3">
          <div className="card-title">
            <h3><Timer size={17} /> Start a focus session</h3>
          </div>
          <p className="small muted mb-2">Pick an activity, add anything you want to remember, and begin when you are ready.</p>

          <div className="label mb-1">Activity</div>
          <div className="cat-grid mb-3" role="group" aria-label="Choose an activity">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`cat-btn ${categoryId === c.id ? 'active' : ''}`}
                aria-pressed={categoryId === c.id}
                onClick={() => setCategoryId(c.id)}
              >
                <span className="cat-ico" style={{ background: catSoft(c.color), color: catFg(c.color) }}>
                  <CategoryIcon name={c.icon} size={15} />
                </span>
                <span className="truncate">{c.name}</span>
              </button>
            ))}
          </div>

          <div className="form-row">
            <Field label="Title (optional)" htmlFor="focus-title">
              <input id="focus-title" className="input" value={title} maxLength={200} placeholder="What are you focusing on?" onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Project (optional)" htmlFor="focus-project">
              <select id="focus-project" className="select" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">No project</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          </div>

          <Field label="Goals (optional)" hint={goalOptions.length === 0 ? 'No active goals yet. You can link goals later.' : 'Select one or more goals this session counts towards.'}>
            <div className="tags" style={{ gap: 6 }}>
              {goalOptions.length === 0 && <span className="small muted">No active goals.</span>}
              {goalOptions.map((g) => {
                const on = goalIds.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    className={`chip ${on ? 'chip-sage' : ''}`}
                    aria-pressed={on}
                    style={{ cursor: 'pointer', borderColor: on ? 'transparent' : 'var(--border)' }}
                    onClick={() => setGoalIds((ids) => (on ? ids.filter((x) => x !== g.id) : [...ids, g.id]))}
                  >
                    {on && <Check size={11} />} {g.title}
                  </button>
                );
              })}
            </div>
          </Field>

          <Field label="Notes (optional)" htmlFor="focus-notes">
            <textarea id="focus-notes" className="textarea" style={{ minHeight: 66 }} value={description} placeholder="Anything you want to remember about this session…" onChange={(e) => setDescription(e.target.value)} />
          </Field>

          <div className="row wrap">
            <button type="button" className="btn btn-lg" disabled={busy || !categoryId} onClick={() => void start()}>
              <Play size={16} /> Start session
            </button>
            <button type="button" className="btn btn-outline" onClick={() => onManual({ projectId: projectId || undefined, goalId: goalIds[0] })}>
              <Plus size={15} /> Add untimed entry
            </button>
            {presetProject && <span className="small muted">Project preselected from the project page.</span>}
            {presetGoal && !presetProject && <span className="small muted">Goal preselected from the goal page.</span>}
          </div>
          <p className="xs muted mt-2">
            {presetProject && projects.some((p) => p.id === presetProject) ? `Linked to project “${projects.find((p) => p.id === presetProject)?.name}”. ` : ''}
            {leaveText}{' '}
            <Link to="/settings#focus">Change this in Settings</Link>.
          </p>
        </div>
      )}

      {ov && (
        <>
          <div className="section-title"><h2>Right now</h2><Link to="/focus?tab=analytics" className="small">Open analytics <ArrowRight size={12} style={{ verticalAlign: -1 }} /></Link></div>
          <div className="grid grid-4 mb-3">
            <div className="stat-tile">
              <div className="num">{fmtDuration(ov.today.seconds)}</div>
              <div className="lbl">Tracked today</div>
            </div>
            <div className="stat-tile">
              <div className="num">{fmtDuration(ov.today.codingSeconds)}</div>
              <div className="lbl">Coding today</div>
            </div>
            <div className="stat-tile">
              <div className="num">{fmtDuration(ov.week.seconds)}</div>
              <div className="lbl">This week · about {fmtDuration(ov.week.averagePerDaySeconds)} a day</div>
            </div>
            <div className="stat-tile">
              <div className="num">{fmtDuration(ov.week.codingSeconds)}</div>
              <div className="lbl">Coding this week</div>
            </div>
          </div>
          <div className="card card-soft">
            <HackatimeStatusLine status={ov.hackatime?.status} />
          </div>
        </>
      )}
    </div>
  );
}

function ActiveTimerCard({
  timer, elapsedSeconds, categories, projects, goals, busy, onPause, onResume, onFinish, onDiscard, onSaved,
}: {
  timer: FocusTimerView;
  elapsedSeconds: number;
  categories: FocusCategory[];
  projects: any[];
  goals: { id: string; title: string }[];
  busy: boolean;
  onPause: () => void;
  onResume: () => void;
  onFinish: () => void;
  onDiscard: () => void;
  onSaved: (res: { timer: FocusTimerView | null; serverNow: string }) => void;
}) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(timer.title);
  const [categoryId, setCategoryId] = useState(timer.categoryId);
  const [projectId, setProjectId] = useState(timer.projectId ?? '');
  const [goalIds, setGoalIds] = useState<string[]>(timer.goals.map((g) => g.id));
  const [description, setDescription] = useState(timer.description);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTitle(timer.title);
    setCategoryId(timer.categoryId);
    setProjectId(timer.projectId ?? '');
    setGoalIds(timer.goals.map((g) => g.id));
    setDescription(timer.description);
  }, [timer.id]);

  const running = timer.status === 'running';
  const cat = categories.find((c) => c.id === timer.categoryId) ?? timer.category;
  const goalOptions = useMemo(() => {
    const list = [...goals];
    for (const g of timer.goals) if (!list.some((x) => x.id === g.id)) list.push(g);
    return list;
  }, [goals, timer.goals]);

  const save = async () => {
    setSaving(true);
    try {
      const res = await api<{ timer: FocusTimerView | null; serverNow: string }>('/api/focus/timer', {
        method: 'PATCH',
        body: { title: title.trim(), categoryId, projectId: projectId || null, goalIds, description },
      });
      onSaved(res);
      setEditing(false);
    } catch (err) {
      toast(friendlyError(err), { error: true });
    } finally { setSaving(false); }
  };

  return (
    <section className={`card focus-timer-card mb-3 ${running ? 'running' : 'paused'}`} aria-label="Active focus session">
      <div className="row wrap mb-2" style={{ justifyContent: 'space-between' }}>
        <div className="row wrap" style={{ gap: 6 }}>
          <CategoryChip category={cat} />
          <span className={`chip ${running ? 'chip-moss' : 'chip-gold'}`}>{running ? 'Focusing' : 'Paused'}</span>
          {timer.project && <Link to={`/projects/${timer.project.id}`} className="chip"><span className="badge-dot" style={{ background: catColor(timer.project.color) }} />{timer.project.name}</Link>}
        </div>
        <span className="xs muted">Started {formatTime(timer.startedAt)}</span>
      </div>

      {!editing && (
        <>
          <h2 className="focus-title">{timer.title || cat?.name || 'Focus session'}</h2>
          <div className={`focus-clock mt-2 mb-2 ${running ? '' : 'paused'}`} role="timer" aria-live="off" aria-label="Elapsed time">{fmtClock(elapsedSeconds)}</div>
          {!running && <p className="small muted mb-2">Paused — the clock is frozen until you resume.</p>}
          {timer.goals.length > 0 && (
            <div className="row wrap mb-2" style={{ gap: 6 }}>
              {timer.goals.map((g) => <Link key={g.id} to={`/goals?open=${g.id}`} className="chip chip-sage">Goal: {g.title}</Link>)}
            </div>
          )}
          {timer.description && <p className="pre-wrap small muted mb-3" style={{ maxWidth: 620 }}>{timer.description}</p>}

          <div className="row wrap">
            {running
              ? <button type="button" className="btn btn-outline" disabled={busy} onClick={onPause}><Pause size={15} /> Pause</button>
              : <button type="button" className="btn btn-outline" disabled={busy} onClick={onResume}><Play size={15} /> Resume</button>}
            <button type="button" className="btn" disabled={busy} onClick={onFinish}><Square size={14} /> Finish &amp; save</button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setEditing(true)}><Pencil size={14} /> Edit details</button>
            <button type="button" className="btn btn-danger" disabled={busy} onClick={onDiscard}><Trash2 size={14} /> Discard</button>
          </div>
        </>
      )}

      {editing && (
        <div>
          <div className="form-row">
            <Field label="Title"><input className="input" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What are you focusing on?" /></Field>
            <Field label="Activity">
              <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Project">
            <select className="select" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">No project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Goals">
            <div className="tags" style={{ gap: 6 }}>
              {goalOptions.length === 0 && <span className="small muted">No active goals.</span>}
              {goalOptions.map((g) => {
                const on = goalIds.includes(g.id);
                return (
                  <button key={g.id} type="button" className={`chip ${on ? 'chip-sage' : ''}`} aria-pressed={on} style={{ cursor: 'pointer', borderColor: on ? 'transparent' : 'var(--border)' }} onClick={() => setGoalIds((ids) => (on ? ids.filter((x) => x !== g.id) : [...ids, g.id]))}>
                    {on && <Check size={11} />} {g.title}
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label="Notes"><textarea className="textarea" style={{ minHeight: 66 }} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
          <div className="row wrap">
            <button type="button" className="btn" disabled={saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save details'}</button>
            <button type="button" className="btn btn-outline" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}

/* ============================================================== history tab */

function HistoryTab({
  categories, projects, goals, onEdit, onChanged,
}: {
  categories: FocusCategory[];
  projects: any[];
  goals: any[];
  onEdit: (entry: FocusEntryView) => void;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [projectId, setProjectId] = useState(params.get('project') ?? '');
  const [goalId, setGoalId] = useState(params.get('goal') ?? '');
  const [source, setSource] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const query = qs({ from, to, categoryId, projectId, goalId, source, q: dq, limit: 300 });
  const { data, loading, error, reload } = useFetch<{ items: FocusEntryView[]; total: number; totalSeconds: number }>(`/api/focus/entries${query}`);
  const openedRef = useRef<string | null>(null);
  const entryParam = params.get('entry');

  // Deep link from global search: open the entry when it is editable.
  useEffect(() => {
    if (!entryParam || !data || openedRef.current === entryParam) return;
    const found = data.items.find((e) => e.id === entryParam);
    if (!found) return;
    openedRef.current = entryParam;
    if (found.editable) onEdit(found);
    else toast('This time was imported from Hackatime and is read-only here.', { error: true });
    const p = new URLSearchParams(params);
    p.delete('entry');
    setParams(p, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryParam, data]);

  const remove = async (entry: FocusEntryView) => {
    const ok = await confirm({
      title: 'Delete this time entry?',
      message: `“${entry.title || entry.category?.name || 'Session'}” (${fmtDuration(entry.durationSeconds)}) will be removed. This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/focus/entries/${entry.id}`, { method: 'DELETE' });
      toast('Entry deleted');
      reload();
      onChanged();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const hasFilters = !!(from || to || categoryId || projectId || goalId || source || q);
  const clearFilters = () => { setFrom(''); setTo(''); setCategoryId(''); setProjectId(''); setGoalId(''); setSource(''); setQ(''); };
  const items = data?.items ?? [];
  const grouped = new Map<string, FocusEntryView[]>();
  for (const e of items) grouped.set(e.entryDate, [...(grouped.get(e.entryDate) ?? []), e]);

  return (
    <div>
      <div className="card mb-3">
        <div className="row wrap mb-2">
          <input className="input" style={{ flex: '2 1 200px' }} placeholder="Search titles, notes…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search time entries" />
          <select className="select" style={{ width: 'auto', flex: '1 1 140px' }} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Filter by activity">
            <option value="">All activities</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="select" style={{ width: 'auto', flex: '1 1 140px' }} value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Filter by project">
            <option value="">All projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <select className="select" style={{ width: 'auto', flex: '1 1 140px' }} value={goalId} onChange={(e) => setGoalId(e.target.value)} aria-label="Filter by goal">
            <option value="">All goals</option>
            {goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
        </div>
        <div className="row wrap">
          <label className="row small muted" style={{ gap: 6 }}>From <input type="date" className="input" style={{ width: 'auto' }} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From date" /></label>
          <label className="row small muted" style={{ gap: 6 }}>To <input type="date" className="input" style={{ width: 'auto' }} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" /></label>
          <select className="select" style={{ width: 'auto' }} value={source} onChange={(e) => setSource(e.target.value)} aria-label="Filter by source">
            <option value="">All sources</option>
            <option value="timer">Timer</option>
            <option value="manual">Manual</option>
            <option value="hackatime">Hackatime</option>
          </select>
          {hasFilters && <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}><X size={13} /> Clear filters</button>}
          <span className="grow" />
          <span className="small muted">{data ? `${data.total} ${data.total === 1 ? 'entry' : 'entries'} · ${fmtDuration(data.totalSeconds)}` : ''}</span>
        </div>
      </div>

      {loading && !data ? <Loading label="Loading history…" /> : error ? <ErrorBanner message={error} onRetry={reload} /> : items.length === 0 ? (
        <EmptyState
          icon={<History size={22} />}
          title={hasFilters ? 'Nothing matches these filters' : 'No time tracked yet'}
          text={hasFilters ? 'Try a wider date range or clear the filters.' : 'Start a focus session or add a manual entry to begin your activity journal.'}
          action={hasFilters ? <button type="button" className="btn btn-outline btn-sm" onClick={clearFilters}>Clear filters</button> : undefined}
        />
      ) : (
        [...grouped.entries()].map(([date, list]) => {
          const dayTotal = list.reduce((a, e) => a + e.durationSeconds, 0);
          return (
            <section key={date} className="mb-3" aria-label={`Entries for ${formatDate(date, 'long')}`}>
              <div className="row-between mb-1">
                <h3 className="small" style={{ fontFamily: 'var(--font-display)', fontSize: '1rem' }}>{relativeDay(date)} <span className="xs muted" style={{ fontWeight: 400 }}>· {formatDate(date, 'medium')}</span></h3>
                <span className="mono small muted">{fmtDuration(dayTotal)}</span>
              </div>
              <div className="card">
                {list.map((e) => {
                  const cat = e.category;
                  return (
                    <div className="list-row" key={e.id}>
                      <span className="cat-ico" style={{ background: catSoft(cat?.color), color: catFg(cat?.color), width: 32, height: 32, borderRadius: 9 }}>
                        <CategoryIcon name={cat?.icon} size={15} />
                      </span>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="row wrap" style={{ gap: 6 }}>
                          <span className="strong truncate">{e.title || cat?.name || 'Session'}</span>
                          {!e.editable && <Lock size={12} className="muted" aria-label="Read-only" />}
                        </div>
                        <div className="row wrap xs muted" style={{ gap: 6 }}>
                          <span>{cat?.name ?? 'Activity'}</span>
                          {e.startAt && e.endAt && <span className="mono">· {formatTime(e.startAt)}–{formatTime(e.endAt)}</span>}
                          {!e.startAt && <span>· {e.source === 'hackatime' ? 'aggregated daily coding total' : 'duration only'}</span>}
                          {e.project && <Link to={`/projects/${e.project.id}`}>· {e.project.name}</Link>}
                          {e.goals.map((g) => <Link key={g.id} to={`/goals?open=${g.id}`}>· {g.title}</Link>)}
                          {e.tags.map((t) => <span key={t} className="tag">{t}</span>)}
                        </div>
                        {e.description && <div className="small muted clamp-2" style={{ marginTop: 2 }}>{e.description}</div>}
                      </div>
                      <SourceChip source={e.source} />
                      <span className="mono strong" style={{ flexShrink: 0 }}>{fmtDuration(e.durationSeconds)}</span>
                      {e.editable ? (
                        <div className="row" style={{ gap: 0, flexShrink: 0 }}>
                          <button type="button" className="icon-btn sm" aria-label={`Edit ${e.title || 'entry'}`} title="Edit" onClick={() => onEdit(e)}><Pencil size={13} /></button>
                          <button type="button" className="icon-btn sm" aria-label={`Delete ${e.title || 'entry'}`} title="Delete" onClick={() => void remove(e)}><Trash2 size={13} /></button>
                        </div>
                      ) : (
                        <span className="xs muted" style={{ flexShrink: 0, width: 56, textAlign: 'right' }} title="Imported from Hackatime. Change it in Hackatime; the next sync updates LittleHome.">read-only</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })
      )}
      <p className="xs muted">
        Coding time imported from Hackatime is stored as an aggregated total per day and is read-only here. Timer and manual entries can be edited or deleted.
      </p>
    </div>
  );
}

/* =============================================================== entry modal */

function EntryModal({
  entry, categories, projects, goals, defaultProjectId, defaultGoalId, onClose, onSaved,
}: {
  entry?: FocusEntryView;
  categories: FocusCategory[];
  projects: any[];
  goals: any[];
  defaultProjectId?: string;
  defaultGoalId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const editing = !!entry;
  const [categoryId, setCategoryId] = useState(entry?.categoryId ?? '');
  const [title, setTitle] = useState(entry?.title ?? '');
  const [mode, setMode] = useState<'range' | 'duration'>(entry?.startAt ? 'range' : 'duration');
  const [entryDate, setEntryDate] = useState(entry?.entryDate ?? todayKey());
  const [start, setStart] = useState(entry?.startAt ? toLocalInput(new Date(entry.startAt)) : toLocalInput(new Date(Date.now() - 3600_000)));
  const [end, setEnd] = useState(entry?.endAt ? toLocalInput(new Date(entry.endAt)) : toLocalInput(new Date()));
  const totalMin = Math.round((entry?.durationSeconds ?? 0) / 60);
  const [hours, setHours] = useState<string>(totalMin >= 60 ? String(Math.floor(totalMin / 60)) : '');
  const [minutes, setMinutes] = useState<string>(totalMin % 60 ? String(totalMin % 60) : (totalMin > 0 && totalMin < 60 ? String(totalMin) : ''));
  const [projectId, setProjectId] = useState(entry?.projectId ?? defaultProjectId ?? '');
  const [goalIds, setGoalIds] = useState<string[]>(entry ? entry.goals.map((g) => g.id) : defaultGoalId ? [defaultGoalId] : []);
  const [tags, setTags] = useState<string[]>(entry?.tags ?? []);
  const [description, setDescription] = useState(entry?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [extraGoal, setExtraGoal] = useState<{ id: string; title: string } | null>(null);

  const goalOptions = useMemo(() => {
    const list = goals.map((g) => ({ id: g.id as string, title: g.title as string }));
    if (extraGoal && !list.some((g) => g.id === extraGoal.id)) list.push(extraGoal);
    for (const g of entry?.goals ?? []) if (!list.some((x) => x.id === g.id)) list.push({ id: g.id, title: g.title });
    return list;
  }, [goals, extraGoal, entry]);

  // A goal passed in from a goal page may not be in the active list.
  useEffect(() => {
    if (!defaultGoalId || goals.some((g) => g.id === defaultGoalId)) return;
    api<{ item: { id: string; title: string } }>(`/api/goals/${defaultGoalId}`)
      .then((r) => setExtraGoal({ id: r.item.id, title: r.item.title }))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultGoalId]);

  const save = async () => {
    if (!categoryId) { toast('Choose an activity', { error: true }); return; }
    let body: Record<string, unknown>;
    if (mode === 'range') {
      if (!start || !end) { toast('Add both a start and an end time', { error: true }); return; }
      const s = new Date(start), e = new Date(end);
      if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) { toast('Enter valid start and end times', { error: true }); return; }
      if (e.getTime() <= s.getTime()) { toast('The end time must be after the start time', { error: true }); return; }
      body = { categoryId, title: title.trim(), startAt: s.toISOString(), endAt: e.toISOString(), projectId: projectId || null, goalIds, tags, description };
    } else {
      const total = (Number(hours) || 0) * 3600 + (Number(minutes) || 0) * 60;
      if (total < 1) { toast('Enter a duration longer than zero', { error: true }); return; }
      body = { categoryId, title: title.trim(), entryDate, durationSeconds: total, startAt: null, endAt: null, projectId: projectId || null, goalIds, tags, description };
    }
    setBusy(true);
    try {
      if (editing && entry) await api(`/api/focus/entries/${entry.id}`, { method: 'PATCH', body });
      else await api('/api/focus/entries', { body });
      toast(editing ? 'Entry updated' : 'Time entry added');
      onSaved();
      onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setBusy(false); }
  };

  const rangePreview = (() => {
    if (mode !== 'range' || !start || !end) return null;
    const s = new Date(start).getTime(), e = new Date(end).getTime();
    if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return null;
    return fmtDuration((e - s) / 1000);
  })();

  return (
    <Modal
      title={editing ? 'Edit time entry' : 'Add time entry'}
      onClose={onClose}
      size="lg"
      footer={(
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button type="button" className="btn" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add entry'}</button>
        </>
      )}
    >
      {entry && !entry.editable && <ErrorBanner message="This time was imported from Hackatime and cannot be edited here." />}
      <Field label="Activity">
        <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Activity">
          <option value="">Choose an activity…</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      <div className="row wrap mb-1" style={{ gap: 6 }}>
        {categories.map((c) => (
          <button key={c.id} type="button" className={`cat-btn ${categoryId === c.id ? 'active' : ''}`} style={{ padding: '6px 9px', fontSize: '0.8rem' }} aria-pressed={categoryId === c.id} onClick={() => setCategoryId(c.id)}>
            <span className="cat-ico" style={{ width: 22, height: 22, background: catSoft(c.color), color: catFg(c.color) }}><CategoryIcon name={c.icon} size={13} /></span>
            {c.name}
          </button>
        ))}
      </div>
      <Field label="Title (optional)">
        <input className="input" value={title} maxLength={200} placeholder="What did you spend time on?" onChange={(e) => setTitle(e.target.value)} />
      </Field>

      <div className="row wrap mb-2">
        <div className="btn-group" role="group" aria-label="How do you want to enter the time?">
          <button type="button" className={mode === 'duration' ? 'active' : ''} onClick={() => setMode('duration')}><Hourglass size={12} style={{ verticalAlign: -2, marginRight: 4 }} />Duration only</button>
          <button type="button" className={mode === 'range' ? 'active' : ''} onClick={() => setMode('range')}><Clock size={12} style={{ verticalAlign: -2, marginRight: 4 }} />Start &amp; end times</button>
        </div>
      </div>

      {mode === 'range' ? (
        <>
          <div className="form-row">
            <Field label="Start"><input type="datetime-local" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label="End"><input type="datetime-local" className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          </div>
          <p className="xs muted mb-2">
            {rangePreview ? `Duration: ${rangePreview}. ` : ''}The entry is filed under the day the session starts (your local timezone).
          </p>
        </>
      ) : (
        <>
          <Field label="Date"><input type="date" className="input" style={{ maxWidth: 200 }} value={entryDate} onChange={(e) => setEntryDate(e.target.value)} /></Field>
          <div className="form-row">
            <Field label="Hours"><input type="number" min={0} max={24} className="input" value={hours} placeholder="0" onChange={(e) => setHours(e.target.value)} /></Field>
            <Field label="Minutes"><input type="number" min={0} max={59} className="input" value={minutes} placeholder="0" onChange={(e) => setMinutes(e.target.value)} /></Field>
          </div>
          <p className="xs muted mb-2">For sessions you did not time. Stored as a duration on this date, without invented start and end times.</p>
        </>
      )}

      <div className="form-row">
        <Field label="Project (optional)">
          <select className="select" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">No project</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="Tags"><TagInput value={tags} onChange={setTags} /></Field>
      </div>

      <Field label="Goals (optional)">
        <div className="tags" style={{ gap: 6 }}>
          {goalOptions.length === 0 && <span className="small muted">No active goals.</span>}
          {goalOptions.map((g) => {
            const on = goalIds.includes(g.id);
            return (
              <button key={g.id} type="button" className={`chip ${on ? 'chip-sage' : ''}`} aria-pressed={on} style={{ cursor: 'pointer', borderColor: on ? 'transparent' : 'var(--border)' }} onClick={() => setGoalIds((ids) => (on ? ids.filter((x) => x !== g.id) : [...ids, g.id]))}>
                {on && <Check size={11} />} {g.title}
              </button>
            );
          })}
        </div>
      </Field>

      <Field label="Notes (optional)">
        <textarea className="textarea" style={{ minHeight: 70 }} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
    </Modal>
  );
}

/* ============================================================ analytics tab */

function DeltaLine({ current, previous, label }: { current: number; previous: number; label: string }) {
  const diff = current - previous;
  const abs = fmtDuration(Math.abs(diff));
  return (
    <span className="small muted">
      Previous period ({label}): {fmtDuration(previous)} · {diff === 0 ? 'same amount' : diff > 0 ? `${abs} more` : `${abs} less`}
    </span>
  );
}

function AnalyticsTab() {
  const today = todayKey();
  const [view, setView] = useState<'daily' | 'weekly' | 'monthly' | 'custom'>('weekly');
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [from, setFrom] = useState(addDaysKey(today, -29));
  const [to, setTo] = useState(today);

  const url = view === 'daily'
    ? `/api/focus/analytics${qs({ view: 'daily', date })}`
    : view === 'weekly'
      ? `/api/focus/analytics${qs({ view: 'weekly', date })}`
      : view === 'monthly'
        ? `/api/focus/analytics${qs({ view: 'monthly', month })}`
        : `/api/focus/analytics${qs({ from, to })}`;
  const { data, loading, error, reload } = useFetch<any>(url);
  const hack = data?.hackatime;
  const status = hack?.status;

  const periodLabel = view === 'daily' ? 'day' : view === 'weekly' ? 'week' : view === 'monthly' ? 'month' : 'range';
  const setCustom = (days: number) => {
    setFrom(addDaysKey(today, -(days - 1)));
    setTo(today);
    setView('custom');
  };

  return (
    <div>
      <div className="card mb-3">
        <div className="row wrap" style={{ justifyContent: 'space-between' }}>
          <div className="btn-group" role="group" aria-label="Analytics view">
            <button type="button" className={view === 'daily' ? 'active' : ''} onClick={() => setView('daily')}>Daily</button>
            <button type="button" className={view === 'weekly' ? 'active' : ''} onClick={() => setView('weekly')}>Weekly</button>
            <button type="button" className={view === 'monthly' ? 'active' : ''} onClick={() => setView('monthly')}>Monthly</button>
            <button type="button" className={view === 'custom' ? 'active' : ''} onClick={() => setView('custom')}>Historical</button>
          </div>
          <div className="row wrap">
            {view === 'daily' && <input type="date" className="input" style={{ width: 'auto' }} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Day" />}
            {view === 'weekly' && <input type="date" className="input" style={{ width: 'auto' }} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Any day in the week" />}
            {view === 'monthly' && <input type="month" className="input" style={{ width: 'auto' }} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />}
            {view === 'custom' && (
              <>
                <label className="row small muted" style={{ gap: 6 }}>From <input type="date" className="input" style={{ width: 'auto' }} value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="From date" /></label>
                <label className="row small muted" style={{ gap: 6 }}>To <input type="date" className="input" style={{ width: 'auto' }} value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="To date" /></label>
              </>
            )}
          </div>
        </div>
        {view === 'custom' && (
          <div className="row wrap mt-2" style={{ gap: 6 }}>
            <span className="xs muted">Quick ranges:</span>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setCustom(7)}>Last 7 days</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setCustom(30)}>Last 30 days</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setCustom(90)}>Last 90 days</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setCustom(365)}>Last year</button>
          </div>
        )}
        {data && (
          <p className="xs muted mt-2">
            {data.from === data.to ? formatDate(data.from, 'long') : `${formatDate(data.from, 'medium')} – ${formatDate(data.to, 'medium')}`}
            {' '}· {data.days} day{data.days === 1 ? '' : 's'} · times grouped by local date ({data.timezone}). Only stored data is shown.
          </p>
        )}
      </div>

      {loading && !data ? <Loading label="Adding up your time…" /> : error ? <ErrorBanner message={error} onRetry={reload} /> : !data ? null : (
        <>
          <div className="grid grid-4 mb-2">
            <div className="stat-tile"><div className="num">{fmtDuration(data.totals.seconds)}</div><div className="lbl">Total tracked time this {periodLabel}</div></div>
            <div className="stat-tile"><div className="num">{fmtDuration(data.totals.codingSeconds)}</div><div className="lbl">Coding (includes Hackatime)</div></div>
            <div className="stat-tile"><div className="num">{fmtDuration(data.totals.nonCodingSeconds)}</div><div className="lbl">Everything else</div></div>
            <div className="stat-tile"><div className="num">{fmtDuration(data.totals.averagePerDaySeconds)}</div><div className="lbl">Average per day · {data.totals.activeDays} active day{data.totals.activeDays === 1 ? '' : 's'}</div></div>
          </div>
          <p className="mb-3">
            <DeltaLine current={data.totals.seconds} previous={data.previous.seconds} label={data.from === data.previous.to ? 'all before this range' : `${formatDate(data.previous.from, 'short')} – ${formatDate(data.previous.to, 'short')}`} />
          </p>

          {!data.hasData && (
            <div className="card card-soft mb-3">
              <p className="small muted">Nothing was tracked in this period. That is simply an empty record — choose another period, start a focus session, or add an entry if you want to remember something.</p>
            </div>
          )}

          {view === 'daily' && (
            <div className="grid grid-2 mb-3">
              <section className="card">
                <h3 className="mb-2">Where the day went</h3>
                <CategoryBreakdown items={data.byCategory} emptyText="No time tracked on this day." />
                {data.hasData && (
                  <div className="mt-2">
                    <div className="label mb-1">How it was recorded</div>
                    <div className="row wrap" style={{ gap: 6 }}>
                      <span className="chip">Timer: {fmtDuration(data.totals.sources.timer)}</span>
                      <span className="chip">Manual: {fmtDuration(data.totals.sources.manual)}</span>
                      <span className="chip chip-moss">Hackatime: {fmtDuration(data.totals.sources.hackatime)}</span>
                    </div>
                  </div>
                )}
              </section>
              <section className="card">
                <h3 className="mb-1">Timeline</h3>
                <p className="xs muted mb-2">Only sessions with real start and end times appear here.</p>
                {data.timeline.length === 0 ? (
                  <p className="small muted">No sessions with start and end times on this day. Aggregated daily totals and duration-only entries are not shown as timeline sessions.</p>
                ) : (
                  data.timeline.map((e: FocusEntryView) => (
                    <div className="list-row" key={e.id}>
                      <span className="mono small muted" style={{ width: 96, flexShrink: 0 }}>{formatTime(e.startAt!)}–{formatTime(e.endAt!)}</span>
                      <span className="badge-dot" style={{ background: catColor(e.category?.color) }} />
                      <span className="grow truncate">{e.title || e.category?.name}</span>
                      <span className="mono small">{fmtDuration(e.durationSeconds)}</span>
                    </div>
                  ))
                )}
              </section>
            </div>
          )}

          {view !== 'daily' && (
            <section className="card mb-3">
              <div className="row-between mb-1">
                <h3>Time per day</h3>
                <span className="xs muted">Coding = darker bars</span>
              </div>
              {data.totals.seconds === 0 ? (
                <p className="small muted">No time tracked in this period, so there is nothing to chart yet.</p>
              ) : (
                <div className="grid grid-2" style={{ gap: 18 }}>
                  <div>
                    <div className="label mb-1">All tracked time</div>
                    <MiniBars data={data.byDay} height={130} labelEvery={view === 'monthly' ? 4 : 1} ariaLabel="Tracked time per day" />
                  </div>
                  <div>
                    <div className="label mb-1">Coding time per day</div>
                    <MiniBars data={data.byDay} height={130} labelEvery={view === 'monthly' ? 4 : 1} colorFor={(d) => (d.codingSeconds && d.codingSeconds > 0 ? 'linear-gradient(180deg, var(--forest), var(--moss))' : undefined)} ariaLabel="Coding time per day" />
                  </div>
                </div>
              )}
            </section>
          )}

          <div className="grid grid-2 mb-3">
            <section className="card">
              <h3 className="mb-2">By activity</h3>
              <CategoryBreakdown items={data.byCategory} />
            </section>
            <section className="card">
              <h3 className="mb-2">By project</h3>
              {data.byProject.length === 0 ? (
                <p className="small muted">No entries in this period are linked to a project. Link a session to a project to see it here.</p>
              ) : (
                data.byProject.map((p: any) => {
                  const total = data.byProject.reduce((a: number, x: any) => a + x.seconds, 0);
                  return (
                    <div className="breakdown-row" key={p.projectId}>
                      <Link to={`/projects/${p.projectId}`} className="row truncate" style={{ gap: 7 }}>
                        <span className="badge-dot" style={{ background: catColor(p.color) }} />
                        <span className="truncate">{p.name}</span>
                      </Link>
                      <span className="breakdown-track"><span style={{ width: `${share(p.seconds, total)}%`, background: catColor(p.color) }} /></span>
                      <span className="mono small" style={{ whiteSpace: 'nowrap' }}>{fmtDuration(p.seconds)}</span>
                    </div>
                  );
                })
              )}
              <p className="xs muted mt-2">Project figures here count tracked entries. All-time Hackatime project totals appear on each project page once you link them.</p>
            </section>
          </div>
        </>
      )}

      {/* Hackatime coding card */}
      <section className="card mb-3" aria-label="Hackatime coding">
        <div className="card-title">
          <h3><Code2 size={16} /> Coding from Hackatime</h3>
          <Link to="/settings#hackatime" className="small">Manage connection</Link>
        </div>
        {!status ? <Loading label="Checking Hackatime…" /> : !status.connected ? (
          <HackatimeStatusLine status={status} />
        ) : (
          <>
            {status.stale && (
              <div className="error-banner mb-2" role="status" style={{ background: 'var(--gold-soft)', color: 'var(--warn)' }}>
                <span className="grow">{status.staleReason || 'Hackatime data may be out of date.'} {!status.account?.needsReauth && 'You can retry syncing in Settings.'}</span>
              </div>
            )}
            {status.account?.lastError && (
              <div className="error-banner mb-2" role="alert"><span className="grow">{status.account.lastError}</span></div>
            )}
            <div className="grid grid-3 mb-3">
              <div className="stat-tile">
                <div className="num">{status.account?.streakDays ?? '—'}</div>
                <div className="lbl">Day{status.account?.streakDays === 1 ? '' : 's'} coding streak (Hackatime)</div>
              </div>
              <div className="stat-tile">
                <div className="num">{hack.projects.length}</div>
                <div className="lbl">Hackatime projects</div>
              </div>
              <div className="stat-tile">
                <div className="num">{fmtDuration(data?.totals.codingSeconds ?? 0)}</div>
                <div className="lbl">Coding time in the selected period</div>
              </div>
            </div>

            {hack.projects.length === 0 ? (
              <p className="small muted mb-2">No Hackatime projects have been synced yet. Run a sync in Settings.</p>
            ) : (
              <div className="mb-3">
                <div className="label mb-1">Coding by project (all-time in Hackatime)</div>
                {hack.projects.map((p: any) => (
                  <div className="list-row" key={p.name}>
                    <span className="grow" style={{ minWidth: 0 }}>
                      <div className="strong small truncate">{p.name}</div>
                      <div className="xs muted">{p.languages.length ? p.languages.join(', ') : 'No languages reported'}{p.archived ? ' · archived' : ''}{p.mappedProjectName ? ` · linked to project “${p.mappedProjectName}”` : ''}</div>
                    </span>
                    <span className="mono small" style={{ flexShrink: 0 }}>{fmtHours(p.totalSeconds)}</span>
                  </div>
                ))}
                <p className="xs muted mt-1">
                  These per-project figures are all-time totals from Hackatime. A project breakdown for a single day, week or month is not available from the documented API, so it is not estimated here.
                </p>
              </div>
            )}

            {hack.languages.length > 0 && (
              <div className="mb-3">
                <div className="label mb-1">Languages used</div>
                <div className="row wrap" style={{ gap: 6 }}>
                  {hack.languages.map((l: any) => <span key={l.language} className="chip">{l.language} · {l.projectCount} project{l.projectCount === 1 ? '' : 's'}</span>)}
                </div>
                <p className="xs muted mt-1">Hackatime reports languages per project; time per language is not available from the documented API and is not invented.</p>
              </div>
            )}

            <div>
              <div className="label mb-1">Recent coding activity</div>
              {hack.recentHeartbeats.length === 0 ? (
                <p className="small muted">No heartbeats in the last week.</p>
              ) : (
                hack.recentHeartbeats.slice(0, 8).map((h: any) => (
                  <div className="list-row" key={h.id}>
                    <span className="mono xs muted" style={{ width: 118, flexShrink: 0 }}>{formatDateTime(h.at)}</span>
                    <span className="grow truncate small">{h.project || 'Coding'}{h.entity ? ` · ${h.entity}` : ''}</span>
                    {h.language && <span className="chip">{h.language}</span>}
                  </div>
                ))
              )}
              <p className="xs muted mt-1">
                Raw Hackatime heartbeats from the last few days. {status.account?.lastSuccessAt ? `Last synced ${formatDateTime(status.account.lastSuccessAt)}; automatic sync runs about every ${status.intervalMinutes} minutes.` : 'Not synced yet.'}
              </p>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

/* =========================================================== categories tab */

function CategoriesTab({ categories, onChanged }: { categories: FocusCategory[]; onChanged: () => void }) {
  const { toast } = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<FocusCategory | 'new' | null>(null);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('clock');
  const [color, setColor] = useState('sage');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  const open = (c: FocusCategory | 'new') => {
    setEditing(c);
    if (c === 'new') { setName(''); setIcon('clock'); setColor('sage'); setDescription(''); }
    else { setName(c.name); setIcon(c.icon); setColor(c.color); setDescription(c.description); }
  };

  const save = async () => {
    if (!name.trim()) { toast('A category needs a name', { error: true }); return; }
    setBusy(true);
    try {
      const body = { name: name.trim(), icon, color, description };
      if (editing === 'new') await api('/api/focus/categories', { body });
      else if (editing) await api(`/api/focus/categories/${editing.id}`, { method: 'PATCH', body });
      toast(editing === 'new' ? 'Activity added' : 'Activity updated');
      setEditing(null);
      onChanged();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setBusy(false); }
  };

  const remove = async (c: FocusCategory) => {
    const ok = await confirm({
      title: `Delete “${c.name}”?`,
      message: 'This removes the activity category. Categories that already have time entries cannot be deleted.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/focus/categories/${c.id}`, { method: 'DELETE' });
      toast('Activity deleted');
      onChanged();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  return (
    <div>
      <div className="row-between mb-2">
        <p className="small muted">Activities are the colours and labels of your time journal. “Coding” is used for time imported from Hackatime and cannot be removed.</p>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => open('new')}><Plus size={14} /> New activity</button>
      </div>
      <div className="grid grid-3">
        {categories.map((c) => (
          <div className="card" key={c.id}>
            <div className="row mb-1">
              <span className="cat-ico" style={{ width: 36, height: 36, borderRadius: 11, background: catSoft(c.color), color: catFg(c.color) }}>
                <CategoryIcon name={c.icon} size={18} />
              </span>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="strong truncate">{c.name}</div>
                <div className="xs muted">{c.systemKey === 'coding' ? 'Used for Hackatime imports' : `Colour: ${c.color}`}</div>
              </div>
            </div>
            {c.description && <p className="small muted mb-2">{c.description}</p>}
            <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => open(c)}><Pencil size={13} /> Edit</button>
              {c.systemKey !== 'coding' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => void remove(c)}><Trash2 size={13} /> Delete</button>}
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <Modal
          title={editing === 'new' ? 'New activity' : `Edit “${editing.name}”`}
          onClose={() => setEditing(null)}
          footer={(
            <>
              <button type="button" className="btn btn-outline" onClick={() => setEditing(null)}>Cancel</button>
              <button type="button" className="btn" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
            </>
          )}
        >
          <Field label="Name"><input className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Music practice" /></Field>
          <Field label="Description (optional)"><input className="input" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="A short note about this activity" /></Field>
          <Field label="Icon">
            <div className="row wrap" style={{ gap: 4 }}>
              {CATEGORY_ICON_NAMES.map((n) => (
                <button key={n} type="button" className="icon-btn" aria-label={`Icon ${n}`} aria-pressed={icon === n} onClick={() => setIcon(n)} style={{ border: icon === n ? '2px solid var(--moss)' : '1px solid var(--border)', background: icon === n ? 'var(--sage-soft)' : 'var(--surface)' }}>
                  <CategoryIcon name={n} size={16} />
                </button>
              ))}
            </div>
          </Field>
          <Field label="Colour">
            <div className="row wrap" style={{ gap: 6 }}>
              {CATEGORY_COLORS.map((col) => (
                <button key={col} type="button" className="icon-btn" aria-label={`Colour ${col}`} aria-pressed={color === col} onClick={() => setColor(col)} style={{ border: color === col ? '2px solid var(--forest)' : '1px solid var(--border)', background: catSoft(col), color: catFg(col) }}>
                  <span className="badge-dot" style={{ background: catColor(col), width: 12, height: 12 }} />
                </button>
              ))}
            </div>
          </Field>
        </Modal>
      )}
    </div>
  );
}

export { todayKey, CalendarDays, Flame, ListChecks, RefreshCw };
