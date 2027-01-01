import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarPlus, CheckSquare, Lightbulb, NotebookPen, NotebookText, Sparkles, Target, Image as ImageIcon, ArrowLeft,
} from 'lucide-react';
import { api } from './api';
import { Modal, Field } from './ui';
import { useToast } from './toast';
import { todayKey, friendlyError } from './utils';

type Kind = 'journal' | 'task' | 'idea' | 'note' | 'memory' | 'achievement' | 'event' | 'goal';

const KINDS: { kind: Kind; label: string; icon: React.ReactNode; hint: string }[] = [
  { kind: 'journal', label: 'Journal entry', icon: <NotebookPen size={18} />, hint: 'Write freely' },
  { kind: 'task', label: 'Task', icon: <CheckSquare size={18} />, hint: 'Something to do' },
  { kind: 'idea', label: 'Idea', icon: <Lightbulb size={18} />, hint: 'Quick thought' },
  { kind: 'note', label: 'Note', icon: <NotebookText size={18} />, hint: 'Knowledge base' },
  { kind: 'memory', label: 'Memory', icon: <ImageIcon size={18} />, hint: 'Life moment' },
  { kind: 'achievement', label: 'Achievement', icon: <Sparkles size={18} />, hint: 'Something done' },
  { kind: 'event', label: 'Event', icon: <CalendarPlus size={18} />, hint: 'In your calendar' },
  { kind: 'goal', label: 'Goal', icon: <Target size={18} />, hint: 'A direction' },
];

export function QuickCapture({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [kind, setKind] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [calWritable, setCalWritable] = useState<boolean | null>(null);

  useEffect(() => {
    if (!open) { setKind(null); setForm({}); setBusy(false); }
  }, [open]);

  useEffect(() => {
    if (!open || kind !== 'task') return;
    api<{ items: any[] }>('/api/projects?status=active').then((r) => setProjects(r.items)).catch(() => setProjects([]));
  }, [open, kind]);

  useEffect(() => {
    if (!open || kind !== 'event') return;
    api<{ writable: boolean }>('/api/calendar/status').then((r) => setCalWritable(r.writable)).catch(() => setCalWritable(false));
  }, [open, kind]);

  if (!open) return null;
  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const close = () => { setKind(null); setForm({}); onClose(); };

  const pick = (k: Kind) => {
    if (k === 'journal') { close(); navigate('/journal/new'); return; }
    if (k === 'note') { close(); navigate('/notes/new'); return; }
    setForm({ date: todayKey() });
    setKind(k);
  };

  const refresh = () => window.dispatchEvent(new Event('lh:refresh'));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kind) return;
    setBusy(true);
    try {
      if (kind === 'task') {
        if (!form.title?.trim()) throw new Error('Give the task a title');
        const res = await api<{ item: any }>('/api/tasks', {
          body: { title: form.title, dueDate: form.dueDate || null, priority: form.priority || 'medium', projectId: form.projectId || null },
        });
        toast('Task added', { action: { label: 'Open', onClick: () => navigate(`/tasks?open=${res.item.id}`) } });
      } else if (kind === 'idea') {
        if (!form.content?.trim() && !form.title?.trim()) throw new Error('Write your idea first');
        const res = await api<{ item: any }>('/api/notes', {
          body: { title: form.title?.trim() || form.content.trim().split('\n')[0].slice(0, 80) || 'Idea', content: form.content || form.title, category: 'idea', tags: ['idea'] },
        });
        toast('Idea saved as a note', { action: { label: 'Open', onClick: () => navigate(`/notes/${res.item.id}`) } });
      } else if (kind === 'memory') {
        if (!form.title?.trim()) throw new Error('Give the memory a title');
        const res = await api<{ item: any }>('/api/memories', {
          body: { title: form.title, date: form.date || todayKey(), location: form.location || '', description: form.description || '' },
        });
        toast('Memory saved', { action: { label: 'Open', onClick: () => navigate(`/memories?open=${res.item.id}`) } });
      } else if (kind === 'achievement') {
        if (!form.title?.trim()) throw new Error('Give the achievement a title');
        const res = await api<{ item: any }>('/api/achievements', {
          body: { title: form.title, date: form.date || todayKey(), category: form.category || '', description: form.description || '' },
        });
        toast('Achievement recorded', { action: { label: 'Open', onClick: () => navigate(`/achievements?open=${res.item.id}`) } });
      } else if (kind === 'goal') {
        if (!form.title?.trim()) throw new Error('Give the goal a title');
        const type = form.type || 'short';
        const res = await api<{ item: any }>('/api/goals', {
          body: { title: form.title, type, targetDate: form.targetDate || null, progressMode: 'manual', description: form.description || '' },
        });
        toast('Goal created', { action: { label: 'Open', onClick: () => navigate(`/goals?open=${res.item.id}`) } });
      } else if (kind === 'event') {
        if (!form.title?.trim()) throw new Error('Give the event a title');
        if (!form.start || !form.end) throw new Error('Pick a start and end time');
        await api('/api/calendar/events', {
          body: { title: form.title, start: new Date(form.start).toISOString(), end: new Date(form.end).toISOString(), category: form.category || '' },
        });
        toast('Event added to your calendar');
      }
      refresh();
      setKind(null);
      setForm({});
      onClose();
    } catch (err) {
      toast(friendlyError(err), { error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={kind ? `New ${KINDS.find((k) => k.kind === kind)?.label.toLowerCase()}` : 'Quick capture'} onClose={close} size={kind ? '' : 'lg'}>
      {!kind ? (
        <>
          <p className="muted mb-2">Capture something quickly. You can add details later.</p>
          <div className="capture-grid">
            {KINDS.map((k) => (
              <button key={k.kind} type="button" className="capture-type" onClick={() => pick(k.kind)}>
                <span className="cap-icon">{k.icon}</span>
                {k.label}
                <span className="xs faint" style={{ fontWeight: 400 }}>{k.hint}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <form onSubmit={(e) => void submit(e)}>
          <button type="button" className="btn btn-ghost btn-sm mb-2" onClick={() => { setKind(null); setForm({}); }}><ArrowLeft size={14} /> All types</button>
          {kind === 'task' && (
            <>
              <Field label="Task" htmlFor="qc-title"><input id="qc-title" className="input" autoFocus value={form.title ?? ''} onChange={(e) => set('title', e.target.value)} placeholder="What needs doing?" required /></Field>
              <div className="form-row">
                <Field label="Due date"><input type="date" className="input" value={form.dueDate ?? ''} onChange={(e) => set('dueDate', e.target.value)} /></Field>
                <Field label="Priority">
                  <select className="select" value={form.priority ?? 'medium'} onChange={(e) => set('priority', e.target.value)}>
                    <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
                  </select>
                </Field>
              </div>
              <Field label="Project">
                <select className="select" value={form.projectId ?? ''} onChange={(e) => set('projectId', e.target.value)}>
                  <option value="">No project</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
            </>
          )}
          {kind === 'idea' && (
            <>
              <Field label="Idea"><input className="input" autoFocus value={form.title ?? ''} onChange={(e) => set('title', e.target.value)} placeholder="A short title (optional)" /></Field>
              <Field label="Thoughts"><textarea className="textarea" value={form.content ?? ''} onChange={(e) => set('content', e.target.value)} placeholder="Write it down…" /></Field>
            </>
          )}
          {kind === 'memory' && (
            <>
              <Field label="Title"><input className="input" autoFocus value={form.title ?? ''} onChange={(e) => set('title', e.target.value)} placeholder="What happened?" required /></Field>
              <div className="form-row">
                <Field label="Date"><input type="date" className="input" value={form.date ?? todayKey()} onChange={(e) => set('date', e.target.value)} /></Field>
                <Field label="Location"><input className="input" value={form.location ?? ''} onChange={(e) => set('location', e.target.value)} placeholder="Where?" /></Field>
              </div>
              <Field label="Description"><textarea className="textarea" value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} placeholder="Tell the story…" /></Field>
            </>
          )}
          {kind === 'achievement' && (
            <>
              <Field label="Title"><input className="input" autoFocus value={form.title ?? ''} onChange={(e) => set('title', e.target.value)} placeholder="What did you accomplish?" required /></Field>
              <div className="form-row">
                <Field label="Date"><input type="date" className="input" value={form.date ?? todayKey()} onChange={(e) => set('date', e.target.value)} /></Field>
                <Field label="Category"><input className="input" value={form.category ?? ''} onChange={(e) => set('category', e.target.value)} placeholder="e.g. School, Music" /></Field>
              </div>
              <Field label="Description"><textarea className="textarea" value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} /></Field>
            </>
          )}
          {kind === 'goal' && (
            <>
              <Field label="Goal"><input className="input" autoFocus value={form.title ?? ''} onChange={(e) => set('title', e.target.value)} placeholder="What do you want to achieve?" required /></Field>
              <div className="form-row">
                <Field label="Type">
                  <select className="select" value={form.type ?? 'short'} onChange={(e) => set('type', e.target.value)}>
                    <option value="short">Short-term goal</option><option value="long">Long-term goal</option><option value="monthly">Monthly goal</option><option value="resolution">New Year's resolution</option>
                  </select>
                </Field>
                <Field label="Target date"><input type="date" className="input" value={form.targetDate ?? ''} onChange={(e) => set('targetDate', e.target.value)} /></Field>
              </div>
              <Field label="Why it matters (optional)"><textarea className="textarea" value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} /></Field>
            </>
          )}
          {kind === 'event' && (
            <>
              {calWritable === false && (
                <div className="error-banner mb-2" role="status">
                  <span>Your calendar is connected read-only right now. To add events from LittleHome, set <code className="inline">CALENDAR_APP_PASSWORD</code> on the server. You can still add a task with a due date.</span>
                </div>
              )}
              <Field label="Event title"><input className="input" autoFocus value={form.title ?? ''} onChange={(e) => set('title', e.target.value)} placeholder="What's happening?" required /></Field>
              <div className="form-row">
                <Field label="Starts"><input type="datetime-local" className="input" value={form.start ?? ''} onChange={(e) => set('start', e.target.value)} required /></Field>
                <Field label="Ends"><input type="datetime-local" className="input" value={form.end ?? ''} onChange={(e) => set('end', e.target.value)} required /></Field>
              </div>
              <Field label="Category (optional)"><input className="input" value={form.category ?? ''} onChange={(e) => set('category', e.target.value)} placeholder="e.g. Personal" /></Field>
            </>
          )}
          <div className="row mt-3" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={close}>Cancel</button>
            <button type="submit" className="btn" disabled={busy || (kind === 'event' && calWritable === false)}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function useQuickCapture() {
  const [open, setOpen] = useState(false);
  return { open, setOpen };
}

