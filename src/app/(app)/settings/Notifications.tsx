'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { api } from '@/client/api';
import { Button } from '@/client/components/Button';
import { registerServiceWorker, SW_URL } from '@/client/sw-register';

type State =
  'unknown' | 'unsupported' | 'denied' | 'enabled' | 'available' | 'notConfigured' | 'failed';

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Enable Web Push on this device (FR-034); on iPhone it needs the installed app (iOS 16.4+). */
export function Notifications() {
  const t = useTranslations('settings.notifications');
  const [state, setState] = useState<State>('unknown');
  const [ios, setIos] = useState(false);

  useEffect(() => {
    const check = async () => {
      const supported =
        'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
      setIos(isIos() && !isStandalone());
      if (!supported) return setState('unsupported');
      if (Notification.permission === 'denied') return setState('denied');
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? 'enabled' : 'available');
    };
    void check();
  }, []);

  async function enable() {
    try {
      const key = await api<{ public_key: string | null }>('GET', '/api/push/subscriptions');
      if (!key.ok || !key.data.public_key) return setState('notConfigured');
      if ((await Notification.requestPermission()) !== 'granted') return setState('denied');
      const reg =
        (await registerServiceWorker()) ??
        (await navigator.serviceWorker.register(SW_URL, { scope: '/' }));
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key.data.public_key),
      });
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const saved = await api('POST', '/api/push/subscriptions', {
        endpoint: json.endpoint,
        keys: json.keys,
      });
      setState(saved.ok ? 'enabled' : 'failed');
    } catch {
      setState('failed');
    }
  }

  return (
    <div>
      {state === 'enabled' ? <p className="text-sm text-ok">{t('enabled')}</p> : null}
      {state === 'available' || state === 'failed' ? (
        <Button onClick={() => void enable()}>{t('enable')}</Button>
      ) : null}
      {state === 'denied' ? <p className="text-sm text-danger">{t('denied')}</p> : null}
      {state === 'unsupported' ? (
        <p className="text-sm text-ink-muted">{t('unsupported')}</p>
      ) : null}
      {state === 'notConfigured' ? (
        <p className="text-sm text-ink-muted">{t('notConfigured')}</p>
      ) : null}
      {state === 'failed' ? <p className="mt-1 text-sm text-danger">{t('failed')}</p> : null}
      {ios ? <p className="mt-2 text-xs text-ink-muted">{t('iosHint')}</p> : null}
    </div>
  );
}
