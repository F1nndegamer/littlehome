import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, CheckSquare, Plus, Trash2 } from 'lucide-react';
import { api } from '../api';
import { useFetch, useDebounced, formatDate, todayKey, dueClass, friendlyError } from '../utils';
import { PageHeader, EmptyState, Loading, ErrorBanner, SearchInput, useConfirm } from '../ui';
import { useToast } from '../toast';
import { TaskModal } from '../TaskModal';

export function TasksPage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('open');
  const { toast } = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('open');
  const [priority, setPriority] = useState('all');
  const [projectId, setProjectId] = useState('');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickDue, setQuickDue] = useState('');
  const dq = useDebounced(q, 200);
  const tasks = useFetch<{ items: any[] }>(`/api/tasks?limit=1000${dq ? `&q=${encodeURIComponent(dq)}` : ''}`);
  const projects = useFetch<{ items: any[] }>('/api/projects?includeArchived=1');

  const projectMap = useMemo(() => new Map((projects.data?.items ?? []).map((p: any) => [p.id, p.name])), [projects.data]);
  const items = useMemo(() => (tasks.data?.items ?? []).filter((t: any) => {
    if (status === 'open' && t.status === 'done') return false;
    if (status === 'done' && t.status !== 'done') return false;
    if (status === 'overdue' && !(t.status !== 'done' && t.dueDate && t.dueDate < todayKey())) return false;
    if (status === 'today' && !(t.status !== 'done' && t.dueDate && t.dueDate <= todayKey())) return false;
    if (priority !== 'all' && t.priority !== priority) return false;
    if (projectId === 'none' && t.projectId) return false;
    if (projectId && projectId !== 'none' && t.projectId !== projectId) return false;
    return true;
  }), [tasks.data, status, priority, projectId]);

  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('open', id); else next.delete('open');
    setParams(next, { replace: true });
  };

  const toggle = async (t: any) => {
    try {
      await api(`/api/tasks/${t.id}`, { method: 'PATCH', body: { status: t.status === 'done' ? 'todo' : 'done' } });
      tasks.reload();
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const quickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    try {
      await api('/api/tasks', { body: { title: quickTitle.trim(), dueDate: quickDue || null, projectId: projectId && projectId !== 'none' ? projectId : null } });
      setQuickTitle(''); setQuickDue('');
      tasks.reload();
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const remove = async (t: any) => {
    const ok = await confirm({ title: 'Delete task?', message: `“${t.title}” will be removed.`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    try {
      await api(`/api/tasks/${t.id}`, { method: 'DELETE' });
      tasks.reload();
      window.dispatchEvent(new Event('lh:refresh'));
      toast('Task deleted');
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const openCount = (tasks.data?.items ?? []).filter((t: any) => t.status !== 'done').length;

  return (
    <div className="page page-narrow">
      <PageHeader title="Tasks" subtitle={`${openCount} open task${openCount === 1 ? '' : 's'} across all projects.`} actions={<button type="button" className="btn" onClick={() => setOpen('new')}><Plus size={15} /> New task</button>} />

      <form className="card row wrap mb-3" style={{ gap: 8 }} onSubmit={(e) => void quickAdd(e)}>
        <input className="input grow" style={{ minWidth: 200 }} placeholder="Quick add a task and press Enter…" value={quickTitle} onChange={(e) => setQuickTitle(e.target.value)} aria-label="Quick add task" />
        <input type="date" className="input" style={{ width: 'auto' }} value={quickDue} onChange={(e) => setQuickDue(e.target.value)} aria-label="Due date" />
        <button type="submit" className="btn" disabled={!quickTitle.trim()}><Plus size={14} /> Add</button>
      </form>

      <div className="row wrap mb-3" style={{ gap: 8 }}>
        <div className="btn-group">
          {[{ k: 'open', l: 'Open' }, { k: 'today', l: 'Due & overdue' }, { k: 'overdue', l: 'Overdue' }, { k: 'done', l: 'Done' }, { k: 'all', l: 'All' }].map((s) => (
            <button key={s.k} type="button" className={status === s.k ? 'active' : ''} onClick={() => setStatus(s.k)}>{s.l}</button>
          ))}
        </div>
        <select className="select" style={{ width: 'auto' }} value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter by priority">
          <option value="all">Any priority</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
        </select>
        <select className="select" style={{ width: 'auto', maxWidth: 180 }} value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Filter by project">
          <option value="">All projects</option>
          <option value="none">No project</option>
          {(projects.data?.items ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <div className="grow" />
        <SearchInput value={q} onChange={setQ} placeholder="Search tasks…" />
      </div>

      {tasks.loading && !tasks.data ? <Loading /> : tasks.error ? <ErrorBanner message={tasks.error} onRetry={tasks.reload} /> : items.length === 0 ? (
        <EmptyState icon={<CheckSquare size={22} />} title="No tasks here" text={status === 'done' ? 'Nothing completed yet in this view.' : 'Add a task above or try a different filter.'} />
      ) : (
        <div className="card">
          {items.map((t: any) => (
            <div className="list-row" key={t.id}>
              <button type="button" className={`task-check ${t.status === 'done' ? 'done' : ''}`} aria-label={t.status === 'done' ? `Reopen ${t.title}` : `Complete ${t.title}`} onClick={() => void toggle(t)}>
                {t.status === 'done' && <Check size={13} />}
              </button>
              <button
                type="button"
                className={`grow truncate ${t.status === 'done' ? 'task-done-title' : ''}`}
                style={{ border: 0, background: 'transparent', textAlign: 'left', padding: 0, fontWeight: 500 }}
                onClick={() => setOpen(t.id)}
              >
                {t.title}
              </button>
              <div className="row hide-mobile" style={{ gap: 6 }}>
                {t.projectId && projectMap.get(t.projectId) && <span className="chip">{String(projectMap.get(t.projectId))}</span>}
                {t.status === 'in_progress' && <span className="chip chip-gold">In progress</span>}
                {t.priority === 'high' && t.status !== 'done' && <span className="chip chip-clay">High</span>}
                {t.priority === 'low' && t.status !== 'done' && <span className="chip">Low</span>}
                {t.subtasks.length > 0 && <span className="xs muted">{t.subtasks.filter((s: any) => s.completed).length}/{t.subtasks.length}</span>}
                {t.dueDate && <span className={`xs mono ${t.status === 'done' ? 'muted' : dueClass(t.dueDate)}`}>{formatDate(t.dueDate, 'short')}</span>}
              </div>
              <button type="button" className="icon-btn sm" aria-label={`Delete ${t.title}`} onClick={() => void remove(t)}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      )}

      {openId === 'new' && <TaskModal presetProjectId={projectId && projectId !== 'none' ? projectId : null} onClose={() => setOpen(null)} onSaved={() => tasks.reload()} />}
      {openId && openId !== 'new' && <TaskModal taskId={openId} onClose={() => setOpen(null)} onSaved={() => tasks.reload()} />}
    </div>
  );
}
