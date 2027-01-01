import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, SkipForward, Sparkles, Wand2 } from 'lucide-react';
import { api } from '../api';
import { useFetch, todayKey, friendlyError } from '../utils';
import { Field, Loading, ErrorBanner, MoodPicker } from '../ui';
import { useToast } from '../toast';

interface Prompt { id: string; text: string; category: string; builtin: boolean }

const CATEGORY_ORDER = ['daily', 'mood', 'gratitude', 'memory', 'reflection', 'weekly'];

export function GuidedJournal() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<{ items: Prompt[] }>('/api/journal/prompts');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [extraPrompts, setExtraPrompts] = useState<Prompt[]>([]);
  const [extraAnswers, setExtraAnswers] = useState<Record<string, string>>({});
  const [mood, setMood] = useState<number | null>(null);
  const [date, setDate] = useState(todayKey());
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const focusPrompt = params.get('prompt');

  useEffect(() => {
    api<{ available: boolean }>('/api/ai/status').then((r) => setAiAvailable(r.available)).catch(() => {});
  }, []);

  const prompts = data?.items ?? [];
  const focused = useMemo(() => {
    if (!focusPrompt) return prompts;
    const match = prompts.filter((p) => p.text === focusPrompt);
    return match.length ? match : prompts;
  }, [prompts, focusPrompt]);

  const grouped = useMemo(() => {
    const map = new Map<string, Prompt[]>();
    for (const p of focused) map.set(p.category, [...(map.get(p.category) ?? []), p]);
    return [...map.entries()].sort((a, b) => {
      const ai = CATEGORY_ORDER.indexOf(a[0]);
      const bi = CATEGORY_ORDER.indexOf(b[0]);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    });
  }, [focused]);

  const answeredCount = Object.values(answers).filter((v) => v.trim()).length + Object.values(extraAnswers).filter((v) => v.trim()).length;

  const submit = async (draft: boolean) => {
    const list = [
      ...prompts.map((p) => ({ prompt: p.text, answer: answers[p.id] ?? '' })),
      ...extraPrompts.map((p) => ({ prompt: p.text, answer: extraAnswers[p.id] ?? '' })),
    ].filter((a) => a.answer.trim());
    if (list.length === 0) { toast('Write an answer to at least one prompt first', { error: true }); return; }
    setBusy(true);
    try {
      const res = await api<{ item: { id: string } }>('/api/journal/guided', {
        body: { answers: list, entryDate: date, mood, title: title.trim() || undefined, isDraft: draft },
      });
      window.dispatchEvent(new Event('lh:refresh'));
      toast(draft ? 'Saved as a draft' : 'Check-in saved');
      navigate(`/journal/${res.item.id}`);
    } catch (err) {
      toast(friendlyError(err), { error: true });
    } finally {
      setBusy(false);
    }
  };

  const suggestPrompts = async () => {
    setAiBusy(true);
    try {
      const res = await api<{ text: string }>('/api/ai', { body: { task: 'prompts' } });
      const lines = res.text.split('\n').map((l) => l.replace(/^[\s\d.)-]+/, '').trim()).filter((l) => l.length > 4).slice(0, 5);
      setExtraPrompts((prev) => [...prev, ...lines.map((text, i) => ({ id: `ai-${Date.now()}-${i}`, text, category: 'suggested', builtin: false }))]);
      toast('Added a few suggested prompts');
    } catch (err) {
      toast(friendlyError(err), { error: true });
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="page page-narrow">
      <Link to="/journal" className="btn btn-ghost btn-sm mb-2"><ChevronLeft size={15} /> Journal</Link>
      <div className="page-header">
        <div>
          <h1>Guided check-in</h1>
          <p className="subtitle">Answer what you feel like. Skip anything that does not fit today. Empty prompts are left out.</p>
        </div>
        {aiAvailable && (
          <button type="button" className="btn btn-outline" onClick={() => void suggestPrompts()} disabled={aiBusy}>
            <Wand2 size={15} /> {aiBusy ? 'Thinking…' : 'Suggest prompts'}
          </button>
        )}
      </div>

      <div className="card mb-3">
        <div className="form-row">
          <Field label="Date"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Title (optional)"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Check-in" /></Field>
        </div>
        <div className="row wrap">
          <span className="label">How are you feeling?</span>
          <MoodPicker value={mood} onChange={setMood} />
          <span className="xs muted">(optional)</span>
        </div>
      </div>

      {loading ? <Loading label="Choosing prompts…" /> : error ? <ErrorBanner message={error} onRetry={reload} /> : (
        <>
          {extraPrompts.length > 0 && (
            <div className="card mb-3" style={{ borderColor: 'var(--gold)' }}>
              <div className="card-title"><h3><Sparkles size={15} style={{ color: 'var(--gold)' }} /> Suggested prompts</h3></div>
              {extraPrompts.map((p) => (
                <div key={p.id} className="field">
                  <label className="label" htmlFor={p.id}>{p.text}</label>
                  <textarea id={p.id} className="textarea" value={extraAnswers[p.id] ?? ''} onChange={(e) => setExtraAnswers((a) => ({ ...a, [p.id]: e.target.value }))} placeholder="Take your time…" />
                </div>
              ))}
            </div>
          )}
          {grouped.map(([category, list], gi) => {
            if (gi > 1 && !showAll) return null;
            return (
              <div key={category} className="mb-3">
                <div className="section-title" style={{ marginTop: 12 }}>
                  <h2 style={{ textTransform: 'capitalize' }}>{category === 'weekly' ? 'Looking back on the week' : category}</h2>
                </div>
                {list.map((p) => {
                  const isSkipped = skipped.has(p.id);
                  const focusedOne = focusPrompt === p.text;
                  return (
                    <div key={p.id} className="card mb-2" style={focusedOne ? { borderColor: 'var(--moss)' } : undefined}>
                      <div className="row-between mb-1">
                        <label className="strong" htmlFor={`p-${p.id}`}>{p.text}</label>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setSkipped((s) => {
                              const n = new Set(s);
                              if (n.has(p.id)) n.delete(p.id); else n.add(p.id);
                              return n;
                            });
                            if (!isSkipped) setAnswers((a) => ({ ...a, [p.id]: '' }));
                          }}
                        >
                          <SkipForward size={13} /> {isSkipped ? 'Unsure, let me write' : 'Not today'}
                        </button>
                      </div>
                      {!isSkipped && (
                        <textarea
                          id={`p-${p.id}`}
                          className="textarea"
                          style={{ minHeight: focusedOne ? 140 : 80, border: 0, padding: 0, boxShadow: 'none', background: 'transparent' }}
                          value={answers[p.id] ?? ''}
                          onChange={(e) => setAnswers((a) => ({ ...a, [p.id]: e.target.value }))}
                          placeholder="Write freely…"
                          autoFocus={focusedOne}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
          {grouped.length > 2 && !showAll && (
            <button type="button" className="btn btn-ghost" onClick={() => setShowAll(true)}>Show all prompts</button>
          )}
        </>
      )}

      <div className="card mt-3 row wrap" style={{ position: 'sticky', bottom: 10 }}>
        <span className="muted small grow">{answeredCount} answered · untouched prompts are skipped</span>
        <Link to="/journal" className="btn btn-outline">Cancel</Link>
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void submit(true)}>Save as draft</button>
        <button type="button" className="btn" disabled={busy} onClick={() => void submit(false)}>{busy ? 'Saving…' : 'Save check-in'}</button>
      </div>
    </div>
  );
}

void ArrowLeft;
