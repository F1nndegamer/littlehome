import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, RefreshCw, ArrowUp, ArrowDown, Trash2, Plus, Compass, Lightbulb, Check, Save } from 'lucide-react';
import { api } from './api';
import { useFetch, itemRoute, sourceRoute, TYPE_LABELS, formatDate, friendlyError } from './utils';
import { Loading, ErrorBanner, EmptyState, Modal } from './ui';
import { useToast } from './toast';
import { Markdown } from './Markdown';

/* ------------------------------------------------------------ weekly review */
export function WeeklyReviewCard({ week, onWeekChange }: { week: string; onWeekChange: (w: string) => void }) {
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<any>(`/api/weekly-review?week=${week}`);
  const status = useFetch<{ available: boolean }>('/api/ai/status');
  const [content, setContent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const draft = content ?? data?.review?.content ?? '';
  const aiOn = !!status.data?.available;
  const sources: any[] = data?.review?.sources ?? [];

  const generate = async () => {
    setBusy(true);
    try {
      const res = await api<{ review: { content: string } }>('/api/weekly-review/generate', { body: { week } });
      setContent(null);
      reload();
      if (res.review?.content) toast('Weekly review drafted — edit it as you like');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setBusy(false); }
  };

  const save = async () => {
    setSaving(true);
    try {
      await api('/api/weekly-review', { method: 'PUT', body: { week, content: draft } });
      toast('Weekly review saved');
      reload();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(false); }
  };

  if (loading && !data) return <Loading label="Gathering your week…" />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  if (!data) return null;
  const c = data.counts;

  return (
    <div className="stack">
      <div className="row wrap mb-2" style={{ gap: 10 }}>
        <span className="label">Week of</span>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => onWeekChange(shiftWeek(week, -7))} aria-label="Previous week">←</button>
        <input type="date" className="input" style={{ width: 'auto' }} value={week} onChange={(e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) onWeekChange(e.target.value); }} aria-label="Week starting" />
        <button type="button" className="btn btn-outline btn-sm" onClick={() => onWeekChange(shiftWeek(week, 7))} aria-label="Next week">→</button>
        <span className="small muted">{formatDate(data.from, 'medium')} – {formatDate(data.to, 'medium')}</span>
        <div className="grow" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => reload()}><RefreshCw size={13} /> Refresh</button>
      </div>

      <div className="grid grid-4">
        <div className="stat-tile"><div className="num">{c.journal}</div><div className="lbl">journal entries</div></div>
        <div className="stat-tile"><div className="num">{c.tasksCompleted}</div><div className="lbl">tasks done</div></div>
        <div className="stat-tile"><div className="num">{c.habitLogs}</div><div className="lbl">habit check-ins</div></div>
        <div className="stat-tile"><div className="num">{Math.round((c.trackMinutes ?? 0) / 6) / 10}h</div><div className="lbl">tracked time</div></div>
      </div>

      <div className="grid grid-2" style={{ gap: 16 }}>
        <div>
          <div className="label mb-1">Happened this week</div>
          {data.journal.length === 0 && data.tasksCompleted.length === 0 && data.memories.length === 0 && data.achievements.length === 0 && data.books.finished.length === 0 ? (
            <p className="small muted mb-2">A quiet week in your records — nothing is missing, it simply may not have been written down.</p>
          ) : (
            <ul className="small" style={{ margin: '0 0 10px', paddingLeft: 18 }}>
              {data.journal.map((j: any) => <li key={`j-${j.id}`}><Link to={itemRoute('journal', j.id)}>{j.title}</Link> <span className="muted">· {formatDate(j.date, 'short')}</span></li>)}
              {data.tasksCompleted.map((t: any) => <li key={`t-${t.id}`}>Done: {t.title}{t.project ? <span className="muted"> · {t.project}</span> : null}</li>)}
              {data.books.finished.map((b: any) => <li key={`b-${b.id}`}>Finished reading <Link to={itemRoute('book', b.id)}>{b.title}</Link></li>)}
              {data.memories.map((m: any) => <li key={`m-${m.id}`}>{m.title} <span className="muted">· {formatDate(m.date, 'short')}</span></li>)}
              {data.achievements.map((a: any) => <li key={`a-${a.id}`}>{a.title}</li>)}
            </ul>
          )}
          {data.goals.length > 0 && (
            <>
              <div className="label mb-1">Goals touched</div>
              <div className="row wrap mb-2" style={{ gap: 5 }}>{data.goals.map((g: any) => <Link key={g.id} to={itemRoute('goal', g.id)} className="chip">{g.title} · {g.progress}%</Link>)}</div>
            </>
          )}
          {data.projects.length > 0 && (
            <>
              <div className="label mb-1">Projects</div>
              <div className="row wrap mb-2" style={{ gap: 5 }}>{data.projects.map((p: any) => <Link key={p.id} to={itemRoute('project', p.id)} className="chip chip-sage">{p.name}{p.doneTasks > 0 ? ` · ${p.doneTasks} task${p.doneTasks === 1 ? '' : 's'}` : ''}</Link>)}</div>
            </>
          )}
        </div>
        <div>
          <div className="label mb-1">Still in progress</div>
          {data.tasksOpen.length === 0 ? <p className="small muted mb-2">No open tasks.</p> : (
            <ul className="small" style={{ margin: '0 0 10px', paddingLeft: 18 }}>
              {data.tasksOpen.slice(0, 8).map((t: any) => <li key={t.id}><Link to={itemRoute('task', t.id)}>{t.title}</Link>{t.project ? <span className="muted"> · {t.project}</span> : null}{t.overdue ? <span className="muted"> · was due {formatDate(t.dueDate, 'short')}</span> : null}</li>)}
            </ul>
          )}
          <div className="label mb-1">Habits</div>
          {data.habits.length === 0 ? <p className="small muted mb-2">No habits yet.</p> : (
            <div className="row wrap" style={{ gap: 5 }}>{data.habits.map((h: any) => <span key={h.id} className="chip">{h.name}: {h.logs} this week</span>)}</div>
          )}
          {Object.keys(data.time.byCategory ?? {}).length > 0 && (
            <>
              <div className="label mb-1 mt-2">Time by activity</div>
              <div className="row wrap" style={{ gap: 5 }}>{Object.entries(data.time.byCategory).map(([k, v]) => <span key={k} className="chip chip-moss">{k}: {Math.round(Number(v) / 6) / 10}h</span>)}</div>
            </>
          )}
        </div>
      </div>

      <div className="divider" />
      <div className="row-between wrap mb-1" style={{ gap: 8 }}>
        <span className="label">Weekly review draft</span>
        <div className="row wrap" style={{ gap: 6 }}>
          {draft && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowPreview((v) => !v)}>{showPreview ? 'Edit text' : 'Preview'}</button>}
          {aiOn && (
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void generate()}>
              <Sparkles size={13} /> {busy ? 'Thinking…' : draft ? 'Regenerate with AI' : 'Draft review with AI'}
            </button>
          )}
        </div>
      </div>
      {!aiOn && <p className="xs muted mb-1">The AI helper is off, so the review is written by you. The real numbers above are always available. Enable AI in <Link to="/settings">Settings</Link> to draft it automatically.</p>}
      {showPreview ? (
        <div className="card card-soft"><Markdown text={draft} /></div>
      ) : (
        <textarea className="textarea" style={{ minHeight: 220 }} value={draft} onChange={(e) => setContent(e.target.value)} placeholder="Write your own review of the week, or let AI draft one from the real records above. Nothing is shared unless you save it." aria-label="Weekly review draft" />
      )}
      {sources.length > 0 && (
        <details className="ask-sources">
          <summary>Sources used in this draft ({sources.length})</summary>
          <div className="ask-source-list">
            {sources.map((s: any) => (
              <Link key={`${s.ref}-${s.type}-${s.id}`} to={sourceRoute(s.type, s.id)} className="ask-source">
                <span className="ref-chip">{s.ref}</span>
                <span className="grow"><span className="strong">{s.title}</span> <span className="xs muted">{TYPE_LABELS[s.type] ?? s.type} · {s.subtitle}</span></span>
              </Link>
            ))}
          </div>
        </details>
      )}
      <div className="row wrap" style={{ gap: 8 }}>
        <span className="xs muted grow">Citations like [S1] refer to the sources listed above. You can edit everything freely.</span>
        <button type="button" className="btn btn-sm" disabled={saving || !data} onClick={() => void save()}><Save size={14} /> {saving ? 'Saving…' : 'Save review'}</button>
      </div>
    </div>
  );
}

function shiftWeek(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* ------------------------------------------------------------ rediscover */
export function RediscoverCard() {
  const { data, loading, error, reload } = useFetch<any>('/api/rediscover');
  if (loading && !data) return <Loading label="Looking back…" />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  if (!data) return null;
  const sections: { key: string; title: string; note: string; items: any[] }[] = [
    { key: 'onThisDay', title: 'On this day', note: 'From earlier years, on today’s date.', items: data.onThisDay },
    { key: 'relatedIdeas', title: 'Connected to what you are working on', note: 'Older notes and entries that touch current projects or tags.', items: data.relatedIdeas },
    { key: 'inactiveProjects', title: 'Projects resting for a while', note: 'No pressure — just a gentle reminder they exist.', items: data.inactiveProjects },
    { key: 'staleGoals', title: 'Goals you have not looked at lately', note: 'A good moment to check if they still fit.', items: data.staleGoals },
    { key: 'forgottenNotes', title: 'Notes you have not revisited', note: 'Older notes that might still hold something useful.', items: data.forgottenNotes },
  ];
  const any = sections.some((s) => s.items.length > 0) || (data.letters?.waiting?.length ?? 0) > 0;
  return (
    <div className="stack">
      {(data.letters?.waiting?.length ?? 0) > 0 && (
        <div className="card card-soft insight-note" style={{ borderColor: 'var(--gold)' }}>
          <Compass size={16} style={{ color: 'var(--gold)', flexShrink: 0 }} />
          <div className="grow">
            <div className="strong small">A letter to yourself is waiting</div>
            <p className="xs muted mt-1">{data.letters.waiting.map((l: any) => l.title).join(', ')} — its unlock date has arrived.</p>
          </div>
          <Link to="/letters" className="btn btn-outline btn-sm">Open letters</Link>
        </div>
      )}
      {!any && <EmptyState icon={<Compass size={22} />} title="Nothing to rediscover yet" text="As you write, finish and plan things, gentle reminders will appear here — with the reason why." />}
      {sections.filter((s) => s.items.length > 0).map((sec) => (
        <div key={sec.key}>
          <div className="row-between wrap"><span className="label">{sec.title}</span><span className="xs muted">{sec.note}</span></div>
          <div className="mt-1">
            {sec.items.map((it: any) => (
              <Link key={`${sec.key}-${it.type}-${it.id}`} to={sourceRoute(it.type, it.id)} className="rediscover-item">
                <span className="chip">{TYPE_LABELS[it.type] ?? it.type}</span>
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="strong">{it.title}</span>
                  {it.snippet && <span className="small muted clamp-1" style={{ display: 'block' }}>{it.snippet}</span>}
                  <span className="xs muted" style={{ display: 'block' }}>{it.reason}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------ goal plan modal */
interface Plan {
  milestones: { title: string; dueDate: string | null }[];
  steps: string[];
  firstTasks: { title: string; description: string }[];
  obstacles: { title: string; mitigation: string }[];
  timeline: { note: string; suggestedStart: string | null; suggestedTarget: string | null };
}

/**
 * Review and edit an AI goal plan before anything is saved.
 * `onApply` receives only the items the user kept (after editing, removing and reordering).
 */
export function GoalPlanModal({
  goalId, title, description, type, category, targetDate, startDate, onClose, onApply,
}: {
  goalId?: string; title: string; description: string; type?: string; category?: string;
  targetDate?: string | null; startDate?: string | null;
  onClose: () => void;
  onApply: (plan: { milestones: { title: string; dueDate: string | null }[]; tasks: { title: string; description: string }[] }) => Promise<void> | void;
}) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [contextUsed, setContextUsed] = useState<{ type: string; id: string; title: string }[]>([]);
  const [applying, setApplying] = useState(false);

  const load = async () => {
    setLoading(true); setError(null);
    try {
      const res = await api<{ suggestion: Plan; contextUsed: { type: string; id: string; title: string }[] }>('/api/ai/goal-breakdown', {
        body: { title, description, type, category, targetDate: targetDate || null, startDate: startDate || null, goalId: goalId || null },
      });
      setPlan(res.suggestion);
      setContextUsed(res.contextUsed ?? []);
    } catch (err) { setError(friendlyError(err)); } finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, []);

  const move = <T,>(list: T[], from: number, to: number): T[] => {
    if (to < 0 || to >= list.length) return list;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
  };

  const apply = async () => {
    if (!plan) return;
    setApplying(true);
    try {
      await onApply({
        milestones: plan.milestones.filter((m) => m.title.trim()).map((m) => ({ title: m.title.trim(), dueDate: m.dueDate || null })),
        tasks: plan.firstTasks.filter((t) => t.title.trim()).map((t) => ({ title: t.title.trim(), description: t.description.trim() })),
      });
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setApplying(false); }
  };

  const nothingToSave = !!plan && plan.milestones.filter((m) => m.title.trim()).length === 0 && plan.firstTasks.filter((t) => t.title.trim()).length === 0;

  return (
    <Modal title={<><Sparkles size={18} style={{ verticalAlign: -3, color: 'var(--gold)' }} /> Suggested plan</>} onClose={onClose} size="lg" footer={plan && !loading ? (
          <>
            <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
            <button type="button" className="btn btn-outline" onClick={() => void load()}>Try again</button>
            <button type="button" className="btn" disabled={applying || nothingToSave} onClick={() => void apply()}>
              <Check size={15} /> {applying ? 'Adding…' : goalId ? 'Add selected items' : 'Add to this goal'}
            </button>
          </>
        ) : undefined}>
        <div>
          {contextUsed.length > 0 && (
            <p className="xs muted mb-2">Context used: {contextUsed.map((c) => c.title).join(', ')}.</p>
          )}
          {loading && <Loading label="Thinking about your goal…" />}
          {error && !loading && (
            <>
              <ErrorBanner message={error} />
              <div className="row mt-3" style={{ justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-outline" onClick={onClose}>Close</button>
                <button type="button" className="btn" onClick={() => void load()}>Try again</button>
              </div>
            </>
          )}
          {plan && !loading && (
            <>
              <p className="small muted mb-3">This is a suggestion only. Nothing is saved until you press <strong>Add selected items</strong>. Edit, remove or reorder anything first.</p>

              <div className="label mb-1">Milestones</div>
              {plan.milestones.length === 0 && <p className="small muted mb-2">No milestones suggested.</p>}
              {plan.milestones.map((m, i) => (
                <div className="row mb-1" key={i}>
                  <span className="ref-chip">{i + 1}</span>
                  <input className="input" value={m.title} onChange={(e) => setPlan({ ...plan, milestones: plan.milestones.map((x, j) => j === i ? { ...x, title: e.target.value } : x) })} aria-label={`Milestone ${i + 1}`} />
                  <input type="date" className="input" style={{ width: 150 }} value={m.dueDate ?? ''} onChange={(e) => setPlan({ ...plan, milestones: plan.milestones.map((x, j) => j === i ? { ...x, dueDate: e.target.value || null } : x) })} aria-label={`Milestone ${i + 1} due date`} />
                  <button type="button" className="icon-btn sm" aria-label={`Move milestone ${i + 1} up`} onClick={() => setPlan({ ...plan, milestones: move(plan.milestones, i, i - 1) })}><ArrowUp size={13} /></button>
                  <button type="button" className="icon-btn sm" aria-label={`Move milestone ${i + 1} down`} onClick={() => setPlan({ ...plan, milestones: move(plan.milestones, i, i + 1) })}><ArrowDown size={13} /></button>
                  <button type="button" className="icon-btn sm" aria-label={`Remove milestone ${i + 1}`} onClick={() => setPlan({ ...plan, milestones: plan.milestones.filter((_, j) => j !== i) })}><Trash2 size={13} /></button>
                </div>
              ))}
              <button type="button" className="btn btn-ghost btn-sm mb-3" onClick={() => setPlan({ ...plan, milestones: [...plan.milestones, { title: '', dueDate: null }] })}><Plus size={13} /> Add milestone</button>

              <div className="label mb-1">First tasks</div>
              {plan.firstTasks.length === 0 && <p className="small muted mb-2">No tasks suggested.</p>}
              {plan.firstTasks.map((t, i) => (
                <div className="row mb-1" key={i} style={{ alignItems: 'flex-start' }}>
                  <div className="grow stack-sm">
                    <input className="input" value={t.title} placeholder="Task title" onChange={(e) => setPlan({ ...plan, firstTasks: plan.firstTasks.map((x, j) => j === i ? { ...x, title: e.target.value } : x) })} aria-label={`Task ${i + 1} title`} />
                    <input className="input" value={t.description} placeholder="Short detail (optional)" onChange={(e) => setPlan({ ...plan, firstTasks: plan.firstTasks.map((x, j) => j === i ? { ...x, description: e.target.value } : x) })} aria-label={`Task ${i + 1} detail`} />
                  </div>
                  <button type="button" className="icon-btn sm" aria-label={`Move task ${i + 1} up`} onClick={() => setPlan({ ...plan, firstTasks: move(plan.firstTasks, i, i - 1) })}><ArrowUp size={13} /></button>
                  <button type="button" className="icon-btn sm" aria-label={`Move task ${i + 1} down`} onClick={() => setPlan({ ...plan, firstTasks: move(plan.firstTasks, i, i + 1) })}><ArrowDown size={13} /></button>
                  <button type="button" className="icon-btn sm" aria-label={`Remove task ${i + 1}`} onClick={() => setPlan({ ...plan, firstTasks: plan.firstTasks.filter((_, j) => j !== i) })}><Trash2 size={13} /></button>
                </div>
              ))}
              <button type="button" className="btn btn-ghost btn-sm mb-3" onClick={() => setPlan({ ...plan, firstTasks: [...plan.firstTasks, { title: '', description: '' }] })}><Plus size={13} /> Add task</button>

              {plan.steps.length > 0 && (
                <>
                  <div className="label mb-1">Smaller steps</div>
                  <ul className="small" style={{ margin: '0 0 10px', paddingLeft: 18 }}>{plan.steps.map((s, i) => <li key={i}>{s}</li>)}</ul>
                </>
              )}
              {plan.obstacles.length > 0 && (
                <>
                  <div className="label mb-1">Possible obstacles</div>
                  <ul className="small" style={{ margin: '0 0 10px', paddingLeft: 18 }}>
                    {plan.obstacles.map((o, i) => <li key={i}><strong>{o.title}</strong>{o.mitigation ? ` — ${o.mitigation}` : ''}</li>)}
                  </ul>
                </>
              )}
              {(plan.timeline.note || plan.timeline.suggestedTarget) && (
                <>
                  <div className="label mb-1">Suggested timeline</div>
                  <p className="small mb-2">
                    {plan.timeline.suggestedStart ? `Start ${formatDate(plan.timeline.suggestedStart, 'medium')}` : ''}
                    {plan.timeline.suggestedStart && plan.timeline.suggestedTarget ? ' → ' : ''}
                    {plan.timeline.suggestedTarget ? `target ${formatDate(plan.timeline.suggestedTarget, 'medium')}` : ''}
                    {plan.timeline.note ? `${plan.timeline.suggestedTarget || plan.timeline.suggestedStart ? ' · ' : ''}${plan.timeline.note}` : ''}
                  </p>
                </>
              )}
              <p className="xs muted">Generated by your AI endpoint from this goal and related records. Review before saving.</p>
            </>
          )}
        </div>
    </Modal>
  );
}

/* ------------------------------------------------------------ rediscover for small spots */
export function OnThisDayMini() {
  const { data } = useFetch<any>('/api/rediscover');
  const items: any[] = data?.onThisDay ?? [];
  if (items.length === 0) return null;
  return (
    <div>
      <div className="label mb-1"><Lightbulb size={13} style={{ verticalAlign: -2 }} /> On this day in earlier years</div>
      {items.slice(0, 3).map((it) => (
        <Link key={`${it.type}-${it.id}`} to={sourceRoute(it.type, it.id)} className="rediscover-item">
          <span className="chip">{TYPE_LABELS[it.type] ?? it.type}</span>
          <span className="grow"><span className="strong">{it.title}</span><span className="xs muted" style={{ display: 'block' }}>{it.reason}</span></span>
        </Link>
      ))}
    </div>
  );
}
