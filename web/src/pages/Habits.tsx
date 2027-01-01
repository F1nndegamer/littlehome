import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Leaf, Plus, Check, BookOpen, Droplets, Dumbbell, Moon, Sun, Heart, Brain, Pencil, Music, Apple, Bed, Smile, Bell, Archive,
} from 'lucide-react';
import { api } from '../api';
import { useFetch, todayKey, formatDate, addDaysKey, friendlyError } from '../utils';
import { PageHeader, EmptyState, Loading, ErrorBanner, Modal, Field, DeleteButton } from '../ui';
import { useToast } from '../toast';

const ICONS: Record<string, React.ReactNode> = {
  leaf: <Leaf size={18} />, book: <BookOpen size={18} />, water: <Droplets size={18} />, dumbbell: <Dumbbell size={18} />,
  moon: <Moon size={18} />, sun: <Sun size={18} />, heart: <Heart size={18} />, brain: <Brain size={18} />,
  pencil: <Pencil size={18} />, music: <Music size={18} />, apple: <Apple size={18} />, bed: <Bed size={18} />, smile: <Smile size={18} />,
};
const COLORS = ['sage', 'forest', 'moss', 'clay', 'wood', 'stone', 'gold', 'plum'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// Weekday index as JS getDay(): 0=Sun..6=Sat, displayed Monday-first.
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function scheduleLabel(h: any): string {
  if (h.frequency === 'daily') return h.targetPerPeriod > 1 ? `${h.targetPerPeriod}× every day` : 'Every day';
  if (h.frequency === 'weekly') return h.targetPerPeriod > 1 ? `${h.targetPerPeriod}× per week` : 'Once a week';
  const days = WEEKDAY_ORDER.filter((d) => h.weekdays.includes(d)).map((d) => WEEKDAYS[WEEKDAY_ORDER.indexOf(d)]);
  return `${h.targetPerPeriod > 1 ? `${h.targetPerPeriod}× · ` : ''}${days.join(', ') || 'No days set'}`;
}

function habitBg(color: string): string {
  const map: Record<string, string> = { sage: 'var(--sage-soft)', forest: 'var(--moss-soft)', moss: 'var(--moss-soft)', clay: 'var(--clay-soft)', wood: 'var(--wood-soft)', stone: 'var(--stone-soft)', gold: 'var(--gold-soft)', plum: 'var(--plum-soft)' };
  return map[color] ?? 'var(--sage-soft)';
}
function habitFg(color: string): string {
  const map: Record<string, string> = { sage: 'var(--forest-deep)', forest: 'var(--forest-deep)', moss: 'var(--moss)', clay: 'var(--clay)', wood: 'var(--wood)', stone: 'var(--stone)', gold: 'var(--gold)', plum: 'var(--plum)' };
  return map[color] ?? 'var(--forest)';
}

function Heatmap({ calendar }: { calendar: { date: string; count: number; met: boolean }[] }) {
  const today = todayKey();
  const start = calendar[0]?.date ?? today;
  const max = Math.max(1, ...calendar.map((c) => c.count));
  return (
    <div className="heatmap" role="img" aria-label="Habit history heatmap for the last year">
      {calendar.map((c) => {
        const level = c.count === 0 ? 0 : c.count >= max ? 4 : Math.min(3, Math.max(1, Math.ceil((c.count / max) * 3)));
        return <span key={c.date} className={`l${level} ${c.date > today ? 'future' : ''}`} title={`${formatDate(c.date, 'medium')}: ${c.count} logged${c.date < addDaysKey(today, -365) ? '' : ''} — began ${formatDate(start, 'short')}`} />;
      })}
    </div>
  );
}

function HabitForm({ habit, onClose, onSaved }: { habit?: any; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const [name, setName] = useState(habit?.name ?? '');
  const [description, setDescription] = useState(habit?.description ?? '');
  const [icon, setIcon] = useState(habit?.icon ?? 'leaf');
  const [color, setColor] = useState(habit?.color ?? 'sage');
  const [frequency, setFrequency] = useState(habit?.frequency ?? 'daily');
  const [target, setTarget] = useState(habit?.targetPerPeriod ?? 1);
  const [weekdays, setWeekdays] = useState<number[]>(habit?.weekdays ?? [0, 1, 2, 3, 4, 5, 6]);
  const [remindAt, setRemindAt] = useState(habit?.remindAt ?? '');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { toast('Give the habit a name', { error: true }); return; }
    setSaving(true);
    const body = { name: name.trim(), description, icon, color, frequency, targetPerPeriod: Number(target), weekdays: frequency === 'custom' ? weekdays : [0, 1, 2, 3, 4, 5, 6], remindAt: remindAt || null };
    try {
      if (habit) await api(`/api/habits/${habit.id}`, { method: 'PATCH', body });
      else await api('/api/habits', { body });
      toast(habit ? 'Habit updated' : 'Habit created');
      window.dispatchEvent(new Event('lh:refresh'));
      onSaved();
      onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(false); }
  };

  return (
    <Modal title={habit ? 'Edit habit' : 'New habit'} onClose={onClose} footer={(
      <>
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button type="submit" form="habit-form" className="btn" disabled={saving}>{saving ? 'Saving…' : habit ? 'Save changes' : 'Create habit'}</button>
      </>
    )}>
      <form id="habit-form" onSubmit={(e) => void submit(e)}>
        <Field label="Name"><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Drink a glass of water" required /></Field>
        <Field label="Why / notes (optional)"><input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="A gentle reminder to yourself" /></Field>
        <Field label="Icon">
          <div className="row wrap" style={{ gap: 5 }}>
            {Object.entries(ICONS).map(([key, node]) => (
              <button key={key} type="button" aria-label={`Icon ${key}`} aria-pressed={icon === key} onClick={() => setIcon(key)} className="icon-btn" style={{ border: icon === key ? '2px solid var(--moss)' : '1px solid var(--border)', background: 'var(--surface)' }}>{node}</button>
            ))}
          </div>
        </Field>
        <Field label="Colour">
          <div className="row" style={{ gap: 6 }}>
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} className={`cs-${c}`} style={{ width: 26, height: 26, borderRadius: '50%', border: color === c ? '2px solid var(--text)' : '2px solid transparent' }} />
            ))}
          </div>
        </Field>
        <div className="form-row">
          <Field label="Frequency">
            <select className="select" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
              <option value="daily">Every day</option>
              <option value="weekly">Times per week</option>
              <option value="custom">On chosen weekdays</option>
            </select>
          </Field>
          <Field label={frequency === 'daily' ? 'Times per day' : 'Target per week'}>
            <input type="number" className="input" min={1} max={50} value={target} onChange={(e) => setTarget(Math.max(1, Number(e.target.value) || 1))} />
          </Field>
        </div>
        {frequency === 'custom' && (
          <Field label="Weekdays">
            <div className="row wrap" style={{ gap: 6 }}>
              {WEEKDAY_ORDER.map((d) => (
                <label key={d} className="checkbox" style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '5px 9px', background: weekdays.includes(d) ? 'var(--sage-soft)' : 'var(--surface)' }}>
                  <input type="checkbox" checked={weekdays.includes(d)} onChange={(e) => setWeekdays((w) => (e.target.checked ? [...w, d] : w.filter((x) => x !== d)))} />
                  {WEEKDAYS[WEEKDAY_ORDER.indexOf(d)]}
                </label>
              ))}
            </div>
          </Field>
        )}
        <Field label="Reminder time (optional)" hint="Sends a browser notification while a tab is open. For reminders while LittleHome is closed, turn on notifications in Settings."> 
          <input type="time" className="input" style={{ maxWidth: 180 }} value={remindAt} onChange={(e) => setRemindAt(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}

function HabitDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<{ item: any }>(`/api/habits/${id}`);
  const [editing, setEditing] = useState(false);
  const [logDate, setLogDate] = useState(todayKey());
  const [logCount, setLogCount] = useState(0);
  const [logNote, setLogNote] = useState('');
  const habit = data?.item;

  useEffect(() => {
    if (!habit) return;
    const existing = habit.logs.find((l: any) => l.date === logDate);
    setLogCount(existing?.count ?? 0);
    setLogNote(existing?.note ?? '');
  }, [habit, logDate]);

  if (loading && !data) return <Modal title="Habit" onClose={onClose} size="lg"><Loading /></Modal>;
  if (error || !habit) return <Modal title="Habit" onClose={onClose} size="lg"><ErrorBanner message={error ?? 'Not found'} onRetry={reload} /></Modal>;

  const refresh = () => { reload(); onChanged(); window.dispatchEvent(new Event('lh:refresh')); };

  const toggleToday = async () => {
    try { await api(`/api/habits/${id}/toggle`, { body: { date: todayKey() } }); refresh(); }
    catch (err) { toast(friendlyError(err), { error: true }); }
  };
  const saveLog = async () => {
    try {
      await api(`/api/habits/${id}/logs`, { method: 'PUT', body: { date: logDate, count: logCount, note: logNote } });
      toast(logCount === 0 ? 'Log removed' : 'Log saved');
      refresh();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };
  const archive = async () => {
    try {
      await api(`/api/habits/${id}/archive`, { body: { archived: !habit.archivedAt } });
      toast(habit.archivedAt ? 'Habit restored' : 'Habit archived');
      refresh();
      if (!habit.archivedAt) onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  return (
    <>
      <Modal
        title={habit.name}
        onClose={onClose}
        size="lg"
        footer={(
          <>
            <DeleteButton
              label="Delete habit"
              onConfirm={async () => {
                try { await api(`/api/habits/${id}`, { method: 'DELETE' }); toast('Habit deleted'); window.dispatchEvent(new Event('lh:refresh')); onChanged(); onClose(); }
                catch (err) { toast(friendlyError(err), { error: true }); }
              }}
            />
            <div className="grow" />
            <button type="button" className="btn btn-outline" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>
            <button type="button" className="btn btn-outline" onClick={() => void archive()}>{habit.archivedAt ? 'Restore' : 'Archive'}</button>
            <button type="button" className={`btn ${habit.stats.todayMet ? 'btn-outline' : ''}`} onClick={() => void toggleToday()}>
              {habit.stats.todayMet ? <><Archive size={14} /> Undo today</> : <><Check size={15} /> Done today</>}
            </button>
          </>
        )}
      >
        {habit.description && <p className="muted mb-2">{habit.description}</p>}
        <div className="row wrap mb-3" style={{ gap: 6 }}>
          <span className="chip chip-sage">{scheduleLabel(habit)}</span>
          {habit.remindAt && <span className="chip"><Bell size={12} /> {habit.remindAt}</span>}
          {habit.archivedAt && <span className="chip chip-wood">Archived</span>}
        </div>
        <div className="grid grid-4 mb-3">
          <div className="stat-tile"><div className="num">{habit.stats.currentStreak}</div><div className="lbl">{habit.stats.period === 'day' ? 'day' : 'week'} streak</div></div>
          <div className="stat-tile"><div className="num">{habit.stats.bestStreak}</div><div className="lbl">best streak</div></div>
          <div className="stat-tile"><div className="num">{habit.stats.completionRate}%</div><div className="lbl">{habit.stats.rateWindowLabel}</div></div>
          <div className="stat-tile"><div className="num">{habit.logs.length}</div><div className="lbl">days logged</div></div>
        </div>
        <p className="xs muted mb-2">
          A missed day never erases your progress. Streaks count {habit.stats.period === 'day' ? 'days' : 'weeks'} where you reached the target{habit.frequency === 'daily' && habit.targetPerPeriod > 1 ? ` (${habit.targetPerPeriod}× per day)` : ''}; today never breaks a streak before it ends.
        </p>
        <div className="mb-3">
          <div className="label mb-1">The last year</div>
          <Heatmap calendar={habit.stats.calendar} />
          <div className="row-between xs muted mt-1"><span>less</span><span className="row" style={{ gap: 3 }}><span className="heatmap" style={{ display: 'inline-grid', gridTemplateRows: 'none', gridAutoFlow: 'column', gap: 3 }}><i className="l0" style={{ width: 11, height: 11, borderRadius: 3, background: 'var(--surface-3)', display: 'block' }} /><i className="l1" style={{ width: 11, height: 11, borderRadius: 3, background: 'color-mix(in srgb, var(--sage) 45%, var(--surface-3))', display: 'block' }} /><i className="l2" style={{ width: 11, height: 11, borderRadius: 3, background: 'var(--sage)', display: 'block' }} /><i className="l4" style={{ width: 11, height: 11, borderRadius: 3, background: 'var(--forest)', display: 'block' }} /></span> more</span></div>
        </div>
        <div className="divider" />
        <div className="label mb-1">Edit a day</div>
        <div className="row wrap">
          <input type="date" className="input" style={{ width: 'auto' }} value={logDate} max={todayKey()} onChange={(e) => setLogDate(e.target.value)} aria-label="Log date" />
          <label className="row small" style={{ gap: 6 }}><span className="muted">Count</span><input type="number" className="input" min={0} max={100} style={{ width: 76 }} value={logCount} onChange={(e) => setLogCount(Math.max(0, Number(e.target.value) || 0))} /></label>
          <input className="input grow" style={{ minWidth: 140 }} placeholder="Note (optional)" value={logNote} onChange={(e) => setLogNote(e.target.value)} />
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void saveLog()}>Save day</button>
        </div>
      </Modal>
      {editing && <HabitForm habit={habit} onClose={() => setEditing(false)} onSaved={refresh} />}
    </>
  );
}

export function HabitsPage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('open');
  const { toast } = useToast();
  const [showArchived, setShowArchived] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<any>(null);
  const { data, loading, error, reload } = useFetch<{ items: any[] }>(`/api/habits${showArchived ? '?archived=only' : ''}`);
  const [notifyState, setNotifyState] = useState<NotificationPermission | 'unsupported'>(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);

  const items = data?.items ?? [];

  useEffect(() => {
    const onRefresh = () => reload();
    window.addEventListener('lh:refresh', onRefresh);
    return () => window.removeEventListener('lh:refresh', onRefresh);
  }, [reload]);

  // Reminders while the app is open.
  useEffect(() => {
    if (notifyState !== 'granted') return;
    const check = () => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const today = todayKey();
      for (const h of items) {
        if (!h.remindAt || h.remindAt !== hhmm || h.stats.todayMet) continue;
        const key = `lh-reminded-${h.id}-${today}`;
        if (localStorage.getItem(key)) continue;
        localStorage.setItem(key, '1');
        try { new Notification('LittleHome', { body: `Time for: ${h.name}`, icon: '/favicon.svg' }); } catch { /* ignore */ }
      }
    };
    check();
    const t = window.setInterval(check, 30_000);
    return () => window.clearInterval(t);
  }, [items, notifyState]);

  const toggle = async (h: any, date: string = todayKey()) => {
    try {
      await api(`/api/habits/${h.id}/toggle`, { body: { date } });
      reload();
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('open', id); else next.delete('open');
    setParams(next, { replace: true });
  };

  const requestNotify = async () => {
    if (typeof Notification === 'undefined') return;
    const res = await Notification.requestPermission();
    setNotifyState(res);
    if (res === 'granted') toast('Reminders are on for this browser');
    else toast('Reminders are blocked in this browser', { error: true });
  };

  const doneToday = items.filter((h) => h.stats.todayMet).length;

  return (
    <div className="page">
      <PageHeader
        title="Habits"
        subtitle={items.length > 0 ? `${doneToday} of ${items.length} done today. Small steps count.` : 'Little routines that make a home feel lived in.'}
        actions={(
          <>
            {notifyState !== 'unsupported' && notifyState !== 'granted' && (
              <button type="button" className="btn btn-outline" onClick={() => void requestNotify()}><Bell size={15} /> Enable reminders</button>
            )}
            <button type="button" className={`btn btn-outline ${showArchived ? 'active' : ''}`} onClick={() => setShowArchived((s) => !s)}><Archive size={15} /> {showArchived ? 'Archived habits' : 'Show archived'}</button>
            <button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> New habit</button>
          </>
        )}
      />

      {loading && !data ? <Loading /> : error ? <ErrorBanner message={error} onRetry={reload} /> : items.length === 0 ? (
        <EmptyState icon={<Leaf size={22} />} title={showArchived ? 'No archived habits' : 'No habits yet'} text={showArchived ? 'Habits you archive stay here.' : 'Start tiny: one glass of water, one page, one walk.'} action={!showArchived ? <button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> Create your first habit</button> : undefined} />
      ) : (
        <div className="grid grid-auto">
          {items.map((h) => (
            <div key={h.id} className="card habit-card">
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <span className="habit-icon" style={{ background: habitBg(h.color), color: habitFg(h.color) }}>{ICONS[h.icon] ?? <Leaf size={18} />}</span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <button type="button" className="strong" style={{ border: 0, background: 'transparent', padding: 0, textAlign: 'left', fontFamily: 'var(--font-display)', fontSize: '1.05rem' }} onClick={() => setOpen(h.id)}>{h.name}</button>
                  <div className="xs muted">{scheduleLabel(h)}</div>
                </div>
                {!showArchived && (
                  <button type="button" className={`habit-toggle ${h.stats.todayMet ? 'done' : ''}`} aria-label={`${h.stats.todayMet ? 'Undo' : 'Complete'} ${h.name} today`} aria-pressed={h.stats.todayMet} onClick={() => void toggle(h)}>
                    {h.stats.todayMet ? <Check size={18} /> : <span className="xs">+</span>}
                  </button>
                )}
              </div>
              <div className="row wrap" style={{ gap: 6 }}>
                <span className="chip chip-sage" title="Current streak">🔥 {h.stats.currentStreak} {h.stats.period === 'day' ? 'day' : 'week'}{h.stats.currentStreak === 1 ? '' : 's'}</span>
                <span className="chip" title={h.stats.rateWindowLabel}>{h.stats.completionRate}% · {h.stats.rateWindowLabel}</span>
                {h.remindAt && <span className="chip"><Bell size={11} /> {h.remindAt}</span>}
              </div>
              <div className="row-between xs muted"><span>Tap the circle to mark today done</span><button type="button" className="btn btn-ghost btn-sm" style={{ padding: '2px 6px' }} onClick={() => { setEditingHabit(h); }}>Edit</button></div>
            </div>
          ))}
        </div>
      )}

      {formOpen && <HabitForm onClose={() => setFormOpen(false)} onSaved={reload} />}
      {editingHabit && <HabitForm habit={editingHabit} onClose={() => setEditingHabit(null)} onSaved={reload} />}
      {openId && <HabitDetail id={openId} onClose={() => setOpen(null)} onChanged={reload} />}
    </div>
  );
}
