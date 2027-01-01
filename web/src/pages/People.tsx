import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Users, Plus, Pencil, Trash2, Mail, Phone, Globe, Cake, Camera } from 'lucide-react';
import { api, qs } from '../api';
import { useFetch, useDebounced, formatDate, todayKey, initials, friendlyError, parseDateKey } from '../utils';
import {
  PageHeader, EmptyState, Loading, ErrorBanner, Modal, Field, TagInput, LinksEditor, DeleteButton, SearchInput,
  type LinkView,
} from '../ui';
import { useToast } from '../toast';

function nextOccurrence(dateStr: string, recurring: boolean): { key: string; days: number; label: string } | null {
  if (!dateStr) return null;
  const today = parseDateKey(todayKey());
  let d = parseDateKey(dateStr);
  if (recurring) {
    const month = d.getMonth();
    const day = d.getDate();
    d = new Date(today.getFullYear(), month, day);
    if (d.getTime() < today.getTime()) d = new Date(today.getFullYear() + 1, month, day);
  }
  const days = Math.round((d.getTime() - today.getTime()) / 86_400_000);
  if (!recurring && days < -365 * 20) return null;
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { key, days, label: recurring ? (days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`) : formatDate(dateStr, 'medium') };
}

function nextDate(person: any) {
  const list = (person.dates ?? []).map((d: any) => ({ ...d, next: nextOccurrence(d.date, d.recurring) })).filter((d: any) => d.next);
  if (list.length === 0) return null;
  list.sort((a: any, b: any) => a.next.days - b.next.days);
  return list[0];
}

function PersonForm({ person, onClose, onSaved }: { person?: any; onClose: () => void; onSaved: (item: any) => void }) {
  const { toast } = useToast();
  const [name, setName] = useState(person?.name ?? '');
  const [relationship, setRelationship] = useState(person?.relationship ?? '');
  const [description, setDescription] = useState(person?.description ?? '');
  const [notes, setNotes] = useState(person?.notes ?? '');
  const [email, setEmail] = useState(person?.contact?.email ?? '');
  const [phone, setPhone] = useState(person?.contact?.phone ?? '');
  const [website, setWebsite] = useState(person?.contact?.website ?? '');
  const [tags, setTags] = useState<string[]>(person?.tags ?? []);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { toast('A person needs a name', { error: true }); return; }
    setSaving(true);
    const body = { name: name.trim(), relationship, description, notes, contact: { email, phone, website }, tags };
    try {
      const res = person
        ? await api<{ item: any }>(`/api/people/${person.id}`, { method: 'PATCH', body })
        : await api<{ item: any }>('/api/people', { body });
      toast(person ? 'Person updated' : 'Person added');
      window.dispatchEvent(new Event('lh:refresh'));
      onSaved(res.item);
      onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(false); }
  };

  return (
    <Modal title={person ? 'Edit person' : 'Add a person'} onClose={onClose} size="lg" footer={(
      <>
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button type="submit" form="person-form" className="btn" disabled={saving}>{saving ? 'Saving…' : person ? 'Save changes' : 'Add person'}</button>
      </>
    )}>
      <form id="person-form" onSubmit={(e) => void submit(e)}>
        <div className="form-row">
          <Field label="Name"><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} required /></Field>
          <Field label="Relationship (optional)"><input className="input" value={relationship} onChange={(e) => setRelationship(e.target.value)} placeholder="e.g. Friend, Sister, Teacher" /></Field>
        </div>
        <Field label="Description"><textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Who are they to you?" /></Field>
        <div className="form-row-3">
          <Field label="Email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Phone"><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label="Website"><input className="input" value={website} onChange={(e) => setWebsite(e.target.value)} /></Field>
        </div>
        <Field label="Private notes"><textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Things you want to remember about them…" /></Field>
        <Field label="Tags"><TagInput value={tags} onChange={setTags} /></Field>
      </form>
    </Modal>
  );
}

function PersonDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<{ item: any }>(`/api/people/${id}`);
  const [editing, setEditing] = useState(false);
  const [notes, setNotes] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newDate, setNewDate] = useState('');
  const [newRecurring, setNewRecurring] = useState(true);
  const person = data?.item;

  useEffect(() => { if (person) setNotes(person.notes ?? ''); }, [person?.id, person?.notes]);

  if (loading && !data) return <Modal title="Person" onClose={onClose} size="lg"><Loading /></Modal>;
  if (error || !person) return <Modal title="Person" onClose={onClose} size="lg"><ErrorBanner message={error ?? 'Not found'} onRetry={reload} /></Modal>;
  const refresh = () => { reload(); onChanged(); window.dispatchEvent(new Event('lh:refresh')); };

  const addDate = async () => {
    if (!newLabel.trim() || !newDate) { toast('Add a label and a date', { error: true }); return; }
    try {
      await api(`/api/people/${id}/dates`, { body: { label: newLabel.trim(), date: newDate, recurring: newRecurring } });
      setNewLabel(''); setNewDate('');
      refresh();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };
  const removeDate = async (did: string) => {
    try { await api(`/api/people/${id}/dates/${did}`, { method: 'DELETE' }); refresh(); }
    catch (err) { toast(friendlyError(err), { error: true }); }
  };
  const saveNotes = async () => {
    try { await api(`/api/people/${id}`, { method: 'PATCH', body: { notes } }); toast('Notes saved'); reload(); }
    catch (err) { toast(friendlyError(err), { error: true }); }
  };
  const c = person.contact || {};
  return (
    <>
      <Modal
        title={person.name}
        onClose={onClose}
        size="lg"
        footer={(
          <>
            <DeleteButton label="Delete person" onConfirm={async () => {
              try { await api(`/api/people/${id}`, { method: 'DELETE' }); toast('Person deleted'); window.dispatchEvent(new Event('lh:refresh')); onChanged(); onClose(); }
              catch (err) { toast(friendlyError(err), { error: true }); }
            }} />
            <div className="grow" />
            <button type="button" className="btn btn-outline" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>
            <button type="button" className="btn" onClick={onClose}>Close</button>
          </>
        )}
      >
        <div className="row mb-3" style={{ alignItems: 'flex-start', gap: 16 }}>
          <div className="avatar lg">{person.avatarUrl ? <img src={person.avatarUrl} alt="" /> : initials(person.name)}</div>
          <div className="grow">
            {person.relationship && <div className="strong mb-1">{person.relationship}</div>}
            {person.description && <p className="pre-wrap small mb-2">{person.description}</p>}
            <div className="row wrap" style={{ gap: 8 }}>
              {c.email && <a className="chip chip-sage" href={`mailto:${c.email}`}><Mail size={12} /> {c.email}</a>}
              {c.phone && <span className="chip"><Phone size={12} /> {c.phone}</span>}
              {c.website && <a className="chip" href={c.website.startsWith('http') ? c.website : `https://${c.website}`} target="_blank" rel="noreferrer"><Globe size={12} /> website</a>}
              {person.tags.map((t: string) => <span className="tag" key={t}>{t}</span>)}
            </div>
          </div>
        </div>

        <label className="btn btn-outline btn-sm upload-btn mb-3" style={{ cursor: 'pointer' }}>
          <Camera size={14} /> Change photo
          <input
            type="file" accept="image/*" aria-label="Upload profile picture"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const fd = new FormData();
                fd.append('file', file);
                fd.append('itemType', 'person_avatar');
                fd.append('itemId', id);
                await api<{ item: any }>('/api/files', { formData: fd });
                refresh();
                toast('Photo updated');
              } catch (err) { toast(friendlyError(err), { error: true }); } finally { e.target.value = ''; }
            }}
          />
        </label>

        <div className="mb-3">
          <div className="label mb-1"><Cake size={13} style={{ verticalAlign: -2 }} /> Important dates</div>
          {person.dates.length === 0 && <p className="small muted mb-2">Birthdays, anniversaries, or any day worth remembering.</p>}
          {person.dates.map((d: any) => {
            const next = nextOccurrence(d.date, d.recurring);
            return (
              <div className="milestone-row" key={d.id}>
                <span className="grow"><strong>{d.label}</strong> <span className="muted small">· {formatDate(d.date, 'full')}{d.recurring ? ' · every year' : ''}</span></span>
                {next && <span className={`xs ${next.days <= 14 ? 'due-soon' : 'muted'}`}>{next.label}</span>}
                <button type="button" className="icon-btn sm" aria-label={`Remove ${d.label}`} onClick={() => void removeDate(d.id)}><Trash2 size={13} /></button>
              </div>
            );
          })}
          <div className="row wrap mt-2">
            <input className="input" style={{ flex: 2, minWidth: 130 }} placeholder="Label (e.g. Birthday)" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
            <input type="date" className="input" style={{ flex: 1, minWidth: 140 }} value={newDate} onChange={(e) => setNewDate(e.target.value)} />
            <label className="checkbox"><input type="checkbox" checked={newRecurring} onChange={(e) => setNewRecurring(e.target.checked)} /> Yearly</label>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void addDate()}><Plus size={14} /> Add</button>
          </div>
        </div>

        <div className="mb-3">
          <div className="label mb-1">Private notes</div>
          <textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Only you can see this." />
          <div className="row mt-1" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline btn-sm" disabled={notes === person.notes} onClick={() => void saveNotes()}>{notes === person.notes ? 'Saved' : 'Save notes'}</button>
          </div>
        </div>

        <div className="divider" />
        <LinksEditor type="person" id={id} links={person.links as LinkView[]} onChange={refresh} allowTypes={['memory', 'journal', 'note', 'wishlist', 'achievement']} label="Shared memories, journal entries, notes" />
      </Modal>
      {editing && <PersonForm person={person} onClose={() => setEditing(false)} onSaved={refresh} />}
    </>
  );
}

export function PeoplePage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('open');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 200);
  const [formOpen, setFormOpen] = useState(false);
  const { data, loading, error, reload } = useFetch<{ items: any[] }>(`/api/people${qs({ q: dq })}`);
  const items = data?.items ?? [];

  useEffect(() => {
    const onRefresh = () => reload();
    window.addEventListener('lh:refresh', onRefresh);
    return () => window.removeEventListener('lh:refresh', onRefresh);
  }, [reload]);

  const upcoming = useMemo(() => items.filter((p: any) => { const n = nextDate(p); return n && n.next.days >= 0 && n.next.days <= 30; }), [items]);
  const setOpen = (id: string | null) => { const n = new URLSearchParams(params); if (id) n.set('open', id); else n.delete('open'); setParams(n, { replace: true }); };

  return (
    <div className="page">
      <PageHeader
        title="People"
        subtitle="The people in your life, and the days that matter to them. This module is private to your account."
        actions={<button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> Add person</button>}
      />

      {upcoming.length > 0 && (
        <div className="card card-soft mb-3">
          <div className="label mb-2">Coming up in the next 30 days</div>
          <div className="row wrap" style={{ gap: 8 }}>
            {upcoming.map((p: any) => {
              const n = nextDate(p)!;
              return (
                <button key={p.id} type="button" className="chip chip-gold" style={{ fontSize: '0.8rem', padding: '5px 10px' }} onClick={() => setOpen(p.id)}>
                  {p.name} · {n.label} · {n.next.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="row wrap mb-3"><SearchInput value={q} onChange={setQ} placeholder="Search people…" /></div>

      {loading && !data ? <Loading /> : error ? <ErrorBanner message={error} onRetry={reload} /> : items.length === 0 ? (
        <EmptyState icon={<Users size={22} />} title={dq ? 'Nobody matches' : 'No people yet'} text={dq ? 'Try another name.' : 'Add the people you care about. Link memories and journal entries to them over time.'} action={!dq ? <button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> Add your first person</button> : undefined} />
      ) : (
        <div className="grid grid-auto">
          {items.map((p) => {
            const n = nextDate(p);
            return (
              <div key={p.id} role="button" tabIndex={0} className="card card-hover" style={{ cursor: 'pointer' }} onClick={() => setOpen(p.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(p.id); }}>
                <div className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
                  <div className="avatar">{p.avatarUrl ? <img src={p.avatarUrl} alt="" /> : initials(p.name)}</div>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <h3 style={{ fontSize: '1.02rem' }}>{p.name}</h3>
                    {p.relationship && <div className="small muted">{p.relationship}</div>}
                    {p.description && <p className="small muted clamp-2 mt-1">{p.description}</p>}
                    {n && <div className={`xs mt-1 ${n.next.days >= 0 && n.next.days <= 14 ? 'due-soon' : 'muted'}`}><Cake size={11} style={{ verticalAlign: -1 }} /> {n.label}: {n.next.label}</div>}
                    {p.tags.length > 0 && <div className="tags mt-1">{p.tags.map((t: string) => <span className="tag" key={t}>{t}</span>)}</div>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {formOpen && <PersonForm onClose={() => setFormOpen(false)} onSaved={(item) => { reload(); setOpen(item.id); }} />}
      {openId && <PersonDetail id={openId} onClose={() => setOpen(null)} onChanged={reload} />}
    </div>
  );
}
