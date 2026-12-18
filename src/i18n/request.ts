import { getRequestConfig } from 'next-intl/server';
import { isLocale } from './config';
import { resolveLocale } from './resolve';

/**
 * Cookie remembering the language outside a customer session. A locked device cannot know its
 * business (the PIN picks it), so the PIN screen uses the language last seen on this device; the
 * admin panel's language switch sets it too.
 */
export const LOCALE_COOKIE = 'pantry_locale';

/**
 * The active locale is the business locale (default de); Accept-Language is ignored. Outside a
 * customer session (PIN screen, admin panel) the remembered language cookie applies, if set.
 */
export default getRequestConfig(async () => {
  let businessLocale: string | undefined;
  let inAdmin = false;
  try {
    const { headers } = await import('next/headers');
    inAdmin = (await headers()).get('x-pantry-area') === 'admin';
  } catch {
    inAdmin = false;
  }
  try {
    if (inAdmin) throw new Error('admin panel: use the language cookie');
    const { getBusiness } = await import('@/server/business');
    businessLocale = (await getBusiness()).locale;
  } catch {
    try {
      const { cookies } = await import('next/headers');
      const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value;
      businessLocale = isLocale(fromCookie) ? fromCookie : undefined;
    } catch {
      businessLocale = undefined;
    }
  }
  const locale = resolveLocale({ businessLocale });
  const messages = (await import(`../../messages/${locale}.json`)).default;
  return { locale, messages, timeZone: 'Europe/Berlin' };
});
