import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Gift, Plus, ExternalLink, Pencil, Image as ImageIcon, Compass } from 'lucide-react';
import { api, qs } from '../api';
import { useFetch, useDebounced, formatDate, friendlyError } from '../utils';
import {
  PageHeader, EmptyState, Loading, ErrorBanner, Modal, Field, LinksEditor, AttachmentsEditor, DeleteButton, SearchInput,
  type LinkView, type AttachmentView,
} from '../ui';
import { useToast } from '../toast';

const STATUS_LABEL: Record<string, string> = { wanted: 'Wanted', planned: 'Planned', acquired: 'Acquired', dropped: 'Dropped' };
const PRIORITY_LABEL: Record<string, string> = { high: 'High', medium: 'Medium', low: 'Low' };

function priceLabel(item: any): string {
  if (item.price === null || item.price === undefined) return '';
  try {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency: item.currency || 'EUR', maximumFractionDigits: 2 }).format(item.price);
  } catch {
    return `${item.price} ${item.currency}`;
  }
}

function WishForm({ item, onClose, onSaved }: { item?: any; onClose: () => void; onSaved: (item: any) => void }) {
  const { toast } = useToast();
  const [name, setName] = useState(item?.name ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [url, setUrl] = useState(item?.url ?? '');
  const [price, setPrice] = useState(item?.price !== null && item?.price !== undefined ? String(item.price) : '');
  const [currency, setCurrency] = useState(item?.currency ?? 'EUR');
  const [priority, setPriority] = useState(item?.priority ?? 'medium');
  const [category, setCategory] = useState(item?.category ?? '');
  const [kind, setKind] = useState(item?.kind ?? 'product');
  const [status, setStatus] = useState(item?.status ?? 'wanted');
  const [purchasedAt, setPurchasedAt] = useState(item?.purchasedAt ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [attachments, setAttachments] = useState<AttachmentView[]>(item?.attachments ?? []);
  const [pending, setPending] = useState<AttachmentView[]>([]);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { toast('Give the item a name', { error: true }); return; }
    setSaving(true);
    const body: Record<string, unknown> = {
      name: name.trim(), description, url: url.trim(), price: price === '' ? null : Number(price), currency, priority, category, kind, status,
      purchasedAt: purchasedAt || null, notes,
    };
    try {
      let saved: any;
      if (item) saved = (await api<{ item: any }>(`/api/wishlist/${item.id}`, { method: 'PATCH', body })).item;
      else {
        saved = (await api<{ item: any }>('/api/wishlist', { body })).item;
        for (const a of pending) {
          try { await api(`/api/files/${a.id}`, { method: 'PATCH', body: { itemType: 'wishlist', itemId: saved.id } }); } catch { /* leave */ }
        }
      }
      toast(item ? 'Item updated' : 'Added to your wishlist');
      window.dispatchEvent(new Event('lh:refresh'));
      onSaved(saved);
      onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(false); }
  };

  return (
    <Modal title={item ? 'Edit item' : 'New wishlist item'} onClose={onClose} size="lg" footer={(
      <>
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button type="submit" form="wish-form" className="btn" disabled={saving}>{saving ? 'Saving…' : item ? 'Save changes' : 'Add item'}</button>
      </>
    )}>
      <form id="wish-form" onSubmit={(e) => void submit(e)}>
        <Field label="Name"><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="What do you want?" required /></Field>
        <Field label="Description"><textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <div className="form-row">
          <Field label="Link (optional)"><input className="input" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" /></Field>
          <div className="form-row" style={{ gap: 8 }}>
            <Field label="Price"><input className="input" type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" /></Field>
            <Field label="Currency"><input className="input" value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase().slice(0, 4))} /></Field>
          </div>
        </div>
        <div className="form-row-3">
          <Field label="Kind">
            <select className="select" value={kind} onChange={(e) => setKind(e.target.value)}><option value="product">Physical thing</option><option value="experience">Experience</option></select>
          </Field>
          <Field label="Priority">
            <select className="select" value={priority} onChange={(e) => setPriority(e.target.value)}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>
          </Field>
          <Field label="Category"><input className="input" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Tools" /></Field>
        </div>
        <div className="form-row">
          <Field label="Status">
            <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
              {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Purchased on"><input type="date" className="input" value={purchasedAt} onChange={(e) => setPurchasedAt(e.target.value)} /></Field>
        </div>
        <Field label="Notes"><textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <AttachmentsEditor
          itemType="wishlist"
          itemId={item?.id ?? null}
          attachments={[...attachments, ...pending]}
          onChange={(list) => {
            if (item) setAttachments(list);
            else {
              setAttachments(list.filter((a) => attachments.some((x) => x.id === a.id)));
              setPending(list.filter((a) => !attachments.some((x) => x.id === a.id)));
            }
          }}
          label="Images"
          accept="image/*"
        />
      </form>
    </Modal>
  );
}

function WishDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<{ item: any }>(`/api/wishlist/${id}`);
  const [editing, setEditing] = useState(false);
  const item = data?.item;
  if (loading && !data) return <Modal title="Wishlist item" onClose={onClose} size="lg"><Loading /></Modal>;
  if (error || !item) return <Modal title="Wishlist item" onClose={onClose} size="lg"><ErrorBanner message={error ?? 'Not found'} onRetry={reload} /></Modal>;
  const refresh = () => { reload(); onChanged(); window.dispatchEvent(new Event('lh:refresh')); };
  const images = (item.attachments as AttachmentView[]).filter((a) => a.mime.startsWith('image/'));

  const setStatus = async (status: string) => {
    try { await api(`/api/wishlist/${id}`, { method: 'PATCH', body: { status } }); toast(`Marked ${STATUS_LABEL[status].toLowerCase()}`); refresh(); }
    catch (err) { toast(friendlyError(err), { error: true }); }
  };

  return (
    <>
      <Modal
        title={item.name}
        onClose={onClose}
        size="lg"
        footer={(
          <>
            <DeleteButton label="Delete item" onConfirm={async () => {
              try { await api(`/api/wishlist/${id}`, { method: 'DELETE' }); toast('Item deleted'); window.dispatchEvent(new Event('lh:refresh')); onChanged(); onClose(); }
              catch (err) { toast(friendlyError(err), { error: true }); }
            }} />
            <div className="grow" />
            <button type="button" className="btn btn-outline" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>
            <button type="button" className="btn" onClick={onClose}>Close</button>
          </>
        )}
      >
        {images.length > 0 && (
          <div className="attachments mb-3">
            {images.map((a) => <div className="attachment" key={a.id}><a href={a.url} target="_blank" rel="noreferrer"><img src={a.url} alt={a.filename} loading="lazy" /></a></div>)}
          </div>
        )}
        <div className="row wrap mb-2" style={{ gap: 6 }}>
          <span className="chip chip-sage">{item.kind === 'experience' ? <><Compass size={12} /> Experience</> : 'Physical thing'}</span>
          <span className={`chip ${item.priority === 'high' ? 'chip-clay' : ''}`}>{PRIORITY_LABEL[item.priority]} priority</span>
          {item.category && <span className="chip">{item.category}</span>}
          {item.price !== null && <span className="chip chip-gold">{priceLabel(item)}</span>}
        </div>
        {item.description && <p className="pre-wrap mb-2">{item.description}</p>}
        {item.notes && <p className="pre-wrap small muted mb-2">{item.notes}</p>}
        {item.url && <p className="mb-2"><a href={item.url} target="_blank" rel="noreferrer" className="row" style={{ gap: 4, display: 'inline-flex' }}><ExternalLink size={14} /> {item.url.replace(/^https?:\/\//, '').slice(0, 60)}</a></p>}
        <div className="row wrap mb-2">
          <span className="label">Status</span>
          <div className="btn-group">
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <button key={k} type="button" className={item.status === k ? 'active' : ''} onClick={() => void setStatus(k)}>{v}</button>
            ))}
          </div>
        </div>
        {item.purchasedAt && <p className="small muted mb-2">{item.status === 'acquired' ? 'Acquired' : 'Dated'} on {formatDate(item.purchasedAt)}</p>}
        <div className="divider" />
        <LinksEditor type="wishlist" id={id} links={item.links as LinkView[]} onChange={refresh} allowTypes={['person', 'note', 'goal']} label="Linked people, notes, goals" />
      </Modal>
      {editing && <WishForm item={item} onClose={() => setEditing(false)} onSaved={refresh} />}
    </>
  );
}

export function WishlistPage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('open');
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 200);
  const [formOpen, setFormOpen] = useState(false);
  const { data, loading, error, reload } = useFetch<{ items: any[] }>(`/api/wishlist${qs({ status, q: dq })}`);
  const all = useFetch<{ items: any[] }>('/api/wishlist');
  const items = (data?.items ?? []).filter((i) => !kind || i.kind === kind);

  useEffect(() => {
    const onRefresh = () => reload();
    window.addEventListener('lh:refresh', onRefresh);
    return () => window.removeEventListener('lh:refresh', onRefresh);
  }, [reload]);

  const setOpen = (id: string | null) => { const n = new URLSearchParams(params); if (id) n.set('open', id); else n.delete('open'); setParams(n, { replace: true }); };

  const quickStatus = async (item: any, next: string) => {
    try { await api(`/api/wishlist/${item.id}`, { method: 'PATCH', body: { status: next } }); reload(); all.reload(); }
    catch (err) { /* handled below */ void err; }
  };

  const totalWanted = (all.data?.items ?? []).filter((i) => i.status === 'wanted' || i.status === 'planned');
  const wantedSum = totalWanted.reduce((s, i) => s + (i.price ?? 0), 0);

  return (
    <div className="page">
      <PageHeader
        title="Wishlist"
        subtitle={totalWanted.length > 0 ? `${totalWanted.length} item${totalWanted.length === 1 ? '' : 's'} on your list${wantedSum > 0 ? ` · about €${Math.round(wantedSum)} together` : ''}.` : 'Things and experiences you would love to have.'}
        actions={<button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> Add item</button>}
      />
      <div className="row wrap mb-3" style={{ gap: 10 }}>
        <div className="btn-group">
          {[{ k: '', l: 'All' }, { k: 'wanted', l: 'Wanted' }, { k: 'planned', l: 'Planned' }, { k: 'acquired', l: 'Acquired' }, { k: 'dropped', l: 'Dropped' }].map((s) => (
            <button key={s.k} type="button" className={status === s.k ? 'active' : ''} onClick={() => setStatus(s.k)}>{s.l}</button>
          ))}
        </div>
        <div className="btn-group">
          {[{ k: '', l: 'Everything' }, { k: 'product', l: 'Things' }, { k: 'experience', l: 'Experiences' }].map((s) => (
            <button key={s.k} type="button" className={kind === s.k ? 'active' : ''} onClick={() => setKind(s.k)}>{s.l}</button>
          ))}
        </div>
        <div className="grow" />
        <SearchInput value={q} onChange={setQ} placeholder="Search wishlist…" />
      </div>

      {loading && !data ? <Loading /> : error ? <ErrorBanner message={error} onRetry={reload} /> : items.length === 0 ? (
        <EmptyState icon={<Gift size={22} />} title={q || status || kind ? 'Nothing matches' : 'Your wishlist is empty'} text={q || status || kind ? 'Try another filter.' : 'Save things you are saving up for, or experiences you want to have.'} action={!q && !status && !kind ? <button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> Add something you want</button> : undefined} />
      ) : (
        <div className="grid grid-auto">
          {items.map((i) => (
            <div key={i.id} role="button" tabIndex={0} className="card memory-card card-hover" onClick={() => setOpen(i.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(i.id); }}>
              <div className="memory-cover" style={{ aspectRatio: '16 / 7' }}>{i.attachments?.find((a: AttachmentView) => a.mime.startsWith('image/'))?.url ? <img src={i.attachments.find((a: AttachmentView) => a.mime.startsWith('image/')).url} alt="" loading="lazy" /> : i.kind === 'experience' ? <Compass size={24} /> : <ImageIcon size={24} />}</div>
              <div className="memory-body">
                <div className="row-between" style={{ alignItems: 'flex-start' }}>
                  <span className="strong">{i.name}</span>
                  {i.price !== null && <span className="small mono strong" style={{ color: 'var(--gold)' }}>{priceLabel(i)}</span>}
                </div>
                {i.description && <span className="small muted clamp-2">{i.description}</span>}
                <div className="row wrap" style={{ gap: 5 }}>
                  <span className={`chip ${i.priority === 'high' ? 'chip-clay' : ''}`}>{PRIORITY_LABEL[i.priority]}</span>
                  <span className="chip">{i.kind === 'experience' ? 'Experience' : 'Thing'}</span>
                  {i.category && <span className="tag">{i.category}</span>}
                </div>
                <div className="row-between mt-1" onClick={(e) => e.stopPropagation()}>
                  <select className="select" style={{ width: 'auto', padding: '3px 26px 3px 8px', fontSize: '0.78rem' }} value={i.status} onChange={(e) => void quickStatus(i, e.target.value)} aria-label={`Status of ${i.name}`}>
                    {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  {i.url && <a href={i.url} target="_blank" rel="noreferrer" className="small" onClick={(e) => e.stopPropagation()}>Open link</a>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {formOpen && <WishForm onClose={() => setFormOpen(false)} onSaved={(item) => { reload(); all.reload(); setOpen(item.id); }} />}
      {openId && <WishDetail id={openId} onClose={() => setOpen(null)} onChanged={() => { reload(); all.reload(); }} />}
    </div>
  );
}
