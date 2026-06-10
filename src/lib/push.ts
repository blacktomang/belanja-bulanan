// Web Push (VAPID) client helpers. The service worker itself is registered by
// vite-plugin-pwa (autoUpdate); here we only drive the PushManager on top of
// the already-registered SW and persist the subscription to Supabase.
import { db } from './db';

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function pushPermission(): NotificationPermission | 'unsupported' {
  if (!isPushSupported()) return 'unsupported';
  return Notification.permission;
}

// base64url VAPID key -> Uint8Array, the form applicationServerKey expects.
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

// Extract the base64 p256dh + auth secrets the server needs to encrypt payloads.
function keysFromSubscription(sub: PushSubscription): { p256dh: string; auth: string } {
  const json = sub.toJSON();
  const keys = json.keys ?? {};
  return { p256dh: keys.p256dh ?? '', auth: keys.auth ?? '' };
}

export async function getActiveSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

// Prompt for permission (if needed), subscribe, and persist. Returns true on
// success. Throws nothing the caller must handle beyond the boolean — failures
// are surfaced via console + the returned false.
export async function enablePush(userId: string): Promise<boolean> {
  if (!isPushSupported()) {
    console.warn('Push not supported in this browser/context.');
    return false;
  }
  if (!VAPID_PUBLIC_KEY) {
    console.error('Missing VITE_VAPID_PUBLIC_KEY in .env.local');
    return false;
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return false;

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  }

  const { p256dh, auth } = keysFromSubscription(sub);
  await db.savePushSubscription({ userId, endpoint: sub.endpoint, p256dh, auth });
  return true;
}

// Unsubscribe locally and drop the row server-side.
export async function disablePush(): Promise<void> {
  const sub = await getActiveSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  await db.deletePushSubscription(endpoint);
}
