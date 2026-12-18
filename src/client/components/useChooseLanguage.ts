'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useSetClientLocale } from '@/client/components/ClientIntl';
import { mutate } from '@/client/outbox';
import type { Locale } from '@/i18n/config';

/**
 * Saves the business language (FR-023). Online: PATCH and re-render in place. Offline: queued, and
 * this device switches at once from the cached catalogue. Shared by the Settings switch and the
 * header toggle.
 */
export function useChooseLanguage(current: Locale) {
  const router = useRouter();
  const setClientLocale = useSetClientLocale();
  const [selected, setSelected] = useState<Locale>(current);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  async function choose(locale: Locale) {
    if (locale === selected) return;
    const previous = selected;
    setSelected(locale);
    setFailed(false);
    const res = await mutate('language', 'PATCH', '/api/settings', { locale });
    if (res.status === 'done') {
      startTransition(() => router.refresh());
    } else if (res.status === 'queued') {
      try {
        const catalogue = await fetch(`/api/i18n/${locale}`).then((r) => r.json());
        setClientLocale(locale, catalogue);
        document.documentElement.setAttribute('lang', locale);
      } catch {
        // The change is queued; the screen switches once it syncs.
      }
    } else {
      setSelected(previous);
      setFailed(true);
    }
  }

  return { selected, choose, failed, pending };
}
