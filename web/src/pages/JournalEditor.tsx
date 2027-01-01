import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Archive, ArchiveRestore, CheckCircle2, ChevronLeft, FileText, Sparkles, Wand2, RotateCcw, Lightbulb, MessageCircleQuestion } from 'lucide-react';
import { api } from '../api';
import { RichTextEditor } from '../RichText';
import {
  Loading, ErrorBanner, TagInput, MoodPicker, LinksEditor, AttachmentsEditor, Modal, SavedBadge,
  DeleteButton, useConfirm, type LinkView, type AttachmentView,
} from '../ui';
import { useToast } from '../toast';
import { todayKey, formatDate, friendlyError } from '../utils';

interface Entry {
  id: string;
  title: string;
  contentHtml: string;
  entryDate: string;
  mode: string;
  mood: number | null;
  isDraft: boolean;
  archivedAt: string | null;
  updatedAt: string;
  tags: string[];
  links: LinkView[];
  attachments: AttachmentView[];
  followup?: { question: string; answer: string; status: string } | null;
  ideas?: { id: string; kind: string; title: string; description: string; status: string }[];
}

type SaveState = 'saved' | 'saving' | 'dirty' | 'error';

export function JournalEntryEditor({ guided = false }: { guided?: boolean }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const confirm = useConfirm();
  const isNew = !id;

  const [entryId, setEntryId] = useState<string | null>(id ?? null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [entryDate, setEntryDate] = useState(todayKey());
  const [mood, setMood] = useState<number | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [links, setLinks] = useState<LinkView[]>([]);
  const [attachments, setAttachments] = useState<AttachmentView[]>([]);
  const [isDraft, setIsDraft] = useState(isNew);
  const [mode, setMode] = useState(guided ? 'guided' : 'free');
  const [archived, setArchived] = useState(false);
  const [loading, setLoading] = useState(!isNew);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [dirty, setDirty] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{ kind: 'summarize' | 'tags'; text: string; tags?: string[] } | null>(null);
  const [followup, setFollowup] = useState<{ question: string; answer: string; status: string } | null>(null);
  const [ideas, setIdeas] = useState<{ id: string; kind: string; title: string; description: string; status: string }[]>([]);
  const [followupBusy, setFollowupBusy] = useState(false);
  const [followupAnswer, setFollowupAnswer] = useState('');
  const [ideasBusy, setIdeasBusy] = useState(false);

  const dirtyRef = useRef(false);
  const dataRef = useRef({ title, content, entryDate, mood, tags, isDraft });
  dataRef.current = { title, content, entryDate, mood, tags, isDraft };
  const pendingAttachments = useRef<AttachmentView[]>([]);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!isNew) {
      let cancelled = false;
      setLoading(true);
      api<{ item: Entry }>(`/api/journal/entries/${id}`)
        .then(({ item }) => {
          if (cancelled) return;
          setEntryId(item.id);
          setTitle(item.title);
          setContent(item.contentHtml);
          setEntryDate(item.entryDate);
          setMood(item.mood);
          setTags(item.tags);
          setLinks(item.links);
          setAttachments(item.attachments);
          setIsDraft(item.isDraft);
          setMode(item.mode);
          setArchived(!!item.archivedAt);
          setFollowup(item.followup ?? null);
          setIdeas(item.ideas ?? []);
          setLoadError(null);
        })
        .catch((err) => { if (!cancelled) setLoadError(friendlyError(err)); })
        .finally(() => { if (!cancelled) setLoading(false); });
      return () => { cancelled = true; };
    }
    api<{ available: boolean }>('/api/ai/status').then((r) => setAiAvailable(r.available)).catch(() => {});
    return undefined;
  }, [id, isNew]);

  useEffect(() => {
    if (entryId) api<{ available: boolean }>('/api/ai/status').then((r) => setAiAvailable(r.available)).catch(() => {});
  }, [entryId]);

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    setDirty(true);
    setSaveState('dirty');
  }, []);

  const doSave = useCallback(async (opts: { silent?: boolean } = {}): Promise<string | null> => {
    if (savingRef.current) return entryId;
    savingRef.current = true;
    setSaveState('saving');
    const d = dataRef.current;
    try {
      let currentId = entryId;
      if (!currentId) {
        const res = await api<{ item: Entry }>('/api/journal/entries', {
          body: { title: d.title, contentHtml: d.content, entryDate: d.entryDate, mood: d.mood, isDraft: d.isDraft, mode, tags: d.tags },
        });
        currentId = res.item.id;
        setEntryId(currentId);
        // Bind images that were uploaded before the entry existed.
        for (const a of pendingAttachments.current) {
          try {
            await api(`/api/files/${a.id}`, { method: 'PATCH', body: { itemType: 'journal', itemId: currentId } });
          } catch { /* keep the file; it simply stays unbound */ }
        }
        pendingAttachments.current = [];
        navigate(`/journal/${currentId}`, { replace: true });
        window.dispatchEvent(new Event('lh:refresh'));
      } else {
        await api(`/api/journal/entries/${currentId}`, {
          method: 'PATCH',
          body: { title: d.title, contentHtml: d.content, entryDate: d.entryDate, mood: d.mood, isDraft: d.isDraft, tags: d.tags },
        });
      }
      dirtyRef.current = false;
      setDirty(false);
      setSaveState('saved');
      if (!opts.silent) toast('Entry saved');
      return currentId;
    } catch (err) {
      setSaveState('error');
      if (!opts.silent) toast(friendlyError(err), { error: true });
      return null;
    } finally {
      savingRef.current = false;
    }
  }, [entryId, mode, navigate, toast]);

  // Autosave: 1.2s after the last change.
  useEffect(() => {
    if (!dirty) return;
    const t = window.setTimeout(() => { void doSave({ silent: true }); }, 1200);
    return () => window.clearTimeout(t);
  }, [dirty, title, content, entryDate, mood, tags, isDraft, doSave]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) { e.preventDefault(); e.returnValue = ''; }
    };
    window.addEventListener('beforeunload', onBefore);
    return () => window.removeEventListener('beforeunload', onBefore);
  }, []);

  const goBack = async () => {
    if (dirtyRef.current) {
      const ok = await confirm({ title: 'Leave without saving?', message: 'Your latest changes have not been saved yet.', confirmLabel: 'Discard changes', danger: true });
      if (!ok) return;
      dirtyRef.current = false;
    }
    navigate('/journal');
  };

  const setPublished = async (draft: boolean) => {
    setIsDraft(draft);
    dirtyRef.current = true;
    setSaveState('dirty');
    // Save immediately with the new draft state.
    const savedId = await doSave({ silent: true });
    if (savedId && !draft) toast('Entry finished');
  };

  const toggleArchive = async () => {
    const savedId = await doSave({ silent: true });
    if (!savedId) return;
    try {
      await api(`/api/journal/entries/${savedId}/archive`, { body: { archived: !archived } });
      setArchived((a) => !a);
      toast(archived ? 'Entry restored' : 'Entry archived');
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) {
      toast(friendlyError(err), { error: true });
    }
  };

  const runAi = async (task: 'summarize' | 'tags') => {
    const text = content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) { toast('Write something first', { error: true }); return; }
    setAiBusy(task);
    try {
      const res = await api<{ text: string }>('/api/ai', { body: { task, text: text.slice(0, 12000) } });
      if (task === 'tags') {
        const list = res.text.split(/[,\n]/).map((t) => t.replace(/^[-*#\s]+/, '').trim().toLowerCase()).filter(Boolean).slice(0, 6);
        setAiResult({ kind: 'tags', text: res.text, tags: list });
      } else {
        setAiResult({ kind: 'summarize', text: res.text });
      }
    } catch (err) {
      toast(friendlyError(err), { error: true });
    } finally {
      setAiBusy(null);
    }
  };

  const reloadEntry = async () => {
    if (!entryId) return;
    try {
      const { item } = await api<{ item: Entry }>(`/api/journal/entries/${entryId}`);
      setContent(item.contentHtml);
      setFollowup(item.followup ?? null);
      setIdeas(item.ideas ?? []);
    } catch { /* keep current view */ }
  };

  const requestFollowup = async () => {
    if (!entryId) return;
    setFollowupBusy(true);
    try {
      const res = await api<{ followup: { question: string; answer: string; status: string } | null }>(`/api/journal/entries/${entryId}/followup`, { body: {} });
      setFollowup(res.followup);
      if (!res.followup) toast('No follow-up question yet');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setFollowupBusy(false); }
  };

  const answerFollowup = async () => {
    if (!entryId || !followupAnswer.trim()) return;
    setFollowupBusy(true);
    try {
      await api(`/api/journal/entries/${entryId}/followup/answer`, { body: { answer: followupAnswer.trim() } });
      setFollowupAnswer('');
      await reloadEntry();
      window.dispatchEvent(new Event('lh:refresh'));
      toast('Added to your entry');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setFollowupBusy(false); }
  };

  const dismissFollowup = async () => {
    if (!entryId) return;
    setFollowupBusy(true);
    try {
      const res = await api<{ followup: { question: string; answer: string; status: string } | null }>(`/api/journal/entries/${entryId}/followup/dismiss`, { body: {} });
      setFollowup(res.followup);
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setFollowupBusy(false); }
  };

  const findIdeas = async () => {
    if (!entryId) return;
    setIdeasBusy(true);
    try {
      const res = await api<{ items: { id: string; kind: string; title: string; description: string; status: string }[] }>(`/api/journal/entries/${entryId}/ideas`, { body: {} });
      setIdeas(res.items);
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setIdeasBusy(false); }
  };

  const createIdea = async (ideaId: string) => {
    try {
      const res = await api<{ created: { type: string; title: string } }>(`/api/journal/ideas/${ideaId}/create`, { body: {} });
      toast(`Saved as ${res.created.type}: ${res.created.title}`);
      await reloadEntry();
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const dismissIdea = async (ideaId: string) => {
    try {
      await api(`/api/journal/ideas/${ideaId}/dismiss`, { body: {} });
      await reloadEntry();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  if (loading) return <div className="page"><Loading label="Opening entry…" /></div>;
  if (loadError) {
    return (
      <div className="page page-narrow">
        <ErrorBanner message={loadError} />
        <Link to="/journal" className="btn btn-outline mt-3"><ArrowLeft size={15} /> Back to journal</Link>
      </div>
    );
  }

  return (
    <div className="page page-narrow">
      <div className="row-between wrap mb-2">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void goBack()}><ChevronLeft size={15} /> Journal</button>
        <div className="row wrap" style={{ gap: 8 }}>
          <SavedBadge state={saveState} />
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void doSave()} disabled={saveState === 'saving'}>Save now</button>
          {isDraft
            ? <button type="button" className="btn btn-sm" onClick={() => void setPublished(false)}><CheckCircle2 size={14} /> Finish entry</button>
            : <button type="button" className="btn btn-outline btn-sm" onClick={() => void setPublished(true)}><RotateCcw size={14} /> Move to drafts</button>}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void toggleArchive()} title={archived ? 'Restore from archive' : 'Archive entry'}>
            {archived ? <ArchiveRestore size={14} /> : <Archive size={14} />} {archived ? 'Restore' : 'Archive'}
          </button>
          {entryId && (
            <DeleteButton
              label="Delete"
              onConfirm={async () => {
                try {
                  await api(`/api/journal/entries/${entryId}`, { method: 'DELETE' });
                  dirtyRef.current = false;
                  toast('Entry deleted');
                  window.dispatchEvent(new Event('lh:refresh'));
                  navigate('/journal');
                } catch (err) {
                  toast(friendlyError(err), { error: true });
                }
              }}
            />
          )}
        </div>
      </div>

      {archived && <div className="chip chip-wood mb-2">This entry is archived</div>}

      <div className="card">
        <input
          className="editor-title"
          placeholder="Give this day a title…"
          value={title}
          onChange={(e) => { setTitle(e.target.value); markDirty(); }}
          aria-label="Entry title"
        />
        <div className="editor-meta">
          <label className="row small" style={{ gap: 6 }}>
            <span className="muted">Date</span>
            <input type="date" className="input" style={{ width: 'auto', padding: '4px 8px' }} value={entryDate} onChange={(e) => { setEntryDate(e.target.value); markDirty(); }} aria-label="Entry date" />
          </label>
          <span className="row small" style={{ gap: 6 }}>
            <span className="muted">Mood</span>
            <MoodPicker value={mood} onChange={(v) => { setMood(v); markDirty(); }} />
          </span>
          <span className="chip">{mode === 'guided' ? 'Guided check-in' : 'Free entry'}</span>
          {formatDate(entryDate, 'full') && <span className="xs faint">{formatDate(entryDate, 'full')}</span>}
        </div>

        <RichTextEditor
          value={content}
          itemType="journal"
          itemId={entryId}
          onChange={(html) => {
            if (html !== content) { setContent(html); markDirty(); }
          }}
        />
      </div>

      <div className="card mt-3 stack">
        <div>
          <div className="label mb-1">Tags</div>
          <TagInput value={tags} onChange={(t) => { setTags(t); markDirty(); }} />
        </div>
        <LinksEditor type="journal" id={entryId ?? ''} links={links} onChange={setLinks} />
        <AttachmentsEditor
          itemType="journal"
          itemId={entryId}
          attachments={attachments}
          onChange={(list) => {
            const added = list.filter((a) => !attachments.some((x) => x.id === a.id));
            if (!entryId) pendingAttachments.current = [...pendingAttachments.current, ...added];
            setAttachments(list);
          }}
        />
      </div>

      {entryId && (followup?.status === 'suggested' || ideas.some((i) => i.status === 'suggested') || aiAvailable) && (
        <div className="card card-soft mt-3 stack">
          {followup?.status === 'suggested' ? (
            <div>
              <div className="row wrap mb-1">
                <span className="row small strong grow" style={{ gap: 6 }}><MessageCircleQuestion size={15} style={{ color: 'var(--gold)' }} /> A question for you</span>
                <button type="button" className="btn btn-ghost btn-sm" disabled={followupBusy} onClick={() => void dismissFollowup()}>Skip</button>
              </div>
              <p className="small mb-2"><strong>{followup.question}</strong></p>
              <textarea className="textarea" style={{ minHeight: 70 }} value={followupAnswer} onChange={(e) => setFollowupAnswer(e.target.value)} placeholder="Write your answer… It will be added to this entry inside a quote." aria-label="Answer to follow-up question" />
              <div className="row mt-1" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-sm" disabled={followupBusy || !followupAnswer.trim()} onClick={() => void answerFollowup()}>{followupBusy ? 'Saving…' : 'Add to entry'}</button>
              </div>
            </div>
          ) : aiAvailable && !followup ? (
            <div className="row wrap">
              <span className="small muted grow">Want a gentle question to go deeper on this entry?</span>
              <button type="button" className="btn btn-outline btn-sm" disabled={followupBusy} onClick={() => void requestFollowup()}><MessageCircleQuestion size={14} /> {followupBusy ? 'Thinking…' : 'Ask me a follow-up'}</button>
            </div>
          ) : null}

          {(ideas.some((i) => i.status === 'suggested') || aiAvailable) && (
            <div className={followup?.status === 'suggested' || aiAvailable ? 'divider' : ''} style={{ margin: followup || ideas.length ? '0' : '0' }}>
              <div className="row wrap mb-1">
                <span className="row small strong grow" style={{ gap: 6 }}><Lightbulb size={15} style={{ color: 'var(--gold)' }} /> Ideas in this entry</span>
                {aiAvailable && (
                  <button type="button" className="btn btn-outline btn-sm" disabled={ideasBusy} onClick={() => void findIdeas()}><Lightbulb size={14} /> {ideasBusy ? 'Looking…' : ideas.some((i) => i.status === 'suggested') ? 'Find again' : 'Find ideas'}</button>
                )}
              </div>
              {ideas.filter((i) => i.status === 'suggested').length === 0 && <p className="xs muted">AI can suggest notes, tasks, projects or goals from what you wrote. Nothing is saved until you approve it.</p>}
              {ideas.filter((i) => i.status === 'suggested').map((idea) => (
                <div key={idea.id} className="idea-row">
                  <span className="chip chip-sage">{idea.kind}</span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span className="strong small">{idea.title}</span>
                    {idea.description && <span className="xs muted" style={{ display: 'block' }}>{idea.description}</span>}
                  </span>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void createIdea(idea.id)}>Save as {idea.kind}</button>
                  <button type="button" className="icon-btn sm" aria-label={`Dismiss idea ${idea.title}`} onClick={() => void dismissIdea(idea.id)}><RotateCcw size={13} /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {aiAvailable && (
        <div className="card card-soft mt-3">
          <div className="row wrap">
            <span className="row small strong" style={{ gap: 6 }}><Sparkles size={15} style={{ color: 'var(--gold)' }} /> Optional AI helper</span>
            <div className="grow" />
            <button type="button" className="btn btn-outline btn-sm" disabled={!!aiBusy} onClick={() => void runAi('summarize')}><Wand2 size={14} /> {aiBusy === 'summarize' ? 'Thinking…' : 'Summarize entry'}</button>
            <button type="button" className="btn btn-outline btn-sm" disabled={!!aiBusy} onClick={() => void runAi('tags')}><FileText size={14} /> {aiBusy === 'tags' ? 'Thinking…' : 'Suggest tags'}</button>
          </div>
        </div>
      )}

      {aiResult && (
        <Modal
          title={aiResult.kind === 'summarize' ? 'Suggested summary' : 'Suggested tags'}
          onClose={() => setAiResult(null)}
          footer={(
            <>
              <button type="button" className="btn btn-outline" onClick={() => setAiResult(null)}>Close</button>
              {aiResult.kind === 'summarize' ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const html = `<blockquote><strong>Summary:</strong> ${aiResult.text.replace(/</g, '&lt;')}</blockquote>`;
                    setContent((c) => `${c}${html}`);
                    markDirty();
                    setAiResult(null);
                    toast('Summary added to the entry');
                  }}
                >
                  Add to entry
                </button>
              ) : (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const next = [...tags];
                    for (const t of aiResult.tags ?? []) if (!next.some((x) => x.toLowerCase() === t.toLowerCase())) next.push(t);
                    setTags(next);
                    markDirty();
                    setAiResult(null);
                    toast('Tags added');
                  }}
                >
                  Add tags
                </button>
              )}
            </>
          )}
        >
          {aiResult.kind === 'summarize' ? (
            <p className="pre-wrap">{aiResult.text}</p>
          ) : (
            <div className="tags">{aiResult.tags?.map((t) => <span className="tag" key={t}>{t}</span>)}</div>
          )}
          <p className="xs muted mt-2">Generated by your configured AI endpoint. Review it before keeping it.</p>
        </Modal>
      )}
    </div>
  );
}

export function NewJournalEntry() {
  return <JournalEntryEditor />;
}
