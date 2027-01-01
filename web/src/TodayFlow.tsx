/** Home helpers: guided Today card, Sunday weekly review nudge and the Rediscover tidy-up card. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, Check, Compass, Leaf, NotebookPen, Sparkles, Star, Sun } from 'lucide-react';
import { api } from './api';
import { useFetch, formatDate, formatTime, friendlyError, itemRoute } from './utils';
import { Modal, Field, Loading, ErrorBanner } from './ui';
import { useToast } from './toast';

interface TodayHabit { id: string; name: string; done: boolean; icon: string; color: string }
interface TodayEvent { id: string; title: string; start: string; end: string; allDay: boolean }
interface TodayTask { id: string; title: string; dueDate: string | null; priority: string; project: string | null; overdue: boolean }
interface TodayData {
  date: string;
  tomorrow: string;
  habits: TodayHabit[];
  events: TodayEvent[];
  tasks: TodayTask[];
  topTask: { id: string; title: string; dueDate: string | null; project: string | null } | null;
  journalLine: { entryId: string; text: string } | null;
  closed: boolean;
  close: { entryId: string; taskId: string | null } | null;
  weekly: null | {
    weekStart: string; from: string; to: string; isSunday: boolean; reviewed: boolean;
    counts: { journal: number; tasksCompleted: number; habitLogs: number; goals: number; projects: number; memories: number };
  };
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function TodayCard() {
  const { toast } = useToast();
  const { data, loading, error, reload, setData } = useFetch<TodayData>('/api/today');
  const [lineOpen, setLineOpen] = useState(false);
  const [line, setLine] = useState('');
  const [lineBusy, setLineBusy] = useState(false);
  const [taskBusy, setTaskBusy] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [closeForm, setCloseForm] = useState({ wentWell: '', hard: '', tomorrow: '' });
  const [tomorrowTaskId, setTomorrowTaskId] = useState('');
  const [closeBusy, setCloseBusy] = useState(false);

  useEffect(() => {
    if (data?.journalLine && !lineOpen) setLine(data.journalLine.text);
  }, [data, lineOpen]);

  if (loading && !data) return <div className="card mb-3"><Loading label="Gathering today…" /></div>;
  if (error && !data) return <div className="mb-3"><ErrorBanner message={error} onRetry={reload} /></div>;
  if (!data) return null;

  const doneHabits = data.habits.filter((h) => h.done).length;

  const toggleHabit = async (h: TodayHabit) => {
    try {
      await api(`/api/habits/${h.id}/toggle`, { body: { date: data.date } });
      reload();
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const saveLine = async () => {
    if (!line.trim()) { toast('Write a short line first', { error: true }); return; }
    setLineBusy(true);
    try {
      const res = await api<TodayData>('/api/today/journal-line', { body: { text: line.trim() } });
      setData(res);
      setLineOpen(false);
      window.dispatchEvent(new Event('lh:refresh'));
      toast('Line saved to your journal');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setLineBusy(false); }
  };

  const pickTask = async (taskId: string | null) => {
    setTaskBusy(true);
    try {
      const res = await api<TodayData>('/api/today/top-task', { method: 'PUT', body: { taskId } });
      setData(res);
      if (taskId) toast('Top task picked');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setTaskBusy(false); }
  };

  const completeTopTask = async () => {
    if (!data.topTask) return;
    setTaskBusy(true);
    try {
      await api(`/api/tasks/${data.topTask.id}`, { method: 'PATCH', body: { status: 'done' } });
      const res = await api<TodayData>('/api/today/top-task', { method: 'PUT', body: { taskId: null } });
      setData(res);
      window.dispatchEvent(new Event('lh:refresh'));
      toast('Top task done');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setTaskBusy(false); }
  };

  const openClose = () => {
    setCloseForm({ wentWell: '', hard: '', tomorrow: '' });
    setTomorrowTaskId(data.topTask?.id ?? '');
    setCloseOpen(true);
  };

  const submitClose = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloseBusy(true);
    try {
      const res = await api<{ today: TodayData; entryId: string; taskId: string | null }>('/api/today/close', {
        body: {
          wentWell: closeForm.wentWell,
          hard: closeForm.hard,
          tomorrow: closeForm.tomorrow,
          tomorrowTaskId: tomorrowTaskId || null,
        },
      });
      setData(res.today);
      setCloseOpen(false);
      window.dispatchEvent(new Event('lh:refresh'));
      toast(res.taskId ? 'Day closed. Your task is set for tomorrow.' : 'Day closed and saved to your journal');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setCloseBusy(false); }
  };

  const lineShown = data.journalLine?.text?.trim() ?? '';

  return (
    <>
      <section className="card today-card mb-3" aria-label="Today flow">
        <div className="today-head">
          <div>
            <div className="xs muted today-kicker"><Sun size={13} /> Today · {formatDate(data.date, 'long')}</div>
            <h2 className="today-title">A small walk through your day</h2>
          </div>
          {data.closed && <span className="chip chip-moss"><Check size={12} /> Day closed</span>}
        </div>

        {data.events.length > 0 && (
          <div className="today-events">
            <CalendarDays size={14} />
            <span className="small muted">
              {plural(data.events.length, 'event')} today:{' '}
              {data.events.slice(0, 3).map((ev) => `${ev.allDay ? ev.title : `${formatTime(ev.start)} ${ev.title}`}`).join(' · ')}
              {data.events.length > 3 ? ' …' : ''}
            </span>
          </div>
        )}

        <div className="today-steps">
          {/* 1. Habits */}
          <div className={`today-step ${doneHabits === data.habits.length && data.habits.length > 0 ? 'done' : ''}`}>
            <div className="today-step-head">
              <span className="today-step-num">1</span>
              <span className="today-step-title"><Leaf size={15} /> Check your habits</span>
              <span className="xs muted today-step-status">
                {data.habits.length === 0 ? 'None yet' : `${doneHabits} of ${data.habits.length} done`}
              </span>
            </div>
            {data.habits.length === 0 ? (
              <div className="today-step-body"><Link to="/habits" className="small">Add a habit <ArrowRight size={12} style={{ verticalAlign: -1 }} /></Link></div>
            ) : (
              <div className="today-step-body today-habit-row">
                {data.habits.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    className={`today-habit-chip ${h.done ? 'done' : ''}`}
                    aria-pressed={h.done}
                    aria-label={`${h.done ? 'Undo' : 'Complete'} ${h.name} for today`}
                    onClick={() => void toggleHabit(h)}
                  >
                    {h.done ? <Check size={13} /> : <span className="today-habit-dot" />}
                    {h.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2. Journal line */}
          <div className={`today-step ${lineShown ? 'done' : ''}`}>
            <div className="today-step-head">
              <span className="today-step-num">2</span>
              <span className="today-step-title"><NotebookPen size={15} /> Write a short journal line</span>
              {lineShown && !lineOpen && <span className="xs muted today-step-status">Saved</span>}
            </div>
            <div className="today-step-body">
              {lineOpen ? (
                <div className="today-line-form">
                  <textarea
                    className="textarea"
                    rows={2}
                    value={line}
                    onChange={(e) => setLine(e.target.value)}
                    placeholder="One line about today…"
                    aria-label="Short journal line"
                    autoFocus
                  />
                  <div className="row wrap">
                    <button type="button" className="btn btn-sm" disabled={lineBusy} onClick={() => void saveLine()}>{lineBusy ? 'Saving…' : 'Save line'}</button>
                    {data.journalLine && <button type="button" className="btn btn-outline btn-sm" onClick={() => setLineOpen(false)}>Cancel</button>}
                  </div>
                </div>
              ) : lineShown ? (
                <div className="row wrap today-line-saved">
                  <span className="grow today-line-text">{lineShown}</span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLineOpen(true)}>Edit</button>
                </div>
              ) : (
                <button type="button" className="btn btn-outline btn-sm" onClick={() => { setLine(''); setLineOpen(true); }}>
                  <NotebookPen size={13} /> Write a line
                </button>
              )}
            </div>
          </div>

          {/* 3. Top task */}
          <div className={`today-step ${data.topTask ? 'done' : ''}`}>
            <div className="today-step-head">
              <span className="today-step-num">3</span>
              <span className="today-step-title"><Star size={15} /> Pick a top task</span>
              {data.topTask && <span className="xs muted today-step-status">Chosen</span>}
            </div>
            <div className="today-step-body">
              {data.topTask ? (
                <div className="row wrap today-task-picked">
                  <Link to={`/tasks?open=${data.topTask.id}`} className="strong grow truncate" style={{ minWidth: 0 }}>{data.topTask.title}</Link>
                  <button type="button" className="btn btn-sm" disabled={taskBusy} onClick={() => void completeTopTask()}><Check size={13} /> Done</button>
                  <button type="button" className="btn btn-outline btn-sm" disabled={taskBusy} onClick={() => void pickTask(null)}>Change</button>
                </div>
              ) : data.tasks.length === 0 ? (
                <span className="small muted">No open tasks. <Link to="/tasks">Add one</Link> when something comes up.</span>
              ) : (
                <div className="today-step-body">
                  <div className="today-task-list">
                    {data.tasks.slice(0, 4).map((t) => (
                      <button key={t.id} type="button" className="today-task-chip" disabled={taskBusy} onClick={() => void pickTask(t.id)}>
                        <span className="truncate">{t.title}</span>
                        {t.overdue && <span className="xs overdue">overdue</span>}
                        {!t.overdue && t.dueDate && <span className="xs muted">{t.dueDate === data.date ? 'due today' : `due ${formatDate(t.dueDate, 'short')}`}</span>}
                      </button>
                    ))}
                  </div>
                  {data.tasks.length > 4 && (
                    <select
                      className="select today-task-select"
                      aria-label="Pick another task as your top task"
                      value=""
                      disabled={taskBusy}
                      onChange={(e) => { if (e.target.value) void pickTask(e.target.value); }}
                    >
                      <option value="">More tasks…</option>
                      {data.tasks.slice(4).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                    </select>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 4. Close the day */}
          <div className={`today-step ${data.closed ? 'done' : ''}`}>
            <div className="today-step-head">
              <span className="today-step-num">4</span>
              <span className="today-step-title"><Sparkles size={15} /> Close the day</span>
              {data.closed && <span className="xs muted today-step-status">Saved</span>}
            </div>
            <div className="today-step-body row wrap">
              {data.closed && data.close ? (
                <>
                  <span className="small muted grow">Three short answers are saved in your journal.</span>
                  <Link to={`/journal/${data.close.entryId}`} className="btn btn-outline btn-sm">Open entry</Link>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={openClose}>Edit close</button>
                </>
              ) : (
                <>
                  <span className="small muted grow">What went well, what was hard, and one thing for tomorrow.</span>
                  <button type="button" className="btn btn-sm" onClick={openClose}>Close the day</button>
                </>
              )}
            </div>
          </div>
        </div>

        {data.weekly && (
          <div className="today-weekly" role="status">
            <div className="grow">
              <div className="strong small">
                {data.weekly.reviewed ? 'Weekly review · already written' : 'Weekly review · ready for Sunday'}
              </div>
              <div className="xs muted">
                {data.weekly.from} to {data.weekly.to}: {plural(data.weekly.counts.journal, 'journal entry', 'journal entries')}, {plural(data.weekly.counts.tasksCompleted, 'task')} done, {plural(data.weekly.counts.habitLogs, 'habit check-in')}, {plural(data.weekly.counts.goals, 'goal')} touched.
              </div>
            </div>
            <Link to="/insights?tab=weekly" className="btn btn-outline btn-sm">
              {data.weekly.reviewed ? 'Open review' : 'Start weekly review'} <ArrowRight size={13} />
            </Link>
          </div>
        )}
      </section>

      {closeOpen && (
        <Modal
          title={data.closed ? 'Edit end-of-day close' : 'Close the day'}
          onClose={() => setCloseOpen(false)}
          footer={(
            <>
              <button type="button" className="btn btn-outline" onClick={() => setCloseOpen(false)}>Cancel</button>
              <button type="submit" form="today-close-form" className="btn" disabled={closeBusy}>{closeBusy ? 'Saving…' : data.closed ? 'Save changes' : 'Close the day'}</button>
            </>
          )}
        >
          <form id="today-close-form" onSubmit={(e) => void submitClose(e)}>
            <p className="small muted mb-2">Three short answers become one guided journal entry. Empty answers are left out.</p>
            <Field label="What went well today?">
              <textarea className="textarea" rows={2} value={closeForm.wentWell} onChange={(e) => setCloseForm((f) => ({ ...f, wentWell: e.target.value }))} autoFocus />
            </Field>
            <Field label="What was hard today?">
              <textarea className="textarea" rows={2} value={closeForm.hard} onChange={(e) => setCloseForm((f) => ({ ...f, hard: e.target.value }))} />
            </Field>
            <Field label="One thing for tomorrow">
              <textarea className="textarea" rows={2} value={closeForm.tomorrow} onChange={(e) => setCloseForm((f) => ({ ...f, tomorrow: e.target.value }))} />
            </Field>
            <Field label="Move a task to tomorrow" hint="The chosen task gets tomorrow’s due date. Pick “No task” to leave tasks unchanged.">
              <select className="select" value={tomorrowTaskId} onChange={(e) => setTomorrowTaskId(e.target.value)}>
                <option value="">No task</option>
                {data.tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </Field>
          </form>
        </Modal>
      )}
    </>
  );
}

/** Small weekly Rediscover card: resting projects, stale goals and old notes. Hidden when there is nothing to show. */
export function HomeRediscoverCard() {
  const { data, loading, error, reload } = useFetch<any>('/api/rediscover');
  if (loading && !data) return null;
  if (error) return <div className="mb-3"><ErrorBanner message={error} onRetry={reload} /></div>;
  if (!data) return null;
  const groups: { key: string; title: string; items: any[] }[] = [
    { key: 'inactiveProjects', title: 'Resting projects', items: data.inactiveProjects ?? [] },
    { key: 'staleGoals', title: 'Stale goals', items: data.staleGoals ?? [] },
    { key: 'forgottenNotes', title: 'Old notes', items: data.forgottenNotes ?? [] },
  ].filter((g) => g.items.length > 0);
  if (groups.length === 0) return null;
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  return (
    <section className="card home-rediscover mb-3" aria-label="Rediscover">
      <div className="row-between wrap mb-2">
        <h3 className="row" style={{ gap: 7 }}><Compass size={16} /> Rediscover</h3>
        <Link to="/insights?tab=rediscover" className="small">{total} item{total === 1 ? '' : 's'} to revisit <ArrowRight size={12} style={{ verticalAlign: -1 }} /></Link>
      </div>
      <p className="xs muted mb-2">A small weekly tidy-up. Nothing expires — these are just records that have been resting for a while.</p>
      <div className="home-rediscover-grid">
        {groups.map((g) => (
          <div key={g.key}>
            <div className="label mb-1">{g.title}</div>
            <div className="stack-sm">
              {g.items.slice(0, 3).map((it: any) => (
                <Link key={`${g.key}-${it.id}`} to={itemRoute(it.type, it.id)} className="rediscover-item">
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span className="strong small truncate" style={{ display: 'block' }}>{it.title}</span>
                    <span className="xs muted" style={{ display: 'block' }}>{it.reason}</span>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
