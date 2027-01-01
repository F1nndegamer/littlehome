import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Award, Plus, Trophy, Star, Medal, Flag, Sparkles, Heart, BookOpen, Music, Code, Palette, Mountain, Pencil, Wand2,
} from 'lucide-react';
import { api, qs } from '../api';
import { useFetch, useDebounced, formatDate, todayKey, friendlyError } from '../utils';
import {
  PageHeader, EmptyState, Loading, ErrorBanner, Modal, Field, LinksEditor, DeleteButton, SearchInput, type LinkView,
} from '../ui';
import { useToast } from '../toast';

const ICONS: Record<string, React.ReactNode> = {
  award: <Award size={20} />, trophy: <Trophy size={20} />, star: <Star size={20} />, medal: <Medal size={20} />,
  flag: <Flag size={20} />, sparkles: <Sparkles size={20} />, heart: <Heart size={20} />, book: <BookOpen size={20} />,
  music: <Music size={20} />, code: <Code size={20} />, palette: <Palette size={20} />, mountain: <Mountain size={20} />,
};

function AchievementForm({ achievement, onClose, onSaved }: { achievement?: any; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const [title, setTitle] = useState(achievement?.title ?? '');
  const [date, setDate] = useState(achievement?.date ?? todayKey());
  const [category, setCategory] = useState(achievement?.category ?? '');
  const [icon, setIcon] = useState(achievement?.icon ?? 'award');
  const [description, setDescription] = useState(achievement?.description ?? '');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { toast('Give the achievement a title', { error: true }); return; }
    setSaving(true);
    try {
      const body = { title: title.trim(), date, category, icon, description };
      if (achievement) await api(`/api/achievements/${achievement.id}`, { method: 'PATCH', body });
      else await api('/api/achievements', { body });
      toast(achievement ? 'Achievement updated' : 'Achievement recorded');
      window.dispatchEvent(new Event('lh:refresh'));
      onSaved();
      onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(false); }
  };

  return (
    <Modal title={achievement ? 'Edit achievement' : 'New achievement'} onClose={onClose} footer={(
      <>
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button type="submit" form="ach-form" className="btn" disabled={saving}>{saving ? 'Saving…' : achievement ? 'Save changes' : 'Add achievement'}</button>
      </>
    )}>
      <form id="ach-form" onSubmit={(e) => void submit(e)}>
        <Field label="Title"><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What did you accomplish?" required /></Field>
        <div className="form-row">
          <Field label="Date"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Category"><input className="input" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Music, School" /></Field>
        </div>
        <Field label="Description"><textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="How did it happen? How did it feel?" /></Field>
        <Field label="Icon">
          <div className="row wrap" style={{ gap: 5 }}>
            {Object.entries(ICONS).map(([key, node]) => (
              <button key={key} type="button" aria-label={`Icon ${key}`} aria-pressed={icon === key} onClick={() => setIcon(key)} className="icon-btn" style={{ border: icon === key ? '2px solid var(--moss)' : '1px solid var(--border)', background: 'var(--surface)' }}>{node}</button>
            ))}
          </div>
        </Field>
      </form>
    </Modal>
  );
}

function AchievementDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<{ item: any }>(`/api/achievements/${id}`);
  const [editing, setEditing] = useState(false);
  const a = data?.item;
  if (loading && !data) return <Modal title="Achievement" onClose={onClose}><Loading /></Modal>;
  if (error || !a) return <Modal title="Achievement" onClose={onClose}><ErrorBanner message={error ?? 'Not found'} onRetry={reload} /></Modal>;
  const refresh = () => { reload(); onChanged(); window.dispatchEvent(new Event('lh:refresh')); };
  return (
    <>
      <Modal
        title={a.title}
        onClose={onClose}
        footer={(
          <>
            <DeleteButton label="Delete achievement" onConfirm={async () => {
              try { await api(`/api/achievements/${id}`, { method: 'DELETE' }); toast('Achievement deleted'); window.dispatchEvent(new Event('lh:refresh')); onChanged(); onClose(); }
              catch (err) { toast(friendlyError(err), { error: true }); }
            }} />
            <div className="grow" />
            <button type="button" className="btn btn-outline" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>
            <button type="button" className="btn" onClick={onClose}>Close</button>
          </>
        )}
      >
        <div className="row wrap mb-2" style={{ gap: 6 }}>
          <span className="chip chip-gold">{a.source === 'auto' ? 'Awarded automatically' : 'Added by you'}</span>
          <span className="chip">{formatDate(a.date, 'long')}</span>
          {a.category && <span className="chip chip-sage">{a.category}</span>}
        </div>
        {a.description && <p className="pre-wrap mb-3">{a.description}</p>}
        {a.source === 'auto' && <p className="xs muted mb-2">LittleHome created this from a milestone you reached. You can edit or delete it anytime.</p>}
        <div className="divider" />
        <LinksEditor type="achievement" id={id} links={a.links as LinkView[]} onChange={refresh} allowTypes={['goal', 'project', 'journal', 'note', 'memory']} label="Linked goals, projects and more" />
      </Modal>
      {editing && <AchievementForm achievement={a} onClose={() => setEditing(false)} onSaved={refresh} />}
    </>
  );
}

export function AchievementsPage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('open');
  const newParam = params.get('new');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const dq = useDebounced(q, 200);
  const [formOpen, setFormOpen] = useState(false);
  const { data, loading, error, reload } = useFetch<{ items: any[] }>(`/api/achievements${qs({ q: dq, category })}`);
  const categories = useFetch<{ items: any[] }>('/api/achievements');
  const items = data?.items ?? [];

  useEffect(() => {
    if (newParam === '1') { setFormOpen(true); const n = new URLSearchParams(params); n.delete('new'); setParams(n, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const onRefresh = () => reload();
    window.addEventListener('lh:refresh', onRefresh);
    return () => window.removeEventListener('lh:refresh', onRefresh);
  }, [reload]);

  const setOpen = (id: string | null) => { const n = new URLSearchParams(params); if (id) n.set('open', id); else n.delete('open'); setParams(n, { replace: true }); };
  const cats = [...new Set((categories.data?.items ?? []).map((a: any) => a.category).filter(Boolean))] as string[];

  return (
    <div className="page">
      <PageHeader
        title="Achievements"
        subtitle="Proof that you have done hard things. Keep them where you can see them."
        actions={<button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> Add achievement</button>}
      />
      <div className="row wrap mb-3" style={{ gap: 10 }}>
        <SearchInput value={q} onChange={setQ} placeholder="Search achievements…" />
        <select className="select" style={{ width: 'auto' }} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">
          <option value="">All categories</option>
          {cats.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {loading && !data ? <Loading /> : error ? <ErrorBanner message={error} onRetry={reload} /> : items.length === 0 ? (
        <EmptyState icon={<Award size={22} />} title={dq || category ? 'No achievements match' : 'No achievements yet'} text={dq || category ? 'Try another search.' : 'Big or small — finishing a project, a good grade, a kind act. Record it.'} action={!dq && !category ? <button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> Add your first achievement</button> : undefined} />
      ) : (
        <div className="grid grid-auto">
          {items.map((a) => (
            <div key={a.id} role="button" tabIndex={0} className="card card-hover goal-card" onClick={() => setOpen(a.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(a.id); }}>
              <div className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
                <span className="habit-icon c-gold" style={{ width: 44, height: 44, borderRadius: 13 }}>{ICONS[a.icon] ?? <Award size={20} />}</span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row-between wrap"><h3 style={{ fontSize: '1.02rem' }}>{a.title}</h3></div>
                  <div className="xs muted">{formatDate(a.date, 'medium')}{a.category ? ` · ${a.category}` : ''}</div>
                </div>
              </div>
              {a.description && <p className="small muted clamp-2">{a.description}</p>}
              <div className="row wrap" style={{ gap: 5 }}>
                {a.source === 'auto' && <span className="chip chip-gold"><Wand2 size={11} /> Auto</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      {formOpen && <AchievementForm onClose={() => setFormOpen(false)} onSaved={reload} />}
      {openId && <AchievementDetail id={openId} onClose={() => setOpen(null)} onChanged={reload} />}
    </div>
  );
}
