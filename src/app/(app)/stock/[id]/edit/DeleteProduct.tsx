'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/client/api';
import { Button } from '@/client/components/Button';

export function DeleteProduct({ id }: { id: string }) {
  const t = useTranslations('product');
  const tc = useTranslations('common');
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <Button variant="danger" block onClick={() => setConfirming(true)}>
        {t('delete')}
      </Button>
    );
  }
  return (
    <div
      role="alertdialog"
      aria-label={t('delete')}
      className="rounded-sm border border-danger p-3"
    >
      <p className="mb-3 text-sm">{t('deleteConfirm')}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => setConfirming(false)}>{tc('cancel')}</Button>
        <Button
          variant="danger"
          onClick={async () => {
            const res = await api('DELETE', `/api/products/${id}`);
            if (res.ok) {
              router.push('/stock');
              router.refresh();
            }
          }}
        >
          {tc('delete')}
        </Button>
      </div>
    </div>
  );
}
