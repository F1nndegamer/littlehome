import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BarChart3, CalendarRange, Sparkles, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { useFetch, formatDate, monthName, friendlyError } from '../utils';
import { PageHeader, Loading, ErrorBanner, EmptyState, Progress } from '../ui';
import { useToast } from '../toast';
import { fmtDuration } from '../focusShared';
import { WeeklyReviewCard, RediscoverCard } from '../AiPanels';

function mondayKey(d = new Date()): string {
  const x = new Date(d);
  const dow = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - dow);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

const METRICS = [
  { key: 'journal', label: 'Journal entries' },
  { key: 'tasksDone', label: 'Tasks completed' },
  { key: 'habitLogs', label: 'Habit check-ins' },
  { key: 'memories', label: 'Memories added' },
  { key: 'goalsCompleted', label: 'Goals completed' },
  { key: 'projectsCompleted', label: 'Projects completed' },
  { key: 'booksFinished', label: 'Books finished' },
] as const;

export function InsightsPage() {
  const { toast } = useToast();
  const stats = useFetch<any>('/api/stats/overview');
  const [metric, setMetric] = useState<string>('journal');
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const now = new Date();
  const [monthKey, setMonthKey] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const [yearKey, setYearKey] = useState(String(now.getFullYear()));
  const key = period === 'month' ? monthKey : yearKey;
  const retro = useFetch<any>(`/api/retrospectives?period=${period}&key=${encodeURIComponent(key)}`);
  const [reflection, setReflection] = useState('');
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [tab, setTab] = useState<'retro' | 'weekly' | 'rediscover'>(() => {
    const wanted = new URLSearchParams(window.location.search).get('tab');
    return wanted === 'weekly' || wanted === 'rediscover' ? wanted : 'retro';
  });
  const [, setSearchParams] = useSearchParams();
  const changeTab = (next: 'retro' | 'weekly' | 'rediscover') => {
    setTab(next);
    const params = new URLSearchParams(window.location.search);
    if (next === 'retro') params.delete('tab'); else params.set('tab', next);
    setSearchParams(params, { replace: true });
  };
  const [week, setWeek] = useState(mondayKey());

  useEffect(() => { api<{ available: boolean }>('/api/ai/status').then((r) => setAiAvailable(r.available)).catch(() => {}); }, []);
  useEffect(() => { if (retro.data) setReflection(retro.data.reflection ?? ''); }, [retro.data]);

  const s = stats.data;
  const data = retro.data?.data;
  const years = Array.from({ length: 5 }, (_, i) => now.getFullYear() - i);

  const saveReflection = async () => {
    setSaving(true);
    try {
      await api('/api/retrospectives', { method: 'PUT', body: { period, key, reflection } });
      toast('Reflection saved');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(false); }
  };

  const draftReflection = async () => {
    if (!data) return;
    setAiBusy(true);
    try {
      const context = JSON.stringify({
        period: key, journalEntries: data.journalCount, tasksCompleted: data.tasksDone, memoriesAdded: data.memoriesAdded,
        goalsCompleted: data.goalsCompleted.map((g: any) => g.title), projectsCompleted: data.projectsCompleted.map((p: any) => p.title),
        booksFinished: data.booksFinished.map((b: any) => b.title), achievements: data.achievements.map((a: any) => a.title),
        habitCheckIns: data.habitLogs,
      });
      const res = await api<{ text: string }>('/api/ai', { body: { task: 'retrospective', context } });
      setReflection((r) => `${r ? `${r}\n\n` : ''}${res.text}`);
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setAiBusy(false); }
  };

  return (
    <div className="page">
      <PageHeader title="Insights & retrospectives" subtitle="Patterns from your own data — nothing invented, nothing scored." />
      <div className="btn-group mb-3" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'retro'} className={tab === 'retro' ? 'active' : ''} onClick={() => changeTab('retro')}>Retrospectives</button>
        <button type="button" role="tab" aria-selected={tab === 'weekly'} className={tab === 'weekly' ? 'active' : ''} onClick={() => changeTab('weekly')}>Weekly review</button>
        <button type="button" role="tab" aria-selected={tab === 'rediscover'} className={tab === 'rediscover' ? 'active' : ''} onClick={() => changeTab('rediscover')}>Rediscover</button>
      </div>

      {stats.loading && !s ? <Loading /> : stats.error ? <ErrorBanner message={stats.error} onRetry={stats.reload} /> : !s ? null : (
        <>
          <div className="grid grid-4 mb-3">
            <div className="stat-tile"><div className="num">{s.totals.journalEntries}</div><div className="lbl">journal entries</div></div>
            <div className="stat-tile"><div className="num">{s.journalStreak}</div><div className="lbl">day journaling streak</div></div>
            <div className="stat-tile"><div className="num">{s.totals.goalsCompleted}</div><div className="lbl">goals completed</div></div>
            <div className="stat-tile"><div className="num">{s.totals.memories}</div><div className="lbl">memories saved</div></div>
          </div>

          <section className="card mb-3" aria-label="Time and focus summary">
            <div className="row-between mb-2">
              <h3>Time &amp; focus</h3>
              <Link to="/focus?tab=analytics" className="small">Open Focus &amp; Time →</Link>
            </div>
            <div className="grid grid-4">
              <div className="stat-tile"><div className="num">{fmtDuration(s.time?.todaySeconds ?? 0)}</div><div className="lbl">tracked today</div></div>
              <div className="stat-tile"><div className="num">{fmtDuration(s.time?.weekSeconds ?? 0)}</div><div className="lbl">tracked this week</div></div>
              <div className="stat-tile"><div className="num">{fmtDuration(s.time?.weekCodingSeconds ?? 0)}</div><div className="lbl">coding this week</div></div>
              <div className="stat-tile"><div className="num">{fmtDuration(s.time?.monthSeconds ?? 0)}</div><div className="lbl">tracked this month</div></div>
            </div>
            <p className="xs muted mt-2">From the focus timer, manual entries and any connected Hackatime coding time. {s.time?.trackedDays ?? 0} day{(s.time?.trackedDays ?? 0) === 1 ? '' : 's'} with tracked time in the last 30 days.</p>
          </section>

          <div className="card mb-3">
            <div className="row-between wrap mb-2">
              <h3><BarChart3 size={16} style={{ verticalAlign: -2 }} /> Activity in {s.year}</h3>
              <select className="select" style={{ width: 'auto' }} value={metric} onChange={(e) => setMetric(e.target.value)} aria-label="Metric">
                {METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </div>
            {(() => {
              const values = s.monthly.map((m: any) => Number(m[metric] ?? 0));
              const max = Math.max(1, ...values);
              const total = values.reduce((a: number, b: number) => a + b, 0);
              return (
                <>
                  <div className="bar-chart" role="img" aria-label={`${METRICS.find((m) => m.key === metric)?.label} per month in ${s.year}`}>
                    {s.monthly.map((m: any, i: number) => (
                      <div className="bar-col" key={m.month} title={`${monthName(i)}: ${values[i]}`}>
                        {values[i] > 0 && <span className="bar-val">{values[i]}</span>}
                        <div className="bar" style={{ height: `${Math.max(2, (values[i] / max) * 100)}%`, opacity: values[i] === 0 ? 0.3 : 1 }} />
                        <span className="bar-label">{monthName(i)}</span>
                      </div>
                    ))}
                  </div>
                  <p className="xs muted mt-1">{total} in total across {s.year} · busiest month: {values.some((v: number) => v > 0) ? monthName(values.indexOf(max)) : '—'}</p>
                </>
              );
            })()}
          </div>

          <div className="grid grid-2 mb-3">
            <div className="card">
              <h3 className="mb-2">Habits right now</h3>
              {s.habits.length === 0 ? (
                <EmptyState title="No habits yet" text="Add a habit to see its statistics here." action={<Link to="/habits" className="btn btn-outline btn-sm">Go to habits</Link>} />
              ) : (
                <div>
                  {s.habits.map((h: any) => (
                    <div key={h.id} className="list-row">
                      <span className="grow truncate">{h.name}</span>
                      <span className="chip chip-sage" title="Current streak">{h.currentStreak} 🔥</span>
                      <span className="small mono muted" style={{ width: 44, textAlign: 'right' }}>{h.completionRate}%</span>
                    </div>
                  ))}
                  <p className="xs muted mt-2">Completion rate covers the last 30 days for daily habits and the last 12 weeks for weekly ones. It is information, not a judgement.</p>
                </div>
              )}
            </div>
            <div className="card">
              <h3 className="mb-2">Life at a glance</h3>
              <div className="stack-sm">
                <div><div className="row-between small"><span>Reading: {s.reading.finished} finished · {s.reading.reading} in progress · {s.reading.want} waiting</span></div><Progress value={s.reading.finished + s.reading.reading + s.reading.want + s.reading.abandoned > 0 ? (s.reading.finished / (s.reading.finished + s.reading.reading + s.reading.want + s.reading.abandoned)) * 100 : 0} className="sm" /></div>
                <div><div className="row-between small"><span>Goals: {s.goals.completed} completed · {s.goals.active} active · {s.goals.paused} paused</span></div><Progress value={s.goals.completed + s.goals.active + s.goals.paused > 0 ? (s.goals.completed / (s.goals.completed + s.goals.active + s.goals.paused)) * 100 : 0} className="sm" /></div>
                <div className="row wrap" style={{ gap: 6 }}>
                  <span className="pill-soft">{s.totals.projectsActive} active projects</span>
                  <span className="pill-soft">{s.totals.projectsCompleted} finished</span>
                  <span className="pill-soft">{s.totals.tasksDone} tasks done</span>
                  <span className="pill-soft">{s.totals.achievements} achievements</span>
                  <span className="pill-soft">{s.totals.notes} notes</span>
                  <span className="pill-soft">{s.totals.people} people</span>
                  <span className="pill-soft">{s.totals.wishlistOpen} wishlist items</span>
                </div>
              </div>
              {s.topTags.length > 0 && (
                <div className="mt-3">
                  <div className="label mb-1">Most used tags</div>
                  <div className="tags">{s.topTags.map((t: any) => <span className="tag" key={t.name}>{t.name} · {t.count}</span>)}</div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {tab === 'weekly' && (
        <div className="card">
          <h3 className="mb-2"><CalendarRange size={17} style={{ verticalAlign: -3 }} /> Weekly review</h3>
          <WeeklyReviewCard week={week} onWeekChange={setWeek} />
        </div>
      )}

      {tab === 'rediscover' && (
        <div className="card">
          <h3 className="mb-2"><Sparkles size={17} style={{ verticalAlign: -3 }} /> Rediscover</h3>
          <RediscoverCard />
        </div>
      )}

      {tab === 'retro' && (
        <>
      <div className="section-title"><h2><CalendarRange size={18} style={{ verticalAlign: -3 }} /> Retrospectives</h2></div>
      <div className="card">
        <div className="row wrap mb-3" style={{ gap: 10 }}>
          <div className="btn-group">
            <button type="button" className={period === 'month' ? 'active' : ''} onClick={() => setPeriod('month')}>Monthly</button>
            <button type="button" className={period === 'year' ? 'active' : ''} onClick={() => setPeriod('year')}>Yearly</button>
          </div>
          {period === 'month' ? (
            <input type="month" className="input" style={{ width: 'auto' }} value={monthKey} onChange={(e) => setMonthKey(e.target.value || monthKey)} aria-label="Month" />
          ) : (
            <select className="select" style={{ width: 'auto' }} value={yearKey} onChange={(e) => setYearKey(e.target.value)} aria-label="Year">
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => retro.reload()}><RefreshCw size={13} /> Refresh</button>
        </div>

        {retro.loading && !retro.data ? <Loading /> : retro.error ? <ErrorBanner message={retro.error} onRetry={retro.reload} /> : data ? (
          <>
            <div className="row wrap small muted mb-2"><span>{formatDate(data.from, 'medium')} – {formatDate(data.to, 'medium')}</span></div>
            <div className="grid grid-4 mb-3">
              <div className="stat-tile"><div className="num">{data.journalCount}</div><div className="lbl">journal entries</div></div>
              <div className="stat-tile"><div className="num">{data.tasksDone}</div><div className="lbl">tasks completed</div></div>
              <div className="stat-tile"><div className="num">{data.memoriesAdded}</div><div className="lbl">memories added</div></div>
              <div className="stat-tile"><div className="num">{data.habitLogs}</div><div className="lbl">habit check-ins</div></div>
            </div>
            <div className="grid grid-2" style={{ gap: 16 }}>
              <div>
                <div className="label mb-1">Goals completed</div>
                {data.goalsCompleted.length === 0 ? <p className="small muted mb-2">None in this period.</p> : <ul className="small" style={{ margin: '0 0 10px', paddingLeft: 18 }}>{data.goalsCompleted.map((g: any) => <li key={g.id}>{g.title}</li>)}</ul>}
                <div className="label mb-1">Projects finished</div>
                {data.projectsCompleted.length === 0 ? <p className="small muted mb-2">None in this period.</p> : <ul className="small" style={{ margin: '0 0 10px', paddingLeft: 18 }}>{data.projectsCompleted.map((p: any) => <li key={p.id}>{p.title}</li>)}</ul>}
                <div className="label mb-1">Books finished</div>
                {data.booksFinished.length === 0 ? <p className="small muted mb-2">None in this period.</p> : <ul className="small" style={{ margin: '0 0 10px', paddingLeft: 18 }}>{data.booksFinished.map((b: any) => <li key={b.id}>{b.title}{b.author ? ` — ${b.author}` : ''}{b.rating ? ` (${'★'.repeat(b.rating)})` : ''}</li>)}</ul>}
                {data.resolutionsCompleted.length > 0 && (
                  <>
                    <div className="label mb-1">Resolutions kept</div>
                    <ul className="small" style={{ margin: '0 0 10px', paddingLeft: 18 }}>{data.resolutionsCompleted.map((g: any) => <li key={g.id}>{g.title}</li>)}</ul>
                  </>
                )}
              </div>
              <div>
                <div className="label mb-1">Memories</div>
                {data.memoryList.length === 0 ? <p className="small muted mb-2">None in this period.</p> : <ul className="small" style={{ margin: '0 0 10px', paddingLeft: 18 }}>{data.memoryList.map((m: any) => <li key={m.id}>{m.title} <span className="muted">· {formatDate(m.date, 'short')}</span></li>)}</ul>}
                <div className="label mb-1">Achievements</div>
                {data.achievements.length === 0 ? <p className="small muted mb-2">None in this period.</p> : <ul className="small" style={{ margin: '0 0 10px', paddingLeft: 18 }}>{data.achievements.map((a: any) => <li key={a.id}>{a.title} <span className="muted">· {formatDate(a.date, 'short')}</span></li>)}</ul>}
                <div className="label mb-1">Journal entries</div>
                {data.journalEntries.length === 0 ? <p className="small muted mb-2">No entries in this period.</p> : <ul className="small" style={{ margin: '0 0 10px', paddingLeft: 18 }}>{data.journalEntries.slice(0, 8).map((e: any) => <li key={e.id}><Link to={`/journal/${e.id}`}>{e.title}</Link> <span className="muted">· {formatDate(e.date, 'short')}</span></li>)}</ul>}
                {data.habits.length > 0 && (
                  <>
                    <div className="label mb-1">Habit consistency</div>
                    <div className="row wrap" style={{ gap: 5 }}>{data.habits.map((h: any) => <span key={h.id} className="chip">{h.name}: {h.logs} check-in{h.logs === 1 ? '' : 's'}</span>)}</div>
                  </>
                )}
              </div>
            </div>

            <div className="divider" />
            <div className="row-between mb-1">
              <span className="label">Your reflection</span>
              {aiAvailable && <button type="button" className="btn btn-outline btn-sm" disabled={aiBusy} onClick={() => void draftReflection()}><Sparkles size={13} /> {aiBusy ? 'Thinking…' : 'Draft a reflection'}</button>}
            </div>
            <textarea className="textarea" style={{ minHeight: 120 }} value={reflection} onChange={(e) => setReflection(e.target.value)} placeholder="What stood out? What do you want to remember or change?" aria-label="Reflection" />
            <div className="row mt-2" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-sm" disabled={saving || !retro.data} onClick={() => void saveReflection()}>{saving ? 'Saving…' : 'Save reflection'}</button>
            </div>
          </>
        ) : (
          <EmptyState title="Pick a period" text="Choose a month or year to see its retrospective." />
        )}
      </div>
        </>
      )}
    </div>
  );
}
