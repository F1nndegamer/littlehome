import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, Plus, Trash2, Quote, Pencil, Play, CheckCircle2, Search } from 'lucide-react';
import { api, qs } from '../api';
import { useFetch, useDebounced, formatDate, friendlyError } from '../utils';
import {
  PageHeader, EmptyState, Loading, ErrorBanner, Modal, Field, Stars, Progress, TagInput, LinksEditor, DeleteButton,
  SearchInput, type LinkView,
} from '../ui';
import { useToast } from '../toast';

const STATUS_LABEL: Record<string, string> = { want: 'Want to read', reading: 'Reading', finished: 'Finished', abandoned: 'Abandoned' };
const STATUS_CHIP: Record<string, string> = { want: '', reading: 'chip-gold', finished: 'chip-moss', abandoned: 'chip-wood' };

function BookCover({ book, size = 62 }: { book: any; size?: number }) {
  return (
    <div className="book-cover" style={{ width: size, height: Math.round(size * 1.48) }}>
      {book.coverUrl ? <img src={book.coverUrl} alt="" /> : (book.title || '?').slice(0, 1).toUpperCase()}
    </div>
  );
}

function BookForm({ book, onClose, onSaved }: { book?: any; onClose: () => void; onSaved: (item: any) => void }) {
  const { toast } = useToast();
  const [title, setTitle] = useState(book?.title ?? '');
  const [author, setAuthor] = useState(book?.author ?? '');
  const [status, setStatus] = useState(book?.status ?? 'want');
  const [totalPages, setTotalPages] = useState(book?.totalPages ? String(book.totalPages) : '');
  const [currentPage, setCurrentPage] = useState(book?.currentPage !== null && book?.currentPage !== undefined ? String(book.currentPage) : '');
  const [rating, setRating] = useState<number | null>(book?.rating ?? null);
  const [review, setReview] = useState(book?.review ?? '');
  const [coverUrl, setCoverUrl] = useState(book?.coverUrl ?? '');
  const [startedAt, setStartedAt] = useState(book?.startedAt ?? '');
  const [finishedAt, setFinishedAt] = useState(book?.finishedAt ?? '');
  const [tags, setTags] = useState<string[]>(book?.tags ?? []);
  const [saving, setSaving] = useState(false);
  const [lookupQ, setLookupQ] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupItems, setLookupItems] = useState<any[] | null>(null);

  const lookup = async () => {
    const q = lookupQ.trim();
    if (q.length < 2) return;
    setLookupBusy(true);
    try {
      const res = await api<{ items: any[] }>(`/api/book-lookup?q=${encodeURIComponent(q)}`);
      setLookupItems(res.items);
    } catch (err) { toast(friendlyError(err), { error: true }); setLookupItems([]); } finally { setLookupBusy(false); }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { toast('A book needs at least a title', { error: true }); return; }
    setSaving(true);
    const body = {
      title: title.trim(), author, status,
      totalPages: totalPages === '' ? null : Number(totalPages),
      currentPage: currentPage === '' ? null : Number(currentPage),
      rating, review, coverUrl: coverUrl.trim(), startedAt: startedAt || null, finishedAt: finishedAt || null, tags,
    };
    try {
      const res = book
        ? await api<{ item: any }>(`/api/books/${book.id}`, { method: 'PATCH', body })
        : await api<{ item: any }>('/api/books', { body });
      toast(book ? 'Book updated' : 'Added to your reading list');
      window.dispatchEvent(new Event('lh:refresh'));
      onSaved(res.item);
      onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(false); }
  };

  return (
    <Modal title={book ? 'Edit book' : 'Add a book'} onClose={onClose} size="lg" footer={(
      <>
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button type="submit" form="book-form" className="btn" disabled={saving}>{saving ? 'Saving…' : book ? 'Save changes' : 'Add book'}</button>
      </>
    )}>
      <form id="book-form" onSubmit={(e) => void submit(e)}>
        <div className="field">
          <label className="label">Fill from Open Library (optional)</label>
          <div className="row wrap">
            <input className="input grow" style={{ minWidth: 180 }} value={lookupQ} onChange={(e) => setLookupQ(e.target.value)} placeholder="Search by title, author or ISBN…" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void lookup(); } }} aria-label="Search Open Library" />
            <button type="button" className="btn btn-outline" disabled={lookupBusy || lookupQ.trim().length < 2} onClick={() => void lookup()}><Search size={14} /> {lookupBusy ? 'Searching…' : 'Look up'}</button>
          </div>
          {lookupItems !== null && (
            <div className="lookup-results">
              {lookupItems.length === 0 && <p className="xs muted">No matches found. You can still type the details below.</p>}
              {lookupItems.map((it) => (
                <button key={it.key} type="button" className="lookup-item" onClick={() => {
                  setTitle(it.title ?? '');
                  setAuthor(it.author ?? '');
                  setCoverUrl(it.coverUrl ?? '');
                  if (it.pages) setTotalPages(String(it.pages));
                  setLookupItems(null);
                }}>
                  {it.coverUrl ? <img src={it.coverUrl} alt="" loading="lazy" /> : <span className="lookup-noimg">{(it.title || '?').slice(0, 1)}</span>}
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span className="strong small" style={{ display: 'block' }}>{it.title}</span>
                    <span className="xs muted">{it.author || 'Unknown author'}{it.publishYear ? ` · ${it.publishYear}` : ''}{it.pages ? ` · ${it.pages} pages` : ''}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        <Field label="Title" hint="Only the title is required — everything else can wait."><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} required /></Field>
        <div className="form-row">
          <Field label="Author"><input className="input" value={author} onChange={(e) => setAuthor(e.target.value)} /></Field>
          <Field label="Status">
            <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
              {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </div>
        <div className="form-row">
          <Field label="Total pages"><input type="number" min={1} className="input" value={totalPages} onChange={(e) => setTotalPages(e.target.value)} /></Field>
          <Field label="Current page"><input type="number" min={0} className="input" value={currentPage} onChange={(e) => setCurrentPage(e.target.value)} /></Field>
        </div>
        <div className="form-row">
          <Field label="Started on"><input type="date" className="input" value={startedAt} onChange={(e) => setStartedAt(e.target.value)} /></Field>
          <Field label="Finished on"><input type="date" className="input" value={finishedAt} onChange={(e) => setFinishedAt(e.target.value)} /></Field>
        </div>
        <div className="form-row">
          <Field label="Rating"><div className="mt-1"><Stars value={rating} onChange={setRating} /></div></Field>
          <Field label="Cover image URL"><input className="input" value={coverUrl} onChange={(e) => setCoverUrl(e.target.value)} placeholder="https://…" /></Field>
        </div>
        <Field label="Review"><textarea className="textarea" value={review} onChange={(e) => setReview(e.target.value)} placeholder="What did you think?" /></Field>
        <Field label="Tags"><TagInput value={tags} onChange={setTags} /></Field>
      </form>
    </Modal>
  );
}

function BookDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<{ item: any }>(`/api/books/${id}`);
  const [editing, setEditing] = useState(false);
  const [review, setReview] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [noteKind, setNoteKind] = useState<'note' | 'quote'>('quote');
  const [noteContent, setNoteContent] = useState('');
  const [notePage, setNotePage] = useState('');
  const book = data?.item;

  useEffect(() => { if (book) setReview(book.review ?? ''); }, [book?.id, book?.review]);

  if (loading && !data) return <Modal title="Book" onClose={onClose} size="lg"><Loading /></Modal>;
  if (error || !book) return <Modal title="Book" onClose={onClose} size="lg"><ErrorBanner message={error ?? 'Not found'} onRetry={reload} /></Modal>;
  const refresh = () => { reload(); onChanged(); window.dispatchEvent(new Event('lh:refresh')); };

  const patch = async (body: Record<string, unknown>, msg?: string) => {
    try { await api(`/api/books/${id}`, { method: 'PATCH', body }); if (msg) toast(msg); refresh(); }
    catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const addNote = async () => {
    if (!noteContent.trim()) return;
    try {
      await api(`/api/books/${id}/notes`, { body: { kind: noteKind, content: noteContent.trim(), page: notePage === '' ? null : Number(notePage) } });
      setNoteContent(''); setNotePage('');
      refresh();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const removeNote = async (nid: string) => {
    try { await api(`/api/books/${id}/notes/${nid}`, { method: 'DELETE' }); refresh(); }
    catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const saveProgress = async () => {
    const page = Number(window.prompt('Current page:', String(book.currentPage ?? 0)));
    if (!Number.isFinite(page) || page < 0) return;
    await patch({ currentPage: page, status: book.status === 'want' ? 'reading' : book.status }, 'Progress saved');
  };

  return (
    <>
      <Modal
        title={book.title}
        onClose={onClose}
        size="lg"
        footer={(
          <>
            <DeleteButton label="Delete book" onConfirm={async () => {
              try { await api(`/api/books/${id}`, { method: 'DELETE' }); toast('Book deleted'); window.dispatchEvent(new Event('lh:refresh')); onChanged(); onClose(); }
              catch (err) { toast(friendlyError(err), { error: true }); }
            }} />
            <div className="grow" />
            <button type="button" className="btn btn-outline" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>
            <button type="button" className="btn" onClick={onClose}>Close</button>
          </>
        )}
      >
        <div className="row mb-3" style={{ alignItems: 'flex-start', gap: 16 }}>
          <BookCover book={book} size={84} />
          <div className="grow">
            {book.author && <p className="muted mb-1">by {book.author}</p>}
            <div className="row wrap mb-2" style={{ gap: 6 }}>
              <span className={`chip ${STATUS_CHIP[book.status] ?? ''}`}>{STATUS_LABEL[book.status]}</span>
              {book.rating && <Stars value={book.rating} />}
              {book.tags.map((t: string) => <span className="tag" key={t}>{t}</span>)}
            </div>
            <div className="row wrap mb-1">
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <button key={k} type="button" className={`btn btn-sm ${book.status === k ? '' : 'btn-outline'}`} onClick={() => void patch({ status: k }, `Marked “${v.toLowerCase()}”`)}>{v}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="card card-soft mb-3">
          <div className="row-between mb-1">
            <span className="label">Progress</span>
            <span className="small mono">{book.progress !== null ? `${book.progress}%` : 'No page count'}{book.totalPages ? ` · ${book.currentPage ?? 0} / ${book.totalPages} pages` : ''}</span>
          </div>
          <Progress value={book.progress ?? 0} />
          <div className="row wrap mt-2">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void saveProgress()}>Update page</button>
            {book.status === 'want' && <button type="button" className="btn btn-sm" onClick={() => void patch({ status: 'reading' }, 'Started reading')}><Play size={13} /> Start reading</button>}
            {book.status === 'reading' && <button type="button" className="btn btn-sm" onClick={() => void patch({ status: 'finished' }, 'Finished — nice!')}><CheckCircle2 size={13} /> Finished</button>}
          </div>
          <div className="row wrap small muted mt-2" style={{ gap: 14 }}>
            {book.startedAt && <span>Started {formatDate(book.startedAt)}</span>}
            {book.finishedAt && <span>Finished {formatDate(book.finishedAt)}</span>}
          </div>
        </div>

        <div className="mb-3">
          <div className="label mb-1">Your review</div>
          <textarea className="textarea" value={review} onChange={(e) => { setReview(e.target.value); }} placeholder="What stayed with you?" />
          <div className="row mt-1" style={{ justifyContent: 'flex-end', alignItems: 'center' }}>
            <button type="button" className="btn btn-outline btn-sm" disabled={savingReview || review === book.review} onClick={async () => {
              setSavingReview(true);
              try { await api(`/api/books/${id}`, { method: 'PATCH', body: { review } }); toast('Review saved'); reload(); onChanged(); }
              catch (err) { toast(friendlyError(err), { error: true }); } finally { setSavingReview(false); }
            }}>{savingReview ? 'Saving…' : review === book.review ? 'Saved' : 'Save review'}</button>
          </div>
        </div>

        <div className="mb-3">
          <div className="label mb-1">Notes & quotes</div>
          {book.notes.length === 0 && <p className="small muted mb-2">Capture lines you love or thoughts as you read.</p>}
          {book.notes.map((n: any) => (
            <div key={n.id} className={`mb-2 ${n.kind === 'quote' ? 'quote-block' : 'card card-soft card-pad-sm'}`}>
              <div className="row-between">
                <span className="xs muted">{n.kind === 'quote' ? <Quote size={11} style={{ verticalAlign: -1 }} /> : null} {n.kind === 'quote' ? 'Quote' : 'Note'}{n.page !== null ? ` · p. ${n.page}` : ''}</span>
                <button type="button" className="icon-btn sm" aria-label="Delete note" onClick={() => void removeNote(n.id)}><Trash2 size={13} /></button>
              </div>
              <p className="pre-wrap small mt-1">{n.content}</p>
            </div>
          ))}
          <div className="row wrap mt-2">
            <select className="select" style={{ width: 'auto' }} value={noteKind} onChange={(e) => setNoteKind(e.target.value as 'note' | 'quote')} aria-label="Note kind">
              <option value="quote">Quote</option><option value="note">Note</option>
            </select>
            <input className="input" style={{ width: 110 }} placeholder="Page" value={notePage} onChange={(e) => setNotePage(e.target.value.replace(/\D/g, ''))} aria-label="Page number" />
          </div>
          <div className="row mt-1" style={{ alignItems: 'flex-start' }}>
            <textarea className="textarea" style={{ minHeight: 64 }} value={noteContent} onChange={(e) => setNoteContent(e.target.value)} placeholder={noteKind === 'quote' ? 'A passage worth keeping…' : 'A thought while reading…'} />
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void addNote()}><Plus size={14} /> Add</button>
          </div>
        </div>
        <div className="divider" />
        <LinksEditor type="book" id={id} links={book.links as LinkView[]} onChange={refresh} allowTypes={['note', 'journal', 'goal', 'project']} label="Linked notes, journal entries, goals" />
      </Modal>
      {editing && <BookForm book={book} onClose={() => setEditing(false)} onSaved={() => refresh()} />}
    </>
  );
}

export function BooksPage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('open');
  const { toast } = useToast();
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 200);
  const [formOpen, setFormOpen] = useState(false);
  const { data, loading, error, reload } = useFetch<{ items: any[] }>(`/api/books${qs({ q: dq })}`);
  const all = useFetch<{ items: any[] }>('/api/books');
  const items = (data?.items ?? []).filter((b) => !status || b.status === status);

  useEffect(() => {
    const onRefresh = () => { reload(); all.reload(); };
    window.addEventListener('lh:refresh', onRefresh);
    return () => window.removeEventListener('lh:refresh', onRefresh);
  }, [reload, all.reload]);

  const setOpen = (id: string | null) => { const n = new URLSearchParams(params); if (id) n.set('open', id); else n.delete('open'); setParams(n, { replace: true }); };

  const quick = async (book: any, next: string) => {
    try { await api(`/api/books/${book.id}`, { method: 'PATCH', body: { status: next } }); reload(); all.reload(); window.dispatchEvent(new Event('lh:refresh')); }
    catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const counts = { '': (all.data?.items ?? []).length, want: 0, reading: 0, finished: 0, abandoned: 0 } as Record<string, number>;
  for (const b of all.data?.items ?? []) counts[b.status] = (counts[b.status] ?? 0) + 1;

  return (
    <div className="page">
      <PageHeader title="Reading list" subtitle="Books, articles and anything else worth reading." actions={<button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> Add a book</button>} />
      <div className="row wrap mb-3" style={{ gap: 10 }}>
        <div className="btn-group">
          {[{ k: '', l: 'All' }, { k: 'want', l: 'Want to read' }, { k: 'reading', l: 'Reading' }, { k: 'finished', l: 'Finished' }, { k: 'abandoned', l: 'Abandoned' }].map((s) => (
            <button key={s.k} type="button" className={status === s.k ? 'active' : ''} onClick={() => setStatus(s.k)}>{s.l} <span className="muted">({counts[s.k] ?? 0})</span></button>
          ))}
        </div>
        <div className="grow" />
        <SearchInput value={q} onChange={setQ} placeholder="Search title or author…" />
      </div>

      {loading && !data ? <Loading /> : error ? <ErrorBanner message={error} onRetry={reload} /> : items.length === 0 ? (
        <EmptyState icon={<BookOpen size={22} />} title={dq || status ? 'No books match' : 'No books yet'} text={dq || status ? 'Try a different search or filter.' : 'Add a book by its title — author, cover and pages are optional.'} action={!dq && !status ? <button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> Add your first book</button> : undefined} />
      ) : (
        <div className="grid grid-auto">
          {items.map((b) => (
            <div key={b.id} role="button" tabIndex={0} className="card card-hover" onClick={() => setOpen(b.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(b.id); }}>
              <div className="book-card">
                <BookCover book={b} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row-between" style={{ alignItems: 'flex-start' }}>
                    <h3 className="clamp-2" style={{ fontSize: '1rem' }}>{b.title}</h3>
                    <span className={`chip ${STATUS_CHIP[b.status] ?? ''}`} style={{ flexShrink: 0 }}>{STATUS_LABEL[b.status]}</span>
                  </div>
                  {b.author && <div className="small muted">{b.author}</div>}
                  {b.rating && <div className="mt-1"><Stars value={b.rating} /></div>}
                  {b.status === 'reading' && (
                    <div className="mt-2">
                      <Progress value={b.progress ?? 0} className="sm" />
                      <div className="xs muted mt-1">{b.progress !== null ? `${b.progress}%` : 'Reading'}{b.totalPages ? ` · page ${b.currentPage ?? 0} of ${b.totalPages}` : ''}</div>
                    </div>
                  )}
                  {b.finishedAt && <div className="xs muted mt-1">Finished {formatDate(b.finishedAt)}</div>}
                  <div className="row wrap mt-2" style={{ gap: 4 }} onClick={(e) => e.stopPropagation()}>
                    {b.status === 'want' && <button type="button" className="btn btn-outline btn-sm" onClick={() => void quick(b, 'reading')}><Play size={12} /> Start</button>}
                    {b.status === 'reading' && <button type="button" className="btn btn-outline btn-sm" onClick={() => void quick(b, 'finished')}><CheckCircle2 size={12} /> Finish</button>}
                    {b.tags.slice(0, 3).map((t: string) => <span className="tag" key={t}>{t}</span>)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {formOpen && <BookForm onClose={() => setFormOpen(false)} onSaved={(item) => { reload(); all.reload(); setOpen(item.id); }} />}
      {openId && <BookDetail id={openId} onClose={() => setOpen(null)} onChanged={() => { reload(); all.reload(); }} />}
    </div>
  );
}
