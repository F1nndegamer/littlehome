import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, NotebookPen, Target, FolderKanban, CheckSquare, StickyNote, Image as ImageIcon, Award, BookOpen, Users, Gift, Leaf,
} from 'lucide-react';
import { api } from './api';
import { Modal } from './ui';
import { useDebounced, itemRoute, TYPE_LABELS } from './utils';

const TYPE_ICON: Record<string, React.ReactNode> = {
  journal: <NotebookPen size={14} />, goal: <Target size={14} />, project: <FolderKanban size={14} />,
  task: <CheckSquare size={14} />, note: <StickyNote size={14} />, memory: <ImageIcon size={14} />,
  achievement: <Award size={14} />, book: <BookOpen size={14} />, person: <Users size={14} />,
  wishlist: <Gift size={14} />, habit: <Leaf size={14} />,
};

interface Result { type: string; id: string; title: string; subtitle?: string; snippet?: string }

export function SearchPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 180);
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQ('');
      setResults([]);
      setActive(0);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !dq.trim()) { setResults([]); setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    api<{ results: Result[] }>(`/api/search?q=${encodeURIComponent(dq.trim())}`)
      .then((r) => { if (!cancelled) { setResults(r.results); setActive(0); } })
      .catch(() => { if (!cancelled) setResults([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [dq, open]);

  const go = (r: Result) => {
    onClose();
    navigate(itemRoute(r.type, r.id));
  };

  const actions = [
    { label: 'New journal entry', run: () => navigate('/journal/new') },
    { label: 'Guided check-in', run: () => navigate('/journal/guided') },
    { label: 'Open calendar', run: () => navigate('/calendar') },
    { label: 'Open insights', run: () => navigate('/insights') },
  ].filter((a) => !q.trim() || a.label.toLowerCase().includes(q.trim().toLowerCase()));

  const total = results.length + (q.trim() ? 0 : actions.length);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(total - 1, a + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!q.trim()) { if (actions[active]) { onClose(); actions[active].run(); } return; }
      if (results[active]) go(results[active]);
    }
  };

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('.palette-item.active');
    el?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  let lastType = '';
  return (
    <Modal title="Search LittleHome" onClose={onClose} size="lg">
      <div style={{ margin: '-16px -20px 0' }}>
        <div className="row" style={{ padding: '0 12px' }}>
          <Search size={18} style={{ color: 'var(--faint)' }} />
          <input
            ref={inputRef}
            className="palette-input"
            style={{ borderBottom: 0 }}
            placeholder="Search entries, notes, goals, people…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            aria-label="Search"
          />
        </div>
        <div className="palette-results" ref={listRef}>
          {!q.trim() && (
            <>
              <div className="palette-group-label">Jump to</div>
              {actions.map((a, i) => (
                <button key={a.label} type="button" className={`palette-item ${active === i ? 'active' : ''}`} onMouseEnter={() => setActive(i)} onClick={() => { onClose(); a.run(); }}>
                  <span className="palette-type"><Search size={14} /></span>
                  <span className="pt">{a.label}</span>
                </button>
              ))}
              <p className="small muted" style={{ padding: '10px 10px 4px' }}>Type to search across every module.</p>
            </>
          )}
          {q.trim() && loading && <div className="small muted" style={{ padding: 12 }}>Searching…</div>}
          {q.trim() && !loading && results.length === 0 && <div className="small muted" style={{ padding: 12 }}>No matches for “{q.trim()}”.</div>}
          {q.trim() && results.map((r, i) => {
            const showLabel = r.type !== lastType;
            lastType = r.type;
            return (
              <div key={`${r.type}:${r.id}`}>
                {showLabel && <div className="palette-group-label">{TYPE_LABELS[r.type] ?? r.type}</div>}
                <button
                  type="button"
                  className={`palette-item ${active === i ? 'active' : ''}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(r)}
                >
                  <span className="palette-type">{TYPE_ICON[r.type] ?? <Search size={14} />}</span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span className="pt truncate" style={{ display: 'block' }}>{r.title}</span>
                    <span className="ps truncate" style={{ display: 'block' }}>{r.snippet || r.subtitle || ''}</span>
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
