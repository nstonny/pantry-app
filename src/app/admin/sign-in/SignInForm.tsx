'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/client/components/Button';
import { Field, TextInput } from '@/client/components/Field';
import { adminApi } from '@/client/admin/api';

/** Username + password sign-in. After success it goes back to `returnTo` (same-origin path only). */
export function SignInForm({ returnTo }: { returnTo: string }) {
  const t = useTranslations('admin.signIn');
  const [v, setV] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError('');
    const res = await adminApi('POST', '/api/admin/sign-in', v);
    if (res.ok) {
      window.location.assign(returnTo);
      return;
    }
    setBusy(false);
    setError(res.error.message || t('failed'));
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h1 className="text-3xl">{t('title')}</h1>
      <p className="mb-6 mt-2 text-ink-muted">{t('subtitle')}</p>
      <Field label={t('username')}>
        {(p) => (
          <TextInput
            {...p}
            autoComplete="username"
            autoCapitalize="none"
            value={v.username}
            onChange={(e) => setV((s) => ({ ...s, username: e.target.value }))}
          />
        )}
      </Field>
      <Field label={t('password')}>
        {(p) => (
          <TextInput
            {...p}
            type="password"
            autoComplete="current-password"
            value={v.password}
            onChange={(e) => setV((s) => ({ ...s, password: e.target.value }))}
          />
        )}
      </Field>
      <Button type="submit" className="mt-2 w-full" disabled={busy || !v.username || !v.password}>
        {t('submit')}
      </Button>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
