import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Target, Plus, Flag, Archive, Check, Trash2, Pencil, RotateCcw, CalendarDays, Sparkles, ChevronRight, ArrowRight,
} from 'lucide-react';
import { api, qs } from '../api';
import {
  useFetch, formatDate, dueClass, friendlyError, daysUntil, itemRoute,
} from '../utils';
import {
  PageHeader, EmptyState, Loading, ErrorBanner, Modal, Field, TagInput, LinksEditor, Progress,
  DeleteButton, type LinkView,
} from '../ui';
import { useToast } from '../toast';
import { GoalTimePanel } from '../focusShared';
import { GoalPlanModal } from '../AiPanels';

const TYPE_LABEL: Record<string, string> = { short: 'Short-term goal', long: 'Long-term goal', monthly: 'Monthly goal', resolution: 'New Year’s resolution' };
const GOAL_TYPES = ['short', 'long', 'monthly', 'resolution'] as const;

function typeIcon(type: string) {
  if (type === 'resolution') return <Flag size={15} />;
  if (type === 'monthly') return <CalendarDays size={15} />;
  return <Target size={15} />;
}

/* ------------------------------------------------------------- goal form */
function GoalForm({
  goal, presetType, presetYear, onClose, onSaved,
}: {
  goal?: any;
  presetType?: string;
  presetYear?: number;
  onClose: () => void;
  onSaved: (item: any) => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState({
    title: goal?.title ?? '',
    description: goal?.description ?? '',
    type: goal?.type ?? presetType ?? 'short',
    category: goal?.category ?? '',
    status: goal?.status ?? 'active',
    startDate: goal?.startDate ?? '',
    targetDate: goal?.targetDate ?? '',
    resolutionYear: String(goal?.resolutionYear ?? presetYear ?? new Date().getFullYear()),
    progressMode: goal?.progressMode ?? 'manual',
    progress: goal?.progress ?? 0,
  });
  const [tags, setTags] = useState<string[]>(goal?.tags ?? []);
  const [milestones, setMilestones] = useState<{ title: string; dueDate: string }[]>([]);
  const [newMilestone, setNewMilestone] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (k: string, v: unknown) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) { toast('Give the goal a title', { error: true }); return; }
    setSaving(true);
    const payload: Record<string, unknown> = {
      title: form.title,
      description: form.description,
      type: form.type,
      category: form.category,
      startDate: form.startDate || null,
      targetDate: form.targetDate || null,
      resolutionYear: form.type === 'resolution' ? Number(form.resolutionYear) : null,
      progressMode: form.progressMode,
      tags,
    };
    if (goal) {
      payload.status = form.status;
      if (form.progressMode === 'manual') payload.progress = Number(form.progress);
    } else if (milestones.length > 0) {
      payload.progressMode = 'milestones';
      payload.milestones = milestones.map((m) => ({ title: m.title, dueDate: m.dueDate || null }));
    }
    try {
      const res = goal
        ? await api<{ item: any }>(`/api/goals/${goal.id}`, { method: 'PATCH', body: payload })
        : await api<{ item: any }>('/api/goals', { body: payload });
      toast(goal ? 'Goal updated' : 'Goal created');
      window.dispatchEvent(new Event('lh:refresh'));
      onSaved(res.item);
      onClose();
    } catch (err) {
      toast(friendlyError(err), { error: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={goal ? 'Edit goal' : form.type === 'resolution' ? 'New resolution' : 'New goal'} onClose={onClose} size="lg">
      <form onSubmit={(e) => void submit(e)}>
        <Field label="Title"><input className="input" autoFocus value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="What do you want to achieve?" required /></Field>
        <Field label="Description / why it matters"><textarea className="textarea" value={form.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <div className="form-row-3">
          <Field label="Type">
            <select className="select" value={form.type} onChange={(e) => set('type', e.target.value)}>
              {GOAL_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </select>
          </Field>
          <Field label="Category"><input className="input" value={form.category} onChange={(e) => set('category', e.target.value)} placeholder="e.g. Health, School" /></Field>
          {form.type === 'resolution' ? (
            <Field label="Year"><input type="number" className="input" value={form.resolutionYear} onChange={(e) => set('resolutionYear', e.target.value)} min={1990} max={2200} /></Field>
          ) : (
            <Field label="Status">
              <select className="select" value={form.status} onChange={(e) => set('status', e.target.value)}>
                <option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option>
              </select>
            </Field>
          )}
        </div>
        <div className="form-row">
          <Field label="Start date"><input type="date" className="input" value={form.startDate ?? ''} onChange={(e) => set('startDate', e.target.value)} /></Field>
          <Field label="Target date"><input type="date" className="input" value={form.targetDate ?? ''} onChange={(e) => set('targetDate', e.target.value)} /></Field>
        </div>
        <div className="form-row">
          <Field label="Track progress by">
            <select className="select" value={form.progressMode} onChange={(e) => set('progressMode', e.target.value)}>
              <option value="manual">Manual slider</option>
              <option value="milestones">Milestones</option>
              <option value="tasks">Linked tasks</option>
            </select>
          </Field>
          {goal && form.progressMode === 'manual' && (
            <Field label={`Progress: ${form.progress}%`}>
              <input type="range" min={0} max={100} value={form.progress} onChange={(e) => set('progress', Number(e.target.value))} style={{ width: '100%' }} />
            </Field>
          )}
        </div>
        {!goal && (
          <Field label="Milestones (optional)" hint={milestones.length > 0 ? 'Progress will be calculated from milestones.' : 'Add a few steps if you like. You can add more later.'}>
            {milestones.map((m, i) => (
              <div className="row mb-1" key={i}>
                <input className="input" value={m.title} onChange={(e) => setMilestones((list) => list.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} placeholder="Milestone" />
                <input type="date" className="input" style={{ width: 160 }} value={m.dueDate} onChange={(e) => setMilestones((list) => list.map((x, j) => (j === i ? { ...x, dueDate: e.target.value } : x)))} aria-label="Milestone due date" />
                <button type="button" className="icon-btn" aria-label="Remove milestone" onClick={() => setMilestones((list) => list.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
              </div>
            ))}
            <div className="row">
              <input className="input" value={newMilestone} onChange={(e) => setNewMilestone(e.target.value)} placeholder="e.g. Run 5 km without stopping" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (newMilestone.trim()) { setMilestones((l) => [...l, { title: newMilestone.trim(), dueDate: '' }]); setNewMilestone(''); } } }} />
              <button type="button" className="btn btn-outline btn-sm" onClick={() => { if (newMilestone.trim()) { setMilestones((l) => [...l, { title: newMilestone.trim(), dueDate: '' }]); setNewMilestone(''); } }}><Plus size={14} /> Add</button>
            </div>
          </Field>
        )}
        <Field label="Tags"><TagInput value={tags} onChange={setTags} /></Field>
        <div className="row mt-3" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={saving}>{saving ? 'Saving…' : goal ? 'Save changes' : 'Create goal'}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------- goal detail */
function GoalDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { toast } = useToast();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useFetch<{ item: any }>(`/api/goals/${id}`);
  const [newMilestone, setNewMilestone] = useState('');
  const [newDue, setNewDue] = useState('');
  const [editing, setEditing] = useState(false);
  const [slider, setSlider] = useState<number | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const aiStatus = useFetch<{ available: boolean }>('/api/ai/status');
  const goal = data?.item;

  useEffect(() => { if (goal) setSlider(goal.progress); }, [goal?.progress]);

  if (loading && !data) return <Modal title="Goal" onClose={onClose} size="lg"><Loading /></Modal>;
  if (error || !goal) return <Modal title="Goal" onClose={onClose} size="lg"><ErrorBanner message={error ?? 'Not found'} onRetry={reload} /></Modal>;

  const refreshAll = () => { reload(); onChanged(); window.dispatchEvent(new Event('lh:refresh')); };

  const patch = async (body: Record<string, unknown>, msg?: string) => {
    try {
      await api(`/api/goals/${id}`, { method: 'PATCH', body });
      if (msg) toast(msg);
      refreshAll();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const addMilestone = async () => {
    if (!newMilestone.trim()) return;
    try {
      await api(`/api/goals/${id}/milestones`, { body: { title: newMilestone.trim(), dueDate: newDue || null } });
      setNewMilestone(''); setNewDue('');
      refreshAll();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const toggleMilestone = async (m: any) => {
    try {
      await api(`/api/goals/${id}/milestones/${m.id}`, { method: 'PATCH', body: { completed: !m.completed } });
      refreshAll();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const removeMilestone = async (m: any) => {
    try {
      await api(`/api/goals/${id}/milestones/${m.id}`, { method: 'DELETE' });
      refreshAll();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const complete = async () => {
    try {
      await api(`/api/goals/${id}/complete`, { body: {} });
      toast('Goal completed — nicely done');
      refreshAll();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };
  const reopen = async () => {
    try {
      await api(`/api/goals/${id}/reopen`, { body: {} });
      toast('Goal reopened');
      refreshAll();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };
  const archive = async () => {
    try {
      await api(`/api/goals/${id}/archive`, { body: { archived: !goal.archivedAt } });
      toast(goal.archivedAt ? 'Goal restored' : 'Goal archived');
      refreshAll();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  return (
    <>
      <Modal
        title={goal.title}
        onClose={onClose}
        size="lg"
        footer={(
          <>
            {goal.status === 'completed'
              ? <button type="button" className="btn btn-outline" onClick={() => void reopen()}><RotateCcw size={14} /> Reopen</button>
              : <button type="button" className="btn" onClick={() => void complete()}><Check size={15} /> Mark complete</button>}
            <button type="button" className="btn btn-outline" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>
            <button type="button" className="btn btn-outline" onClick={() => void archive()}>{goal.archivedAt ? 'Restore' : 'Archive'}</button>
            <DeleteButton
              label="Delete"
              onConfirm={async () => {
                try {
                  await api(`/api/goals/${id}`, { method: 'DELETE' });
                  toast('Goal deleted');
                  window.dispatchEvent(new Event('lh:refresh'));
                  onChanged();
                  onClose();
                } catch (err) { toast(friendlyError(err), { error: true }); }
              }}
            />
          </>
        )}
      >
        <div className="row wrap mb-2">
          <span className="chip chip-sage">{typeIcon(goal.type)} {TYPE_LABEL[goal.type] ?? goal.type}</span>
          {goal.resolutionYear && <span className="chip chip-gold">{goal.resolutionYear}</span>}
          {goal.category && <span className="chip">{goal.category}</span>}
          <span className={`chip ${goal.status === 'completed' ? 'chip-moss' : goal.status === 'paused' ? 'chip-wood' : 'chip-sage'}`}>{goal.status}</span>
          {goal.carriedToYear && <span className="chip chip-wood">Carried to {goal.carriedToYear}</span>}
          {goal.tags.map((t: string) => <span className="tag" key={t}>{t}</span>)}
        </div>
        {goal.description && <p className="pre-wrap mb-3">{goal.description}</p>}
        <div className="row wrap small muted mb-3">
          {goal.startDate && <span>Started {formatDate(goal.startDate)}</span>}
          {goal.targetDate && <span className={dueClass(goal.targetDate)} style={{ fontWeight: 600 }}>Target {formatDate(goal.targetDate)}{goal.status !== 'completed' ? ` (${daysUntil(goal.targetDate) < 0 ? `${-daysUntil(goal.targetDate)} days ago` : daysUntil(goal.targetDate) === 0 ? 'today' : `in ${daysUntil(goal.targetDate)} days`})` : ''}</span>}
          {goal.completedAt && <span>Completed {formatDate(goal.completedAt)}</span>}
        </div>

        <div className="mb-3">
          <div className="row-between mb-1">
            <span className="label">Progress</span>
            <span className="strong mono">{goal.progress}%</span>
          </div>
          <Progress value={goal.progress} />
          {goal.progressMode === 'manual' && goal.status !== 'completed' && (
            <div className="row mt-2">
              <input
                type="range" min={0} max={100} value={slider ?? goal.progress}
                onChange={(e) => setSlider(Number(e.target.value))}
                onMouseUp={() => { if (slider !== null && slider !== goal.progress) void patch({ progress: slider, progressMode: 'manual' }, 'Progress updated'); }}
                onTouchEnd={() => { if (slider !== null && slider !== goal.progress) void patch({ progress: slider, progressMode: 'manual' }, 'Progress updated'); }}
                onKeyUp={() => { if (slider !== null && slider !== goal.progress) void patch({ progress: slider, progressMode: 'manual' }, 'Progress updated'); }}
                style={{ flex: 1 }} aria-label="Progress percent"
              />
              <span className="xs muted">drag, then release to save</span>
            </div>
          )}
          {goal.progressMode === 'milestones' && goal.milestones.length === 0 && <div className="xs muted mt-1">Add milestones to calculate progress automatically.</div>}
          {goal.progressMode === 'tasks' && <div className="xs muted mt-1">Progress follows the status of linked tasks.</div>}
        </div>

        <div className="mb-3">
          <div className="row-between wrap mb-1">
            <span className="label">Milestones</span>
            {aiStatus.data?.available && goal.status !== 'completed' && (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setPlanOpen(true)}><Sparkles size={13} /> Break it down with AI</button>
            )}
          </div>
          {goal.milestones.length === 0 && <p className="small muted mb-2">Break this goal into steps.</p>}
          {goal.milestones.map((m: any) => (
            <div className={`milestone-row ${m.completed ? 'done' : ''}`} key={m.id}>
              <button type="button" className={`task-check ${m.completed ? 'done' : ''}`} aria-label={m.completed ? `Mark ${m.title} not done` : `Complete ${m.title}`} onClick={() => void toggleMilestone(m)}>
                {m.completed && <Check size={13} />}
              </button>
              <span className="grow ms-title">{m.title}</span>
              {m.dueDate && <span className={`xs mono ${dueClass(m.dueDate)}`}>{formatDate(m.dueDate, 'short')}</span>}
              <button type="button" className="icon-btn sm" aria-label={`Remove milestone ${m.title}`} onClick={() => void removeMilestone(m)}><Trash2 size={13} /></button>
            </div>
          ))}
          <div className="row mt-2">
            <input className="input" value={newMilestone} placeholder="Add a milestone…" onChange={(e) => setNewMilestone(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addMilestone(); } }} aria-label="New milestone title" />
            <input type="date" className="input" style={{ width: 155 }} value={newDue} onChange={(e) => setNewDue(e.target.value)} aria-label="New milestone due date" />
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void addMilestone()}><Plus size={14} /> Add</button>
          </div>
        </div>

        <GoalTimePanel goalId={id} onStart={() => { onClose(); navigate(`/focus?goal=${encodeURIComponent(id)}&tab=timer`); }} />

        <LinksEditor type="goal" id={id} links={goal.links as LinkView[]} onChange={() => reload()} allowTypes={['project', 'task', 'journal', 'note', 'book', 'habit']} />

        {goal.links.some((l: LinkView) => l.direction === 'incoming') && (
          <div className="mt-2">
            <div className="label mb-1">Linked from</div>
            <div className="tags">
              {goal.links.filter((l: LinkView) => l.direction === 'incoming').map((l: LinkView) => (
                <button key={l.relationId} type="button" className="chip chip-moss" onClick={() => { onClose(); navigate(itemRoute(l.item.type, l.item.id)); }}>
                  {l.item.title} <ChevronRight size={12} />
                </button>
              ))}
            </div>
          </div>
        )}
      </Modal>
      {editing && (
        <GoalForm
          goal={goal}
          onClose={() => setEditing(false)}
          onSaved={() => { refreshAll(); }}
        />
      )}
      {planOpen && (
        <GoalPlanModal
          goalId={id}
          title={goal.title}
          description={goal.description ?? ''}
          type={goal.type}
          category={goal.category ?? ''}
          targetDate={goal.targetDate ?? null}
          startDate={goal.startDate ?? null}
          onClose={() => setPlanOpen(false)}
          onApply={async (plan) => {
            const res = await api<{ created: { milestones: number; tasks: number } }>(`/api/goals/${id}/apply-plan`, { body: plan });
            toast(`Added ${res.created.milestones} milestone${res.created.milestones === 1 ? '' : 's'} and ${res.created.tasks} task${res.created.tasks === 1 ? '' : 's'}`);
            setPlanOpen(false);
            refreshAll();
          }}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------- goals page */
export function GoalsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'resolutions' ? 'resolutions' : params.get('tab') === 'archive' ? 'archive' : 'goals';
  const openId = params.get('open');
  const newParam = params.get('new');
  const { toast } = useToast();

  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [q, setQ] = useState('');
  const [formOpen, setFormOpen] = useState<{ presetType?: string; presetYear?: number; goal?: any } | null>(null);
  const [year, setYear] = useState(new Date().getFullYear());
  const [review, setReview] = useState<string | null>(null);
  const [savingReview, setSavingReview] = useState(false);
  const [carryOpen, setCarryOpen] = useState(false);
  const [carryIds, setCarryIds] = useState<string[]>([]);
  const [carryBusy, setCarryBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);

  const list = useFetch<{ items: any[] }>(`/api/goals${qs({ includeArchived: tab === 'archive' ? 1 : 0, archived: tab === 'archive' ? undefined : undefined })}`);
  const resolutions = useFetch<{ items: { year: number; total: number; completed: number; avgProgress: number }[]; currentYear: number }>('/api/resolutions');
  const yearGoals = useFetch<{ items: any[] }>(`/api/goals?type=resolution&year=${year}&includeArchived=1`);
  const reviewData = useFetch<{ year: number; reflection: string }>(`/api/resolutions/review?year=${year}`);
  const aiStatus = useFetch<{ available: boolean }>('/api/ai/status');

  useEffect(() => {
    if (reviewData.data) setReview(reviewData.data.reflection);
  }, [reviewData.data]);

  useEffect(() => {
    if (newParam === 'goal' || newParam === 'resolution') {
      setFormOpen({ presetType: newParam === 'resolution' ? 'resolution' : 'short', presetYear: newParam === 'resolution' ? year : undefined });
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newParam]);

  const setTab = (t: string) => {
    const next = new URLSearchParams();
    if (t !== 'goals') next.set('tab', t);
    setParams(next, { replace: true });
  };
  const openGoal = (id: string) => { const next = new URLSearchParams(params); next.set('open', id); setParams(next); };
  const closeGoal = () => { const next = new URLSearchParams(params); next.delete('open'); setParams(next); };

  const goals = list.data?.items ?? [];
  const filtered = useMemo(() => goals.filter((g) => {
    if (tab === 'goals' && g.archivedAt) return false;
    if (tab === 'goals' && g.type === 'resolution' && typeFilter === 'all') return true;
    if (typeFilter !== 'all' && g.type !== typeFilter) return false;
    if (statusFilter !== 'all' && g.status !== statusFilter) return false;
    if (q.trim() && !`${g.title} ${g.description} ${g.category}`.toLowerCase().includes(q.trim().toLowerCase())) return false;
    return true;
  }), [goals, tab, typeFilter, statusFilter, q]);

  const archived = useMemo(() => goals.filter((g) => g.archivedAt || g.status === 'completed' || g.carriedToYear), [goals]);

  const yearList = useMemo(() => {
    const years = new Set<number>([new Date().getFullYear(), year, ...(resolutions.data?.items ?? []).map((x) => x.year)]);
    if (yearGoals.data?.items?.some((g) => g.resolutionYear)) years.add(year);
    return [...years].sort((a, b) => b - a);
  }, [resolutions.data, year, yearGoals.data]);

  const yearItems = (yearGoals.data?.items ?? []).filter((g) => g.resolutionYear === year);
  const unfinished = yearItems.filter((g) => g.status !== 'completed' && !g.carriedToYear);

  const saveReview = async () => {
    setSavingReview(true);
    try {
      await api('/api/resolutions/review', { method: 'PUT', body: { year, reflection: review ?? '' } });
      toast('Review saved');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSavingReview(false); }
  };

  const draftReview = async () => {
    setAiBusy(true);
    try {
      const done = yearItems.filter((g) => g.status === 'completed').length;
      const ctx = `Year: ${year}\nResolutions: ${yearItems.length}\nCompleted: ${done}\nUnfinished: ${unfinished.length}\nResolution titles: ${yearItems.map((g) => `${g.title} (${g.progress}%)`).join('; ')}`;
      const res = await api<{ text: string }>('/api/ai', { body: { task: 'retrospective', context: ctx } });
      setReview((r) => `${r ? `${r}\n\n` : ''}${res.text}`);
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setAiBusy(false); }
  };

  const carryOver = async () => {
    setCarryBusy(true);
    try {
      const res = await api<{ created: number }>('/api/resolutions/carry-over', { body: { fromYear: year, toYear: year + 1, goalIds: carryIds.length ? carryIds : undefined } });
      toast(`${res.created} resolution${res.created === 1 ? '' : 's'} carried into ${year + 1}`);
      setCarryOpen(false);
      setCarryIds([]);
      setYear(year + 1);
      resolutions.reload();
      yearGoals.reload();
      list.reload();
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setCarryBusy(false); }
  };

  return (
    <div className="page">
      <PageHeader
        title="Goals & Resolutions"
        subtitle="Directions you are moving in, one step at a time."
        actions={<button type="button" className="btn" onClick={() => setFormOpen({ presetType: tab === 'resolutions' ? 'resolution' : 'short', presetYear: tab === 'resolutions' ? year : undefined })}><Plus size={15} /> New goal</button>}
      />

      <div className="btn-group mb-3" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'goals'} className={tab === 'goals' ? 'active' : ''} onClick={() => setTab('goals')}><Target size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Goals</button>
        <button type="button" role="tab" aria-selected={tab === 'resolutions'} className={tab === 'resolutions' ? 'active' : ''} onClick={() => setTab('resolutions')}><Flag size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Resolutions</button>
        <button type="button" role="tab" aria-selected={tab === 'archive'} className={tab === 'archive' ? 'active' : ''} onClick={() => setTab('archive')}><Archive size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Archive</button>
      </div>

      {tab === 'goals' && (
        <>
          <div className="row wrap mb-3" style={{ gap: 10 }}>
            <div className="btn-group">
              {[{ k: 'all', l: 'All types' }, { k: 'short', l: 'Short' }, { k: 'long', l: 'Long' }, { k: 'monthly', l: 'Monthly' }].map((f) => (
                <button key={f.k} type="button" className={typeFilter === f.k ? 'active' : ''} onClick={() => setTypeFilter(f.k)}>{f.l}</button>
              ))}
            </div>
            <select className="select" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
              <option value="all">All statuses</option><option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option>
            </select>
            <input className="input" style={{ width: 220 }} placeholder="Search goals…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search goals" />
          </div>
          {list.loading && !list.data ? <Loading /> : list.error ? <ErrorBanner message={list.error} onRetry={list.reload} /> : filtered.length === 0 ? (
            <EmptyState icon={<Target size={22} />} title={goals.length === 0 ? 'No goals yet' : 'No goals match'} text={goals.length === 0 ? 'A goal can be big or small. Start with one that matters to you now.' : 'Try clearing the filters.'} action={goals.length === 0 ? <button type="button" className="btn" onClick={() => setFormOpen({})}><Plus size={15} /> Set your first goal</button> : undefined} />
          ) : (
            <div className="grid grid-auto">
              {filtered.map((g) => (
                <div key={g.id} role="button" tabIndex={0} className="card card-hover goal-card" onClick={() => openGoal(g.id)} onKeyDown={(e) => { if (e.key === 'Enter') openGoal(g.id); }}>
                  <div className="goal-top">
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="row wrap" style={{ gap: 5, marginBottom: 4 }}>
                        <span className={`chip ${g.type === 'resolution' ? 'chip-gold' : 'chip-sage'}`}>{typeIcon(g.type)} {g.type === 'resolution' ? `Resolution ${g.resolutionYear ?? ''}` : TYPE_LABEL[g.type]?.replace(' goal', '') ?? g.type}</span>
                        {g.category && <span className="chip">{g.category}</span>}
                      </div>
                      <h3 style={{ fontSize: '1.05rem' }}>{g.title}</h3>
                    </div>
                    <span className="goal-progress-num">{g.progress}%</span>
                  </div>
                  {g.description && <p className="small muted clamp-2">{g.description}</p>}
                  <Progress value={g.progress} className={g.status === 'completed' ? 'gold' : ''} />
                  <div className="row-between small muted">
                    <span className={g.targetDate ? dueClass(g.targetDate) : ''}>{g.targetDate ? `Target ${formatDate(g.targetDate)}` : g.status === 'completed' ? 'Completed' : 'No deadline'}</span>
                    <div className="row" style={{ gap: 5 }}>
                      {g.milestones.length > 0 && <span className="xs">{g.milestones.filter((m: any) => m.completed).length}/{g.milestones.length} steps</span>}
                      {g.links.length > 0 && <span className="xs">{g.links.length} linked</span>}
                      {g.status === 'completed' && <span className="chip chip-moss">Done</span>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'resolutions' && (
        <>
          <div className="row wrap mb-3" style={{ gap: 8 }}>
            <span className="label">Year</span>
            <div className="btn-group">
              {yearList.map((y) => <button key={y} type="button" className={year === y ? 'active' : ''} onClick={() => setYear(y)}>{y}</button>)}
            </div>
            <div className="grow" />
            <button type="button" className="btn btn-outline btn-sm" disabled={unfinished.length === 0} onClick={() => { setCarryIds(unfinished.map((g) => g.id)); setCarryOpen(true); }}>
              <ArrowRight size={14} /> Carry unfinished to {year + 1}
            </button>
          </div>

          {resolutions.data && resolutions.data.items.length > 0 && (
            <div className="row wrap mb-3" style={{ gap: 8 }}>
              {resolutions.data.items.map((r) => (
                <button key={r.year} type="button" className={`card card-soft card-pad-sm card-hover ${year === r.year ? '' : ''}`} style={{ borderColor: year === r.year ? 'var(--moss)' : undefined, textAlign: 'left' }} onClick={() => setYear(r.year)}>
                  <div className="strong">{r.year}</div>
                  <div className="xs muted">{r.completed}/{r.total} kept · {r.avgProgress}% avg</div>
                </button>
              ))}
            </div>
          )}

          {yearGoals.loading && !yearGoals.data ? <Loading /> : yearGoals.error ? <ErrorBanner message={yearGoals.error} onRetry={yearGoals.reload} /> : yearItems.length === 0 ? (
            <EmptyState icon={<Flag size={22} />} title={`No resolutions for ${year}`} text="Resolutions are just goals with a year attached. Add your own when you are ready." action={<button type="button" className="btn" onClick={() => setFormOpen({ presetType: 'resolution', presetYear: year })}><Plus size={15} /> Add a resolution for {year}</button>} />
          ) : (
            <>
              <div className="grid grid-auto">
                {yearItems.map((g) => (
                  <div key={g.id} role="button" tabIndex={0} className="card card-hover goal-card" onClick={() => openGoal(g.id)} onKeyDown={(e) => { if (e.key === 'Enter') openGoal(g.id); }}>
                    <div className="goal-top">
                      <h3 style={{ fontSize: '1.02rem' }} className="grow">{g.title}</h3>
                      <span className="goal-progress-num">{g.progress}%</span>
                    </div>
                    {g.description && <p className="small muted clamp-2">{g.description}</p>}
                    <Progress value={g.progress} className={g.status === 'completed' ? 'gold' : ''} />
                    <div className="row wrap small muted" style={{ gap: 6 }}>
                      {g.status === 'completed' && <span className="chip chip-moss"><Check size={12} /> Kept</span>}
                      {g.carriedToYear && <span className="chip chip-wood">Carried to {g.carriedToYear}</span>}
                      {g.milestones.length > 0 && <span className="xs">{g.milestones.filter((m: any) => m.completed).length}/{g.milestones.length} steps</span>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="section-title"><h2>End-of-year review · {year}</h2></div>
              <div className="card">
                <p className="small muted mb-2">Look back without judgement. What worked? What would you carry forward or let go?</p>
                <textarea className="textarea" style={{ minHeight: 150 }} value={review ?? ''} onChange={(e) => setReview(e.target.value)} placeholder="Write your review of the year…" aria-label="Year review" />
                <div className="row wrap mt-2">
                  {aiStatus.data?.available && <button type="button" className="btn btn-outline btn-sm" disabled={aiBusy} onClick={() => void draftReview()}><Sparkles size={14} /> {aiBusy ? 'Thinking…' : 'Draft a reflection'}</button>}
                  <div className="grow" />
                  <button type="button" className="btn btn-sm" disabled={savingReview || review === null} onClick={() => void saveReview()}>{savingReview ? 'Saving…' : 'Save review'}</button>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {tab === 'archive' && (
        list.loading && !list.data ? <Loading /> : list.error ? <ErrorBanner message={list.error} onRetry={list.reload} /> : archived.length === 0 ? (
          <EmptyState icon={<Archive size={22} />} title="Nothing archived yet" text="Completed, archived and carried-over goals are kept here for the long run." />
        ) : (
          <div className="stack">
            {archived.map((g) => (
              <div key={g.id} className="card card-hover goal-card" role="button" tabIndex={0} onClick={() => openGoal(g.id)} onKeyDown={(e) => { if (e.key === 'Enter') openGoal(g.id); }}>
                <div className="row-between wrap">
                  <div className="row wrap" style={{ gap: 6 }}>
                    <span className="strong">{g.title}</span>
                    <span className="chip">{TYPE_LABEL[g.type] ?? g.type}</span>
                    {g.resolutionYear && <span className="chip chip-gold">{g.resolutionYear}</span>}
                    {g.status === 'completed' && <span className="chip chip-moss">Completed {g.completedAt ? formatDate(g.completedAt) : ''}</span>}
                    {g.archivedAt && <span className="chip chip-wood">Archived</span>}
                    {g.carriedToYear && <span className="chip chip-wood">Carried to {g.carriedToYear}</span>}
                  </div>
                  <span className="small mono muted">{g.progress}%</span>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {openId && (
        <GoalDetail
          id={openId}
          onClose={closeGoal}
          onChanged={() => { list.reload(); yearGoals.reload(); resolutions.reload(); }}
        />
      )}

      {formOpen && (
        <GoalForm
          goal={formOpen.goal}
          presetType={formOpen.presetType}
          presetYear={formOpen.presetYear}
          onClose={() => setFormOpen(null)}
          onSaved={(item) => {
            list.reload();
            yearGoals.reload();
            resolutions.reload();
            if (item.type === 'resolution' && item.resolutionYear) {
              setYear(item.resolutionYear);
              setTab('resolutions');
            }
          }}
        />
      )}

      {carryOpen && (
        <Modal
          title={`Carry unfinished resolutions into ${year + 1}`}
          onClose={() => setCarryOpen(false)}
          footer={(
            <>
              <button type="button" className="btn btn-outline" onClick={() => setCarryOpen(false)}>Cancel</button>
              <button type="button" className="btn" disabled={carryBusy || carryIds.length === 0} onClick={() => void carryOver()}>{carryBusy ? 'Carrying…' : `Carry ${carryIds.length} into ${year + 1}`}</button>
            </>
          )}
        >
          <p className="small muted mb-2">The originals stay in {year} marked “carried to {year + 1}”. Fresh copies with the same milestones start at 0% in {year + 1}.</p>
          {unfinished.map((g) => (
            <label key={g.id} className="checkbox" style={{ display: 'flex', padding: '7px 0', borderBottom: '1px solid var(--border)' }}>
              <input
                type="checkbox"
                checked={carryIds.includes(g.id)}
                onChange={(e) => setCarryIds((ids) => (e.target.checked ? [...ids, g.id] : ids.filter((x) => x !== g.id)))}
              />
              <span className="grow">{g.title}</span>
              <span className="xs muted mono">{g.progress}%</span>
            </label>
          ))}
        </Modal>
      )}
    </div>
  );
}
