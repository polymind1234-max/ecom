import type { PushSubscriptionPayload } from '../types';

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isWebPushSupported()) return 'unsupported';
  return Notification.permission;
}

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer;
}

export async function getActivePushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export function serializePushSubscription(sub: PushSubscription): PushSubscriptionPayload | null {
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return null;
  return {
    endpoint: json.endpoint,
    expirationTime: json.expirationTime ?? null,
    keys: {
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
    },
  };
}

export async function subscribeBrowserToWebPush(token: string): Promise<
  | { ok: true; subscription: PushSubscriptionPayload; subscriptionId?: string }
  | { ok: false; error: string }
> {
  if (!isWebPushSupported()) {
    return { ok: false, error: 'Web Push notifications are not supported by this browser.' };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return {
      ok: false,
      error:
        'Browser notifications are blocked. Allow notifications in your browser site settings to receive live push alerts.',
    };
  }

  try {
    const keyRes = await fetch('/api/push/vapid-key');
    const keyData = (await keyRes.json()) as { publicKey?: string; error?: string };
    if (!keyRes.ok || !keyData.publicKey) {
      return { ok: false, error: keyData.error || 'Could not retrieve push key from server.' };
    }

    const registration = await navigator.serviceWorker.ready;
    let existing = await registration.pushManager.getSubscription();
    if (!existing) {
      existing = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });
    }

    const payload = serializePushSubscription(existing);
    if (!payload) {
      return { ok: false, error: 'Browser did not return valid push keys.' };
    }

    const subRes = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ subscription: payload }),
    });
    const subData = (await subRes.json()) as {
      ok?: boolean;
      error?: string;
      subscriptionId?: string;
    };
    if (!subRes.ok) {
      return { ok: false, error: subData.error || 'Could not save push subscription.' };
    }

    return { ok: true, subscription: payload, subscriptionId: subData.subscriptionId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to enable Web Push notifications.',
    };
  }
}

export async function unsubscribeBrowserFromWebPush(token: string): Promise<{ ok: boolean; error?: string }> {
  if (!isWebPushSupported()) return { ok: true };
  try {
    const existing = await getActivePushSubscription();
    const endpoint = existing?.endpoint;
    if (existing) {
      await existing.unsubscribe().catch(() => {});
    }
    await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ endpoint }),
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to disable Web Push.',
    };
  }
}

export async function triggerTestWebPush(token: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Could not send test push notification.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error sending test push notification.' };
  }
}
