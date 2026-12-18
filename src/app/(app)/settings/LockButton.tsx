'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/client/components/Button';
import { purgePageCache } from '@/client/sw-register';

export function LockButton() {
  const t = useTranslations('settings.device');
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="danger"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch('/api/lock', { method: 'POST' }).catch(() => undefined);
        await purgePageCache();
        // Full navigation so no client cache of the unlocked app survives.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign('/unlock');
      }}
    >
      {t('lock')}
    </Button>
  );
}
