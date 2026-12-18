'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useBriefSpeech } from '@/client/speech/BriefSpeech';

/**
 * Hands the brief's spoken text to the speech provider (so the Brief tab can read it) and offers
 * a button to read it on demand or stop it. The button works whatever the auto-read setting is.
 */
export function ListenButton({ text, lang }: { text: string; lang: string }) {
  const t = useTranslations('brief');
  const { supported, speaking, register, play, stop } = useBriefSpeech();

  useEffect(() => register({ text, lang }), [register, text, lang]);

  if (!supported) return null;
  return (
    <div className="relative mt-4">
      <button
        type="button"
        onClick={speaking ? stop : play}
        aria-pressed={speaking}
        className="flex min-h-11 items-center gap-2 rounded-full bg-white/15 px-4 text-sm font-semibold text-white hover:bg-white/25"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {speaking ? (
            <rect x="6" y="6" width="12" height="12" rx="1.5" />
          ) : (
            <path d="M11 5 6 9H3v6h3l5 4V5ZM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
          )}
        </svg>
        {speaking ? t('stopListening') : t('listen')}
      </button>
    </div>
  );
}
