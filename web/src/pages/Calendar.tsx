import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft, ChevronRight, Plus, CalendarDays, Pencil, Link2, Unlink, RefreshCw, ListChecks,
} from 'lucide-react';
import { api, qs } from '../api';
import {
  useFetch, todayKey, toDateKey, parseDateKey, addDaysKey, formatDate, formatTime, useDebounced, dueClass, friendlyError,
} from '../utils';
import {
  PageHeader, Loading, ErrorBanner, Modal, Field, EmptyState, DeleteButton, SearchInput,
} from '../ui';
import { useToast } from '../toast';

type View = 'day' | 'week' | 'month';

interface CalEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  date: string;
  color: string;
  category?: string;
  source?: string;
  origin: 'calendar' | 'task';
  link?: { projectId: string | null; goalId: string | null; taskId: string | null; note: string } | null;
}

function startOfWeek(key: string): string {
  const d = parseDateKey(key);
  return addDaysKey(key, -((d.getDay() + 6) % 7));
}

function monthCells(year: number, month: number): string[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const cells: string[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(year, month, 1 - lead + i);
    cells.push(toDateKey(d));
  }
  return cells;
}

function colorVar(c: string): string {
  const map: Record<string, string> = { blue: '#6f93b8', green: 'var(--moss)', amber: 'var(--gold)', red: 'var(--clay)', purple: 'var(--plum)', cyan: '#6fa6a6' };
  return map[c] ?? 'var(--sage)';
}

function EventForm({ preset, event, onClose, onSaved }: { preset?: { date?: string; start?: string; end?: string }; event?: CalEvent; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const [title, setTitle] = useState(event?.title ?? '');
  const [start, setStart] = useState(preset?.start ?? `${preset?.date ?? todayKey()}T09:00`);
  const [end, setEnd] = useState(preset?.end ?? `${preset?.date ?? todayKey()}T10:00`);
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [category, setCategory] = useState(event?.category ?? '');
  const [color, setColor] = useState(event?.color ?? 'green');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { toast('Give the event a title', { error: true }); return; }
    setSaving(true);
    try {
      const s = allDay ? new Date(`${start.slice(0, 10)}T00:00:00`) : new Date(start);
      const en = allDay ? new Date(`${(end.slice(0, 10) >= start.slice(0, 10) ? end : start).slice(0, 10)}T23:59:59`) : new Date(end);
      if (en.getTime() <= s.getTime()) throw new Error('The end must be after the start');
      const body = { title: title.trim(), start: s.toISOString(), end: en.toISOString(), category: category.trim(), color };
      if (event) await api(`/api/calendar/events/${event.id}`, { method: 'PATCH', body });
      else await api('/api/calendar/events', { body });
      toast(event ? 'Event updated' : 'Event added to your calendar');
      onSaved();
      onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(false); }
  };

  return (
    <Modal title={event ? 'Edit event' : 'New event'} onClose={onClose} footer={(
      <>
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button type="submit" form="event-form" className="btn" disabled={saving}>{saving ? 'Saving…' : event ? 'Save changes' : 'Add event'}</button>
      </>
    )}>
      <form id="event-form" onSubmit={(e) => void submit(e)}>
        <Field label="Title"><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} required /></Field>
        <label className="checkbox mb-2"><input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> All day</label>
        <div className="form-row">
          <Field label="Starts"><input type={allDay ? 'date' : 'datetime-local'} className="input" value={allDay ? start.slice(0, 10) : start} onChange={(e) => setStart(e.target.value)} required /></Field>
          <Field label="Ends"><input type={allDay ? 'date' : 'datetime-local'} className="input" value={allDay ? end.slice(0, 10) : end} onChange={(e) => setEnd(e.target.value)} required /></Field>
        </div>
        <div className="form-row">
          <Field label="Category"><input className="input" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Personal" /></Field>
          <Field label="Colour">
            <select className="select" value={color} onChange={(e) => setColor(e.target.value)}>
              <option value="green">Green</option><option value="blue">Blue</option><option value="amber">Amber</option>
              <option value="red">Red</option><option value="purple">Purple</option><option value="cyan">Cyan</option>
            </select>
          </Field>
        </div>
        <p className="xs muted">Events are saved in your personal calendar (calendar.f1nn.me).</p>
      </form>
    </Modal>
  );
}

function EventDetails({ event, writable, onClose, onChanged }: { event: CalEvent; writable: boolean; onClose: () => void; onChanged: () => void }) {
  const { toast } = useToast();
  const [note, setNote] = useState(event.link?.note ?? '');
  const [projectId, setProjectId] = useState(event.link?.projectId ?? '');
  const [goalId, setGoalId] = useState(event.link?.goalId ?? '');
  const [taskId, setTaskId] = useState(event.link?.taskId ?? '');
  const [editing, setEditing] = useState(false);
  const projects = useFetch<{ items: any[] }>(event.origin === 'calendar' ? '/api/projects?includeArchived=1' : null);
  const goals = useFetch<{ items: any[] }>(event.origin === 'calendar' ? '/api/goals' : null);
  const tasks = useFetch<{ items: any[] }>(event.origin === 'calendar' ? '/api/tasks?limit=1000' : null);
  const isLocal = event.origin === 'calendar' && (event.source === 'local' || !event.source) && event.id.startsWith('ev-');

  const saveLink = async () => {
    try {
      await api(`/api/calendar/links/${encodeURIComponent(event.id)}`, {
        method: 'PUT',
        body: { eventTitle: event.title, projectId: projectId || null, goalId: goalId || null, taskId: taskId || null, note },
      });
      toast('Event links saved');
      onChanged();
      onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const removeLink = async () => {
    try {
      await api(`/api/calendar/links/${encodeURIComponent(event.id)}`, { method: 'PUT', body: { projectId: null, goalId: null, taskId: null, note: '' } });
      toast('Event unlinked');
      onChanged();
      onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const del = async () => {
    try {
      await api(`/api/calendar/events/${encodeURIComponent(event.id)}`, { method: 'DELETE' });
      toast('Event removed from your calendar');
      onChanged();
      onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  if (editing) return <EventForm event={event} onClose={onClose} onSaved={onChanged} />;

  return (
    <Modal
      title={event.title}
      onClose={onClose}
      footer={(
        <>
          {isLocal && writable && (
            <>
              <button type="button" className="btn btn-outline" onClick={() => setEditing(true)}><Pencil size={14} /> Edit event</button>
              <DeleteButton label="Delete event" onConfirm={del} />
            </>
          )}
          <div className="grow" />
          <button type="button" className="btn btn-outline" onClick={onClose}>Close</button>
        </>
      )}
    >
      <div className="row wrap mb-2" style={{ gap: 6 }}>
        <span className="chip" style={{ borderLeft: `3px solid ${colorVar(event.color)}` }}>{event.origin === 'task' ? 'Task deadline' : event.source === 'external' ? 'From your calendar (synced)' : 'Local calendar event'}</span>
        {event.category && <span className="chip chip-sage">{event.category}</span>}
        {event.allDay && <span className="chip chip-gold">All day</span>}
      </div>
      <p className="mb-1"><strong>{formatDate(event.date, 'long')}</strong></p>
      <p className="muted">{event.allDay ? 'All day' : `${formatTime(event.start)} – ${formatTime(event.end)}`}</p>
      {event.origin === 'task' && <p className="small muted mt-2">This comes from a task due date in your calendar app.</p>}
      {isLocal && !writable && <p className="small muted mt-2">Editing is read-only because calendar write access is not configured on the server.</p>}
      {event.source === 'external' && <p className="small muted mt-2">External events (Google, Magister) can only be changed in their own calendar. You can still link them here.</p>}

      {event.origin === 'calendar' && (
        <div className="divider" />
      )}
      {event.origin === 'calendar' && (
        <div>
          <h3 style={{ fontSize: '0.98rem', marginBottom: 8 }}><Link2 size={14} style={{ verticalAlign: -2 }} /> Link to LittleHome</h3>
          <div className="form-row">
            <Field label="Project">
              <select className="select" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">None</option>
                {(projects.data?.items ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Goal">
              <select className="select" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
                <option value="">None</option>
                {(goals.data?.items ?? []).map((g: any) => <option key={g.id} value={g.id}>{g.title}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Task">
            <select className="select" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
              <option value="">None</option>
              {(tasks.data?.items ?? []).filter((t: any) => t.status !== 'done').slice(0, 100).map((t: any) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </Field>
          <Field label="Note"><textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why does this event matter?" /></Field>
          <div className="row wrap">
            <button type="button" className="btn btn-sm" onClick={() => void saveLink()}>Save links</button>
            {event.link && <button type="button" className="btn btn-ghost btn-sm" onClick={() => void removeLink()}><Unlink size={13} /> Remove links</button>}
          </div>
        </div>
      )}
    </Modal>
  );
}

export function CalendarPage() {
  const [view, setView] = useState<View>('month');
  const [cursor, setCursor] = useState(todayKey());
  const [selected, setSelected] = useState<CalEvent | null>(null);
  const [form, setForm] = useState<{ preset?: { date?: string; start?: string; end?: string } } | null>(null);
  const [taskQuery, setTaskQuery] = useState('');
  const dqTask = useDebounced(taskQuery, 200);

  const { from, to } = useMemo(() => {
    if (view === 'day') return { from: cursor, to: cursor };
    if (view === 'week') { const ws = startOfWeek(cursor); return { from: ws, to: addDaysKey(ws, 6) }; }
    const d = parseDateKey(cursor);
    const cells = monthCells(d.getFullYear(), d.getMonth());
    return { from: cells[0], to: cells[41] };
  }, [view, cursor]);

  const status = useFetch<{ baseUrl: string; reachable: boolean; writable: boolean; error: string | null }>('/api/calendar/status');
  const events = useFetch<{ events: CalEvent[] }>(`/api/calendar/events${qs({ from, to })}`);
  const tasks = useFetch<{ items: any[] }>('/api/tasks?limit=1000');
  const prefs = useFetch<any>('/api/settings');

  const showTasks = prefs.data?.calendarPrefs?.showTasks !== false;
  const reloadAll = () => { events.reload(); tasks.reload(); };
  useEffect(() => {
    const onRefresh = () => { events.reload(); };
    window.addEventListener('lh:refresh', onRefresh);
    return () => window.removeEventListener('lh:refresh', onRefresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items: CalEvent[] = useMemo(() => {
    const list = [...(events.data?.events ?? [])];
    if (showTasks) {
      for (const t of tasks.data?.items ?? []) {
        if (t.status === 'done' || !t.dueDate) continue;
        if (t.dueDate < from || t.dueDate > to) continue;
        const s = new Date(`${t.dueDate}T09:00:00`);
        list.push({
          id: `lh-task:${t.id}`, title: t.title, start: s.toISOString(), end: new Date(s.getTime() + 1800000).toISOString(),
          allDay: true, date: t.dueDate, color: 'amber', origin: 'task', category: 'LittleHome task',
        });
      }
    }
    return list.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
  }, [events.data, tasks.data, showTasks, from, to]);

  const byDate = useMemo(() => {
    const map = new Map<string, CalEvent[]>();
    for (const e of items) {
      // Multi-day events appear on each day they touch.
      const startKey = toDateKey(new Date(e.start));
      const endKey = toDateKey(new Date(new Date(e.end).getTime() - 1));
      let k = startKey < from ? from : startKey;
      const stop = endKey > to ? to : endKey;
      let guard = 0;
      while (k <= stop && guard < 400) {
        map.set(k, [...(map.get(k) ?? []), e]);
        k = addDaysKey(k, 1);
        guard++;
      }
    }
    return map;
  }, [items, from, to]);

  const move = (delta: number) => {
    if (view === 'day') setCursor(addDaysKey(cursor, delta));
    else if (view === 'week') setCursor(addDaysKey(cursor, delta * 7));
    else {
      const d = parseDateKey(cursor);
      setCursor(toDateKey(new Date(d.getFullYear(), d.getMonth() + delta, 1)));
    }
  };

  const openEvent = (e: CalEvent) => {
    if (e.origin === 'task' && e.id.startsWith('lh-task:')) { setSelected(e); return; }
    setSelected(e);
  };

  const title = view === 'day' ? formatDate(cursor, 'long')
    : view === 'week' ? `${formatDate(from, 'short')} – ${formatDate(addDaysKey(from, 6), 'medium')}`
      : parseDateKey(cursor).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  const today = todayKey();
  const canWrite = !!status.data?.writable;

  const eventPill = (e: CalEvent, compact = false) => (
    <button
      key={`${e.id}-${compact ? 'c' : 'f'}`}
      type="button"
      className={`cal-event c-${e.color} ${e.allDay ? 'all-day' : ''} ${e.origin === 'task' || e.id.startsWith('lh-task:') ? 'task' : ''}`}
      style={{ borderLeftColor: colorVar(e.color) }}
      onClick={(ev) => { ev.stopPropagation(); openEvent(e); }}
      title={`${e.allDay ? 'All day' : formatTime(e.start)} ${e.title}`}
    >
      {!e.allDay && <span className="t">{formatTime(e.start)}</span>}
      {e.title}
    </button>
  );

  const matchingTasks = showTasks && dqTask.trim()
    ? (tasks.data?.items ?? []).filter((t: any) => t.status !== 'done' && t.title.toLowerCase().includes(dqTask.trim().toLowerCase()))
    : [];

  return (
    <div className="page">
      <PageHeader
        title="Calendar"
        subtitle={(
          <span>
            Live view of your personal calendar at <a href={status.data?.baseUrl ?? 'https://calendar.f1nn.me'} target="_blank" rel="noreferrer">{status.data?.baseUrl?.replace(/^https?:\/\//, '') ?? 'calendar.f1nn.me'}</a>.
            {status.data?.reachable === false && <> <span className="overdue">Not reachable right now.</span></>}
          </span>
        )}
        actions={(
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={reloadAll} title="Refresh events"><RefreshCw size={14} /> Refresh</button>
            <button type="button" className="btn" disabled={!canWrite} title={canWrite ? 'Create an event in your calendar' : 'Set CALENDAR_APP_PASSWORD on the server to add events'} onClick={() => setForm({ preset: { date: cursor < today ? today : cursor } })}>
              <Plus size={15} /> New event
            </button>
          </>
        )}
      />

      {status.data && !status.data.writable && (
        <div className="card card-soft mb-3 small muted">
          <strong>Read-only calendar.</strong> LittleHome reads events from your existing calendar. To create, edit or delete events here, add <code className="inline">CALENDAR_APP_PASSWORD</code> (the calendar app's password) to LittleHome's server environment. You can always add tasks with due dates below.
        </div>
      )}

      <div className="cal-toolbar">
        <div className="row">
          <button type="button" className="icon-btn" aria-label="Previous" onClick={() => move(-1)}><ChevronLeft size={18} /></button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setCursor(todayKey())}>Today</button>
          <button type="button" className="icon-btn" aria-label="Next" onClick={() => move(1)}><ChevronRight size={18} /></button>
          <span className="cal-title" style={{ marginLeft: 6 }}>{title}</span>
        </div>
        <div className="btn-group">
          {(['day', 'week', 'month'] as View[]).map((v) => (
            <button key={v} type="button" className={view === v ? 'active' : ''} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>
          ))}
        </div>
      </div>

      {events.loading && !events.data ? <Loading label="Loading your calendar…" /> : events.error ? (
        <ErrorBanner message={events.error} onRetry={events.reload} />
      ) : view === 'month' ? (
        <div className="cal-month">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div className="cal-dow" key={d}>{d}</div>)}
          {monthCells(parseDateKey(cursor).getFullYear(), parseDateKey(cursor).getMonth()).map((key) => {
            const d = parseDateKey(key);
            const list = byDate.get(key) ?? [];
            const outside = d.getMonth() !== parseDateKey(cursor).getMonth();
            return (
              <div key={key} className={`cal-cell ${outside ? 'outside' : ''} ${key === today ? 'today' : ''}`} onClick={() => { if (canWrite) setForm({ preset: { date: key } }); }}>
                <span className="cal-daynum">{d.getDate()}</span>
                {list.slice(0, 3).map((e) => eventPill(e))}
                {list.length > 3 && <span className="cal-more">+{list.length - 3} more</span>}
              </div>
            );
          })}
        </div>
      ) : view === 'week' ? (
        <>
          <div className="cal-week-head">
            <div />
            {Array.from({ length: 7 }, (_, i) => addDaysKey(from, i)).map((k) => (
              <div key={k} className={k === today ? 'today' : ''}>
                {parseDateKey(k).toLocaleDateString('en-GB', { weekday: 'short' })}<br /><span className="small">{parseDateKey(k).getDate()}</span>
              </div>
            ))}
          </div>
          <div className="cal-week" style={{ borderRadius: '0 0 var(--radius) var(--radius)', borderTop: 0 }}>
            <div className="cal-week-head" style={{ display: 'contents' }} />
            {Array.from({ length: 15 }, (_, h) => h + 7).map((hour) => (
              <div key={hour} style={{ display: 'contents' }}>
                <div className="cal-hour">{String(hour).padStart(2, '0')}:00</div>
                {Array.from({ length: 7 }, (_, i) => addDaysKey(from, i)).map((k) => {
                  const list = (byDate.get(k) ?? []).filter((e) => e.allDay || new Date(e.start).getHours() === hour);
                  return (
                    <div key={k} className={`cal-slot ${k === today ? 'today-col' : ''}`} onClick={() => { if (canWrite) setForm({ preset: { start: `${k}T${String(hour).padStart(2, '0')}:00`, end: `${k}T${String(hour + 1).padStart(2, '0')}:00` } }); }}>
                      {list.map((e) => eventPill(e, true))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <p className="xs muted mt-2">Showing 07:00 – 21:00. All-day items appear in their first hour slot.</p>
        </>
      ) : (
        <div className="card">
          <h3 className="mb-2">{formatDate(cursor, 'long')}</h3>
          {(byDate.get(cursor) ?? []).length === 0 ? (
            <EmptyState title="Nothing scheduled" text="A free day. Click 'New event' to add something." />
          ) : (
            <div className="cal-day-list">
              {(byDate.get(cursor) ?? []).map((e) => (
                <div className="event-row" key={e.id}>
                  <span className="mono small muted" style={{ width: 96, flexShrink: 0 }}>{e.allDay ? 'All day' : `${formatTime(e.start)} – ${formatTime(e.end)}`}</span>
                  <span className="badge-dot" style={{ background: colorVar(e.color), marginTop: 7 }} />
                  <div className="grow">
                    <button type="button" className="strong" style={{ border: 0, background: 'transparent', padding: 0, textAlign: 'left' }} onClick={() => openEvent(e)}>{e.title}</button>
                    <div className="row wrap" style={{ gap: 5, marginTop: 3 }}>
                      {e.category && <span className="chip">{e.category}</span>}
                      {e.link?.note && <span className="xs muted">{e.link.note}</span>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="section-title"><h2>Tasks & deadlines</h2></div>
      <div className="card">
        <div className="row wrap mb-2">
          <SearchInput value={taskQuery} onChange={setTaskQuery} placeholder="Find tasks to show on the calendar…" />
          <Link to="/tasks" className="btn btn-outline btn-sm"><ListChecks size={14} /> All tasks</Link>
        </div>
        {dqTask.trim() ? (
          matchingTasks.length === 0 ? <p className="small muted">No open tasks match “{dqTask}”.</p> : (
            <div>
              {matchingTasks.slice(0, 8).map((t: any) => (
                <div className="list-row" key={t.id}>
                  <span className="grow truncate">{t.title}</span>
                  {t.dueDate ? <span className={`xs mono ${dueClass(t.dueDate)}`}>{formatDate(t.dueDate, 'short')}</span> : <span className="xs muted">no due date</span>}
                  <Link to={`/tasks?open=${t.id}`} className="btn btn-ghost btn-sm">Set date</Link>
                </div>
              ))}
            </div>
          )
        ) : (
          <p className="small muted">
            {showTasks ? 'Open tasks with a due date appear as dashed items on the calendar.' : 'Task deadlines are hidden on the calendar (change this in Settings).'}
            {' '}Tasks with a due date this period: {items.filter((e) => e.id.startsWith('lh-task:')).length}.
          </p>
        )}
        <div className="mt-2 small muted">
          <CalendarDays size={13} style={{ verticalAlign: -2 }} /> Also showing {items.filter((e) => e.origin === 'calendar').length} calendar event(s) in this view.
        </div>
      </div>

      {selected && selected.id.startsWith('lh-task:') ? (
        <Modal title={selected.title} onClose={() => setSelected(null)} footer={<Link to={`/tasks?open=${selected.id.replace('lh-task:', '')}`} className="btn" onClick={() => setSelected(null)}>Open task</Link>}>
          <p className="muted">This is a LittleHome task due {selected.date ? formatDate(selected.date, 'long') : ''}.</p>
          <p className="small muted mt-2">Tasks with due dates also appear in your calendar app through its task sync.</p>
        </Modal>
      ) : selected ? (
        <EventDetails event={selected} writable={canWrite} onClose={() => setSelected(null)} onChanged={reloadAll} />
      ) : null}

      {form && <EventForm preset={form.preset} onClose={() => setForm(null)} onSaved={reloadAll} />}
    </div>
  );
}
