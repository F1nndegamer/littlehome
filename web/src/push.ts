/** Browser Web Push helpers: register this device, turn it off, and read status. */
import { api } from './api';

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && typeof Notification !== 'undefined' &&
    'serviceWorker' in navigator && 'PushManager' in window;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Does this browser currently hold a push subscription for LittleHome? */
export async function devicePushState(): Promise<'subscribed' | 'not-subscribed' | 'denied' | 'unsupported'> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    return sub ? 'subscribed' : 'not-subscribed';
  } catch {
    return 'not-subscribed';
  }
}

/** Ask for permission, subscribe this device and store it on the server. */
export async function enablePush(): Promise<'granted' | 'denied' | 'default'> {
  if (!pushSupported()) throw new Error('This browser does not support notifications.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission;
  await navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = await api<{ publicKey: string }>('/api/notifications/key');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
    });
  }
  const json = sub.toJSON();
  await api('/api/notifications/subscribe', {
    body: {
      endpoint: json.endpoint,
      keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
    },
  });
  return 'granted';
}

/** Remove this device from push notifications. Other devices stay subscribed. */
export async function disablePush(): Promise<number> {
  const reg = await navigator.serviceWorker.getRegistration('/').catch(() => undefined);
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  const endpoint = sub?.endpoint ?? null;
  const res = await api<{ devices: number }>('/api/notifications/unsubscribe', { body: endpoint ? { endpoint } : { all: true } });
  if (sub) await sub.unsubscribe().catch(() => {});
  return res.devices;
}
