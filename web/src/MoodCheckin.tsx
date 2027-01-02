/** One-click quick mood check-in for Home: click a face to save it, one check-in every 15 minutes, editable. */
import { useEffect, useRef, useState } from 'react';
import { Pencil, Smile } from 'lucide-react';
import { api } from './api';
import { useFetch, formatTime, friendlyError } from './utils';
import { Modal, Loading, ErrorBanner, MOOD_EMOJIS } from './ui';
import { useToast } from './toast';

/** The shared five faces from the journal mood picker, with short labels for one-glance clicking. */
const MOOD_LABELS = ['Rough', 'Low', 'Okay', 'Good', 'Great'];
const MOODS = MOOD_EMOJIS.map((emoji, i) => ({ value: i + 1, emoji, label: MOOD_LABELS[i] ?? 'Okay' }));

interface MoodItem {
  id: string;
  mood: number;
  date: string;
  createdAt: string;
  updatedAt: string;
}

interface MoodState {
  date: string;
  today: MoodItem[];
  latest: MoodItem | null;
  canCheckIn: boolean;
  retryAfterSeconds: number;
  cooldownMinutes: number;
}

type MoodResponse = MoodState & { item: MoodItem };

function moodMeta(value: number) {
  return MOODS.find((m) => m.value === value) ?? MOODS[2];
}

export function QuickMoodCard() {
  const { toast } = useToast();
  const { data, loading, error, reload, setData } = useFetch<MoodState>('/api/mood');
  const [busy, setBusy] = useState(false);
  const [blockedUntil, setBlockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [editing, setEditing] = useState<MoodItem | null>(null);
  const [editMood, setEditMood] = useState(3);
  const [editBusy, setEditBusy] = useState(false);
  const editRowRef = useRef<HTMLDivElement>(null);

  // Count down from the server's remaining seconds so a wrong device clock cannot break the wait.
  useEffect(() => {
    if (!data) return;
    setBlockedUntil(data.retryAfterSeconds > 0 ? Date.now() + data.retryAfterSeconds * 1000 : 0);
    setNow(Date.now());
  }, [data]);

  useEffect(() => {
    if (!blockedUntil) return;
    const tick = window.setInterval(() => setNow(Date.now()), 15_000);
    const done = window.setTimeout(() => {
      setNow(Date.now());
      reload();
    }, Math.max(0, blockedUntil - Date.now()));
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(done);
    };
  }, [blockedUntil, reload]);

  // Start keyboard focus on the current mood, not the first face.
  useEffect(() => {
    if (!editing) return;
    editRowRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
  }, [editing]);

  if (loading && !data) return <div className="card mb-3"><Loading label="Loading mood…" /></div>;
  if (error && !data) return <div className="mb-3"><ErrorBanner message={error} onRetry={reload} /></div>;
  if (!data) return null;

  const blocked = data.retryAfterSeconds > 0 && (blockedUntil === 0 || blockedUntil > now);
  const remainingMs = blockedUntil > now ? blockedUntil - now : data.retryAfterSeconds * 1000;
  const waitMinutes = Math.max(1, Math.ceil(remainingMs / 60_000));
  const current = data.today[0] ?? null;

  const checkIn = async (mood: number) => {
    if (busy || blocked) return;
    setBusy(true);
    try {
      const res = await api<MoodResponse>('/api/mood', { body: { mood } });
      setData(res);
      toast(`Mood saved: ${moodMeta(mood).label}`);
    } catch (err) {
      toast(friendlyError(err), { error: true });
      reload();
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (item: MoodItem) => {
    setEditing(item);
    setEditMood(item.mood);
  };

  const saveEdit = async () => {
    if (!editing) return;
    setEditBusy(true);
    try {
      const res = await api<MoodResponse>(`/api/mood/${editing.id}`, { method: 'PATCH', body: { mood: editMood } });
      setData(res);
      setEditing(null);
      toast('Mood updated');
    } catch (err) {
      toast(friendlyError(err), { error: true });
    } finally {
      setEditBusy(false);
    }
  };

  return (
    <>
      <section className="card mood-card mb-3" aria-label="Quick mood check-in">
        <div className="mood-head">
          <div>
            <div className="xs muted today-kicker"><Smile size={13} /> Quick mood</div>
            <h2 className="mood-title">How are you right now?</h2>
          </div>
          <span className="xs muted">
            {data.today.length === 0
              ? 'No check-ins yet today'
              : `${data.today.length} ${data.today.length === 1 ? 'check-in' : 'check-ins'} today`}
          </span>
        </div>

        <div className="mood-row" role="group" aria-label="Pick your mood">
          {MOODS.map((m) => {
            const selected = current?.mood === m.value;
            return (
              <button
                key={m.value}
                type="button"
                className={`mood-choice ${selected ? 'current' : ''}`}
                disabled={busy || blocked}
                aria-label={`Check in as ${m.label}`}
                aria-pressed={selected}
                onClick={() => void checkIn(m.value)}
              >
                <span className="mood-emoji" aria-hidden="true">{m.emoji}</span>
                <span className="mood-label">{m.label}</span>
              </button>
            );
          })}
        </div>

        <div className="mood-foot">
          {blocked ? (
            <span className="small muted">Next check-in in {waitMinutes} min</span>
          ) : (
            <span className="small muted">One click saves your mood. You can check in again {data.cooldownMinutes} minutes later.</span>
          )}
        </div>

        {data.today.length > 0 && (
          <ul className="mood-today" aria-label="Today's mood check-ins">
            {data.today.map((it) => {
              const meta = moodMeta(it.mood);
              const time = formatTime(it.createdAt);
              return (
                <li key={it.id} className="mood-today-row">
                  <span className="xs mono muted mood-today-time">{time}</span>
                  <span className="mood-today-emoji" aria-hidden="true">{meta.emoji}</span>
                  <span className="small grow">{meta.label}</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => openEdit(it)}
                    aria-label={`Edit check-in at ${time}`}
                  >
                    <Pencil size={12} /> Edit
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {editing && (
        <Modal
          title="Edit mood check-in"
          onClose={() => setEditing(null)}
          size="sm"
          footer={(
            <>
              <button type="button" className="btn btn-outline" onClick={() => setEditing(null)}>Cancel</button>
              <button type="button" className="btn" disabled={editBusy} onClick={() => void saveEdit()}>
                {editBusy ? 'Saving…' : 'Save mood'}
              </button>
            </>
          )}
        >
          <p className="small muted mb-2">Checked in at {formatTime(editing.createdAt)}. Pick the mood for this check-in.</p>
          <div className="mood-row" role="group" aria-label="Edit mood" ref={editRowRef}>
            {MOODS.map((m) => (
              <button
                key={m.value}
                type="button"
                className={`mood-choice ${editMood === m.value ? 'selected' : ''}`}
                aria-label={m.label}
                aria-pressed={editMood === m.value}
                onClick={() => setEditMood(m.value)}
              >
                <span className="mood-emoji" aria-hidden="true">{m.emoji}</span>
                <span className="mood-label">{m.label}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
