import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Image as ImageIcon, Plus, MapPin, Users, Pencil, LayoutGrid, Rows3, CalendarDays } from 'lucide-react';
import { api, qs } from '../api';
import { useFetch, useDebounced, formatDate, todayKey, friendlyError } from '../utils';
import {
  PageHeader, EmptyState, Loading, ErrorBanner, Modal, Field, TagInput, LinksEditor, AttachmentsEditor, DeleteButton,
  SearchInput, type LinkView, type AttachmentView,
} from '../ui';
import { useToast } from '../toast';

function monthHeading(key: string): string {
  return new Date(`${key}-01T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

function MemoryForm({ memory, onClose, onSaved }: { memory?: any; onClose: () => void; onSaved: (item: any) => void }) {
  const { toast } = useToast();
  const [title, setTitle] = useState(memory?.title ?? '');
  const [date, setDate] = useState(memory?.date ?? todayKey());
  const [location, setLocation] = useState(memory?.location ?? '');
  const [description, setDescription] = useState(memory?.description ?? '');
  const [tags, setTags] = useState<string[]>(memory?.tags ?? []);
  const [attachments, setAttachments] = useState<AttachmentView[]>(memory?.attachments ?? []);
  const [pending, setPending] = useState<AttachmentView[]>([]);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { toast('Give the memory a title', { error: true }); return; }
    setSaving(true);
    try {
      const body = { title: title.trim(), date, location, description, tags };
      let item: any;
      if (memory) {
        item = (await api<{ item: any }>(`/api/memories/${memory.id}`, { method: 'PATCH', body })).item;
      } else {
        item = (await api<{ item: any }>('/api/memories', { body })).item;
        for (const a of pending) {
          try { await api(`/api/files/${a.id}`, { method: 'PATCH', body: { itemType: 'memory', itemId: item.id } }); } catch { /* leave unbound */ }
        }
      }
      toast(memory ? 'Memory updated' : 'Memory saved');
      window.dispatchEvent(new Event('lh:refresh'));
      onSaved(item);
      onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(false); }
  };

  return (
    <Modal title={memory ? 'Edit memory' : 'New memory'} onClose={onClose} size="lg" footer={(
      <>
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button type="submit" form="memory-form" className="btn" disabled={saving}>{saving ? 'Saving…' : memory ? 'Save changes' : 'Save memory'}</button>
      </>
    )}>
      <form id="memory-form" onSubmit={(e) => void submit(e)}>
        <Field label="Title"><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What happened?" required /></Field>
        <div className="form-row">
          <Field label="Date"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Location"><input className="input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Where were you?" /></Field>
        </div>
        <Field label="Story"><textarea className="textarea" style={{ minHeight: 120 }} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Tell it like you would to a friend…" /></Field>
        <Field label="Tags"><TagInput value={tags} onChange={setTags} /></Field>
        <AttachmentsEditor
          itemType="memory"
          itemId={memory?.id ?? null}
          attachments={[...attachments, ...pending]}
          onChange={(list) => {
            if (memory) setAttachments(list);
            else {
              setAttachments(list.filter((a) => attachments.some((x) => x.id === a.id)));
              setPending(list.filter((a) => !attachments.some((x) => x.id === a.id)));
            }
          }}
          label="Photos & videos"
          accept="image/*,video/*"
        />
      </form>
    </Modal>
  );
}

function MemoryDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<{ item: any }>(`/api/memories/${id}`);
  const [editing, setEditing] = useState(false);
  const memory = data?.item;

  if (loading && !data) return <Modal title="Memory" onClose={onClose} size="lg"><Loading /></Modal>;
  if (error || !memory) return <Modal title="Memory" onClose={onClose} size="lg"><ErrorBanner message={error ?? 'Not found'} onRetry={reload} /></Modal>;
  const refresh = () => { reload(); onChanged(); window.dispatchEvent(new Event('lh:refresh')); };

  return (
    <>
      <Modal
        title={memory.title}
        onClose={onClose}
        size="lg"
        footer={(
          <>
            <DeleteButton label="Delete memory" onConfirm={async () => {
              try { await api(`/api/memories/${id}`, { method: 'DELETE' }); toast('Memory deleted'); window.dispatchEvent(new Event('lh:refresh')); onChanged(); onClose(); }
              catch (err) { toast(friendlyError(err), { error: true }); }
            }} />
            <div className="grow" />
            <button type="button" className="btn btn-outline" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>
            <button type="button" className="btn" onClick={onClose}>Close</button>
          </>
        )}
      >
        <div className="row wrap small muted mb-2" style={{ gap: 10 }}>
          <span className="row" style={{ gap: 4 }}><CalendarDays size={14} /> {formatDate(memory.date, 'long')}</span>
          {memory.location && <span className="row" style={{ gap: 4 }}><MapPin size={14} /> {memory.location}</span>}
          {memory.tags.map((t: string) => <span className="tag" key={t}>{t}</span>)}
        </div>
        {memory.people.length > 0 && (
          <div className="row wrap mb-2" style={{ gap: 6 }}>
            <span className="label"><Users size={13} style={{ verticalAlign: -2 }} /> With</span>
            {memory.people.map((p: any) => <span className="chip chip-sage" key={p.id}>{p.name}</span>)}
          </div>
        )}
        {memory.description && <p className="pre-wrap mb-3">{memory.description}</p>}
        {memory.attachments.length > 0 && (
          <div className="attachments mb-3">
            {memory.attachments.map((a: AttachmentView) => (
              a.mime.startsWith('image/') ? (
                <div className="attachment" key={a.id}><a href={a.url} target="_blank" rel="noreferrer"><img src={a.url} alt={a.filename} loading="lazy" /></a></div>
              ) : a.mime.startsWith('video/') ? (
                <div className="attachment" key={a.id}><video src={a.url} controls preload="metadata" /></div>
              ) : null
            ))}
          </div>
        )}
        <div className="divider" />
        <LinksEditor type="memory" id={id} links={memory.links as LinkView[]} onChange={refresh} allowTypes={['person', 'journal', 'note', 'achievement', 'project']} label="People, journal entries and more" />
      </Modal>
      {editing && <MemoryForm memory={memory} onClose={() => setEditing(false)} onSaved={refresh} />}
    </>
  );
}

export function MemoriesPage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('open');
  const [view, setView] = useState<'timeline' | 'gallery'>('gallery');
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const dq = useDebounced(q, 220);
  const [formOpen, setFormOpen] = useState(false);
  const { data, loading, error, reload } = useFetch<{ items: any[] }>(`/api/memories${qs({ q: dq, tag })}`);
  const tags = useFetch<{ items: { name: string; count: number }[] }>('/api/tags');
  const items = data?.items ?? [];

  useEffect(() => {
    const onRefresh = () => reload();
    window.addEventListener('lh:refresh', onRefresh);
    return () => window.removeEventListener('lh:refresh', onRefresh);
  }, [reload]);

  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('open', id); else next.delete('open');
    setParams(next, { replace: true });
  };

  const byMonth = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const m of items) {
      const key = String(m.date).slice(0, 7);
      map.set(key, [...(map.get(key) ?? []), m]);
    }
    return [...map.entries()];
  }, [items]);

  return (
    <div className="page">
      <PageHeader
        title="Memories"
        subtitle="Moments worth keeping — photos, places and the stories around them."
        actions={(
          <>
            <div className="btn-group">
              <button type="button" className={view === 'gallery' ? 'active' : ''} onClick={() => setView('gallery')}><LayoutGrid size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Gallery</button>
              <button type="button" className={view === 'timeline' ? 'active' : ''} onClick={() => setView('timeline')}><Rows3 size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Timeline</button>
            </div>
            <button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> Add memory</button>
          </>
        )}
      />

      <div className="row wrap mb-3" style={{ gap: 10 }}>
        <SearchInput value={q} onChange={setQ} placeholder="Search memories, places…" />
        <select className="select" style={{ width: 'auto', maxWidth: 180 }} value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filter by tag">
          <option value="">All tags</option>
          {(tags.data?.items ?? []).map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
        </select>
      </div>

      {loading && !data ? <Loading /> : error ? <ErrorBanner message={error} onRetry={reload} /> : items.length === 0 ? (
        <EmptyState icon={<ImageIcon size={22} />} title={dq || tag ? 'No memories match' : 'Your archive is empty'} text={dq || tag ? 'Try a different search or tag.' : 'Add a photo and a few words about a day you want to remember.'} action={!dq && !tag ? <button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> Add your first memory</button> : undefined} />
      ) : view === 'gallery' ? (
        <div className="grid grid-auto">
          {items.map((m) => (
            <div key={m.id} role="button" tabIndex={0} className="card memory-card card-hover" onClick={() => setOpen(m.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(m.id); }}>
              <div className="memory-cover">{m.coverUrl ? <img src={m.coverUrl} alt="" loading="lazy" /> : <ImageIcon size={26} />}</div>
              <div className="memory-body">
                <span className="strong">{m.title}</span>
                <span className="xs muted">{formatDate(m.date, 'medium')}{m.location ? ` · ${m.location}` : ''}</span>
                {m.description && <span className="small muted clamp-2">{m.description}</span>}
                {(m.people.length > 0 || m.tags.length > 0) && (
                  <div className="tags mt-1">
                    {m.people.map((p: any) => <span className="chip chip-sage" key={p.id}>{p.name}</span>)}
                    {m.tags.map((t: string) => <span className="tag" key={t}>{t}</span>)}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="timeline">
          {byMonth.map(([month, list]) => (
            <div key={month} className="mb-3">
              <div className="timeline-date" style={{ marginBottom: 8 }}>{monthHeading(month)}</div>
              {list.map((m) => (
                <div key={m.id} className="timeline-item">
                  <div className="card card-hover row" role="button" tabIndex={0} style={{ cursor: 'pointer', alignItems: 'flex-start' }} onClick={() => setOpen(m.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(m.id); }}>
                    {m.coverUrl && <img src={m.coverUrl} alt="" loading="lazy" style={{ width: 84, height: 64, objectFit: 'cover', borderRadius: 9, flexShrink: 0 }} />}
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="row-between wrap"><span className="strong">{m.title}</span><span className="xs muted">{formatDate(m.date, 'short')}</span></div>
                      {m.location && <div className="xs muted"><MapPin size={11} style={{ verticalAlign: -1 }} /> {m.location}</div>}
                      {m.description && <p className="small muted clamp-2 mt-1">{m.description}</p>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {formOpen && <MemoryForm onClose={() => setFormOpen(false)} onSaved={(item) => { reload(); setOpen(item.id); }} />}
      {openId && <MemoryDetail id={openId} onClose={() => setOpen(null)} onChanged={reload} />}
    </div>
  );
}
