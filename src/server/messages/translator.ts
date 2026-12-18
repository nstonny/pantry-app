import { createTranslator } from 'next-intl';
import de from '../../../messages/de.json';
import en from '../../../messages/en.json';
import type { Locale } from '@/i18n/config';

export const catalogues = { de, en } as const;
export type Messages = typeof de;

/**
 * Catalogue translator usable outside React: route handlers, the worker, emails and push text.
 * Uses the same ICU messages as the UI (research §10).
 */
export function getTranslator(locale: Locale) {
  return createTranslator({ locale, messages: catalogues[locale] as Messages });
}

export type Translator = ReturnType<typeof getTranslator>;
