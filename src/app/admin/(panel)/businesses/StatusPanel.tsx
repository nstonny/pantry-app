'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { adminApi } from '@/client/admin/api';
import { Button } from '@/client/components/Button';
import { Field, TextInput } from '@/client/components/Field';

/** Deactivate / reactivate, and delete with a typed-name confirmation. */
export function StatusPanel({ id, name, active }: { id: string; name: string; active: boolean }) {
  const t = useTranslations('admin.businesses.status');
  const td = useTranslations('admin.businesses.delete');
  const router = useRouter();
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (active && !window.confirm(t('confirmDeactivate'))) return;
    setBusy(true);
    await adminApi('POST', `/api/admin/businesses/${id}/${active ? 'deactivate' : 'reactivate'}`);
    setBusy(false);
    router.refresh();
  }

  async function remove() {
    setBusy(true);
    setError('');
    const res = await adminApi('DELETE', `/api/admin/businesses/${id}`, { confirm_name: confirm });
    setBusy(false);
    if (res.ok) router.push('/admin');
    else setError(res.error.fields.confirm_name ? td('mismatch') : res.error.message);
  }

  return (
    <>
      <section className="mt-8 max-w-xl" aria-labelledby="status-heading">
        <h2 id="status-heading" className="text-lg">
          {t('heading')}
        </h2>
        <p className="mt-1 text-sm text-ink-muted">{active ? t('active') : t('inactive')}</p>
        <Button
          className="mt-2"
          variant={active ? 'danger' : 'primary'}
          disabled={busy}
          onClick={() => void toggle()}
        >
          {active ? t('deactivate') : t('reactivate')}
        </Button>
      </section>
      <section className="mt-8 max-w-xl" aria-labelledby="delete-heading">
        <h2 id="delete-heading" className="text-lg text-danger">
          {td('heading')}
        </h2>
        <p className="mt-1 text-sm text-ink-muted">{td('warning')}</p>
        <Field label={td('confirmLabel')} hint={name}>
          {(p) => (
            <TextInput
              {...p}
              autoComplete="off"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          )}
        </Field>
        <Button
          variant="danger"
          disabled={busy || confirm.trim() !== name.trim() || !name}
          onClick={() => void remove()}
        >
          {td('delete')}
        </Button>
        {error ? (
          <p role="alert" className="mt-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </section>
    </>
  );
}
