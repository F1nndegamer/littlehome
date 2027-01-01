import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  FolderKanban, Plus, ArrowLeft, Check, Pencil, Archive, ArchiveRestore, CalendarDays, LayoutList, Columns3,
} from 'lucide-react';
import { api, qs } from '../api';
import { useFetch, formatDate, todayKey, dueClass, friendlyError } from '../utils';
import {
  PageHeader, EmptyState, Loading, ErrorBanner, Modal, Field, LinksEditor, AttachmentsEditor, Progress,
  DeleteButton, TagInput, type LinkView, type AttachmentView,
} from '../ui';
import { useToast } from '../toast';
import { TaskModal } from '../TaskModal';
import { ProjectTimePanel } from '../focusShared';

const COLORS = ['sage', 'forest', 'moss', 'clay', 'wood', 'stone', 'gold', 'plum'];
const STATUS_LABEL: Record<string, string> = { active: 'Active', paused: 'Paused', completed: 'Completed' };
const TASK_COLUMNS = [
  { key: 'todo', label: 'To do' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'done', label: 'Done' },
];

export function ProjectForm({ project, onClose, onSaved }: { project?: any; onClose: () => void; onSaved: (item: any) => void }) {
  const { toast } = useToast();
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [color, setColor] = useState(project?.color ?? 'sage');
  const [status, setStatus] = useState(project?.status ?? 'active');
  const [startDate, setStartDate] = useState(project?.startDate ?? '');
  const [dueDate, setDueDate] = useState(project?.dueDate ?? '');
  const [tags, setTags] = useState<string[]>(project?.tags ?? []);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { toast('Give the project a name', { error: true }); return; }
    setSaving(true);
    const payload = { name: name.trim(), description, color, status, startDate: startDate || null, dueDate: dueDate || null, tags };
    try {
      const res = project
        ? await api<{ item: any }>(`/api/projects/${project.id}`, { method: 'PATCH', body: payload })
        : await api<{ item: any }>('/api/projects', { body: payload });
      toast(project ? 'Project updated' : 'Project created');
      window.dispatchEvent(new Event('lh:refresh'));
      onSaved(res.item);
      onClose();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(false); }
  };

  return (
    <Modal title={project ? 'Edit project' : 'New project'} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)}>
        <Field label="Name"><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Renovate the garden shed" required /></Field>
        <Field label="Description"><textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this project about?" /></Field>
        <Field label="Colour">
          <div className="row" style={{ gap: 6 }}>
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} className={`cs-${c}`} style={{ width: 26, height: 26, borderRadius: '50%', border: color === c ? '2px solid var(--text)' : '2px solid transparent', outlineOffset: 2 }} />
            ))}
          </div>
        </Field>
        <div className="form-row-3">
          <Field label="Status">
            <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option>
            </select>
          </Field>
          <Field label="Start date"><input type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field>
          <Field label="Due date"><input type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
        </div>
        <Field label="Tags"><TagInput value={tags} onChange={setTags} /></Field>
        <div className="row mt-3" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={saving}>{saving ? 'Saving…' : project ? 'Save changes' : 'Create project'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ProjectsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState('active');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [q, setQ] = useState('');
  const [formOpen, setFormOpen] = useState(params.get('new') === '1');
  const list = useFetch<{ items: any[] }>(`/api/projects${qs({ status: status === 'archived' ? '' : status, archived: status === 'archived' ? 'only' : undefined, includeArchived: includeArchived || status === 'archived' ? 1 : undefined })}`);

  useEffect(() => {
    if (params.get('new') === '1') {
      setFormOpen(true);
      const next = new URLSearchParams(params); next.delete('new'); setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items = (list.data?.items ?? []).filter((p) => q.trim() ? `${p.name} ${p.description}`.toLowerCase().includes(q.trim().toLowerCase()) : true);

  return (
    <div className="page">
      <PageHeader title="Projects" subtitle="Things you are building, one task at a time." actions={<button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> New project</button>} />
      <div className="row wrap mb-3" style={{ gap: 10 }}>
        <div className="btn-group">
          {[
            { k: 'active', l: 'Active' }, { k: 'paused', l: 'Paused' }, { k: 'completed', l: 'Completed' }, { k: 'archived', l: 'Archived' },
          ].map((t) => (
            <button key={t.k} type="button" className={status === t.k ? 'active' : ''} onClick={() => { setStatus(t.k); setIncludeArchived(t.k === 'archived'); }}>{t.l}</button>
          ))}
        </div>
        <input className="input" style={{ width: 220 }} placeholder="Search projects…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search projects" />
      </div>

      {list.loading && !list.data ? <Loading /> : list.error ? <ErrorBanner message={list.error} onRetry={list.reload} /> : items.length === 0 ? (
        <EmptyState icon={<FolderKanban size={22} />} title={q ? 'No projects match' : status === 'archived' ? 'No archived projects' : 'No projects yet'} text={q ? 'Try another search.' : 'Projects hold your tasks. Start with something you are working on now.'} action={!q && status !== 'archived' ? <button type="button" className="btn" onClick={() => setFormOpen(true)}><Plus size={15} /> Start a project</button> : undefined} />
      ) : (
        <div className="grid grid-auto">
          {items.map((p) => (
            <Link key={p.id} to={`/projects/${p.id}`} className="card card-hover" style={{ color: 'inherit', textDecoration: 'none', display: 'flex', gap: 12 }}>
              <span className={`color-stripe cs-${p.color}`} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row-between mb-1">
                  <h3 className="truncate" style={{ fontSize: '1.05rem' }}>{p.name}</h3>
                  <span className="chip">{STATUS_LABEL[p.status]}</span>
                </div>
                {p.description && <p className="small muted clamp-2 mb-2">{p.description}</p>}
                <Progress value={p.taskCounts.progress} className="sm" />
                <div className="row-between small muted mt-1">
                  <span>{p.taskCounts.done} of {p.taskCounts.total} tasks done</span>
                  {p.dueDate && <span className={`row ${dueClass(p.dueDate)}`} style={{ gap: 4 }}><CalendarDays size={12} /> {formatDate(p.dueDate)}</span>}
                </div>
                {p.tags.length > 0 && <div className="tags mt-2">{p.tags.map((t: string) => <span className="tag" key={t}>{t}</span>)}</div>}
              </div>
            </Link>
          ))}
        </div>
      )}

      {formOpen && <ProjectForm onClose={() => setFormOpen(false)} onSaved={(item) => { list.reload(); navigate(`/projects/${item.id}`); }} />}
    </div>
  );
}

export function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { data, loading, error, reload } = useFetch<{ item: any }>(id ? `/api/projects/${id}` : null);
  const [view, setView] = useState<'list' | 'board'>('list');
  const [quickTitle, setQuickTitle] = useState('');
  const [editing, setEditing] = useState(false);
  const [taskModal, setTaskModal] = useState<{ taskId?: string } | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const project = data?.item;

  const refresh = () => { reload(); window.dispatchEvent(new Event('lh:refresh')); };

  const addQuick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim() || !id) return;
    try {
      await api('/api/tasks', { body: { title: quickTitle.trim(), projectId: id } });
      setQuickTitle('');
      refresh();
      toast('Task added');
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const toggleTask = async (task: any) => {
    try {
      await api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { status: task.status === 'done' ? 'todo' : 'done' } });
      refresh();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const moveTask = async (task: any, status: string) => {
    try {
      await api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { status } });
      refresh();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const setStatus = async (status: string) => {
    try {
      await api(`/api/projects/${id}`, { method: 'PATCH', body: { status } });
      refresh();
      toast(`Project marked ${STATUS_LABEL[status].toLowerCase()}`);
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const archive = async () => {
    try {
      await api(`/api/projects/${id}/archive`, { body: { archived: !project.archivedAt } });
      refresh();
      toast(project.archivedAt ? 'Project restored' : 'Project archived');
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const addTaskInColumn = async (col: string) => {
    if (!newTaskTitle.trim()) return;
    try {
      await api('/api/tasks', { body: { title: newTaskTitle.trim(), projectId: id, status: col } });
      setNewTaskTitle('');
      refresh();
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const grouped = useMemo(() => {
    const tasks = project?.tasks ?? [];
    return Object.fromEntries(TASK_COLUMNS.map((c) => [c.key, tasks.filter((t: any) => t.status === c.key)]));
  }, [project]);

  if (loading && !data) return <div className="page"><Loading /></div>;
  if (error || !project) return <div className="page"><ErrorBanner message={error ?? 'Project not found'} /><Link to="/projects" className="btn btn-outline mt-3"><ArrowLeft size={15} /> Back to projects</Link></div>;

  return (
    <div className="page">
      <Link to="/projects" className="btn btn-ghost btn-sm mb-2"><ArrowLeft size={15} /> Projects</Link>
      <div className="page-header">
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="row wrap mb-1" style={{ gap: 6 }}>
            <span className={`badge-dot cs-${project.color}`} style={{ width: 10, height: 10, background: `var(--${({ sage: 'sage', forest: 'forest', moss: 'moss', clay: 'clay', wood: 'wood', stone: 'stone', gold: 'gold', plum: 'plum' } as Record<string, string>)[project.color] ?? 'sage'})` }} />
            <span className="chip">{STATUS_LABEL[project.status]}</span>
            {project.archivedAt && <span className="chip chip-wood">Archived</span>}
            {project.tags.map((t: string) => <span className="tag" key={t}>{t}</span>)}
          </div>
          <h1>{project.name}</h1>
          {project.description && <p className="subtitle pre-wrap" style={{ marginTop: 6 }}>{project.description}</p>}
        </div>
        <div className="page-actions">
          <select className="select" style={{ width: 'auto' }} value={project.status} onChange={(e) => void setStatus(e.target.value)} aria-label="Project status">
            <option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option>
          </select>
          <button type="button" className="btn btn-outline" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>
          <button type="button" className="btn btn-outline" onClick={() => void archive()}>{project.archivedAt ? <ArchiveRestore size={14} /> : <Archive size={14} />} {project.archivedAt ? 'Restore' : 'Archive'}</button>
          <DeleteButton
            label="Delete"
            onConfirm={async () => {
              try {
                await api(`/api/projects/${id}`, { method: 'DELETE' });
                toast('Project deleted — its tasks were kept without a project');
                window.dispatchEvent(new Event('lh:refresh'));
                navigate('/projects');
              } catch (err) { toast(friendlyError(err), { error: true }); }
            }}
          />
        </div>
      </div>

      <div className="card mb-3">
        <div className="row-between mb-1"><span className="label">Progress</span><span className="strong mono">{project.taskCounts.progress}% · {project.taskCounts.done}/{project.taskCounts.total} tasks</span></div>
        <Progress value={project.taskCounts.progress} />
        <div className="row wrap small muted mt-2" style={{ gap: 14 }}>
          {project.startDate && <span>Started {formatDate(project.startDate)}</span>}
          {project.dueDate && <span className={dueClass(project.dueDate)} style={{ fontWeight: 600 }}>Due {formatDate(project.dueDate)}</span>}
          {project.completedAt && <span>Completed</span>}
        </div>
      </div>

      <ProjectTimePanel projectId={project.id} />

      <div className="card mb-3">
        <LinksEditor type="project" id={project.id} links={project.links as LinkView[]} onChange={reload} allowTypes={['goal', 'journal', 'note', 'memory', 'book', 'habit']} label="Linked goals, journal entries and more" />
      </div>

      <div className="section-title">
        <h2>Tasks</h2>
        <div className="row wrap" style={{ gap: 8 }}>
          {view === 'board' && <input className="input" style={{ width: 200 }} placeholder="Quick task for…" value={newTaskTitle} onChange={(e) => setNewTaskTitle(e.target.value)} aria-label="Quick task for board" />}
          <div className="btn-group">
            <button type="button" className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}><LayoutList size={13} style={{ verticalAlign: -2, marginRight: 4 }} />List</button>
            <button type="button" className={view === 'board' ? 'active' : ''} onClick={() => setView('board')}><Columns3 size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Board</button>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setTaskModal({})}><Plus size={14} /> Task with details</button>
        </div>
      </div>

      {view === 'list' ? (
        <div className="card">
          <form className="row mb-2" onSubmit={(e) => void addQuick(e)}>
            <input className="input" placeholder="Add a task and press Enter…" value={quickTitle} onChange={(e) => setQuickTitle(e.target.value)} aria-label="Quick add task" />
            <button type="submit" className="btn" disabled={!quickTitle.trim()}><Plus size={14} /> Add</button>
          </form>
          {project.tasks.length === 0 ? <p className="small muted center" style={{ padding: 16 }}>No tasks yet. Add the first small step above.</p> : TASK_COLUMNS.map((col) => {
            const list = grouped[col.key] ?? [];
            if (list.length === 0) return null;
            return (
              <div key={col.key} style={{ marginBottom: 12 }}>
                <div className="xs strong muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>{col.label} · {list.length}</div>
                {list.map((t: any) => (
                  <div className="list-row" key={t.id}>
                    <button type="button" className={`task-check ${t.status === 'done' ? 'done' : ''}`} aria-label={t.status === 'done' ? `Reopen ${t.title}` : `Complete ${t.title}`} onClick={() => void toggleTask(t)}>
                      {t.status === 'done' && <Check size={13} />}
                    </button>
                    <button type="button" className={`grow truncate ${t.status === 'done' ? 'task-done-title' : ''}`} style={{ border: 0, background: 'transparent', textAlign: 'left', padding: 0, fontWeight: 500 }} onClick={() => setTaskModal({ taskId: t.id })}>
                      {t.title}
                    </button>
                    {t.subtasks.length > 0 && <span className="xs muted">{t.subtasks.filter((s: any) => s.completed).length}/{t.subtasks.length}</span>}
                    {t.priority === 'high' && t.status !== 'done' && <span className="chip chip-clay">High</span>}
                    {t.dueDate && <span className={`xs mono ${dueClass(t.dueDate)}`} style={{ flexShrink: 0 }}>{formatDate(t.dueDate, 'short')}</span>}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="kanban">
          {TASK_COLUMNS.map((col) => {
            const list = grouped[col.key] ?? [];
            return (
              <div className="kanban-col" key={col.key}>
                <h4>{col.label} <span className="pill-soft">{list.length}</span></h4>
                <form className="row mb-2" onSubmit={(e) => { e.preventDefault(); void addTaskInColumn(col.key); }}>
                  <input className="input" placeholder="Add task…" value={newTaskTitle} onChange={(e) => setNewTaskTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void addTaskInColumn(col.key); } }} aria-label={`Add task to ${col.label}`} />
                </form>
                {list.map((t: any) => (
                  <div className="kanban-card" key={t.id}>
                    <div className="row" style={{ alignItems: 'flex-start', gap: 7 }}>
                      <button type="button" className={`task-check ${t.status === 'done' ? 'done' : ''}`} aria-label={t.status === 'done' ? `Reopen ${t.title}` : `Complete ${t.title}`} onClick={() => void toggleTask(t)}>
                        {t.status === 'done' && <Check size={12} />}
                      </button>
                      <span className={`ttl grow ${t.status === 'done' ? 'task-done-title' : ''}`} role="button" tabIndex={0} onClick={() => setTaskModal({ taskId: t.id })} onKeyDown={(e) => { if (e.key === 'Enter') setTaskModal({ taskId: t.id }); }}>{t.title}</span>
                    </div>
                    <div className="row wrap mt-1" style={{ gap: 4 }}>
                      {t.dueDate && <span className={`xs mono ${dueClass(t.dueDate)}`}>{formatDate(t.dueDate, 'short')}</span>}
                      {t.priority === 'high' && <span className="chip chip-clay">High</span>}
                    </div>
                    <div className="kc-move">
                      {TASK_COLUMNS.filter((c) => c.key !== col.key).map((c) => (
                        <button key={c.key} type="button" className="btn btn-ghost btn-sm" style={{ fontSize: '0.72rem', padding: '3px 6px' }} onClick={() => void moveTask(t, c.key)}>→ {c.label}</button>
                      ))}
                    </div>
                  </div>
                ))}
                {list.length === 0 && <p className="xs muted center" style={{ padding: '8px 0' }}>Nothing here.</p>}
              </div>
            );
          })}
        </div>
      )}

      {editing && <ProjectForm project={project} onClose={() => setEditing(false)} onSaved={refresh} />}
      {taskModal && (
        <TaskModal
          taskId={taskModal.taskId}
          presetProjectId={project.id}
          onClose={() => setTaskModal(null)}
          onSaved={() => refresh()}
        />
      )}
      <div className="mt-4">
        <AttachmentsEditor itemType="project" itemId={project.id} attachments={project.attachments as AttachmentView[]} onChange={reload} label="Project files" />
      </div>
    </div>
  );
}

export { todayKey };
