'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useChooseLanguage } from '@/client/components/useChooseLanguage';
import { locales, type Locale } from '@/i18n/config';

/** Compact DE | EN toggle for the app header. Changes the language of the whole business. */
export function LanguageToggle() {
  const t = useTranslations('settings.language');
  const { selected, choose, pending } = useChooseLanguage(useLocale() as Locale);
  return (
    <div
      role="group"
      aria-label={t('heading')}
      aria-busy={pending}
      className="inline-flex overflow-hidden rounded-sm border border-control text-xs font-semibold uppercase"
    >
      {locales.map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          aria-label={t(locale)}
          aria-pressed={selected === locale}
          onClick={() => void choose(locale)}
          className={`min-h-11 min-w-11 px-2 ${selected === locale ? 'bg-accent-ink text-white' : 'text-ink-muted'}`}
        >
          {locale}
        </button>
      ))}
    </div>
  );
}
