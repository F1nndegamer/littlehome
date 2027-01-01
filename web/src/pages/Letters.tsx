import { useMemo, useState } from 'react';
import { Mail, Lock, Unlock, Plus, Pencil, Trash2, CalendarClock, Archive } from 'lucide-react';
import { api } from '../api';
import { useFetch, addDaysKey, todayKey, formatDate, friendlyError, parseDateKey } from '../utils';
import { PageHeader, Loading, ErrorBanner, EmptyState, Modal, Field, useConfirm } from '../ui';
import { useToast } from '../toast';
import { Markdown } from '../Markdown';

interface Letter {
  id: string; sealed: boolean; title: string; content?: string; unlockDate: string;
  daysUntilUnlock?: number; openedAt?: string | null; createdAt: string; updatedAt: string;
}

function LetterForm({ letter, onClose, onSaved }: { letter?: Letter; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const today = todayKey();
  const [title, setTitle] = useState(letter?.title ?? '');
  const [content, setContent] = useState(letter?.content ?? '');
  const [unlockDate, setUnlockDate] = useState(letter?.unlockDate ?? '');
  const [saving, setSaving] = useState(false);
  const presets = useMemo(() => {
    const d = parseDateKey(today);
    const addMonths = (n: number) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    return [
      { label: 'In 6 months', date: addMonths(6) },
      { label: 'Next New Year’s Eve', date: `${d.getFullYear() + 1}-12-31` },
      { label: 'In 1 year', date: addDaysKey(today, 365) },
    ];
  }, [today]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) { toast('Write something in your letter first', { error: true }); return; }
    if (!unlockDate || unlockDate <= today) { toast('Pick an unlock date in the future', { error: true }); return; }
    setSaving(true);
    try {
      const body = { title: title.trim() || 'A letter to myself', content: content.trim(), unlockDate };
      if (letter) await api(`/api/letters/${letter.id}`, { method: 'PATCH', body });
      else await api('/api/letters', { body });
      toast(letter ? 'Letter updated — still sealed' : 'Letter sealed until its unlock date');
      onSaved();
      onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(false); }
  };

  return (
    <Modal title={letter ? 'Edit sealed letter' : 'Write a letter to your future self'} onClose={onClose} size="lg" footer={(
      <>
        <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button type="submit" form="letter-form" className="btn" disabled={saving}>{saving ? 'Saving…' : letter ? 'Save changes' : 'Seal letter'}</button>
      </>
    )}>
      <form id="letter-form" onSubmit={(e) => void submit(e)}>
        <Field label="Title (shown even while sealed)"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A letter to myself next New Year’s Eve" maxLength={200} /></Field>
        <Field label="Unlock date" hint={`The letter stays sealed until ${unlockDate ? formatDate(unlockDate, 'long') : 'the chosen date'}. You can edit or delete it before then.`}>
          <input type="date" className="input" style={{ width: 'auto' }} min={addDaysKey(today, 1)} value={unlockDate} onChange={(e) => setUnlockDate(e.target.value)} required />
        </Field>
        <div className="row wrap mb-2" style={{ gap: 6 }}>
          {presets.map((p) => <button key={p.label} type="button" className="chip ask-suggestion" onClick={() => setUnlockDate(p.date)}>{p.label}</button>)}
        </div>
        <Field label="Your letter"><textarea className="textarea" style={{ minHeight: 240 }} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Write freely. No one else can read this." required /></Field>
        <p className="xs muted">Sealed letters never appear in search, daily pages, AI context or previews. After the unlock date the letter moves to your unlocked archive.</p>
      </form>
    </Modal>
  );
}

function LetterView({ letter, onClose, onChanged }: { letter: Letter; onClose: () => void; onChanged: () => void }) {
  const { toast } = useToast();
  const confirm = useConfirm();
  useEffectMarkOpened(letter, onChanged);
  return (
    <Modal title={letter.title} onClose={onClose} size="lg" footer={<button type="button" className="btn" onClick={onClose}>Close</button>}>
      <div className="row wrap small muted mb-2">
        <span className="chip chip-gold"><Unlock size={12} /> Unlocked {formatDate(letter.unlockDate, 'medium')}</span>
        <span>Written {formatDate(letter.createdAt, 'medium')}</span>
      </div>
      <div className="letter-paper"><Markdown text={letter.content ?? ''} /></div>
      <div className="row mt-3" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-outline btn-sm" onClick={async () => {
          const ok = await confirm({ title: 'Delete this letter?', message: 'This letter will be permanently removed.', confirmLabel: 'Delete', danger: true });
          if (!ok) return;
          try { await api(`/api/letters/${letter.id}`, { method: 'DELETE' }); toast('Letter deleted'); onChanged(); onClose(); }
          catch (err) { toast(friendlyError(err), { error: true }); }
        }}><Trash2 size={14} /> Delete letter</button>
      </div>
    </Modal>
  );
}

/** First time an unlocked letter is opened, mark it so the gentle reminder goes away. */
function useEffectMarkOpened(letter: Letter, onChanged: () => void) {
  const [done, setDone] = useState(false);
  if (!done && !letter.openedAt) {
    setDone(true);
    api(`/api/letters/${letter.id}/open`, { body: {} }).then(() => onChanged()).catch(() => {});
  }
}

export function LettersPage() {
  const { toast } = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useFetch<{ sealed: Letter[]; unlocked: Letter[]; waitingCount: number }>('/api/letters');
  const [formOpen, setFormOpen] = useState<{ letter?: Letter } | null>(null);
  const [viewing, setViewing] = useState<Letter | null>(null);

  const refresh = () => { reload(); window.dispatchEvent(new Event('lh:refresh')); };

  const remove = async (l: Letter) => {
    const ok = await confirm({ title: 'Delete this sealed letter?', message: `“${l.title}” will be permanently removed and never delivered.`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    try { await api(`/api/letters/${l.id}`, { method: 'DELETE' }); toast('Letter deleted'); refresh(); }
    catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const next = data?.sealed[0];
  const unlocked = data?.unlocked ?? [];

  return (
    <div className="page page-narrow">
      <PageHeader
        title="Letters to my future self"
        subtitle="Write something now. It stays sealed until the day you choose."
        actions={<button type="button" className="btn" onClick={() => setFormOpen({})}><Plus size={15} /> Write a letter</button>}
      />

      {loading && !data ? <Loading /> : error ? <ErrorBanner message={error} onRetry={reload} /> : (
        <>
          {(data?.waitingCount ?? 0) > 0 && (
            <div className="card card-soft mb-3 insight-note" style={{ borderColor: 'var(--gold)' }}>
              <Mail size={17} style={{ color: 'var(--gold)', flexShrink: 0 }} />
              <div><div className="strong small">A letter is waiting for you</div><p className="xs muted mt-1">You wrote it earlier, and its unlock date has arrived. Open it from the unlocked archive below.</p></div>
            </div>
          )}

          {next && (
            <div className="letter-next card mb-3">
              <div className="row-between wrap" style={{ gap: 10 }}>
                <div>
                  <div className="xs muted">Next sealed letter</div>
                  <h3 className="mt-1">{next.title}</h3>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="focus-clock-sm" style={{ fontSize: '1.2rem' }}>{next.daysUntilUnlock === 1 ? '1 day' : `${next.daysUntilUnlock} days`}</div>
                  <div className="xs muted">until {formatDate(next.unlockDate, 'long')}</div>
                </div>
              </div>
              <p className="xs muted mt-2"><Lock size={11} style={{ verticalAlign: -1 }} /> Sealed. The contents stay hidden until the unlock date.</p>
            </div>
          )}

          <div className="section-title"><h2><Lock size={17} style={{ verticalAlign: -3 }} /> Sealed letters</h2></div>
          {(data?.sealed.length ?? 0) === 0 ? (
            <EmptyState icon={<CalendarClock size={22} />} title="No sealed letters" text="A letter to yourself in six months or next New Year’s Eve can be a small gift for later." action={<button type="button" className="btn btn-outline" onClick={() => setFormOpen({})}><Plus size={15} /> Write a letter</button>} />
          ) : (
            <div className="stack mb-4">
              {data!.sealed.map((l) => (
                <div key={l.id} className="card sealed-letter">
                  <div className="row-between wrap" style={{ gap: 10 }}>
                    <div className="row" style={{ gap: 10, minWidth: 0 }}>
                      <span className="sealed-icon"><Lock size={16} /></span>
                      <div style={{ minWidth: 0 }}>
                        <div className="strong truncate">{l.title}</div>
                        <div className="xs muted">Opens {formatDate(l.unlockDate, 'long')} · {l.daysUntilUnlock === 1 ? 'tomorrow' : `in ${l.daysUntilUnlock} days`}</div>
                      </div>
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => setFormOpen({ letter: l })}><Pencil size={13} /> Edit</button>
                      <button type="button" className="icon-btn sm" aria-label={`Delete letter ${l.title}`} onClick={() => void remove(l)}><Trash2 size={14} /></button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="section-title"><h2><Archive size={17} style={{ verticalAlign: -3 }} /> Unlocked letters</h2></div>
          {unlocked.length === 0 ? (
            <p className="small muted">Letters appear here on the day they unlock.</p>
          ) : (
            <div className="grid grid-auto">
              {unlocked.map((l) => (
                <button key={l.id} type="button" className="card card-hover letter-card" onClick={() => setViewing(l)}>
                  <div className="row-between" style={{ alignItems: 'flex-start', gap: 8 }}>
                    <h3 style={{ fontSize: '1rem' }}>{l.title}</h3>
                    {!l.openedAt && <span className="chip chip-gold">New</span>}
                  </div>
                  <div className="xs muted mt-1">Unlocked {formatDate(l.unlockDate, 'medium')}</div>
                  <div className="small muted clamp-2 mt-2">{l.sealed ? '' : (l.content ?? '').slice(0, 180)}</div>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {formOpen && <LetterForm letter={formOpen.letter} onClose={() => setFormOpen(null)} onSaved={refresh} />}
      {viewing && <LetterView letter={viewing} onClose={() => setViewing(null)} onChanged={refresh} />}
    </div>
  );
}
