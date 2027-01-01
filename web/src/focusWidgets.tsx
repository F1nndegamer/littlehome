/** Dashboard widgets for Focus & Time. They use the existing widget architecture in Dashboard.tsx. */
import { Link } from 'react-router-dom';
import { Clock, Play, History, ArrowRight } from 'lucide-react';
import { useFetch, formatDate, relativeDay } from './utils';
import { EmptyState, ErrorBanner, Loading } from './ui';
import {
  CategoryIcon, SourceChip, MiniBars, catColor, catSoft, catFg, fmtDuration, fmtClock, share,
  useFocusTimer, useTick,
} from './focusShared';

export function ActiveFocusSessionWidget() {
  const { timer, elapsed, loaded } = useFocusTimer();
  useTick(!!timer && timer.status === 'running');
  if (!loaded) return <Loading label="Checking your session…" />;
  if (!timer) {
    return (
      <EmptyState
        icon={<Clock size={20} />}
        title="No active session"
        text="Start a focus session when you feel like it. Time you do not track is simply not tracked."
        action={<Link to="/focus?tab=timer" className="btn btn-outline btn-sm"><Play size={13} /> Start a focus session</Link>}
      />
    );
  }
  const running = timer.status === 'running';
  return (
    <div>
      <div className="row wrap mb-1" style={{ gap: 6 }}>
        {timer.category && (
          <span className="chip" style={{ background: catSoft(timer.category.color), color: catFg(timer.category.color) }}>
            <CategoryIcon name={timer.category.icon} size={12} /> {timer.category.name}
          </span>
        )}
        <span className={`chip ${running ? 'chip-moss' : 'chip-gold'}`}>{running ? 'Focusing' : 'Paused'}</span>
      </div>
      <div className="strong truncate" style={{ fontSize: '1.02rem' }}>{timer.title || timer.category?.name || 'Focus session'}</div>
      <div className="focus-clock-sm mt-1 mb-1" role="timer" aria-label="Elapsed time">{fmtClock(elapsed(timer))}</div>
      <div className="row wrap" style={{ gap: 6 }}>
        {timer.project && <Link to={`/projects/${timer.project.id}`} className="chip">{timer.project.name}</Link>}
        {timer.goals.slice(0, 2).map((g) => <Link key={g.id} to={`/goals?open=${g.id}`} className="chip chip-sage">{g.title}</Link>)}
      </div>
      <div className="row wrap mt-2">
        <Link to="/focus?tab=timer" className="btn btn-sm">{running ? 'Open timer' : 'Resume'}</Link>
        {running && <span className="xs muted">You can pause or finish it on the Focus &amp; Time page.</span>}
      </div>
    </div>
  );
}

function useOverview() {
  return useFetch<any>('/api/focus/overview');
}

export function FocusMetricWidget({ kind }: { kind: 'today' | 'todayCoding' | 'week' | 'weekCoding' }) {
  const { data, loading, error, reload } = useOverview();
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  if (!data) return null;
  const hackConnected = !!data.hackatime?.status?.connected;
  switch (kind) {
    case 'today':
      return (
        <div>
          <div className="num serif" style={{ fontSize: '2rem', fontWeight: 600 }}>{fmtDuration(data.today.seconds)}</div>
          <div className="small muted">Tracked today ({formatDate(data.today.date, 'short')})</div>
          <div className="xs muted mt-1">Yesterday: {fmtDuration(data.yesterday.seconds)}</div>
          <Link to="/focus?tab=analytics" className="small" style={{ display: 'inline-block', marginTop: 8 }}>Open analytics <ArrowRight size={12} style={{ verticalAlign: -1 }} /></Link>
        </div>
      );
    case 'todayCoding':
      return (
        <div>
          <div className="num serif" style={{ fontSize: '2rem', fontWeight: 600 }}>{fmtDuration(data.today.codingSeconds)}</div>
          <div className="small muted">Coding today</div>
          <div className="xs muted mt-1">
            {hackConnected ? 'Includes time imported from Hackatime and coding entries.' : 'From your own coding entries. Connect Hackatime in Settings to add automatic coding time.'}
          </div>
        </div>
      );
    case 'week':
      return (
        <div>
          <div className="num serif" style={{ fontSize: '2rem', fontWeight: 600 }}>{fmtDuration(data.week.seconds)}</div>
          <div className="small muted">Tracked this week ({formatDate(data.week.from, 'short')} – {formatDate(data.week.to, 'short')})</div>
          <div className="xs muted mt-1">About {fmtDuration(data.week.averagePerDaySeconds)} a day</div>
        </div>
      );
    case 'weekCoding':
    default:
      return (
        <div>
          <div className="num serif" style={{ fontSize: '2rem', fontWeight: 600 }}>{fmtDuration(data.week.codingSeconds)}</div>
          <div className="small muted">Coding this week</div>
          <div className="xs muted mt-1">Out of {fmtDuration(data.week.seconds)} tracked this week{hackConnected ? ' · includes Hackatime' : ''}</div>
        </div>
      );
  }
}

export function TimeByCategoryWidget() {
  const { data, loading, error, reload } = useOverview();
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const items = data?.weekByCategory ?? [];
  if (items.length === 0) {
    return (
      <EmptyState
        title="No time tracked this week"
        text="Once you track a session, the activities you spent time on appear here."
        action={<Link to="/focus?tab=timer" className="btn btn-outline btn-sm">Start a focus session</Link>}
      />
    );
  }
  const total = items.reduce((a: number, c: any) => a + c.seconds, 0);
  return (
    <div>
      {items.slice(0, 6).map((c: any) => (
        <div className="breakdown-row" key={c.categoryId}>
          <span className="row truncate" style={{ gap: 7 }}>
            <span className="cat-ico" style={{ width: 22, height: 22, background: catSoft(c.color), color: catFg(c.color) }}><CategoryIcon name={c.icon} size={13} /></span>
            <span className="truncate">{c.name}</span>
          </span>
          <span className="breakdown-track"><span style={{ width: `${share(c.seconds, total)}%`, background: catColor(c.color) }} /></span>
          <span className="mono small" style={{ whiteSpace: 'nowrap' }}>{fmtDuration(c.seconds)}</span>
        </div>
      ))}
      <p className="xs muted mt-2">This week · {fmtDuration(total)} in total</p>
    </div>
  );
}

export function RecentTimeActivityWidget() {
  const { data, loading, error, reload } = useOverview();
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const items = data?.recent ?? [];
  if (items.length === 0) {
    return (
      <EmptyState
        icon={<History size={20} />}
        title="No activities yet"
        text="Timer sessions, manual entries and Hackatime coding time will show up here."
        action={<Link to="/focus?tab=timer" className="btn btn-outline btn-sm">Open Focus &amp; Time</Link>}
      />
    );
  }
  return (
    <div>
      {items.slice(0, 6).map((e: any) => (
        <Link key={e.id} to={`/focus?tab=history&entry=${encodeURIComponent(e.id)}`} className="list-row clickable" style={{ color: 'inherit', textDecoration: 'none' }}>
          <span className="cat-ico" style={{ width: 28, height: 28, borderRadius: 8, background: catSoft(e.category?.color), color: catFg(e.category?.color) }}>
            <CategoryIcon name={e.category?.icon} size={14} />
          </span>
          <span className="grow" style={{ minWidth: 0 }}>
            <span className="strong small truncate" style={{ display: 'block' }}>{e.title || e.category?.name || 'Session'}</span>
            <span className="xs muted">{relativeDay(e.entryDate)}{e.project ? ` · ${e.project.name}` : ''}</span>
          </span>
          <SourceChip source={e.source} />
          <span className="mono small" style={{ flexShrink: 0 }}>{fmtDuration(e.durationSeconds)}</span>
        </Link>
      ))}
      <Link to="/focus?tab=history" className="small" style={{ display: 'inline-block', marginTop: 8 }}>All activity <ArrowRight size={12} style={{ verticalAlign: -1 }} /></Link>
    </div>
  );
}

export function TopTimeProjectsWidget() {
  const { data, loading, error, reload } = useOverview();
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const items = data?.topProjects ?? [];
  if (items.length === 0) {
    return (
      <EmptyState
        title="No project time yet"
        text="Link a session to a project, or confirm a Hackatime project match in Settings."
        action={<Link to="/projects" className="btn btn-outline btn-sm">Open projects</Link>}
      />
    );
  }
  const max = Math.max(1, ...items.map((p: any) => Number(p.seconds) || 0));
  return (
    <div>
      {items.slice(0, 6).map((p: any) => (
        <div className="breakdown-row" key={p.projectId}>
          <Link to={`/projects/${p.projectId}`} className="row truncate" style={{ gap: 7 }}>
            <span className="badge-dot" style={{ background: catColor(p.color) }} />
            <span className="truncate">{p.name}</span>
          </Link>
          <span className="breakdown-track"><span style={{ width: `${share(p.seconds, max)}%`, background: catColor(p.color) }} /></span>
          <span className="mono small" style={{ whiteSpace: 'nowrap' }}>{fmtDuration(p.seconds)}</span>
        </div>
      ))}
      <p className="xs muted mt-2">All-time tracked entries plus confirmed Hackatime project totals.</p>
    </div>
  );
}

export function WeeklyTimeChartWidget() {
  const { data, loading, error, reload } = useOverview();
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner message={error} onRetry={reload} />;
  const days = data?.weekDays ?? [];
  if (days.every((d: any) => d.seconds === 0)) {
    return (
      <EmptyState
        title="A quiet week so far"
        text="No time tracked this week yet. The chart fills in as you track sessions."
        action={<Link to="/focus?tab=timer" className="btn btn-outline btn-sm">Start a focus session</Link>}
      />
    );
  }
  const total = days.reduce((a: number, d: any) => a + d.seconds, 0);
  const max = Math.max(1, ...days.map((d: any) => d.seconds));
  return (
    <div>
      <div className="focus-bars" style={{ height: 126 }} role="img" aria-label="Time tracked per day this week">
        {days.map((d: any) => (
          <div className="bar-col" key={d.date} title={`${formatDate(d.date, 'medium')}: ${fmtDuration(d.seconds)}`}>
            {d.seconds > 0 && <span className="bar-val">{fmtDuration(d.seconds)}</span>}
            <div className="bar" style={{ height: `${Math.max(2, (d.seconds / max) * 100)}%`, opacity: d.seconds === 0 ? 0.22 : 1 }} />
            <span className="bar-label">{new Date(`${d.date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short' })}</span>
          </div>
        ))}
      </div>
      <p className="xs muted mt-1">{fmtDuration(total)} this week · {formatDate(data.week.from, 'short')} – {formatDate(data.week.to, 'short')}</p>
      <Link to="/focus?tab=analytics" className="small" style={{ display: 'inline-block', marginTop: 6 }}>Open analytics <ArrowRight size={12} style={{ verticalAlign: -1 }} /></Link>
    </div>
  );
}

export { MiniBars };
