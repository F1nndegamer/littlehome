import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Sparkles } from 'lucide-react';
import { api } from '../api';
import { useFetch, friendlyError } from '../utils';
import { PageHeader, Loading, ErrorBanner } from '../ui';
import { useToast } from '../toast';

interface Section {
  id: string;
  label: string;
  description: string;
  prompt: string;
}

const FIELD_LABELS: Record<string, string> = {
  title: 'Title', name: 'Name', date: 'Date', content: 'Content', mood: 'Mood', description: 'Description',
  category: 'Category', targetDate: 'Target date', milestones: 'Milestones', year: 'Year', priority: 'Priority',
  dueDate: 'Due date', frequency: 'Frequency', targetPerPeriod: 'Times per period', author: 'Author',
  status: 'Status', rating: 'Rating', review: 'Review', relationship: 'Relationship', location: 'Location',
  kind: 'Kind', price: 'Price',
};

function fieldText(key: string, value: unknown): string {
  if (Array.isArray(value)) {
    if (key === 'milestones') return value.map((m: any) => String(m?.title ?? '')).filter(Boolean).join(', ');
    return value.map((v) => String(v)).join(', ');
  }
  if (typeof value === 'number') return String(value);
  return String(value ?? '');
}

export function ChatGPTImportPage() {
  const { toast } = useToast();
  const sections = useFetch<{ items: Section[] }>('/api/chatgpt-import/sections');
  const [sectionId, setSectionId] = useState<string>('journal');
  const [copied, setCopied] = useState(false);
  const [answer, setAnswer] = useState('');
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [items, setItems] = useState<Record<string, unknown>[] | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{ created: number; duplicates: number; skipped: number } | null>(null);

  const section = useMemo(() => sections.data?.items.find((s) => s.id === sectionId) ?? null, [sections.data, sectionId]);

  useEffect(() => {
    setCopied(false);
    setAnswer('');
    setParseError(null);
    setItems(null);
    setSkipped(0);
    setPicked(new Set());
    setResult(null);
  }, [sectionId]);

  const copyPrompt = async () => {
    if (!section) return;
    try {
      await navigator.clipboard.writeText(section.prompt);
      setCopied(true);
      toast('Prompt copied. Paste it into ChatGPT.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast('Could not copy automatically. Select the prompt text and copy it.', { error: true });
    }
  };

  const readAnswer = async () => {
    if (!section || !answer.trim()) return;
    setParsing(true);
    setParseError(null);
    setItems(null);
    setResult(null);
    try {
      const res = await api<{ items: Record<string, unknown>[]; skipped: number }>('/api/chatgpt-import/parse', {
        body: { section: section.id, text: answer },
      });
      setItems(res.items);
      setSkipped(res.skipped ?? 0);
      setPicked(new Set(res.items.map((_, i) => i)));
    } catch (err) {
      setParseError(friendlyError(err));
    } finally {
      setParsing(false);
    }
  };

  const toggle = (index: number) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index); else next.add(index);
      return next;
    });
  };

  const toggleAll = () => {
    if (!items) return;
    if (picked.size === items.length) setPicked(new Set());
    else setPicked(new Set(items.map((_, i) => i)));
  };

  const doImport = async () => {
    if (!section || !items || picked.size === 0) return;
    setImporting(true);
    try {
      const chosen = items.filter((_, i) => picked.has(i));
      const res = await api<{ created: number; duplicates: number; skipped: number }>('/api/chatgpt-import/commit', {
        body: { section: section.id, items: chosen },
      });
      setResult(res);
      setItems(null);
      setPicked(new Set());
      setAnswer('');
      void sections.reload();
      window.dispatchEvent(new Event('lh:refresh'));
      toast(`Imported ${res.created} item${res.created === 1 ? '' : 's'} into ${section.label}`);
    } catch (err) {
      toast(friendlyError(err), { error: true });
    } finally {
      setImporting(false);
    }
  };

  if (sections.loading && !sections.data) return <div className="page page-narrow"><Loading /></div>;
  if (sections.error) return <div className="page page-narrow"><ErrorBanner message={sections.error} onRetry={sections.reload} /></div>;

  return (
    <div className="page page-narrow">
      <PageHeader title="Import from ChatGPT" subtitle="Bring what ChatGPT remembers about you into LittleHome. Only facts it really knows, one section at a time." />

      <section className="card settings-section mb-3">
        <h3 className="mb-1">1. Pick a section</h3>
        <div className="row wrap" role="group" aria-label="Section">
          {(sections.data?.items ?? []).map((s) => (
            <button
              key={s.id}
              type="button"
              className={`btn btn-sm ${sectionId === s.id ? '' : 'btn-outline'}`}
              aria-pressed={sectionId === s.id}
              onClick={() => setSectionId(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
        {section && <p className="small muted mt-2 mb-0">{section.description}</p>}
      </section>

      {section && (
        <section className="card settings-section mb-3">
          <h3 className="mb-1">2. Copy this prompt into ChatGPT</h3>
          <p className="small muted mb-2">The prompt tells ChatGPT to use only facts it knows about you. It must not guess or fill gaps. It also lists what is already saved here, so ChatGPT does not send the same item twice. You can also ask it to export its saved memories first.</p>
          <textarea className="input mono" readOnly rows={10} value={section.prompt} style={{ width: '100%', fontSize: 12 }} aria-label={`Prompt for ${section.label}`} />
          <div className="row wrap mt-2">
            <button type="button" className="btn" onClick={() => void copyPrompt()}>
              {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Copied' : 'Copy prompt'}
            </button>
          </div>
        </section>
      )}

      {section && (
        <section className="card settings-section mb-3">
          <h3 className="mb-1">3. Paste ChatGPT’s answer</h3>
          <p className="small muted mb-2">Paste the whole reply here, including the JSON. LittleHome only reads it. Nothing is saved until you approve the items.</p>
          <textarea
            className="input"
            rows={7}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder='{"items":[...]}'
            style={{ width: '100%' }}
            aria-label={`ChatGPT answer for ${section.label}`}
          />
          <div className="row wrap mt-2">
            <button type="button" className="btn" disabled={parsing || !answer.trim()} onClick={() => void readAnswer()}>
              <Sparkles size={15} /> {parsing ? 'Reading…' : 'Read items'}
            </button>
          </div>
          {parseError && <p className="small mt-2 mb-0" style={{ color: 'var(--danger)' }}>{parseError}</p>}
        </section>
      )}

      {items && section && (
        <section className="card settings-section mb-3">
          <div className="row wrap mb-2" style={{ justifyContent: 'space-between' }}>
            <h3 className="mb-0">4. Check and import</h3>
            {items.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={toggleAll}>
                {picked.size === items.length ? 'Deselect all' : 'Select all'}
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="small muted mb-0">
              ChatGPT did not report anything it knows about you in this section.
              {skipped > 0 ? ` ${skipped} item${skipped === 1 ? '' : 's'} had no usable data and were left out.` : ''}
            </p>
          ) : (
            <>
              <p className="small muted mb-2">Only check items that are true and that you want to keep. Unchecked items are not imported. Items with the same title as an existing record are skipped.</p>
              <div className="stack">
                {items.map((item, i) => {
                  const title = String(item.title ?? item.name ?? '');
                  const rest = Object.entries(item).filter(([k]) => k !== 'title' && k !== 'name' && k !== 'content');
                  const content = typeof item.content === 'string' ? item.content : '';
                  return (
                    <label key={i} className="list-row" style={{ alignItems: 'flex-start', cursor: 'pointer' }}>
                      <input type="checkbox" checked={picked.has(i)} onChange={() => toggle(i)} aria-label={`Import ${title}`} style={{ marginTop: 3 }} />
                      <div className="grow">
                        <div className="strong">{title || 'Untitled'}</div>
                        {content && <div className="small mt-1" style={{ whiteSpace: 'pre-wrap' }}>{content}</div>}
                        {rest.length > 0 && (
                          <div className="xs muted mt-1">
                            {rest.map(([k, v]) => `${FIELD_LABELS[k] ?? k}: ${fieldText(k, v)}`).join(' · ')}
                          </div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
              {skipped > 0 && <p className="xs muted mt-2 mb-0">{skipped} item{skipped === 1 ? '' : 's'} had no usable data and were left out.</p>}
              <div className="row wrap mt-3">
                <button type="button" className="btn" disabled={importing || picked.size === 0} onClick={() => void doImport()}>
                  <Download size={15} /> {importing ? 'Importing…' : `Import ${picked.size} item${picked.size === 1 ? '' : 's'}`}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {result && (
        <section className="card settings-section mb-3">
          <h3 className="mb-1">Import finished</h3>
          <p className="small mb-0">
            Added {result.created} item{result.created === 1 ? '' : 's'} to {section?.label ?? 'this section'}.
            {result.duplicates > 0 ? ` ${result.duplicates} already existed and were skipped.` : ''}
            {result.skipped > 0 ? ` ${result.skipped} had no usable data.` : ''}
          </p>
        </section>
      )}
    </div>
  );
}
