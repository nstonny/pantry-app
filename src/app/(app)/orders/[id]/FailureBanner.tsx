'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/client/api';
import { Button } from '@/client/components/Button';

interface Props {
  orderId: string;
  supplierName: string;
  /** Channels with a contact on file, for Send another way. */
  canEmail: boolean;
  canWhatsapp: boolean;
  sentVia: string | null;
}

/** Failure banner with Retry and Send another way (FR-015, T084). */
export function FailureBanner({ orderId, supplierName, canEmail, canWhatsapp, sentVia }: Props) {
  const t = useTranslations('failure');
  const te = useTranslations('errors');
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const other = sentVia === 'email' ? (canWhatsapp ? 'whatsapp' : null) : canEmail ? 'email' : null;

  async function retry(override: 'email' | 'whatsapp' | null) {
    setBusy(true);
    const res = await api<{ open_url?: string }>(
      'POST',
      `/api/orders/${orderId}/send/retry${override ? `?channel_override=${override}` : ''}`,
    );
    setBusy(false);
    if (res.ok) {
      setMessage(t('retried'));
      if (res.data.open_url) window.location.href = res.data.open_url;
      router.refresh();
    } else setMessage(res.error.message || te('unknown'));
  }

  return (
    <div role="alert" className="mx-4 my-3 rounded-sm border border-danger p-3">
      <p className="font-medium text-danger">{t('title')}</p>
      <p className="text-sm">{t('text', { supplier: supplierName })}</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button variant="danger" disabled={busy} onClick={() => void retry(null)}>
          {t('retry')}
        </Button>
        {other ? (
          <Button disabled={busy} onClick={() => void retry(other)}>
            {other === 'email' ? t('otherEmail') : t('otherWhatsapp')}
          </Button>
        ) : null}
      </div>
      {message ? <p className="mt-2 text-sm">{message}</p> : null}
    </div>
  );
}
