'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { adminApi } from '@/client/admin/api';
import { Button } from '@/client/components/Button';
import { Field, TextInput } from '@/client/components/Field';

/** Set or generate a new PIN for the customer (also the reset for a forgotten PIN). */
export function PinPanel({ id, changedAt }: { id: string; changedAt: string | null }) {
  const t = useTranslations('admin.businesses.pin');
  const [pin, setPin] = useState('');
  const [shown, setShown] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function apply(generate: boolean) {
    setBusy(true);
    setShown(null);
    const res = await adminApi<{ pin?: string }>(
      'PUT',
      `/api/admin/businesses/${id}/pin`,
      generate ? { generate: true } : { pin },
    );
    setBusy(false);
    if (!res.ok) {
      setMessage({ ok: false, text: res.error.message });
      return;
    }
    setPin('');
    setShown(res.data?.pin ?? null);
    setMessage({ ok: true, text: t('changed') });
  }

  return (
    <section className="mt-8 max-w-xl" aria-labelledby="pin-heading">
      <h2 id="pin-heading" className="text-lg">
        {t('heading')}
      </h2>
      <p className="mt-1 text-sm text-ink-muted">{changedAt ? t('hasPin') : t('noPin')}</p>
      <Field label={t('new')} error={undefined}>
        {(p) => (
          <TextInput
            {...p}
            inputMode="numeric"
            autoComplete="off"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || pin.length !== 6} onClick={() => void apply(false)}>
          {t('set')}
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void apply(true)}>
          {t('generate')}
        </Button>
      </div>
      {shown ? (
        <p className="mt-3" role="status">
          {t('shownOnce')}{' '}
          <span className="tabular font-mono text-2xl" data-testid="generated-pin">
            {shown}
          </span>
        </p>
      ) : null}
      {message ? (
        <p role="status" className={`mt-2 text-sm ${message.ok ? 'text-ok' : 'text-danger'}`}>
          {message.text}
        </p>
      ) : null}
      <p className="mt-2 text-sm text-ink-muted">{t('locksDevices')}</p>
    </section>
  );
}
