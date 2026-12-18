'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { locales, type Locale } from '@/i18n/config';

const setLocaleCookie = (value: Locale) => {
  document.cookie = `pantry_locale=${value}; path=/; max-age=34560000; samesite=lax`;
};

/**
 * DE | EN toggle on the PIN screen. A locked device has no business yet, so the choice is only
 * remembered on this device (the language cookie); after unlocking, the business language applies.
 */
export function LockedLanguageToggle({ locale }: { locale: Locale }) {
  const t = useTranslations('settings.language');
  const router = useRouter();
  function choose(next: Locale) {
    if (next === locale) return;
    setLocaleCookie(next);
    router.refresh();
  }
  return (
    <div
      role="group"
      aria-label={t('heading')}
      className="inline-flex overflow-hidden rounded-sm border border-control text-xs font-semibold uppercase"
    >
      {locales.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-label={t(l)}
          aria-pressed={locale === l}
          onClick={() => choose(l)}
          className={`min-h-9 min-w-9 px-2 ${locale === l ? 'bg-accent-ink text-white' : 'text-ink-muted'}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
