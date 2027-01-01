import { useEffect, useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { api } from './api';
import {
  Modal, Field, Loading, ErrorBanner, LinksEditor, AttachmentsEditor, DeleteButton, type LinkView, type AttachmentView,
} from './ui';
import { useToast } from './toast';
import { friendlyError } from './utils';

interface SubtaskDraft { title: string; completed: boolean }

export function TaskModal({ taskId, presetProjectId, onClose, onSaved }: {
  taskId?: string | null;
  presetProjectId?: string | null;
  onClose: () => void;
  onSaved: (item: any | null) => void;
}) {
  const { toast } = useToast();
  const isEdit = !!taskId;
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState(presetProjectId ?? '');
  const [status, setStatus] = useState('todo');
  const [priority, setPriority] = useState('medium');
  const [dueDate, setDueDate] = useState('');
  const [subtasks, setSubtasks] = useState<SubtaskDraft[]>([]);
  const [newSubtask, setNewSubtask] = useState('');
  const [links, setLinks] = useState<LinkView[]>([]);
  const [attachments, setAttachments] = useState<AttachmentView[]>([]);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<{ items: any[] }>('/api/projects?includeArchived=1').then((r) => setProjects(r.items)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!taskId) return;
    let cancelled = false;
    setLoading(true);
    api<{ item: any }>(`/api/tasks/${taskId}`)
      .then(({ item }) => {
        if (cancelled) return;
        setTitle(item.title);
        setDescription(item.description);
        setProjectId(item.projectId ?? '');
        setStatus(item.status);
        setPriority(item.priority);
        setDueDate(item.dueDate ?? '');
        setSubtasks(item.subtasks.map((s: any) => ({ title: s.title, completed: s.completed })));
        setLinks(item.links);
        setAttachments(item.attachments);
        setLoadError(null);
      })
      .catch((err) => { if (!cancelled) setLoadError(friendlyError(err)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [taskId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { toast('Give the task a title', { error: true }); return; }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description,
        projectId: projectId || null,
        status,
        priority,
        dueDate: dueDate || null,
        subtasks: subtasks.filter((s) => s.title.trim()).map((s) => ({ title: s.title.trim(), completed: s.completed })),
        ...(isEdit ? { links: links.map((l) => ({ type: l.item.type, id: l.item.id, kind: l.kind })) } : {}),
      };
      const res = isEdit
        ? await api<{ item: any }>(`/api/tasks/${taskId}`, { method: 'PATCH', body: payload })
        : await api<{ item: any }>('/api/tasks', { body: payload });
      toast(isEdit ? 'Task updated' : 'Task added');
      window.dispatchEvent(new Event('lh:refresh'));
      onSaved(res.item);
      onClose();
    } catch (err) {
      toast(friendlyError(err), { error: true });
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = () => setStatus((s) => (s === 'done' ? 'todo' : 'done'));

  return (
    <Modal
      title={isEdit ? 'Edit task' : 'New task'}
      onClose={onClose}
      size="lg"
      footer={isEdit ? (
        <>
          <DeleteButton
            label="Delete task"
            onConfirm={async () => {
              try {
                await api(`/api/tasks/${taskId}`, { method: 'DELETE' });
                toast('Task deleted');
                window.dispatchEvent(new Event('lh:refresh'));
                onSaved(null);
                onClose();
              } catch (err) { toast(friendlyError(err), { error: true }); }
            }}
          />
          <div className="grow" />
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" form="task-form" className="btn" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
        </>
      ) : (
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" form="task-form" className="btn" disabled={saving}>{saving ? 'Saving…' : 'Add task'}</button>
        </>
      )}
    >
      {loading ? <Loading /> : loadError ? <ErrorBanner message={loadError} /> : (
        <form id="task-form" onSubmit={(e) => void submit(e)}>
          <Field label="Task">
            <div className="row">
              {isEdit && (
                <button type="button" className={`task-check ${status === 'done' ? 'done' : ''}`} style={{ width: 22, height: 22 }} aria-label={status === 'done' ? 'Mark as not done' : 'Mark as done'} onClick={toggleStatus}>
                  {status === 'done' && <Check size={14} />}
                </button>
              )}
              <input className="input" autoFocus={!isEdit} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing?" required />
            </div>
          </Field>
          <Field label="Notes"><textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Details, links, context…" /></Field>
          <div className="form-row-3">
            <Field label="Project">
              <select className="select" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">No project</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="todo">To do</option><option value="in_progress">In progress</option><option value="done">Done</option>
              </select>
            </Field>
            <Field label="Priority">
              <select className="select" value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
              </select>
            </Field>
          </div>
          <Field label="Due date"><input type="date" className="input" style={{ maxWidth: 200 }} value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>

          <div className="field">
            <span className="label">Subtasks</span>
            {subtasks.map((s, i) => (
              <div className="row mb-1" key={i}>
                <button type="button" className={`task-check ${s.completed ? 'done' : ''}`} aria-label={s.completed ? `Mark ${s.title} not done` : `Complete ${s.title}`} onClick={() => setSubtasks((list) => list.map((x, j) => (j === i ? { ...x, completed: !x.completed } : x)))}>
                  {s.completed && <Check size={12} />}
                </button>
                <input className="input" value={s.title} onChange={(e) => setSubtasks((list) => list.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} aria-label={`Subtask ${i + 1}`} />
                <button type="button" className="icon-btn" aria-label="Remove subtask" onClick={() => setSubtasks((list) => list.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              </div>
            ))}
            <div className="row">
              <input
                className="input" value={newSubtask} placeholder="Add a subtask…"
                onChange={(e) => setNewSubtask(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (newSubtask.trim()) { setSubtasks((l) => [...l, { title: newSubtask.trim(), completed: false }]); setNewSubtask(''); } } }}
                aria-label="New subtask"
              />
              <button type="button" className="btn btn-outline btn-sm" onClick={() => { if (newSubtask.trim()) { setSubtasks((l) => [...l, { title: newSubtask.trim(), completed: false }]); setNewSubtask(''); } }}><Plus size={14} /> Add</button>
            </div>
          </div>

          {isEdit && taskId && (
            <>
              <div className="divider" />
              <LinksEditor type="task" id={taskId} links={links} onChange={setLinks} allowTypes={['goal', 'project', 'note', 'journal', 'calendar']} />
              <div className="divider" />
              <AttachmentsEditor itemType="task" itemId={taskId} attachments={attachments} onChange={setAttachments} label="Attachments" />
            </>
          )}
        </form>
      )}
    </Modal>
  );
}
