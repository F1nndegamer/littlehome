import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle, Check, ImagePlus, Paperclip, Plus, Search, Trash2, X, Loader2, Star, FileText,
} from 'lucide-react';
import { api, uploadFile } from './api';
import { useDebounced, itemRoute, TYPE_LABELS, friendlyError } from './utils';
import { useToast } from './toast';
import { useNavigate } from 'react-router-dom';
import { BranchSprig, EmptyBotanical, Mushroom } from './woodland';
import { RainHeadCloud, RainEmptyArt } from './rain';
import { ForestFern, ForestEmptyArt } from './forest';
import { HearthHeadMantel, HearthEmptyArt } from './hearth';

/* -------------------------------------------------------------- page header */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-header">
      <BranchSprig className="wd-head-branch" />
      <Mushroom className="wd-head-mushroom" />
      <RainHeadCloud />
      <ForestFern />
      <HearthHeadMantel />
      <div className="page-header-text">
        <h1>{title}</h1>
        {subtitle && <p className="subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

/* -------------------------------------------------------------- feedback */
export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <span className="spinner" /> {label}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-banner" role="alert">
      <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
      <span className="grow">{message}</span>
      {onRetry && <button className="btn btn-sm btn-outline" type="button" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="wd-empty-art" aria-hidden="true"><EmptyBotanical /></div>
      <div className="rain-empty-wrap" aria-hidden="true"><RainEmptyArt /></div>
      <div className="forest-empty-wrap" aria-hidden="true"><ForestEmptyArt /></div>
      <div className="hearth-empty-wrap" aria-hidden="true"><HearthEmptyArt /></div>
      {icon && <div className="empty-icon">{icon}</div>}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Progress({ value, className = '' }: { value: number; className?: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={`progress ${className}`} role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${v}%` }} />
    </div>
  );
}

/* -------------------------------------------------------------- modal */
export function Modal({
  title, onClose, children, footer, size = '', labelledBy,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: '' | 'sm' | 'lg' | 'xl';
  labelledBy?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
    };
    document.addEventListener('keydown', onKey);
    const previous = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('input:not([type=hidden]), textarea, select, button:not(.icon-close)');
    first?.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previous?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${size}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : labelledBy} ref={ref}>
        <div className="modal-header">
          <BranchSprig className="wd-modal-branch" />
          <h2>{title}</h2>
          <button className="icon-btn icon-close" type="button" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* -------------------------------------------------------------- confirm */
interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}
const ConfirmCtx = createContext<(opts: ConfirmOptions) => Promise<boolean>>(async () => false);
export function useConfirm() {
  return useContext(ConfirmCtx);
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback((opts: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ ...opts, resolve })), []);
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {state && (
        <Modal
          title={state.title}
          size="sm"
          onClose={() => { state.resolve(false); setState(null); }}
          footer={(
            <>
              <button className="btn btn-outline" type="button" onClick={() => { state.resolve(false); setState(null); }}>Cancel</button>
              <button
                className={`btn ${state.danger ? 'btn-danger' : ''}`}
                type="button"
                onClick={() => { state.resolve(true); setState(null); }}
              >
                {state.confirmLabel ?? 'Confirm'}
              </button>
            </>
          )}
        >
          <p className="muted">{state.message}</p>
        </Modal>
      )}
    </ConfirmCtx.Provider>
  );
}

/* -------------------------------------------------------------- fields */
export function Field({ label, hint, children, htmlFor }: { label?: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="field">
      {label && <label className="label" htmlFor={htmlFor}>{label}</label>}
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function TagInput({ value, onChange, placeholder = 'Add a tag and press Enter' }: { value: string[]; onChange: (tags: string[]) => void; placeholder?: string }) {
  const [text, setText] = useState('');
  const add = () => {
    const parts = text.split(',').map((t) => t.trim()).filter(Boolean);
    if (parts.length === 0) return;
    const next = [...value];
    for (const p of parts) if (!next.some((t) => t.toLowerCase() === p.toLowerCase())) next.push(p.slice(0, 40));
    onChange(next);
    setText('');
  };
  return (
    <div className="tag-input">
      {value.map((t) => (
        <span className="tag" key={t}>
          {t}
          <button type="button" aria-label={`Remove tag ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}><X size={11} /></button>
        </span>
      ))}
      <input
        value={text}
        placeholder={value.length === 0 ? placeholder : ''}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
          if (e.key === 'Backspace' && text === '' && value.length > 0) onChange(value.slice(0, -1));
        }}
        onBlur={() => { if (text.trim()) add(); }}
        aria-label="Tags"
      />
    </div>
  );
}

/* -------------------------------------------------------------- links editor */
export interface LinkView {
  relationId: string;
  kind: string;
  direction: 'outgoing' | 'incoming';
  item: { type: string; id: string; title: string; subtitle?: string };
}

export function LinksEditor({
  type, id, links, onChange, allowTypes, label = 'Linked items',
}: {
  type: string;
  id: string;
  links: LinkView[];
  onChange: (links: LinkView[]) => void;
  allowTypes?: string[];
  label?: string;
}) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<{ type: string; id: string; title: string; subtitle?: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const dq = useDebounced(query, 200);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const types = allowTypes?.length ? allowTypes : [''];
    Promise.all(types.map((t) => api<{ items: any[] }>(`/api/links/picker?type=${encodeURIComponent(t)}&q=${encodeURIComponent(dq)}&excludeId=${encodeURIComponent(id)}`)))
      .then((res) => { if (!cancelled) setResults(res.flatMap((r) => r.items).slice(0, 30)); })
      .catch(() => { if (!cancelled) setResults([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, dq, allowTypes, id]);

  const linkedKeys = new Set(links.map((l) => `${l.item.type}:${l.item.id}`));
  const add = async (item: { type: string; id: string; title: string }) => {
    try {
      const res = await api<{ links: LinkView[] }>('/api/links', { body: { sourceType: type, sourceId: id, targetType: item.type, targetId: item.id } });
      onChange(res.links);
      setQuery('');
      setOpen(false);
    } catch (err) {
      toast(friendlyError(err), { error: true });
    }
  };
  const remove = async (l: LinkView) => {
    try {
      await api(`/api/links/${l.relationId}`, { method: 'DELETE' });
      onChange(links.filter((x) => x.relationId !== l.relationId));
    } catch (err) {
      toast(friendlyError(err), { error: true });
    }
  };

  return (
    <div>
      <div className="label mb-1">{label}</div>
      <div className="tags mb-2" style={{ gap: 6 }}>
        {links.length === 0 && <span className="small muted">Nothing linked yet.</span>}
        {links.map((l) => (
          <span className="chip chip-sage" key={l.relationId}>
            <span className="xs faint" style={{ fontWeight: 500 }}>{TYPE_LABELS[l.item.type] ?? l.item.type}:</span>
            <button type="button" style={{ opacity: 1, fontWeight: 600 }} onClick={() => navigate(itemRoute(l.item.type, l.item.id))}>{l.item.title}</button>
            <button type="button" aria-label={`Unlink ${l.item.title}`} onClick={() => remove(l)}><X size={11} /></button>
          </span>
        ))}
      </div>
      <div style={{ position: 'relative', maxWidth: 340 }}>
        <div className="row" style={{ gap: 6 }}>
          <input
            className="input"
            value={query}
            placeholder={`Link ${allowTypes?.length === 1 ? TYPE_LABELS[allowTypes[0]]?.toLowerCase() : 'an item'}…`}
            onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onBlur={() => window.setTimeout(() => setOpen(false), 180)}
            aria-label="Search items to link"
          />
          <button className="btn btn-outline btn-sm" type="button" onClick={() => setOpen((o) => !o)}><Plus size={14} /> Link</button>
        </div>
        {open && (
          <div className="card" style={{ position: 'absolute', zIndex: 20, top: '105%', left: 0, right: 0, padding: 6, maxHeight: 240, overflowY: 'auto', boxShadow: 'var(--shadow-lg)' }}>
            {loading && <div className="small muted" style={{ padding: 8 }}>Searching…</div>}
            {!loading && results.length === 0 && <div className="small muted" style={{ padding: 8 }}>No matching items.</div>}
            {!loading && results.map((r) => {
              const already = linkedKeys.has(`${r.type}:${r.id}`);
              return (
                <button
                  key={`${r.type}:${r.id}`}
                  type="button"
                  className="palette-item"
                  disabled={already}
                  style={{ opacity: already ? 0.45 : 1 }}
                  onMouseDown={(e) => { e.preventDefault(); if (!already) void add(r); }}
                >
                  <span className="palette-type"><FileText size={14} /></span>
                  <span className="grow">
                    <span className="pt">{r.title}</span>
                    <span className="ps"> · {TYPE_LABELS[r.type] ?? r.type}{r.subtitle ? ` · ${r.subtitle}` : ''}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- attachments */
export interface AttachmentView {
  id: string;
  filename: string;
  mime: string;
  size: number;
  url: string;
}

export function AttachmentsEditor({
  itemType, itemId, attachments, onChange, label = 'Attachments', accept = 'image/*,video/*,application/pdf,text/plain', multiple = true,
}: {
  itemType: string;
  itemId: string | null;
  attachments: AttachmentView[];
  onChange: (list: AttachmentView[]) => void;
  label?: string;
  accept?: string;
  multiple?: boolean;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    const added: AttachmentView[] = [];
    try {
      for (const f of Array.from(files)) {
        const item = await uploadFile(f, itemType, itemId);
        added.push(item);
      }
      onChange([...attachments, ...added]);
    } catch (err) {
      toast(friendlyError(err), { error: true });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const remove = async (a: AttachmentView) => {
    try {
      await api(`/api/files/${a.id}`, { method: 'DELETE' });
      onChange(attachments.filter((x) => x.id !== a.id));
    } catch (err) {
      toast(friendlyError(err), { error: true });
    }
  };

  return (
    <div>
      <div className="row-between mb-1">
        <span className="label">{label}</span>
        <label className="btn btn-outline btn-sm upload-btn" style={{ cursor: 'pointer' }}>
          {busy ? <Loader2 size={14} className="spin" /> : <ImagePlus size={14} />} {busy ? 'Uploading…' : 'Add files'}
          <input ref={inputRef} type="file" accept={accept} multiple={multiple} onChange={(e) => void handleFiles(e.target.files)} aria-label={`Upload ${label.toLowerCase()}`} />
        </label>
      </div>
      {attachments.length > 0 && (
        <div className="attachments">
          {attachments.map((a) => (
            <div className="attachment" key={a.id}>
              {a.mime.startsWith('image/') ? (
                <a href={a.url} target="_blank" rel="noreferrer"><img src={a.url} alt={a.filename} loading="lazy" /></a>
              ) : a.mime.startsWith('video/') ? (
                <video src={a.url} controls preload="metadata" />
              ) : (
                <a className="attachment-file" href={a.url} target="_blank" rel="noreferrer"><Paperclip size={14} /><span className="truncate">{a.filename}</span></a>
              )}
              <button type="button" className="remove" aria-label={`Remove ${a.filename}`} onClick={() => void remove(a)}><X size={13} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------- small bits */
/** The shared five-point mood scale, from low (1) to bright (5). */
export const MOOD_EMOJIS = ['😞', '😕', '🙂', '😊', '😄'];

export function MoodPicker({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="mood-picker" role="group" aria-label="Mood">
      {MOOD_EMOJIS.map((m, i) => (
        <button
          key={m}
          type="button"
          className={value === i + 1 ? 'active' : ''}
          aria-label={`Mood ${i + 1} of 5`}
          aria-pressed={value === i + 1}
          onClick={() => onChange(value === i + 1 ? null : i + 1)}
        >
          {m}
        </button>
      ))}
    </div>
  );
}

export function Stars({ value, onChange }: { value: number | null; onChange?: (v: number | null) => void }) {
  return (
    <span className="stars" aria-label={value ? `${value} of 5 stars` : 'No rating'}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className={value && n <= value ? '' : 'off'}
          disabled={!onChange}
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
          onClick={() => onChange?.(value === n ? null : n)}
          style={{ cursor: onChange ? 'pointer' : 'default' }}
        >
          <Star size={16} fill={value && n <= value ? 'currentColor' : 'none'} />
        </button>
      ))}
    </span>
  );
}

export function IconButton({ label, onClick, children, className = '' }: { label: string; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}

export function SavedBadge({ state }: { state: 'saved' | 'saving' | 'dirty' | 'error' }) {
  if (state === 'saving') return <span className="saved-state"><Loader2 size={12} /> Saving…</span>;
  if (state === 'dirty') return <span className="saved-state">Unsaved changes</span>;
  if (state === 'error') return <span className="saved-state overdue"><AlertCircle size={12} /> Not saved</span>;
  return <span className="saved-state"><Check size={13} /> Saved</span>;
}

export function SearchInput({ value, onChange, placeholder = 'Search…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="row" style={{ position: 'relative', minWidth: 180 }}>
      <Search size={15} style={{ position: 'absolute', left: 10, color: 'var(--faint)', pointerEvents: 'none' }} />
      <input className="input" style={{ paddingLeft: 32 }} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} aria-label={placeholder} />
      {value && (
        <button type="button" className="icon-btn sm" style={{ position: 'absolute', right: 4 }} aria-label="Clear search" onClick={() => onChange('')}><X size={13} /></button>
      )}
    </div>
  );
}

export function DeleteButton({ label = 'Delete', onConfirm, small = true }: { label?: string; onConfirm: () => void | Promise<void>; small?: boolean }) {
  const confirm = useConfirm();
  return (
    <button
      type="button"
      className={`btn btn-danger ${small ? 'btn-sm' : ''}`}
      onClick={async () => {
        const ok = await confirm({ title: `${label}?`, message: 'This cannot be undone.', confirmLabel: label, danger: true });
        if (ok) await onConfirm();
      }}
    >
      <Trash2 size={14} /> {label}
    </button>
  );
}
