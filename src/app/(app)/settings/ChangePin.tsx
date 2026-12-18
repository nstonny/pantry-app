'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/client/api';
import { Button } from '@/client/components/Button';
import { Field, TextInput } from '@/client/components/Field';

/** Change PIN (FR-032): current PIN first; every other device is locked afterwards. */
export function ChangePin() {
  const t = useTranslations('settings.pin');
  const [v, setV] = useState({ current: '', next: '', repeat: '' });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const digits = (s: string) => s.replace(/\D/g, '').slice(0, 6);

  async function change() {
    if (!/^\d{6}$/.test(v.next)) return setMessage({ ok: false, text: t('invalid') });
    if (v.next !== v.repeat) return setMessage({ ok: false, text: t('mismatch') });
    setBusy(true);
    const res = await api('PUT', '/api/settings/pin', { current_pin: v.current, new_pin: v.next });
    setBusy(false);
    if (res.ok) {
      setV({ current: '', next: '', repeat: '' });
      setMessage({ ok: true, text: t('changed') });
    } else setMessage({ ok: false, text: res.error.message });
  }

  const pinInput = (key: keyof typeof v, label: string) => (
    <Field label={label}>
      {(p) => (
        <TextInput
          {...p}
          type="password"
          inputMode="numeric"
          autoComplete={key === 'current' ? 'current-password' : 'new-password'}
          value={v[key]}
          onChange={(e) => setV((s) => ({ ...s, [key]: digits(e.target.value) }))}
        />
      )}
    </Field>
  );

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void change();
      }}
    >
      {pinInput('current', t('current'))}
      <div className="grid grid-cols-2 gap-3">
        {pinInput('next', t('new'))}
        {pinInput('repeat', t('repeat'))}
      </div>
      <Button type="submit" className="mt-2" disabled={busy || !v.current}>
        {t('change')}
      </Button>
      {message ? (
        <p role="status" className={`mt-2 text-sm ${message.ok ? 'text-ok' : 'text-danger'}`}>
          {message.text}
        </p>
      ) : null}
    </form>
  );
}
