import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Upload, Database, Trash2, RefreshCw, LogOut, Leaf, Sparkles } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../auth';
import { useFetch, formatDate, formatDateTime, fmtBytes, friendlyError } from '../utils';
import { PageHeader, Loading, ErrorBanner, Field, useConfirm } from '../ui';
import { useToast } from '../toast';
import { getTheme, setTheme, getSkin, setSkin, getAppliedSkin, SKIN_NAMES, type ConcreteSkin, type ThemeChoice, type SkinChoice } from '../theme';
import { CustomThemeEditor } from '../CustomThemeEditor';
import { DynamicSettingsPanel } from '../dynamicVisuals';
import { FocusAndHackatimeSettings } from '../FocusSettings';
import { NotificationSettings } from '../NotificationSettings';

const AI_MODULE_LABELS: Record<string, string> = {
  journal: 'Journal', notes: 'Notes', projects: 'Projects', tasks: 'Tasks', goals: 'Goals', habits: 'Habits',
  memories: 'Memories', books: 'Reading', people: 'People', achievements: 'Achievements', time: 'Focus & time', wishlist: 'Wishlist',
};

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span />
    </label>
  );
}

export function SettingsPage() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const confirm = useConfirm();
  const settings = useFetch<any>('/api/settings');
  const status = useFetch<any>('/api/calendar/status');
  const backups = useFetch<{ items: any[] }>('/api/backups');
  const [automation, setAutomation] = useState<any>(null);
  const [journalPrefs, setJournalPrefs] = useState<any>(null);
  const [calendarPrefs, setCalendarPrefs] = useState<any>(null);
  const [ai, setAi] = useState({ enabled: false, baseUrl: '', model: '', apiKey: '' });
  const [aiMeta, setAiMeta] = useState<{ hasKey: boolean; keyFromEnv: boolean }>({ hasKey: false, keyFromEnv: false });
  const [aiPrivacy, setAiPrivacy] = useState<{ excludedModules: string[]; journalFollowups: boolean; journalIdeas: boolean }>({ excludedModules: [], journalFollowups: true, journalIdeas: true });
  const [aiModules, setAiModules] = useState<string[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const [theme, setThemeState] = useState<ThemeChoice>(getTheme());
  const [skin, setSkinState] = useState<SkinChoice>(getSkin());
  const [appliedSkin, setAppliedSkinState] = useState<ConcreteSkin>(getAppliedSkin());
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!settings.data) return;
    setAutomation(settings.data.automation);
    setJournalPrefs(settings.data.journal);
    setCalendarPrefs(settings.data.calendarPrefs);
    setAi({ enabled: settings.data.ai.enabled, baseUrl: settings.data.ai.baseUrl, model: settings.data.ai.model, apiKey: '' });
    setAiMeta({ hasKey: settings.data.ai.hasKey, keyFromEnv: settings.data.ai.keyFromEnv });
    if (settings.data.ai.privacy) setAiPrivacy(settings.data.ai.privacy);
    setAiModules(settings.data.ai.modules ?? []);
  }, [settings.data]);

  useEffect(() => {
    const onTheme = (e: Event) => setThemeState((e as CustomEvent).detail as ThemeChoice);
    const onSkin = (e: Event) => {
      setSkinState((e as CustomEvent).detail as SkinChoice);
      setAppliedSkinState(getAppliedSkin());
    };
    window.addEventListener('lh:theme', onTheme);
    window.addEventListener('lh:skin', onSkin);
    return () => { window.removeEventListener('lh:theme', onTheme); window.removeEventListener('lh:skin', onSkin); };
  }, []);

  const savePrefs = async () => {
    setSaving('prefs');
    try {
      await api('/api/settings', { method: 'PUT', body: { automation, journal: journalPrefs, calendarPrefs } });
      toast('Preferences saved');
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(null); }
  };

  const saveAi = async () => {
    setSaving('ai');
    try {
      await api('/api/settings', { method: 'PUT', body: { ai: { enabled: ai.enabled, baseUrl: ai.baseUrl.trim(), model: ai.model.trim(), ...(ai.apiKey ? { apiKey: ai.apiKey.trim() } : {}) } } });
      setAi((a) => ({ ...a, apiKey: '' }));
      settings.reload();
      toast('AI settings saved');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(null); }
  };

  const saveAiPrivacy = async () => {
    setSaving('aiPrivacy');
    try {
      await api('/api/settings', { method: 'PUT', body: { aiPrivacy } });
      settings.reload();
      toast('AI privacy saved');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setSaving(null); }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.next !== pw.confirm) { toast('The new passwords do not match', { error: true }); return; }
    setPwBusy(true);
    try {
      await api('/api/auth/password', { body: { current: pw.current, next: pw.next } });
      setPw({ current: '', next: '', confirm: '' });
      toast('Password changed — other browsers are signed out');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setPwBusy(false); }
  };

  const exportData = async () => {
    try {
      const res = await fetch('/api/export', { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `littlehome-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast('Export downloaded');
    } catch (err) { toast(friendlyError(err), { error: true }); }
  };

  const importData = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      let parsed: any;
      try { parsed = JSON.parse(text); } catch { throw new Error('That file is not valid JSON'); }
      if (!parsed || typeof parsed !== 'object' || !parsed.data) throw new Error('That file is not a LittleHome export');
      const ok = await confirm({
        title: importMode === 'replace' ? 'Replace all your data?' : 'Merge this export into your data?',
        message: importMode === 'replace'
          ? 'Your current entries, goals, projects and other records will be replaced with the contents of this file. Make a backup first if you are unsure.'
          : 'Items that do not exist yet will be added. Existing items are left alone.',
        confirmLabel: importMode === 'replace' ? 'Replace everything' : 'Merge',
        danger: importMode === 'replace',
      });
      if (!ok) return;
      const res = await api<{ counts: Record<string, number> }>('/api/import', { body: { mode: importMode, data: parsed.data } });
      const total = Object.values(res.counts ?? {}).reduce((a, b) => a + b, 0);
      toast(`Import finished: ${total} record${total === 1 ? '' : 's'} processed`);
      window.dispatchEvent(new Event('lh:refresh'));
      settings.reload();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { if (importRef.current) importRef.current.value = ''; }
  };

  const createBackup = async () => {
    setBackupBusy(true);
    try {
      await api('/api/backups', { body: {} });
      backups.reload();
      toast('Backup created');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setBackupBusy(false); }
  };

  const deleteBackup = async (name: string) => {
    const ok = await confirm({ title: 'Delete backup?', message: `${name} will be permanently removed.`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    try { await api(`/api/backups/${encodeURIComponent(name)}`, { method: 'DELETE' }); backups.reload(); toast('Backup deleted'); }
    catch (err) { toast(friendlyError(err), { error: true }); }
  };

  if (settings.loading && !settings.data) return <div className="page"><Loading /></div>;
  if (settings.error) return <div className="page"><ErrorBanner message={settings.error} onRetry={settings.reload} /></div>;

  const skinCopy = skin === 'random' ? appliedSkin : skin;

  return (
    <div className="page page-narrow">
      <PageHeader title="Settings" subtitle="Shape LittleHome around how you live." />

      {automation && (
        <section className="card settings-section mb-3">
          <h3 className="mb-1">Automation</h3>
          <p className="small muted mb-2">LittleHome never deletes or rewrites your writing on its own. These helpers only react to things you do.</p>
          <div className="switch-row">
            <div><div className="title">Award achievements automatically</div><div className="desc">When you complete a goal or finish a project, a matching achievement is added. You can edit or delete it anytime.</div></div>
            <Switch checked={automation.autoAchievements} onChange={(v) => setAutomation({ ...automation, autoAchievements: v })} label="Award achievements automatically" />
          </div>
          <div className="switch-row">
            <div><div className="title">Complete goals at 100%</div><div className="desc">When milestones or linked tasks reach 100%, mark the goal completed automatically.</div></div>
            <Switch checked={automation.autoCompleteGoals} onChange={(v) => setAutomation({ ...automation, autoCompleteGoals: v })} label="Complete goals at 100%" />
          </div>
          <div className="switch-row">
            <div><div className="title">Link suggestions</div><div className="desc">Show the optional AI helper to suggest connections between notes and related items.</div></div>
            <Switch checked={automation.autoLinkSuggestions} onChange={(v) => setAutomation({ ...automation, autoLinkSuggestions: v })} label="Link suggestions" />
          </div>
          <div className="switch-row">
            <div><div className="title">Auto-archive finished projects</div><div className="desc">Set to 0 to keep finished projects visible. With a number of days, projects completed longer ago than that move to the archive. Nothing is deleted.</div></div>
            <input type="number" min={0} max={3650} className="input" style={{ width: 90 }} value={automation.autoArchiveDays} onChange={(e) => setAutomation({ ...automation, autoArchiveDays: Math.max(0, Number(e.target.value) || 0) })} aria-label="Auto-archive days" />
          </div>
          <div className="switch-row">
            <div><div className="title">Daily summary</div><div className="desc">Show today’s calendar, habits and due items on the dashboard. This is computed live from your data.</div></div>
            <Switch checked={automation.dailySummary} onChange={(v) => setAutomation({ ...automation, dailySummary: v })} label="Daily summary" />
          </div>
          <div className="switch-row">
            <div><div className="title">Weekly summary prompt</div><div className="desc">Offer the weekly reflection prompts in guided journaling.</div></div>
            <Switch checked={automation.weeklySummary} onChange={(v) => setAutomation({ ...automation, weeklySummary: v })} label="Weekly summary" />
          </div>
        </section>
      )}

      {journalPrefs && (
        <section className="card settings-section mb-3">
          <h3 className="mb-2">Journal check-ins</h3>
          <div className="switch-row">
            <div><div className="title">Daily check-in reminder</div><div className="desc">Show a gentle invitation on the Journal page when you have not written today.</div></div>
            <Switch checked={journalPrefs.dailyCheckin} onChange={(v) => setJournalPrefs({ ...journalPrefs, dailyCheckin: v })} label="Daily check-in reminder" />
          </div>
          <div className="switch-row">
            <div><div className="title">Weekly check-in</div><div className="desc">Include weekly reflection prompts in guided journaling.</div></div>
            <Switch checked={journalPrefs.weeklyCheckin} onChange={(v) => setJournalPrefs({ ...journalPrefs, weeklyCheckin: v })} label="Weekly check-in" />
          </div>
        </section>
      )}

      {calendarPrefs && (
        <section className="card settings-section mb-3">
          <h3 className="mb-1">Calendar</h3>
          <p className="small muted mb-2">LittleHome shows your existing personal calendar. Events are never copied into LittleHome.</p>
          <dl className="kv mb-2">
            <dt>Calendar address</dt><dd>{status.data?.baseUrl ?? settings.data.server.calendarBaseUrl}</dd>
            <dt>Connection</dt><dd>{status.data?.reachable ? <span style={{ color: 'var(--success)' }}>Reachable</span> : <span className="overdue">{status.data?.error ?? 'Not reachable'}</span>}</dd>
            <dt>Access</dt><dd>{status.data?.writable ? 'Read and write (events can be added, edited, deleted)' : 'Read-only — set CALENDAR_APP_PASSWORD on the server to enable writes'}</dd>
          </dl>
          <div className="switch-row">
            <div><div className="title">Show task deadlines on the calendar</div><div className="desc">Tasks with a due date appear as dashed items.</div></div>
            <Switch checked={calendarPrefs.showTasks} onChange={(v) => setCalendarPrefs({ ...calendarPrefs, showTasks: v })} label="Show task deadlines on the calendar" />
          </div>
        </section>
      )}

      {settings.data && (
        <div className="row mb-3">
          <button type="button" className="btn" disabled={saving === 'prefs'} onClick={() => void savePrefs()}>{saving === 'prefs' ? 'Saving…' : 'Save preferences'}</button>
        </div>
      )}

      <NotificationSettings />

      <FocusAndHackatimeSettings />

      <section className="card settings-section mb-3">
        <h3 className="mb-1">Optional AI helper</h3>
        <p className="small muted mb-2">Everything in LittleHome works without AI. If you add an OpenAI-compatible endpoint, you get prompt suggestions, entry summaries, tag suggestions, note connections and reflection drafts. Your key is stored on the server and never sent to the browser.</p>
        <div className="switch-row">
          <div><div className="title">Enable AI helper</div><div className="desc">{aiMeta.keyFromEnv ? 'A key is configured through server environment variables.' : aiMeta.hasKey ? 'A key is saved on the server.' : 'No API key saved yet.'}</div></div>
          <Switch checked={ai.enabled} onChange={(v) => setAi({ ...ai, enabled: v })} label="Enable AI helper" />
        </div>
        <div className="form-row mt-2">
          <Field label="API base URL"><input className="input" value={ai.baseUrl} onChange={(e) => setAi({ ...ai, baseUrl: e.target.value })} placeholder="https://api.openai.com/v1" /></Field>
          <Field label="Model"><input className="input" value={ai.model} onChange={(e) => setAi({ ...ai, model: e.target.value })} placeholder="e.g. gpt-4o-mini or llama3.1" /></Field>
        </div>
        <Field label="API key" hint="Leave empty to keep the stored key. Type a dash (-) to remove it.">
          <input className="input" type="password" autoComplete="off" value={ai.apiKey} onChange={(e) => setAi({ ...ai, apiKey: e.target.value })} placeholder={aiMeta.hasKey ? '•••••••• (saved)' : 'sk-…'} />
        </Field>
        <button type="button" className="btn btn-outline" disabled={saving === 'ai'} onClick={() => void saveAi()}>{saving === 'ai' ? 'Saving…' : 'Save AI settings'}</button>
      </section>

      <section className="card settings-section mb-3">
        <h3 className="mb-1">AI privacy</h3>
        <p className="small muted mb-2">Choose what the AI helper may read. Excluded modules are never sent to the AI, never searched for AI answers and never used for drafts. Sealed future letters are always excluded.</p>
        <div className="switch-row">
          <div><div className="title">Journal follow-up questions</div><div className="desc">Offer one optional follow-up question on a journal entry.</div></div>
          <Switch checked={aiPrivacy.journalFollowups} onChange={(v) => setAiPrivacy({ ...aiPrivacy, journalFollowups: v })} label="Journal follow-up questions" />
        </div>
        <div className="switch-row">
          <div><div className="title">Ideas from journal entries</div><div className="desc">Suggest notes, tasks, projects or goals found in an entry. Nothing is saved without your approval.</div></div>
          <Switch checked={aiPrivacy.journalIdeas} onChange={(v) => setAiPrivacy({ ...aiPrivacy, journalIdeas: v })} label="Ideas from journal entries" />
        </div>
        <div className="label mt-3 mb-1">Modules the AI may read</div>
        <div className="privacy-grid">
          {(aiModules.length ? aiModules : ['journal', 'notes', 'projects', 'tasks', 'goals', 'habits', 'memories', 'books', 'people', 'achievements', 'time', 'wishlist']).map((mod) => {
            const allowed = !aiPrivacy.excludedModules.includes(mod);
            return (
              <label key={mod} className="checkbox">
                <input
                  type="checkbox"
                  checked={allowed}
                  onChange={(e) => setAiPrivacy({ ...aiPrivacy, excludedModules: e.target.checked ? aiPrivacy.excludedModules.filter((m) => m !== mod) : [...aiPrivacy.excludedModules, mod] })}
                />
                <span>{AI_MODULE_LABELS[mod] ?? mod}</span>
              </label>
            );
          })}
        </div>
        <button type="button" className="btn btn-outline mt-3" disabled={saving === 'aiPrivacy'} onClick={() => void saveAiPrivacy()}>{saving === 'aiPrivacy' ? 'Saving…' : 'Save AI privacy'}</button>
      </section>

      <section className="card settings-section mb-3">
        <h3 className="mb-2">Appearance</h3>
        <div className="label mb-1">Visual theme</div>
        <div className="skin-picker" role="group" aria-label="Visual theme">
          <button type="button" className={`skin-option ${skin === 'classic' ? 'active' : ''}`} aria-pressed={skin === 'classic'} onClick={() => setSkin('classic')}>
            <span className="skin-preview skin-preview-classic" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="skin-option-text">
              <span className="strong">Classic</span>
              <span className="xs muted">The original LittleHome look: cream paper, sage and forest green.</span>
            </span>
          </button>
          <button type="button" className={`skin-option ${skin === 'woodland' ? 'active' : ''}`} aria-pressed={skin === 'woodland'} onClick={() => setSkin('woodland')}>
            <span className="skin-preview skin-preview-woodland" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="skin-option-text">
              <span className="strong">Cozy Woodland</span>
              <span className="xs muted">A decorated woodland treehouse: deep forest green, timber, botanicals and warm lamplight.</span>
            </span>
          </button>
          <button type="button" className={`skin-option ${skin === 'rain' ? 'active' : ''}`} aria-pressed={skin === 'rain'} onClick={() => setSkin('rain')}>
            <span className="skin-preview skin-preview-rain" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="skin-option-text">
              <span className="strong">Cozy Rain</span>
              <span className="xs muted">A rain-streaked window, soft blue-grey paper, a warm mug and lamplight with gentle falling drops.</span>
            </span>
          </button>
          <button type="button" className={`skin-option ${skin === 'forest' ? 'active' : ''}`} aria-pressed={skin === 'forest'} onClick={() => setSkin('forest')}>
            <span className="skin-preview skin-preview-forest" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="skin-option-text">
              <span className="strong">Forest</span>
              <span className="xs muted">A cabin clearing among layered pines: branch, grove, fern and mushroom artwork in a deep green palette.</span>
            </span>
          </button>
          <button type="button" className={`skin-option ${skin === 'hearth' ? 'active' : ''}`} aria-pressed={skin === 'hearth'} onClick={() => setSkin('hearth')}>
            <span className="skin-preview skin-preview-hearth" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="skin-option-text">
              <span className="strong">Hearthside</span>
              <span className="xs muted">A warm reading nook by the fire: terracotta and oat paper, a glowing hearth scene, pendant lamp and mantel shelf.</span>
            </span>
          </button>
          <button type="button" className={`skin-option skin-option-dynamic ${skin === 'dynamic' ? 'active' : ''}`} aria-pressed={skin === 'dynamic'} onClick={() => setSkin('dynamic')}>
            <span className="skin-preview skin-preview-dynamic" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="skin-option-text">
              <span className="strong">Moodscape</span>
              <span className="xs muted">One living theme with 100 complete cozy recipes: each has its own scene, backdrop, frame, typeface, shape and light/dark palette. It follows your mood, time of day, weather, season and weekend, holding each theme for at least 10 minutes.</span>
            </span>
          </button>
          <button type="button" className={`skin-option ${skin === 'custom' ? 'active' : ''}`} aria-pressed={skin === 'custom'} onClick={() => setSkin('custom')}>
            <span className="skin-preview skin-preview-custom" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="skin-option-text">
              <span className="strong">Your own theme</span>
              <span className="xs muted">Choose every color, the typeface, corner roundness and backdrop pattern yourself.</span>
            </span>
          </button>
          <button type="button" className={`skin-option skin-option-random ${skin === 'random' ? 'active' : ''}`} aria-pressed={skin === 'random'} onClick={() => setSkin('random')}>
            <span className="skin-preview skin-preview-random" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="skin-option-text">
              <span className="strong">Random each visit</span>
              <span className="xs muted">Surprise me: picks a different theme from the six looks every time LittleHome opens.</span>
            </span>
          </button>
        </div>
        {skin === 'custom' && <CustomThemeEditor />}
        {skin === 'dynamic' && <DynamicSettingsPanel />}
        {skin === 'random' && (
          <p className="skin-visit-note" role="status">
            <span className="strong">This visit: {SKIN_NAMES[appliedSkin]}.</span>{' '}
            <span className="muted">Each new opening or reload rolls a different theme so you can enjoy them all. Pick a fixed theme above to stay on one.</span>
          </p>
        )}
        <p className="xs muted mt-1 mb-3">The visual theme applies to every page and works with both light and dark mode. It is saved in this browser.</p>
        <div className="row wrap">
          <span className="label">Theme</span>
          <div className="btn-group">
            {(['light', 'dark', 'system'] as ThemeChoice[]).map((t) => (
              <button key={t} type="button" className={theme === t ? 'active' : ''} onClick={() => { setTheme(t); }}>{t[0].toUpperCase() + t.slice(1)}</button>
            ))}
          </div>
          <span className="xs muted">
            {skinCopy === 'custom'
              ? 'Light and dark use separate palettes from your own theme above.'
              : skinCopy === 'rain'
                ? 'Light is misty daylight blue; dark is a rainy evening lit by lamplight.'
                : skinCopy === 'forest'
                  ? 'Light is a morning clearing; dark is a moonlit forest with warm cabin windows.'
                  : skinCopy === 'hearth'
                    ? 'Light is a warm afternoon by the fire; dark is a lamplit evening with glowing embers.'
                    : skinCopy === 'dynamic'
                      ? 'Each of Moodscape’s 100 recipes has its own daylight and evening palette: light for daytime phases, deeper lamplit tones for dusk and night.'
                      : 'Light is the primary LittleHome look: cream paper, sage and forest green.'}
          </span>
        </div>
      </section>

      <section className="card settings-section mb-3">
        <h3 className="mb-2">Your data</h3>
        <div className="stack">
          <div>
            <div className="title strong">Import from ChatGPT</div>
            <p className="small muted mb-1">Bring what ChatGPT remembers about you into each section: journal, goals, resolutions and more. You copy a prompt for one section, paste ChatGPT’s answer, check the items, and only then import them. Nothing is added without your approval.</p>
            <Link to="/import-chatgpt" className="btn btn-outline"><Sparkles size={15} /> Open ChatGPT import</Link>
          </div>
          <div className="divider" />
          <div>
            <div className="title strong">Export everything</div>
            <p className="small muted mb-1">Download a single JSON file with all your records, links and tags. Uploaded files stay in the data folder and are listed in the export.</p>
            <button type="button" className="btn btn-outline" onClick={() => void exportData()}><Download size={15} /> Export my data</button>
          </div>
          <div className="divider" />
          <div>
            <div className="title strong">Import / restore from export</div>
            <p className="small muted mb-1">Restore a LittleHome JSON export into this account. “Merge” adds missing items; “Replace” rewrites your records with the file’s content.</p>
            <div className="row wrap">
              <select className="select" style={{ width: 'auto' }} value={importMode} onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')} aria-label="Import mode">
                <option value="merge">Merge with my data</option>
                <option value="replace">Replace my data</option>
              </select>
              <label className="btn btn-outline upload-btn" style={{ cursor: 'pointer' }}>
                <Upload size={15} /> Choose export file…
                <input ref={importRef} type="file" accept="application/json,.json" onChange={(e) => void importData(e.target.files?.[0])} aria-label="Import export file" />
              </label>
            </div>
          </div>
          <div className="divider" />
          <div>
            <div className="title strong">Database backups</div>
            <p className="small muted mb-1">A backup is a complete snapshot of the LittleHome database file. Download one to keep it somewhere safe. To restore a snapshot on the server, stop LittleHome and run <code className="inline">npm run restore -- &lt;backup file&gt;</code>.</p>
            <div className="row wrap mb-2">
              <button type="button" className="btn btn-outline" disabled={backupBusy} onClick={() => void createBackup()}><Database size={15} /> {backupBusy ? 'Creating…' : 'Create backup now'}</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => backups.reload()}><RefreshCw size={13} /> Refresh list</button>
            </div>
            {backups.loading && !backups.data ? <Loading label="Loading backups…" /> : (backups.data?.items ?? []).length === 0 ? (
              <p className="small muted">No backups yet.</p>
            ) : (
              <div>
                {backups.data!.items.map((b) => (
                  <div className="list-row" key={b.name}>
                    <span className="grow small truncate mono">{b.name}</span>
                    <span className="xs muted">{formatDate(b.createdAt, 'short')} · {fmtBytes(b.size)}</span>
                    <a className="btn btn-outline btn-sm" href={b.url} download><Download size={13} /> Download</a>
                    <button type="button" className="icon-btn sm" aria-label={`Delete backup ${b.name}`} onClick={() => void deleteBackup(b.name)}><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="card settings-section mb-3">
        <h3 className="mb-2">Account</h3>
        <dl className="kv mb-3">
          <dt>Username</dt><dd>{user?.username}</dd>
          <dt>Display name</dt><dd>{user?.displayName}</dd>
        </dl>
        <form onSubmit={(e) => void changePassword(e)} style={{ maxWidth: 380 }}>
          <div className="label mb-1">Change password</div>
          <Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required /></Field>
          <div className="form-row">
            <Field label="New password"><input className="input" type="password" autoComplete="new-password" minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required /></Field>
            <Field label="Repeat new"><input className="input" type="password" autoComplete="new-password" minLength={8} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required /></Field>
          </div>
          <button type="submit" className="btn btn-outline" disabled={pwBusy}>{pwBusy ? 'Changing…' : 'Change password'}</button>
        </form>
        <div className="divider" />
        <button type="button" className="btn btn-outline" onClick={() => void logout()}><LogOut size={15} /> Sign out on this device</button>
      </section>

      <div className="row muted small" style={{ gap: 8 }}>
        <Leaf size={14} style={{ color: 'var(--moss)' }} />
        <span>LittleHome 1.0 — made for one quiet corner of the internet. Last loaded {formatDateTime(new Date().toISOString())}.</span>
      </div>
    </div>
  );
}
