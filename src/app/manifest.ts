import type { MetadataRoute } from 'next';
import { resolveLocale } from '@/i18n/resolve';
import { getTranslator } from '@/server/messages/translator';

export const dynamic = 'force-dynamic';

/** Web app manifest in the business language (FR-022: installed app name and description). */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  let businessLocale: string | undefined;
  try {
    const { getBusiness } = await import('@/server/business');
    businessLocale = (await getBusiness()).locale;
  } catch {
    businessLocale = undefined;
  }
  const locale = resolveLocale({ businessLocale });
  const t = getTranslator(locale);
  return {
    name: t('app.name'),
    short_name: t('app.shortName'),
    description: t('app.description'),
    lang: locale,
    start_url: '/brief',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#faf5ec', // = --color-paper
    theme_color: '#faf5ec',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
