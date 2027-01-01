import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ChevronLeft, ChevronRight, CalendarDays, NotebookPen, CheckCircle2, Leaf, Image as ImageIcon, BookOpen, Timer,
  StickyNote, FolderKanban, Award, Mail, Sparkles, Save,
} from 'lucide-react';
import { api } from '../api';
import { useFetch, formatDate, todayKey, addDaysKey, relativeDay, friendlyError, itemRoute } from '../utils';
import { PageHeader, Loading, ErrorBanner, EmptyState } from '../ui';
import { useToast } from '../toast';
import { fmtDuration, fmtClock } from '../focusShared';

function monthDays(month: string): string[] {
  const [y, m] = month.split('-').map(Number);
  const n = new Date(y, m, 0).getDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Calendar-style overview: pick a month, see which days have something recorded. */
export function DailyOverviewPage() {
  const navigate = useNavigate();
  const today = todayKey();
  const [month, setMonth] = useState(today.slice(0, 7));
  const { data, loading, error, reload } = useFetch<any>(`/api/daily?month=${month}`);
  const days = monthDays(month);
  const byDate = new Map<string, any>((data?.days ?? []).map((d: any) => [d.date, d]));
  const firstDow = (new Date(`${month}-01T00:00:00`).getDay() + 6) % 7;

  return (
    <div className="page page-narrow">
      <PageHeader
        title="Daily pages"
        subtitle="Every day gathers itself from your records — journal, tasks, habits, memories, reading and time."
        actions={<Link to={`/daily/${today}`} className="btn"><CalendarDays size={15} /> Today</Link>}
      />
      <div className="card mb-3">
        <div className="row-between wrap mb-3" style={{ gap: 8 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={14} /></button>
          <div className="row" style={{ gap: 8 }}>
            <input type="month" className="input" style={{ width: 'auto' }} value={month} onChange={(e) => setMonth(e.target.value || month)} aria-label="Month" />
            {month !== today.slice(0, 7) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMonth(today.slice(0, 7))}>This month</button>}
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month"><ChevronRight size={14} /></button>
        </div>
        {loading && !data ? <Loading /> : error ? <ErrorBanner message={error} onRetry={reload} /> : (
          <>
            <p className="xs muted mb-2">{data?.withActivity ?? 0} day{(data?.withActivity ?? 0) === 1 ? '' : 's'} with something recorded this month. Filled dots mean a reflection is saved.</p>
            <div className="daily-grid" role="grid" aria-label={`Daily pages in ${formatDate(`${month}-01`, 'medium').replace(/^\d+ /, '')}`}>
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="daily-dow">{d}</div>)}
              {Array.from({ length: firstDow }, (_, i) => <div key={`pad-${i}`} />)}
              {days.map((date) => {
                const info = byDate.get(date);
                const total = info?.total ?? 0;
                return (
                  <button
                    key={date}
                    type="button"
                    className={`daily-cell ${date === today ? 'today' : ''} ${total > 0 ? 'has-activity' : ''}`}
                    onClick={() => navigate(`/daily/${date}`)}
                    aria-label={`${formatDate(date, 'long')}${total > 0 ? `, ${total} recorded` : ''}${info?.hasReflection ? ', reflection saved' : ''}`}
                  >
                    <span className="daily-num">{Number(date.slice(8, 10))}</span>
                    {total > 0 && <span className="daily-dots">{[...Array(Math.min(4, total))].map((_, i) => <i key={i} />)}</span>}
                    {info?.hasReflection && <span className="daily-reflect-dot" title="Reflection saved" />}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
      <p className="xs muted">Daily pages are made from your existing records each time you open them. Nothing is copied, so edits show up straight away and no duplicate pages are created. You can add one personal reflection per day.</p>
    </div>
  );
}

export function DailyPage() {
  const { date: param } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const today = todayKey();
  const date = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : today;
  const { data, loading, error, reload } = useFetch<{ item: any }>(`/api/daily/${date}`);
  const p = data?.item;
  const [reflection, setReflection] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (p) setReflection(p.reflection ?? ''); }, [p?.date, p?.reflection]);

  const save = async () => {
    setSaving(true);
    try {
      await api(`/api/daily/${date}`, { method: 'PUT', body: { reflection } });
      toast('Reflection saved');
      reload();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(false); }
  };

  const go = (d: string) => navigate(`/daily/${d}`);

  return (
    <div className="page page-narrow">
      <div className="row-between wrap mb-2">
        <Link to="/daily" className="btn btn-ghost btn-sm"><ChevronLeft size={15} /> Calendar</Link>
        <div className="row" style={{ gap: 6 }}>
          {p && <button type="button" className="btn btn-outline btn-sm" onClick={() => go(p.prevDate)} aria-label="Previous day"><ChevronLeft size={14} /> {formatDate(addDaysKey(date, -1), 'short')}</button>}
          {date !== today && <button type="button" className="btn btn-sm" onClick={() => go(today)}>Today</button>}
          {p && <button type="button" className="btn btn-outline btn-sm" onClick={() => go(p.nextDate)} aria-label="Next day">{formatDate(addDaysKey(date, 1), 'short')} <ChevronRight size={14} /></button>}
        </div>
      </div>

      <PageHeader title={formatDate(date, 'long')} subtitle={`${relativeDay(date)} · gathered automatically from your records.`} />

      {loading && !p ? <Loading /> : error ? <ErrorBanner message={error} onRetry={reload} /> : p && (
        <>
          <div className="row wrap mb-3" style={{ gap: 6 }}>
            {p.counts.journal > 0 && <span className="pill-soft"><NotebookPen size={12} /> {p.counts.journal} journal</span>}
            {p.counts.tasksCompleted > 0 && <span className="pill-soft"><CheckCircle2 size={12} /> {p.counts.tasksCompleted} tasks done</span>}
            {p.counts.habitLogs > 0 && <span className="pill-soft"><Leaf size={12} /> {p.counts.habitLogs} habit check-in{p.counts.habitLogs === 1 ? '' : 's'}</span>}
            {p.counts.memories > 0 && <span className="pill-soft"><ImageIcon size={12} /> {p.counts.memories} memor{p.counts.memories === 1 ? 'y' : 'ies'}</span>}
            {p.counts.reading > 0 && <span className="pill-soft"><BookOpen size={12} /> {p.counts.reading} reading</span>}
            {p.time.totalSeconds > 0 && <span className="pill-soft"><Timer size={12} /> {fmtDuration(p.time.totalSeconds)} tracked</span>}
            {p.counts.notes > 0 && <span className="pill-soft"><StickyNote size={12} /> {p.counts.notes} note{p.counts.notes === 1 ? '' : 's'}</span>}
            {p.counts.calendarEvents > 0 && <span className="pill-soft"><CalendarDays size={12} /> {p.counts.calendarEvents} event{p.counts.calendarEvents === 1 ? '' : 's'}</span>}
          </div>

          {!p.hasActivity && (
            <div className="card card-soft mb-3">
              <EmptyState title={p.isFuture ? 'This day has not happened yet' : 'A quiet day'} text={p.isFuture ? 'Come back when the day arrives, or write a letter to this future date.' : 'Nothing was recorded on this day. That is fine — some days are just lived. You can still leave a reflection below.'} />
            </div>
          )}

          {p.calendar.events.length > 0 && (
            <section className="card mb-3" aria-label="Calendar events">
              <h3 className="mb-2"><CalendarDays size={16} style={{ verticalAlign: -2 }} /> Calendar</h3>
              {p.calendar.events.map((e: any) => (
                <div key={e.id} className="daily-item">
                  <span className="daily-time">{e.allDay ? 'All day' : fmtClock(e.start)}</span>
                  <span className="grow">{e.title}</span>
                </div>
              ))}
            </section>
          )}

          {p.journal.length > 0 && (
            <section className="card mb-3" aria-label="Journal entries">
              <h3 className="mb-2"><NotebookPen size={16} style={{ verticalAlign: -2 }} /> Journal</h3>
              {p.journal.map((j: any) => (
                <Link key={j.id} to={`/journal/${j.id}`} className="daily-item daily-link">
                  <span className="daily-time">{fmtClock(j.createdAt)}</span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span className="strong">{j.title}{j.isDraft ? ' · draft' : ''}</span>
                    {j.excerpt && <span className="small muted clamp-2" style={{ display: 'block' }}>{j.excerpt}</span>}
                  </span>
                </Link>
              ))}
            </section>
          )}

          {p.time.entries.length > 0 && (
            <section className="card mb-3" aria-label="Focus and time">
              <div className="row-between mb-2">
                <h3><Timer size={16} style={{ verticalAlign: -2 }} /> Focus &amp; time</h3>
                <span className="small mono muted">{fmtDuration(p.time.totalSeconds)}</span>
              </div>
              {p.time.entries.map((e: any) => (
                <Link key={e.id} to={itemRoute('time', e.id)} className="daily-item daily-link">
                  <span className="daily-time">{e.startAt ? fmtClock(e.startAt) : e.source === 'hackatime' ? 'daily total' : '—'}</span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span className="strong">{e.title}</span>
                    <span className="xs muted"> {e.category}{e.projectName ? ` · ${e.projectName}` : ''}{e.source === 'hackatime' ? ' · Hackatime aggregated' : ''}</span>
                  </span>
                  <span className="small mono">{fmtDuration(e.durationSeconds)}</span>
                </Link>
              ))}
            </section>
          )}

          {(p.tasksCompleted.length > 0 || p.tasksDue.length > 0) && (
            <section className="card mb-3" aria-label="Tasks">
              <h3 className="mb-2"><CheckCircle2 size={16} style={{ verticalAlign: -2 }} /> Tasks</h3>
              {p.tasksCompleted.map((t: any) => (
                <div key={t.id} className="daily-item">
                  <span className="daily-time">{fmtClock(t.completedAt)}</span>
                  <span className="grow"><span className="strong">Done:</span> {t.title}{t.projectName ? <span className="xs muted"> · {t.projectName}</span> : null}</span>
                </div>
              ))}
              {p.tasksDue.map((t: any) => (
                <div key={t.id} className="daily-item">
                  <span className="daily-time">due</span>
                  <span className="grow"><Link to={itemRoute('task', t.id)}>{t.title}</Link> <span className="xs muted">· still open</span></span>
                </div>
              ))}
            </section>
          )}

          {p.habitLogs.length > 0 && (
            <section className="card mb-3" aria-label="Habits">
              <h3 className="mb-2"><Leaf size={16} style={{ verticalAlign: -2 }} /> Habits</h3>
              <div className="row wrap" style={{ gap: 6 }}>
                {p.habitLogs.map((h: any) => (
                  <Link key={h.habitId} to={itemRoute('habit', h.habitId)} className="chip chip-sage">{h.name}{h.count > 1 ? ` ×${h.count}` : ''}</Link>
                ))}
              </div>
            </section>
          )}

          {p.projects.length > 0 && (
            <section className="card mb-3" aria-label="Project activity">
              <h3 className="mb-2"><FolderKanban size={16} style={{ verticalAlign: -2 }} /> Project activity</h3>
              {p.projects.map((pr: any) => (
                <div key={pr.id} className="daily-item">
                  <span className="daily-time">project</span>
                  <span className="grow"><Link to={itemRoute('project', pr.id)}>{pr.name}</Link> <span className="xs muted">· {pr.reasons.join(', ')}</span></span>
                </div>
              ))}
            </section>
          )}

          {p.memories.length > 0 && (
            <section className="card mb-3" aria-label="Memories and photos">
              <h3 className="mb-2"><ImageIcon size={16} style={{ verticalAlign: -2 }} /> Memories &amp; photos</h3>
              {p.memories.map((m: any) => (
                <Link key={m.id} to={itemRoute('memory', m.id)} className="daily-item daily-link">
                  <span className="daily-time">{m.location || 'memory'}</span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span className="strong">{m.title}</span>
                    {m.description && <span className="small muted clamp-2" style={{ display: 'block' }}>{m.description}</span>}
                    {m.attachments?.length > 0 && (
                      <span className="daily-photos">{m.attachments.slice(0, 4).map((a: any) => a.mime.startsWith('image/') ? <img key={a.id} src={a.url} alt={a.filename} loading="lazy" /> : null)}</span>
                    )}
                  </span>
                </Link>
              ))}
            </section>
          )}

          {p.reading.length > 0 && (
            <section className="card mb-3" aria-label="Reading activity">
              <h3 className="mb-2"><BookOpen size={16} style={{ verticalAlign: -2 }} /> Reading</h3>
              {p.reading.map((r: any, i: number) => (
                <div key={`${r.id}-${r.kind}-${i}`} className="daily-item">
                  <span className="daily-time">{r.kind === 'started' ? 'started' : r.kind === 'finished' ? 'finished' : 'note'}</span>
                  <span className="grow"><Link to={itemRoute('book', r.id)}>{r.title}</Link>{r.author ? <span className="xs muted"> · {r.author}</span> : null}{r.text ? <span className="small muted" style={{ display: 'block' }}>{r.text}</span> : null}</span>
                </div>
              ))}
            </section>
          )}

          {(p.notes.length > 0 || p.achievements.length > 0 || p.letters.length > 0) && (
            <section className="card mb-3" aria-label="Notes, achievements and letters">
              <h3 className="mb-2"><StickyNote size={16} style={{ verticalAlign: -2 }} /> Notes, achievements &amp; letters</h3>
              {p.notes.map((n: any) => (
                <Link key={n.id} to={itemRoute('note', n.id)} className="daily-item daily-link">
                  <span className="daily-time">note</span>
                  <span className="grow"><span className="strong">{n.title}</span>{n.excerpt ? <span className="small muted clamp-1" style={{ display: 'block' }}>{n.excerpt}</span> : null}</span>
                </Link>
              ))}
              {p.achievements.map((a: any) => (
                <div key={a.id} className="daily-item"><span className="daily-time"><Award size={13} /></span><span className="grow">{a.title}</span></div>
              ))}
              {p.letters.map((l: any) => (
                <Link key={l.id} to="/letters" className="daily-item daily-link"><span className="daily-time"><Mail size={13} /></span><span className="grow">A letter to yourself unlocked today: <span className="strong">{l.title}</span></span></Link>
              ))}
            </section>
          )}

          <section className="card mb-3" aria-label="Personal reflection">
            <div className="row-between mb-1">
              <h3><Sparkles size={16} style={{ verticalAlign: -2, color: 'var(--gold)' }} /> My reflection for this day</h3>
              {p.reflectionUpdatedAt && <span className="xs muted">Saved {formatDate(p.reflectionUpdatedAt, 'short')}</span>}
            </div>
            <textarea className="textarea" style={{ minHeight: 110 }} value={reflection} onChange={(e) => setReflection(e.target.value)} placeholder="What do you want to remember about this day?" aria-label="Daily reflection" />
            <div className="row mt-2" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-sm" disabled={saving || reflection === (p.reflection ?? '')} onClick={() => void save()}><Save size={14} /> {saving ? 'Saving…' : 'Save reflection'}</button>
            </div>
          </section>

          <p className="xs muted">This page is built live from your records. Changes you make anywhere show up here automatically.</p>
        </>
      )}
    </div>
  );
}

export function OnThisDayLink() {
  const today = todayKey();
  return <Link to={`/daily/${today}`}>{formatDate(today, 'medium')}</Link>;
}
