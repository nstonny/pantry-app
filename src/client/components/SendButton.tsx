'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { useOnline } from '@/client/useOnline';
import { Button } from './Button';

interface Props {
  orderId: string;
  channel: 'email' | 'whatsapp';
  disabled?: boolean;
  block?: boolean;
}

/**
 * One-tap send (FR-010). One idempotency key per button instance, so a double tap or a retry
 * never sends twice. Disabled while sending and offline. WhatsApp opens the wa.me link.
 */
export function SendButton({ orderId, channel, disabled, block }: Props) {
  const t = useTranslations('send');
  const router = useRouter();
  const online = useOnline();
  const key = useRef<string | null>(null);
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  async function send() {
    if (state === 'sending' || state === 'sent') return;
    key.current ??= crypto.randomUUID();
    setState('sending');
    setMessage(null);
    const res = await fetch(`/api/orders/${orderId}/send`, {
      method: 'POST',
      headers: { 'Idempotency-Key': key.current },
    })
      .then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))
      .catch(() => null);
    if (res && res.status === 200) {
      setState('sent');
      const openUrl = (res.body as { open_url?: string }).open_url;
      if (openUrl) {
        setMessage(t('sentWhatsapp'));
        window.location.href = openUrl;
      } else setMessage(channel === 'whatsapp' ? t('sentWhatsappCloud') : t('sentEmail'));
      router.refresh();
      return;
    }
    setState('failed');
    setMessage(
      (res?.body as { error?: { message?: string } } | null)?.error?.message || t('failed'),
    );
    if (res?.status === 409) {
      key.current = null;
      router.refresh();
    }
  }

  return (
    <div className={block ? 'w-full' : ''}>
      <Button
        variant="primary"
        block={block}
        disabled={disabled || !online || state === 'sending' || state === 'sent'}
        onClick={() => void send()}
      >
        {state === 'sending' ? t('sending') : channel === 'email' ? t('byEmail') : t('byWhatsapp')}
      </Button>
      {!online ? <p className="mt-1 text-sm text-ink-muted">{t('offline')}</p> : null}
      {message ? (
        <p
          role="status"
          className={`mt-1 text-sm ${state === 'failed' ? 'text-danger' : 'text-ok'}`}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
