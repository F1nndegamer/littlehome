import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, Send, Trash2, Plus, MessageCircleQuestion, BookOpen, History, ChevronDown, ChevronRight } from 'lucide-react';
import { api } from '../api';
import { useFetch, sourceRoute, TYPE_LABELS, formatDate, friendlyError } from '../utils';
import { PageHeader, Loading, EmptyState } from '../ui';
import { useToast } from '../toast';
import { Markdown } from '../Markdown';

interface SourceItem { ref: string; type: string; id: string; title: string; subtitle?: string; date?: string | null; snippet?: string }
interface Msg { id: string; role: string; content: string; sources: SourceItem[]; cited: string[]; createdAt: string; unavailable?: boolean }

const SUGGESTIONS = [
  'What was I working on last month?',
  'What books did I read last year?',
  'What were my main goals at the beginning of the year?',
  'What have I been struggling to finish?',
  'What happened on this day last year?',
];

/** Turn [S3] markers in an answer into small reference chips linking to the source list. */
function AnswerText({ text, sources }: { text: string; sources: SourceItem[] }) {
  const parts: React.ReactNode[] = [];
  const re = /\[(S\d+)\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(<Markdown key={`t${i++}`} text={text.slice(last, m.index)} />);
    const ref = m[1];
    const src = sources.find((s) => s.ref === ref);
    parts.push(src
      ? <a key={`r${i++}`} href={sourceRoute(src.type, src.id)} className="ref-chip" title={src.title}>{m[1]}</a>
      : <span key={`r${i++}`} className="ref-chip muted">[{m[1]}]</span>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(<Markdown key={`t${i++}`} text={text.slice(last)} />);
  return <div className="ask-answer">{parts}</div>;
}

function SourceList({ sources, cited, defaultOpen = false }: { sources: SourceItem[]; cited: string[]; defaultOpen?: boolean }) {
  if (sources.length === 0) return null;
  return (
    <details className="ask-sources" open={defaultOpen}>
      <summary><ChevronDown size={13} /> Records used to answer ({sources.length}){cited.length > 0 ? ` · cited: ${cited.join(', ')}` : ''}</summary>
      <div className="ask-source-list">
        {sources.map((s) => (
          <Link key={`${s.ref}-${s.type}-${s.id}`} to={sourceRoute(s.type, s.id)} className={`ask-source ${cited.includes(s.ref) ? 'cited' : ''}`}>
            <span className="ref-chip">{s.ref}</span>
            <span className="grow" style={{ minWidth: 0 }}>
              <span className="strong">{s.title}</span>
              <span className="xs muted"> {TYPE_LABELS[s.type] ?? s.type}{s.date ? ` · ${s.date}` : ''}</span>
              {s.snippet && <span className="xs muted clamp-2" style={{ display: 'block' }}>{s.snippet}</span>}
            </span>
          </Link>
        ))}
      </div>
    </details>
  );
}

export function AskPage() {
  const { toast } = useToast();
  const status = useFetch<{ available: boolean; model: string | null }>('/api/ai/status');
  const convs = useFetch<{ items: { id: string; title: string; updatedAt: string; messageCount: number }[] }>('/api/ask/conversations');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [unavailableNote, setUnavailableNote] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const aiOn = !!status.data?.available;

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [messages.length, asking]);

  const openConversation = async (id: string) => {
    try {
      const res = await api<{ item: { id: string; title: string; messages: Msg[] } }>(`/api/ask/conversations/${id}`);
      setConversationId(res.item.id);
      setMessages(res.item.messages);
      setUnavailableNote(null);
      setHistoryOpen(false);
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const newConversation = () => {
    setConversationId(null);
    setMessages([]);
    setUnavailableNote(null);
    setQuestion('');
    convs.reload();
  };

  const deleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api(`/api/ask/conversations/${id}`, { method: 'DELETE' });
      if (id === conversationId) newConversation();
      convs.reload();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const ask = async (q?: string) => {
    const text = (q ?? question).trim();
    if (!text || asking) return;
    setAsking(true);
    setUnavailableNote(null);
    const tempId = `temp-${Date.now()}`;
    setMessages((m) => [...m, { id: tempId, role: 'user', content: text, sources: [], cited: [], createdAt: new Date().toISOString() }]);
    setQuestion('');
    try {
      const res = await api<{
        conversationId: string | null; unavailable?: boolean; note?: string; answer: string | null;
        message: Msg | null; usedSources: SourceItem[]; cited: string[];
      }>('/api/ask', { body: { question: text, conversationId } });
      if (res.unavailable) {
        setUnavailableNote(res.note ?? 'The AI helper is not configured.');
        // Show the matching records as a useful local result.
        setMessages((m) => [...m, {
          id: `local-${Date.now()}`, role: 'assistant', content: '',
          sources: res.usedSources, cited: [], createdAt: new Date().toISOString(), unavailable: true,
        }]);
      } else if (res.message) {
        setConversationId(res.conversationId);
        setMessages((m) => [...m, { ...res.message!, sources: res.usedSources, cited: res.cited }]);
        convs.reload();
      }
    } catch (err) {
      // Keep the question so it can be sent again; remove the optimistic bubble and put the text back.
      setMessages((m) => m.filter((x) => x.id !== tempId));
      setQuestion(text);
      toast(friendlyError(err), { error: true });
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="page page-narrow">
      <PageHeader
        title="Ask your own life"
        subtitle="Ask a question about your own records. Answers use only what you have written, with links to the source."
        actions={(
          <>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setHistoryOpen((o) => !o)}><History size={14} /> Past questions</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={newConversation}><Plus size={14} /> New question</button>
          </>
        )}
      />

      {status.data && !aiOn && (
        <div className="card card-soft mb-3 insight-note">
          <Sparkles size={16} style={{ color: 'var(--gold)', flexShrink: 0 }} />
          <div>
            <div className="strong small">AI helper is off — search still works</div>
            <p className="xs muted mt-1">Without an AI endpoint you can still ask a question and see which records match it. To get written answers, add an OpenAI-compatible endpoint in <Link to="/settings">Settings → Optional AI helper</Link>.</p>
          </div>
        </div>
      )}

      {status.data && aiOn && (
        <p className="xs muted mb-2"><Sparkles size={12} style={{ verticalAlign: -1, color: 'var(--gold)' }} /> Answers come from your records only. Facts are shown first; anything marked “A thought:” is the AI’s interpretation. It never sees sealed future letters or modules you exclude in <Link to="/settings">Settings</Link>.</p>
      )}

      {historyOpen && (
        <div className="card mb-3">
          <div className="row-between mb-2"><span className="label">Past questions</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => setHistoryOpen(false)}>Close</button></div>
          {convs.loading && !convs.data ? <Loading label="Loading…" /> : (convs.data?.items.length ?? 0) === 0 ? (
            <p className="small muted">No past questions yet.</p>
          ) : (
            <div>
              {convs.data!.items.map((c) => (
                <div key={c.id} className={`list-row ${c.id === conversationId ? 'active-row' : ''}`}>
                  <button type="button" className="ask-history-btn grow truncate" onClick={() => void openConversation(c.id)}>
                    <MessageCircleQuestion size={14} /> {c.title}
                  </button>
                  <span className="xs muted hide-mobile">{formatDate(c.updatedAt, 'short')}</span>
                  <button type="button" className="icon-btn sm" aria-label={`Delete conversation ${c.title}`} onClick={(e) => void deleteConversation(c.id, e)}><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {messages.length === 0 && !asking ? (
        <div className="card mb-3">
          <EmptyState
            icon={<BookOpen size={22} />}
            title="Ask about your own life"
            text="For example: what you worked on, what you read, goals from earlier this year, or what you wrote about a topic. You can follow up with more questions."
          />
          <div className="ask-suggestions">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" className="chip chip-sage ask-suggestion" onClick={() => void ask(s)} disabled={asking}>{s}</button>
            ))}
          </div>
        </div>
      ) : (
        <div className="ask-thread mb-3">
          {messages.map((m) => m.role === 'user' ? (
            <div key={m.id} className="ask-bubble user"><div className="ask-q">{m.content}</div></div>
          ) : (
            <div key={m.id} className="card ask-bubble assistant">
              {m.unavailable ? (
                <>
                  <p className="small muted mb-2">{unavailableNote ?? 'The AI helper is not configured.'} These records match your question:</p>
                  {m.sources.length === 0 ? <p className="small muted">No records matched.</p> : (
                    <div className="ask-source-list">
                      {m.sources.map((s) => (
                        <Link key={`${s.ref}-${s.id}`} to={sourceRoute(s.type, s.id)} className="ask-source">
                          <span className="ref-chip">{s.ref}</span>
                          <span className="grow" style={{ minWidth: 0 }}>
                            <span className="strong">{s.title}</span>
                            <span className="xs muted"> {TYPE_LABELS[s.type] ?? s.type}{s.date ? ` · ${s.date}` : ''}</span>
                            {s.snippet && <span className="xs muted clamp-2" style={{ display: 'block' }}>{s.snippet}</span>}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  {m.content.trim().startsWith('I could not find anything') ? <p className="pre-wrap">{m.content}</p> : <AnswerText text={m.content} sources={m.sources} />}
                  <SourceList sources={m.sources} cited={m.cited} />
                  <p className="xs faint mt-1">Generated from the records above. Check the sources before relying on it.</p>
                </>
              )}
            </div>
          ))}
          {asking && <div className="card ask-bubble assistant"><div className="loading"><span className="spinner" /> Looking through your records…</div></div>}
          <div ref={bottomRef} />
        </div>
      )}

      <div className="card ask-composer">
        <form onSubmit={(e) => { e.preventDefault(); void ask(); }} className="row wrap" style={{ gap: 8, alignItems: 'flex-end' }}>
          <textarea
            className="textarea grow"
            style={{ minHeight: 54, flexBasis: 220 }}
            placeholder={conversationId ? 'Ask a follow-up question…' : 'Ask about your journal, notes, projects, goals, books…'}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void ask(); } }}
            aria-label="Your question"
            rows={2}
          />
          <button type="submit" className="btn" disabled={asking || !question.trim()}><Send size={15} /> {asking ? 'Thinking…' : 'Ask'}</button>
        </form>
        <p className="xs muted mt-1">Enter sends · Shift+Enter adds a new line. Only records related to your question are sent to the AI, and only from modules you allow.</p>
      </div>
      <p className="xs muted mt-2"><ChevronRight size={11} style={{ verticalAlign: -1 }} /> Tip: use words like “last month”, “in March”, “on this day last year” or a project name to narrow the search.</p>
    </div>
  );
}
