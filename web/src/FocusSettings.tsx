/** Settings sections for Focus & Time preferences and the Hackatime connection. */
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Code2, RefreshCw, Unplug, Timer, Link2, AlertCircle } from 'lucide-react';
import { api } from './api';
import { useFetch, formatDateTime, friendlyError } from './utils';
import { useToast } from './toast';
import { useConfirm, Loading, ErrorBanner } from './ui';
import { fmtHours } from './focusShared';

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span />
    </label>
  );
}

export function FocusAndHackatimeSettings() {
  const { toast } = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const settings = useFetch<any>('/api/settings');
  const status = useFetch<any>('/api/focus/hackatime/status');
  const projects = useFetch<{ items: any[] }>('/api/projects');
  const htProjects = useFetch<{ items: any[] }>('/api/focus/hackatime/projects');
  const [prefs, setPrefs] = useState<{ leaveAction: 'keep' | 'pause' | 'finish'; hackatimeAutoSync: boolean } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [mappingBusy, setMappingBusy] = useState<string | null>(null);
  const handledCallback = useRef(false);

  useEffect(() => {
    if (settings.data?.focus) setPrefs(settings.data.focus);
  }, [settings.data]);

  useEffect(() => {
    const outcome = params.get('hackatime');
    if (!outcome || handledCallback.current) return;
    handledCallback.current = true;
    const message = params.get('message');
    const p = new URLSearchParams(params);
    p.delete('hackatime');
    p.delete('message');
    setParams(p, { replace: true });
    if (outcome === 'connected') {
      toast('Hackatime connected — importing your coding time…');
      // First sync right after connecting (kept out of the OAuth callback so it never delays the redirect).
      void (async () => {
        setSyncing(true);
        try {
          const res = await api<any>('/api/focus/hackatime/sync', { body: {} });
          toast(`Hackatime synced · ${res.daysSynced} day${res.daysSynced === 1 ? '' : 's'} checked, ${res.entriesWritten} updated`);
          window.dispatchEvent(new Event('lh:refresh'));
        } catch (err) {
          toast(friendlyError(err), { error: true });
        } finally {
          setSyncing(false);
          status.reload();
          htProjects.reload();
        }
      })();
    } else {
      toast(message || 'Connecting to Hackatime did not finish. Please try again.', { error: true });
      status.reload();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const refreshAll = () => {
    status.reload();
    htProjects.reload();
    window.dispatchEvent(new Event('lh:refresh'));
  };

  const savePrefs = async (patch: Partial<{ leaveAction: 'keep' | 'pause' | 'finish'; hackatimeAutoSync: boolean }>) => {
    if (!prefs) return;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try {
      await api('/api/settings', { method: 'PUT', body: { focus: next } });
      toast('Focus preferences saved');
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) {
      setPrefs(prefs);
      toast(friendlyError(err), { error: true });
    }
  };

  const connect = async () => {
    setBusyAction('connect');
    try {
      const res = await api<{ url: string }>('/api/focus/hackatime/connect');
      window.location.href = res.url;
    } catch (err) {
      toast(friendlyError(err), { error: true });
      setBusyAction(null);
    }
  };

  const sync = async (older = false) => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await api<any>('/api/focus/hackatime/sync', { body: { older } });
      toast(older
        ? `Older history checked · ${res.daysSynced} day${res.daysSynced === 1 ? '' : 's'}, ${res.entriesWritten} updated`
        : `Hackatime synced · ${res.daysSynced} day${res.daysSynced === 1 ? '' : 's'} checked, ${res.entriesWritten} updated`);
      refreshAll();
    } catch (err) {
      toast(friendlyError(err), { error: true });
      refreshAll();
    } finally { setSyncing(false); }
  };

  const disconnect = async () => {
    const ok = await confirm({
      title: 'Disconnect Hackatime?',
      message: 'The stored access token and all time imported from Hackatime will be removed from LittleHome. Your own timer and manual entries stay. Project matches you confirmed are kept.',
      confirmLabel: 'Disconnect',
      danger: true,
    });
    if (!ok) return;
    setBusyAction('disconnect');
    try {
      await api('/api/focus/hackatime/disconnect', { body: {} });
      toast('Hackatime disconnected');
      refreshAll();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setBusyAction(null); }
  };

  const mapProject = async (hackatimeProject: string, projectId: string) => {
    setMappingBusy(hackatimeProject);
    try {
      const res = await api<{ items: any[] }>('/api/focus/hackatime/projects/mapping', {
        method: 'PUT',
        body: { hackatimeProject, projectId: projectId || null },
      });
      htProjects.setData({ items: res.items });
      toast(projectId ? 'Project match saved — Hackatime time now counts for that project' : 'Project match removed');
      window.dispatchEvent(new Event('lh:refresh'));
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setMappingBusy(null); }
  };

  const st = status.data;
  const account = st?.account;
  const projectList = projects.data?.items ?? [];
  const htList = htProjects.data?.items ?? [];
  const leaveAction = prefs?.leaveAction ?? 'keep';

  return (
    <>
      <section className="card settings-section mb-3" id="focus">
        <h3 className="mb-1">Focus &amp; Time</h3>
        <p className="small muted mb-2">Small choices for the focus timer. Manual time tracking always works, whether or not Hackatime is connected.</p>
        {!prefs ? <Loading label="Loading focus preferences…" /> : (
          <>
            <div className="switch-row">
              <div>
                <div className="title">When I leave the Focus &amp; Time page while a session is running</div>
                <div className="desc">
                  {leaveAction === 'keep' && 'Keep running. The timer continues in the background and shows on the dashboard.'}
                  {leaveAction === 'pause' && 'Pause the session. Resume it whenever you come back.'}
                  {leaveAction === 'finish' && 'Save the session as a completed entry.'}
                </div>
              </div>
              <select className="select" style={{ width: 'auto', flexShrink: 0 }} value={leaveAction} onChange={(e) => void savePrefs({ leaveAction: e.target.value as 'keep' | 'pause' | 'finish' })} aria-label="When leaving the focus page">
                <option value="keep">Keep running</option>
                <option value="pause">Pause</option>
                <option value="finish">Finish &amp; save</option>
              </select>
            </div>
            <div className="switch-row">
              <div>
                <div className="title">Sync Hackatime automatically</div>
                <div className="desc">Check Hackatime for new coding time in the background, about every {st?.intervalMinutes ?? 180} minutes. You can always press “Sync now” yourself.</div>
              </div>
              <Switch checked={prefs.hackatimeAutoSync} onChange={(v) => void savePrefs({ hackatimeAutoSync: v })} label="Sync Hackatime automatically" />
            </div>
          </>
        )}
      </section>

      <section className="card settings-section mb-3" id="hackatime">
        <div className="card-title">
          <h3><Code2 size={17} /> Hackatime</h3>
          {st && (
            <span className={`chip ${!st.connected ? '' : st.stale ? 'chip-gold' : 'chip-moss'}`}>
              {st.syncing || syncing ? 'Syncing…' : !st.connected ? 'Not connected' : st.stale ? 'Needs attention' : 'Connected'}
            </span>
          )}
        </div>
        <p className="small muted mb-2">
          Hackatime can add your coding activity automatically. LittleHome asks only for the <code className="inline">profile</code> and <code className="inline">read</code> permissions — never for API keys — and keeps the access token on the server. Coding time is imported as an aggregated total per day, not as invented sessions.
        </p>

        {status.loading && !st ? <Loading label="Checking Hackatime…" /> : status.error ? <ErrorBanner message={status.error} onRetry={status.reload} /> : !st ? null : !st.configured ? (
          <div className="card card-soft">
            <p className="small mb-2"><strong>Hackatime is not configured on this server yet.</strong> To connect it:</p>
            <ol className="small muted" style={{ paddingLeft: 18, margin: '0 0 8px' }}>
              <li>Create an OAuth application in your Hackatime account (Hackatime → Settings → OAuth applications).</li>
              <li>Set the redirect URI to <code className="inline">{st.redirectUri}</code>{' '}and allow the scopes <code className="inline">profile</code> and <code className="inline">read</code>.</li>
              <li>Add the application’s client ID and secret as <code className="inline">HACKATIME_CLIENT_ID</code> and <code className="inline">HACKATIME_CLIENT_SECRET</code> in the server environment, then restart LittleHome.</li>
            </ol>
            <p className="xs muted">No credentials are created or stored by LittleHome itself. Manual time tracking works normally in the meantime.</p>
          </div>
        ) : (
          <>
            {!st.connected ? (
              <>
                <div className="row wrap">
                  <button type="button" className="btn" disabled={busyAction === 'connect'} onClick={() => void connect()}>
                    <Link2 size={15} /> {busyAction === 'connect' ? 'Opening Hackatime…' : 'Connect Hackatime'}
                  </button>
                  <span className="xs muted">You will be sent to Hackatime to approve access, then brought back here.</span>
                </div>
                <p className="xs muted mt-2">Redirect URI for the OAuth app: <code className="inline">{st.redirectUri}</code> · scopes: <code className="inline">profile read</code></p>
              </>
            ) : (
              <>
                {account?.needsReauth && (
                  <div className="error-banner mb-2" role="alert">
                    <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span className="grow">{account.lastError || 'Hackatime says the connection has expired or was revoked.'} Reconnect to resume syncing.</span>
                  </div>
                )}
                {account?.lastError && !account.needsReauth && (
                  <ErrorBanner message={account.lastError} onRetry={() => void sync(false)} />
                )}
                {st.stale && !account?.lastError && !account?.needsReauth && (
                  <div className="error-banner mb-2" role="status" style={{ background: 'var(--gold-soft)', color: 'var(--warn)' }}>
                    <span className="grow">{st.staleReason || 'The data shown in LittleHome may be out of date.'} Press “Sync now” to refresh it.</span>
                  </div>
                )}
                <dl className="kv mb-2">
                  <dt>Account</dt><dd>{account?.label ?? 'Hackatime account'}</dd>
                  <dt>Connected</dt><dd>{account?.connectedAt ? formatDateTime(account.connectedAt) : '—'}</dd>
                  <dt>Last successful sync</dt><dd>{account?.lastSuccessAt ? formatDateTime(account.lastSuccessAt) : 'Not synced yet'}</dd>
                  <dt>Last attempt</dt><dd>{account?.lastSyncAt ? formatDateTime(account.lastSyncAt) : '—'}</dd>
                  {account?.nextRetryAt && <><dt>Next automatic retry</dt><dd>{formatDateTime(account.nextRetryAt)}</dd></>}
                  <dt>History available from</dt><dd>{account?.historyStart ?? 'Not synced yet'}</dd>
                  <dt>Coding streak</dt><dd>{account?.streakDays !== null && account?.streakDays !== undefined ? `${account.streakDays} day${account.streakDays === 1 ? '' : 's'}` : '—'}</dd>
                  <dt>Permissions granted</dt><dd>{account?.scope || 'profile read'}</dd>
                </dl>
                <div className="row wrap">
                  <button type="button" className="btn" disabled={syncing} onClick={() => void sync(false)}>
                    <RefreshCw size={14} className={syncing ? 'spin' : ''} /> {syncing ? 'Syncing…' : 'Sync now'}
                  </button>
                  {account?.historyStart && (
                    <button type="button" className="btn btn-outline" disabled={syncing} onClick={() => void sync(true)} title={`Load up to ${st.backfillDays} more days before ${account.historyStart}`}>
                      Load older history
                    </button>
                  )}
                  <button type="button" className="btn btn-outline" disabled={busyAction === 'connect'} onClick={() => void connect()}>
                    <Link2 size={14} /> Reconnect
                  </button>
                  <button type="button" className="btn btn-danger" disabled={busyAction === 'disconnect'} onClick={() => void disconnect()}>
                    <Unplug size={14} /> {busyAction === 'disconnect' ? 'Disconnecting…' : 'Disconnect'}
                  </button>
                </div>
                <p className="xs muted mt-2">
                  Automatic sync runs about every {st.intervalMinutes} minutes when enabled and skips polling while Hackatime asks to wait. Imported coding rows are refreshed by source identifier, so repeated syncs never duplicate them. Disconnecting removes imported Hackatime rows and the token; your timer and manual entries stay.
                </p>
              </>
            )}

            {st.connected && (
              <div className="mt-3">
                <div className="divider" />
                <div className="row-between mb-1">
                  <h4><Timer size={15} style={{ verticalAlign: -2, marginRight: 6 }} />Match Hackatime projects to LittleHome projects</h4>
                  <span className="xs muted">Nothing is matched automatically</span>
                </div>
                <p className="small muted mb-2">
                  Choose a LittleHome project for each Hackatime project you want to count towards it. Only the matches you confirm here are used; imported coding time is never merged on its own.
                </p>
                {htProjects.error && <ErrorBanner message={htProjects.error} onRetry={htProjects.reload} />}
                {htProjects.loading && !htProjects.data ? <Loading label="Loading Hackatime projects…" /> : htList.length === 0 ? (
                  <p className="small muted">No Hackatime projects yet. Run “Sync now” to fetch your projects.</p>
                ) : (
                  <div className="stack-sm">
                    {htList.map((p: any) => (
                      <div className="mapping-row" key={p.name}>
                        <div className="grow" style={{ minWidth: 0 }}>
                          <div className="strong small truncate">{p.name}{p.archived ? <span className="xs muted"> · archived</span> : null}</div>
                          <div className="xs muted">{fmtHours(p.totalSeconds)} all-time{p.languages?.length ? ` · ${p.languages.join(', ')}` : ''}</div>
                        </div>
                        <select
                          className="select"
                          style={{ width: 'auto', maxWidth: 220 }}
                          value={p.mappedProjectId ?? ''}
                          disabled={mappingBusy === p.name}
                          aria-label={`LittleHome project for ${p.name}`}
                          onChange={(e) => void mapProject(p.name, e.target.value)}
                        >
                          <option value="">Not linked</option>
                          {projectList.map((pr: any) => <option key={pr.id} value={pr.id}>{pr.name}</option>)}
                        </select>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
