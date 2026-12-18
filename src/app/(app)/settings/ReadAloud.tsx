'use client';

import { useTranslations } from 'next-intl';
import { useBriefSpeech } from '@/client/speech/BriefSpeech';

/** Per-device switch for reading the brief aloud when the Brief tab is tapped. */
export function ReadAloud() {
  const t = useTranslations('settings.readAloud');
  const { autoRead, setAutoRead } = useBriefSpeech();
  return (
    <label className="flex min-h-11 items-center gap-3">
      <input
        type="checkbox"
        checked={autoRead}
        onChange={(e) => setAutoRead(e.target.checked)}
        className="size-5 accent-accent-ink"
      />
      <span>{t('label')}</span>
    </label>
  );
}
