import { defaultLocale, isLocale, type Locale } from './config';

export interface LocaleInputs {
  businessLocale: string | null | undefined;
  /** Accepted only so callers can pass it; it is deliberately ignored (FR-023). */
  acceptLanguage?: string | null;
}

/** The active locale is the business locale, else German. The browser language never decides. */
export function resolveLocale({ businessLocale }: LocaleInputs): Locale {
  return isLocale(businessLocale) ? businessLocale : defaultLocale;
}
