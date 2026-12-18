'use client';

import { useTranslations } from 'next-intl';
import { useChooseLanguage } from '@/client/components/useChooseLanguage';
import { locales, type Locale } from '@/i18n/config';

/** Deutsch / English switch (FR-023) on the Settings page. */
export function LanguageSwitch({ current }: { current: Locale }) {
  const t = useTranslations('settings.language');
  const te = useTranslations('errors');
  const { selected, choose, failed, pending } = useChooseLanguage(current);

  return (
    <div>
      <div
        role="radiogroup"
        aria-label={t('heading')}
        className="grid grid-cols-2 gap-2"
        aria-busy={pending}
      >
        {locales.map((locale) => (
          <button
            key={locale}
            type="button"
            role="radio"
            aria-checked={selected === locale}
            lang={locale}
            onClick={() => void choose(locale)}
            className={`min-h-11 rounded-sm border px-3 ${selected === locale ? 'border-accent bg-accent-ink text-white' : 'border-control'}`}
          >
            {t(locale)}
          </button>
        ))}
      </div>
      {failed ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {te('network')}
        </p>
      ) : null}
    </div>
  );
}
