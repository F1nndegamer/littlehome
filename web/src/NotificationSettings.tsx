import { useEffect, useState } from 'react';
import { Bell, Smartphone } from 'lucide-react';
import { api } from './api';
import { useFetch, friendlyError } from './utils';
import { useToast } from './toast';
import { devicePushState, disablePush, enablePush, pushSupported } from './push';

interface ReminderSettings {
  morningEnabled: boolean;
  morningTime: string;
  eveningEnabled: boolean;
  eveningTime: string;
  weeklyEnabled: boolean;
  weeklyTime: string;
}

const DEFAULT_FORM: ReminderSettings = {
  morningEnabled: false, morningTime: '08:00',
  eveningEnabled: false, eveningTime: '21:00',
  weeklyEnabled: false, weeklyTime: '17:00',
};

type DeviceState = 'loading' | 'subscribed' | 'not-subscribed' | 'denied' | 'unsupported';

export function NotificationSettings() {
  const { toast } = useToast();
  const status = useFetch<{ devices: number; reminders: ReminderSettings; timezone: string }>('/api/notifications/status');
  const [form, setForm] = useState<ReminderSettings>(DEFAULT_FORM);
  const [loaded, setLoaded] = useState(false);
  const [device, setDevice] = useState<DeviceState>('loading');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (status.data && !loaded) {
      setForm({ ...DEFAULT_FORM, ...status.data.reminders });
      setLoaded(true);
    }
  }, [status.data, loaded]);

  useEffect(() => {
    void devicePushState().then(setDevice);
  }, []);

  const refresh = () => {
    status.reload();
    void devicePushState().then(setDevice);
  };

  const turnOn = async () => {
    setBusy('on');
    try {
      const res = await enablePush();
      if (res === 'granted') {
        toast('Notifications are on for this device');
        refresh();
      } else if (res === 'denied') {
        toast('Notifications are blocked in this browser', { error: true });
        refresh();
      } else {
        toast('Permission was not given', { error: true });
      }
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setBusy(null); }
  };

  const turnOff = async () => {
    setBusy('off');
    try {
      await disablePush();
      toast('This device will not get notifications');
      refresh();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setBusy(null); }
  };

  const sendTest = async () => {
    setBusy('test');
    try {
      await api('/api/notifications/test', { body: {} });
      toast('Test notification sent');
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setBusy(null); }
  };

  const save = async () => {
    setBusy('save');
    try {
      await api('/api/settings', { method: 'PUT', body: { reminders: form } });
      toast('Reminder settings saved');
      status.reload();
    } catch (err) { toast(friendlyError(err), { error: true }); } finally { setBusy(null); }
  };

  const set = <K extends keyof ReminderSettings>(key: K, value: ReminderSettings[K]) => setForm((f) => ({ ...f, [key]: value }));
  const devices = status.data?.devices ?? 0;

  return (
    <section className="card settings-section mb-3">
      <h3 className="mb-1">Notifications &amp; reminders</h3>
      <p className="small muted mb-2">
        LittleHome can send notifications even when the site is closed, after you install it or allow notifications once.
        On phones, add LittleHome to your home screen first (browser menu → Add to Home Screen / Install app). On iPhone and iPad, push works only for the installed app (iOS 16.4 or newer).
      </p>

      {!pushSupported() || device === 'unsupported' ? (
        <p className="small muted">This browser does not support push notifications. Try a current version of Chrome, Edge, Firefox or Safari.</p>
      ) : device === 'denied' ? (
        <div className="error-banner mb-2" role="status">
          <span>Notifications are blocked for this site in your browser. Allow them in the browser’s site settings, then reload this page.</span>
        </div>
      ) : device === 'subscribed' ? (
        <div className="row wrap mb-2">
          <span className="chip chip-moss"><Bell size={12} /> This device gets notifications</span>
          <span className="xs muted">{devices} device{devices === 1 ? '' : 's'} registered</span>
          <div className="grow" />
          <button type="button" className="btn btn-outline btn-sm" disabled={busy !== null} onClick={() => void sendTest()}>{busy === 'test' ? 'Sending…' : 'Send test'}</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => void turnOff()}>{busy === 'off' ? 'Turning off…' : 'Turn off on this device'}</button>
        </div>
      ) : (
        <div className="row wrap mb-2">
          <button type="button" className="btn btn-outline" disabled={busy !== null || device === 'loading'} onClick={() => void turnOn()}>
            <Smartphone size={15} /> {busy === 'on' ? 'Turning on…' : 'Turn on notifications for this device'}
          </button>
          <span className="xs muted">{devices > 0 ? `${devices} other device${devices === 1 ? '' : 's'} already registered.` : 'No device registered yet.'}</span>
        </div>
      )}

      <div className="divider" />
      <div className="switch-row">
        <div>
          <div className="title">Morning reminder</div>
          <div className="desc">Today’s events, due tasks and habit progress.</div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <input type="time" className="input" style={{ width: 112 }} aria-label="Morning reminder time" value={form.morningTime} onChange={(e) => set('morningTime', e.target.value)} />
          <label className="switch">
            <input type="checkbox" checked={form.morningEnabled} onChange={(e) => set('morningEnabled', e.target.checked)} aria-label="Morning reminder" />
            <span />
          </label>
        </div>
      </div>
      <div className="switch-row">
        <div>
          <div className="title">Evening nudge</div>
          <div className="desc">Pick a top task and close the day. Skipped if you already closed the day.</div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <input type="time" className="input" style={{ width: 112 }} aria-label="Evening nudge time" value={form.eveningTime} onChange={(e) => set('eveningTime', e.target.value)} />
          <label className="switch">
            <input type="checkbox" checked={form.eveningEnabled} onChange={(e) => set('eveningEnabled', e.target.checked)} aria-label="Evening nudge" />
            <span />
          </label>
        </div>
      </div>
      <div className="switch-row">
        <div>
          <div className="title">Weekly review reminder (Sunday)</div>
          <div className="desc">Real numbers from your week and a link to the weekly review.</div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <input type="time" className="input" style={{ width: 112 }} aria-label="Weekly review reminder time" value={form.weeklyTime} onChange={(e) => set('weeklyTime', e.target.value)} />
          <label className="switch">
            <input type="checkbox" checked={form.weeklyEnabled} onChange={(e) => set('weeklyEnabled', e.target.checked)} aria-label="Weekly review reminder" />
            <span />
          </label>
        </div>
      </div>
      <p className="xs muted mt-2 mb-2">Reminder times use the server timezone{status.data?.timezone ? ` (${status.data.timezone})` : ''}. A reminder is sent only while at least one device is registered.</p>
      <button type="button" className="btn btn-outline" disabled={busy !== null || !loaded} onClick={() => void save()}>{busy === 'save' ? 'Saving…' : 'Save reminder settings'}</button>
    </section>
  );
}
