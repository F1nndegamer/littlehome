import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { NotebookText, Plus, Pin, PinOff, Eye, Pencil, Sparkles, Link2, Trash2, Archive, ArchiveRestore, ArrowLeft, Wand2 } from 'lucide-react';
import { api, qs } from '../api';
import { useFetch, useDebounced, formatDate, friendlyError } from '../utils';
import {
  Loading, ErrorBanner, EmptyState, Field, TagInput, LinksEditor, AttachmentsEditor, SavedBadge,
  SearchInput, type LinkView, type AttachmentView,
} from '../ui';
import { MarkdownView } from '../Markdown';
import { useToast } from '../toast';

interface NoteDetail {
  id: string;
  title: string;
  content: string;
  category: string;
  pinned: boolean;
  archivedAt: string | null;
  updatedAt: string;
  tags: string[];
  links: LinkView[];
  attachments: AttachmentView[];
  outgoing: { id: string; title: string; subtitle?: string }[];
  backlinks: { id: string; title: string; subtitle?: string }[];
  related: { id: string; title: string; subtitle?: string }[];
}

type SaveState = 'saved' | 'saving' | 'dirty' | 'error';

export function NotesPage() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { toast } = useToast();

  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const dq = useDebounced(q, 200);
  const list = useFetch<{ items: any[] }>(`/api/notes${qs({ q: dq, category, archived: showArchived ? 'only' : undefined })}`);
  const categories = useFetch<{ items: string[] }>('/api/notes/categories');
  const allNotes = useFetch<{ items: any[] }>('/api/notes');

  const [detail, setDetail] = useState<NoteDetail | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [title, setTitle] = useState(isNew ? (params.get('title') ?? '') : '');
  const [content, setContent] = useState(isNew && params.get('title') ? '' : '');
  const [noteCategory, setNoteCategory] = useState(isNew && params.get('title') ? 'note' : 'note');
  const [tags, setTags] = useState<string[]>([]);
  const [pinned, setPinned] = useState(false);
  const [attachments, setAttachments] = useState<AttachmentView[]>([]);
  const [preview, setPreview] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [dirty, setDirty] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<{ id: string; title: string }[]>([]);

  const dataRef = useRef({ title, content, noteCategory, tags, pinned });
  dataRef.current = { title, content, noteCategory, tags, pinned };
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const pendingRef = useRef<AttachmentView[]>([]);

  const noteIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of allNotes.data?.items ?? []) map.set(String(n.title).toLowerCase(), n.id);
    return map;
  }, [allNotes.data]);

  useEffect(() => {
    api<{ available: boolean }>('/api/ai/status').then((r) => setAiAvailable(r.available)).catch(() => {});
  }, []);

  // Load the selected note (or reset the editor for a new one).
  useEffect(() => {
    setSuggestions([]);
    if (isNew) {
      setDetail(null);
      setLoading(false);
      setLoadError(null);
      setTitle(params.get('title') ?? '');
      setContent('');
      setNoteCategory('note');
      setTags([]);
      setPinned(false);
      setAttachments([]);
      pendingRef.current = [];
      dirtyRef.current = false; setDirty(false); setSaveState('saved');
      return;
    }
    let cancelled = false;
    setLoading(true);
    api<{ item: NoteDetail }>(`/api/notes/${id}`)
      .then(({ item }) => {
        if (cancelled) return;
        setDetail(item);
        setTitle(item.title);
        setContent(item.content);
        setNoteCategory(item.category);
        setTags(item.tags);
        setPinned(item.pinned);
        setAttachments(item.attachments);
        setLoadError(null);
        dirtyRef.current = false; setDirty(false); setSaveState('saved');
      })
      .catch((err) => { if (!cancelled) setLoadError(friendlyError(err)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isNew]);

  const markDirty = useCallback(() => { dirtyRef.current = true; setDirty(true); setSaveState('dirty'); }, []);

  const doSave = useCallback(async (opts: { silent?: boolean } = {}): Promise<NoteDetail | null> => {
    if (savingRef.current) return detail;
    savingRef.current = true;
    setSaveState('saving');
    const d = dataRef.current;
    try {
      let item: NoteDetail;
      if (isNew || !id) {
        if (!d.title.trim() && !d.content.trim()) { savingRef.current = false; setSaveState('saved'); dirtyRef.current = false; setDirty(false); return null; }
        const res = await api<{ item: NoteDetail }>('/api/notes', { body: { title: d.title, content: d.content, category: d.noteCategory, tags: d.tags, pinned: d.pinned } });
        item = res.item;
        for (const a of pendingRef.current) {
          try { await api(`/api/files/${a.id}`, { method: 'PATCH', body: { itemType: 'note', itemId: item.id } }); } catch { /* keep file */ }
        }
        pendingRef.current = [];
          dirtyRef.current = false; setDirty(false); setSaveState('saved');
        allNotes.reload();
        list.reload();
        navigate(`/notes/${item.id}`, { replace: true });
        window.dispatchEvent(new Event('lh:refresh'));
        savingRef.current = false;
        return item;
      }
      const res = await api<{ item: NoteDetail }>(`/api/notes/${id}`, { method: 'PATCH', body: { title: d.title, content: d.content, category: d.noteCategory, tags: d.tags, pinned: d.pinned } });
      item = res.item;
      setDetail(item);
      dirtyRef.current = false; setDirty(false); setSaveState('saved');
      list.reload(); allNotes.reload();
      if (!opts.silent) toast('Note saved');
      return item;
    } catch (err) {
      setSaveState('error');
      if (!opts.silent) toast(friendlyError(err), { error: true });
      return null;
    } finally {
      savingRef.current = false;
    }
  }, [id, isNew, detail, navigate, toast, list, allNotes]);

  // Autosave 1s after the last change.
  useEffect(() => {
    if (!dirty) return;
    const t = window.setTimeout(() => { void doSave({ silent: true }); }, 1000);
    return () => window.clearTimeout(t);
  }, [dirty, title, content, noteCategory, tags, pinned, doSave]);

  const archive = async () => {
    if (!detail) return;
    try {
      const res = await api<{ ok: boolean }>(`/api/notes/${detail.id}/archive`, { body: { archived: !detail.archivedAt } });
      void res;
      setDetail({ ...detail, archivedAt: detail.archivedAt ? null : new Date().toISOString() });
      toast(detail.archivedAt ? 'Note restored' : 'Note archived');
      list.reload(); allNotes.reload();
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const remove = async () => {
    if (!detail) return;
    if (!window.confirm(`Delete “${detail.title || 'Untitled'}”? This cannot be undone.`)) return;
    try {
      await api(`/api/notes/${detail.id}`, { method: 'DELETE' });
      toast('Note deleted');
      dirtyRef.current = false;
      list.reload(); allNotes.reload();
      window.dispatchEvent(new Event('lh:refresh'));
      navigate('/notes');
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const linkNote = async (targetId: string, targetTitle: string) => {
    if (!detail) return;
    try {
      const res = await api<{ links: LinkView[] }>('/api/links', { body: { sourceType: 'note', sourceId: detail.id, targetType: 'note', targetId, kind: 'related' } });
      setDetail({ ...detail, links: res.links });
      setSuggestions((s) => s.filter((x) => x.id !== targetId));
      toast(`Linked to “${targetTitle}”`);
      list.reload();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const aiConnections = async () => {
    if (!detail) return;
    const text = content.trim();
    if (!text) { toast('Write something first', { error: true }); return; }
    setAiBusy(true);
    try {
      const titles = (allNotes.data?.items ?? []).filter((n: any) => n.id !== detail.id).map((n: any) => n.title).slice(0, 200);
      const res = await api<{ text: string }>('/api/ai', { body: { task: 'connections', text: text.slice(0, 8000), context: `Other note titles:\n${titles.join('\n')}` } });
      const byTitle = new Map((allNotes.data?.items ?? []).map((n: any) => [String(n.title).toLowerCase(), n.id]));
      const linkedIds = new Set(detail.links.map((l) => l.item.id));
      const found: { id: string; title: string }[] = [];
      for (const line of res.text.split('\n')) {
        const t = line.replace(/^[-*\d.\s]+/, '').replace(/^["'“]|["'”]$/g, '').trim().toLowerCase();
        const nid = byTitle.get(t);
        if (nid && !linkedIds.has(nid as string) && !found.some((f) => f.id === nid)) found.push({ id: nid as string, title: (allNotes.data?.items ?? []).find((n: any) => n.id === nid)?.title });
      }
      if (found.length === 0) toast('No new connections suggested');
      setSuggestions(found);
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setAiBusy(false); }
  };

  const notes = list.data?.items ?? [];

  return (
    <div className="page">
      <div className="notes-layout">
        <aside className="card" style={{ padding: 12 }}>
          <div className="row-between mb-2">
            <h2 style={{ fontSize: '1.2rem' }}>Notes</h2>
            <button type="button" className="btn btn-sm" onClick={() => navigate('/notes/new')}><Plus size={14} /> New</button>
          </div>
          <div className="mb-2"><SearchInput value={q} onChange={setQ} placeholder="Search notes…" /></div>
          <div className="row mb-2" style={{ gap: 6 }}>
            <select className="select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">
              <option value="">All categories</option>
              {(categories.data?.items ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <label className="checkbox small muted mb-2"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived</label>
          {list.loading && !list.data ? <Loading label="Loading…" /> : list.error ? <ErrorBanner message={list.error} onRetry={list.reload} /> : notes.length === 0 ? (
            <p className="small muted" style={{ padding: '8px 4px' }}>{dq || category ? 'No notes match.' : 'No notes yet. Start one in the editor.'}</p>
          ) : (
            <div className="stack-sm" style={{ maxHeight: '62vh', overflowY: 'auto' }}>
              {notes.map((n) => (
                <div key={n.id} role="button" tabIndex={0} className={`note-list-item ${id === n.id ? 'active' : ''}`} onClick={() => navigate(`/notes/${n.id}`)} onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/notes/${n.id}`); }}>
                  <div className="row-between" style={{ gap: 6 }}>
                    <span className="strong small truncate">{n.title || 'Untitled'}</span>
                    {n.pinned && <Pin size={12} style={{ color: 'var(--gold)', flexShrink: 0 }} />}
                  </div>
                  <div className="xs muted truncate">{n.category}{n.excerpt ? ` · ${n.excerpt.replace(/[#*`>\[\]]/g, '').slice(0, 60)}` : ''}</div>
                  {n.tags.length > 0 && <div className="tags mt-1">{n.tags.slice(0, 3).map((t: string) => <span className="tag" key={t}>{t}</span>)}</div>}
                </div>
              ))}
            </div>
          )}
        </aside>

        <section>
          {loading ? <div className="card"><Loading label="Opening note…" /></div> : loadError ? (
            <div className="card"><ErrorBanner message={loadError} /><button type="button" className="btn btn-outline mt-2" onClick={() => navigate('/notes')}><ArrowLeft size={15} /> Back to notes</button></div>
          ) : (
            <>
              <div className="card">
                <div className="row-between wrap mb-2">
                  <div className="row wrap" style={{ gap: 6 }}>
                    <SavedBadge state={saveState} />
                    {detail?.updatedAt && <span className="xs faint">Edited {formatDate(detail.updatedAt, 'medium')}</span>}
                    {detail?.archivedAt && <span className="chip chip-wood">Archived</span>}
                  </div>
                  <div className="row wrap" style={{ gap: 6 }}>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreview((p) => !p)}>{preview ? <><Pencil size={13} /> Edit</> : <><Eye size={13} /> Preview</>}</button>
                    <button type="button" className={`btn btn-outline btn-sm`} aria-pressed={pinned} title={pinned ? 'Unpin' : 'Pin to top'} onClick={() => { setPinned((p) => !p); markDirty(); }}>{pinned ? <><PinOff size={13} /> Unpinned</> : <><Pin size={13} /> Pin</>}</button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => void doSave()} disabled={saveState === 'saving'}>Save</button>
                    {detail && <button type="button" className="btn btn-ghost btn-sm" onClick={() => void archive()}>{detail.archivedAt ? <ArchiveRestore size={13} /> : <Archive size={13} />} {detail.archivedAt ? 'Restore' : 'Archive'}</button>}
                    {detail && <button type="button" className="btn btn-danger btn-sm" onClick={() => void remove()}><Trash2 size={13} /> Delete</button>}
                  </div>
                </div>
                <input
                  className="editor-title"
                  style={{ fontSize: '1.7rem' }}
                  placeholder="Note title…"
                  value={title}
                  onChange={(e) => { setTitle(e.target.value); markDirty(); }}
                  aria-label="Note title"
                />
                <div className="form-row mt-2">
                  <Field label="Category">
                    <input className="input" list="note-categories" value={noteCategory} onChange={(e) => { setNoteCategory(e.target.value); markDirty(); }} placeholder="note, idea, recipe…" />
                    <datalist id="note-categories">
                      {['note', 'idea', 'resource', 'how-to', 'reference', 'recipe', 'journal'].map((c) => <option key={c} value={c} />)}
                    </datalist>
                  </Field>
                  <Field label="Tags"><TagInput value={tags} onChange={(t) => { setTags(t); markDirty(); }} /></Field>
                </div>
                {preview ? (
                  <div className="card card-soft mt-2" style={{ minHeight: 300 }}>
                    {content.trim() ? <MarkdownView content={content} noteIndex={noteIndex} /> : <p className="muted small">Nothing to preview yet.</p>}
                  </div>
                ) : (
                  <div>
                    <div className="row-between mb-1">
                      <span className="label">Markdown</span>
                      <span className="xs muted">Use <code className="inline">[[Note title]]</code> to link another note · **bold** · # heading · - list</span>
                    </div>
                    <textarea
                      className="textarea note-editor"
                      value={content}
                      onChange={(e) => { setContent(e.target.value); markDirty(); }}
                      placeholder={'Write here in markdown.\n\nLink a related note with [[Its title]].'}
                      aria-label="Note content"
                    />
                  </div>
                )}
              </div>

              {detail && (
                <div className="card mt-3 stack">
                  <LinksEditor type="note" id={detail.id} links={detail.links} onChange={(links) => setDetail({ ...detail, links })} allowTypes={['note', 'journal', 'goal', 'project', 'book', 'memory', 'person']} label="Linked items" />
                  <AttachmentsEditor itemType="note" itemId={detail.id} attachments={attachments} onChange={setAttachments} />
                  {(detail.backlinks.length > 0 || detail.outgoing.length > 0) && (
                    <div className="grid grid-2" style={{ gap: 16 }}>
                      <div>
                        <div className="label mb-1"><Link2 size={12} style={{ verticalAlign: -1 }} /> Links to other notes</div>
                        {detail.outgoing.length === 0 && <p className="small muted">None yet.</p>}
                        <div className="stack-sm">
                          {detail.outgoing.map((n) => <button key={n.id} type="button" className="backlink-card" onClick={() => navigate(`/notes/${n.id}`)}>{n.title}</button>)}
                        </div>
                      </div>
                      <div>
                        <div className="label mb-1">Backlinks (notes linking here)</div>
                        {detail.backlinks.length === 0 && <p className="small muted">No other note links here yet.</p>}
                        <div className="stack-sm">
                          {detail.backlinks.map((n) => <button key={n.id} type="button" className="backlink-card" onClick={() => navigate(`/notes/${n.id}`)}>{n.title}</button>)}
                        </div>
                      </div>
                    </div>
                  )}
                  {detail.related.length > 0 && (
                    <div>
                      <div className="label mb-1">Related by shared tags</div>
                      <div className="tags">{detail.related.map((n) => <button key={n.id} type="button" className="chip chip-sage" onClick={() => navigate(`/notes/${n.id}`)}>{n.title}</button>)}</div>
                    </div>
                  )}
                  {aiAvailable && (
                    <div className="row wrap">
                      <button type="button" className="btn btn-outline btn-sm" disabled={aiBusy} onClick={() => void aiConnections()}><Wand2 size={14} /> {aiBusy ? 'Looking for connections…' : 'Suggest connections'}</button>
                      <span className="xs muted">Optional AI helper looks for related notes.</span>
                    </div>
                  )}
                  {suggestions.length > 0 && (
                    <div>
                      <div className="label mb-1"><Sparkles size={12} style={{ verticalAlign: -1 }} /> Suggested connections</div>
                      {suggestions.map((s) => (
                        <div className="row mb-1" key={s.id}>
                          <span className="grow small">{s.title}</span>
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => void linkNote(s.id, s.title)}>Link</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {isNew && (
                <p className="xs muted mt-2">Notes save automatically after you start typing.</p>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

void NotebookText;
void EmptyState;
void useFetch;
