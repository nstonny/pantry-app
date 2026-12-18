'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/client/components/Button';

/** Error state for panel screens: a plain message and a retry. */
export default function PanelError({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations('admin.state');
  return (
    <div role="alert" className="card max-w-xl p-4">
      <h1>{t('errorTitle')}</h1>
      <p className="mt-1 text-sm text-ink-muted">{t('errorText')}</p>
      <Button className="mt-3" onClick={reset}>
        {t('retry')}
      </Button>
    </div>
  );
}
