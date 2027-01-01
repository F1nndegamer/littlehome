import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { NotebookPen, Sparkles, Plus, CalendarDays } from 'lucide-react';
import { qs } from '../api';
import { useFetch, useDebounced, formatDate, relativeDay, todayKey } from '../utils';
import { PageHeader, EmptyState, Loading, ErrorBanner, SearchInput } from '../ui';

export function JournalList() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [status, setStatus] = useState('all');
  const dq = useDebounced(q, 220);
  const { data, loading, error, reload } = useFetch<{ items: any[]; total: number }>(
    `/api/journal/entries${qs({ q: dq, tag, status, limit: 100 })}`,
  );
  const tags = useFetch<{ items: { name: string; count: number }[] }>('/api/tags');
  const settings = useFetch<any>('/api/settings');
  const today = useFetch<{ items: any[]; total: number }>(`/api/journal/entries?from=${todayKey()}&to=${todayKey()}&limit=1`);

  const prefs = settings.data?.journal;
  const showCheckin = prefs?.dailyCheckin && today.data && today.data.total === 0;
  const items = data?.items ?? [];

  return (
    <div className="page page-narrow">
      <PageHeader
        title="Journal"
        subtitle="A place to think out loud, remember, and let the day settle."
        actions={(
          <>
            <Link to="/journal/guided" className="btn btn-outline"><Sparkles size={15} /> Guided check-in</Link>
            <Link to="/journal/new" className="btn"><Plus size={15} /> New entry</Link>
          </>
        )}
      />

      {showCheckin && (
        <div className="card card-soft mb-3 row wrap" style={{ borderColor: 'var(--sage)' }}>
          <CalendarDays size={18} style={{ color: 'var(--moss)' }} />
          <span className="grow">A few lines for today? A guided check-in takes about two minutes.</span>
          <button type="button" className="btn btn-sm" onClick={() => navigate('/journal/guided')}>Start check-in</button>
          <Link to="/journal/new" className="btn btn-outline btn-sm">Free write</Link>
        </div>
      )}

      <div className="row wrap mb-3" style={{ gap: 10 }}>
        <div className="btn-group" role="tablist" aria-label="Entry status">
          {[{ k: 'all', l: 'All' }, { k: 'published', l: 'Finished' }, { k: 'draft', l: 'Drafts' }, { k: 'archived', l: 'Archived' }].map((t) => (
            <button key={t.k} type="button" role="tab" aria-selected={status === t.k} className={status === t.k ? 'active' : ''} onClick={() => setStatus(t.k)}>{t.l}</button>
          ))}
        </div>
        <div className="grow" />
        <SearchInput value={q} onChange={setQ} placeholder="Search entries…" />
        <select className="select" style={{ width: 'auto', maxWidth: 170 }} value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filter by tag">
          <option value="">All tags</option>
          {(tags.data?.items ?? []).map((t) => <option key={t.name} value={t.name}>{t.name} ({t.count})</option>)}
        </select>
      </div>

      {loading && !data ? <Loading /> : error ? <ErrorBanner message={error} onRetry={reload} /> : items.length === 0 ? (
        <EmptyState
          icon={<NotebookPen size={22} />}
          title={q || tag || status !== 'all' ? 'No entries match' : 'Your journal is waiting'}
          text={q || tag || status !== 'all' ? 'Try a different search or filter.' : 'Start with one honest sentence. You can always edit it later.'}
          action={<Link to="/journal/new" className="btn"><Plus size={15} /> Write your first entry</Link>}
        />
      ) : (
        <div className="stack">
          {items.map((e) => (
            <Link key={e.id} to={`/journal/${e.id}`} className="card card-hover" style={{ color: 'inherit', textDecoration: 'none' }}>
              <div className="row-between mb-1" style={{ alignItems: 'flex-start' }}>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="xs muted" style={{ marginBottom: 2 }}>
                    {e.mode === 'guided'
                      ? 'Guided check-in'
                      : <>{relativeDay(e.entryDate)} · {formatDate(e.entryDate, 'medium')}</>}
                  </div>
                  <h3 className="truncate">{e.title || '(untitled entry)'}</h3>
                </div>
                <div className="row" style={{ flexShrink: 0 }}>
                  {e.mood && <span aria-label={`Mood ${e.mood} of 5`} style={{ fontSize: '1.05rem' }}>{['😞', '😕', '🙂', '😊', '😄'][e.mood - 1]}</span>}
                  {e.isDraft && <span className="chip chip-gold">Draft</span>}
                </div>
              </div>
              <p className="muted clamp-2" style={{ fontSize: '0.93rem' }}>{e.excerpt || 'No text yet'}</p>
              {e.tags.length > 0 && <div className="tags mt-2">{e.tags.map((t: string) => <span className="tag" key={t}>{t}</span>)}</div>}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
