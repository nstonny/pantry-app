import { getLocale, getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import type { Locale } from '@/i18n/config';
import { safeNext } from '@/server/access/gate';
import { DEVICE_COOKIE, isDeactivatedDevice } from '@/server/access/service';
import { LockedLanguageToggle } from './LockedLanguageToggle';
import { PinPad } from './PinPad';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('unlock');
  return { title: t('title') };
}

export default async function UnlockPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const t = await getTranslations('unlock');
  const locale = await getLocale();
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <div className="mb-6 flex justify-end">
        <LockedLanguageToggle locale={locale as Locale} />
      </div>
      <div className="mb-8 text-center">
        <h1 className="text-4xl">{t('title')}</h1>
        <p className="mt-2 text-ink-muted">{t('subtitle')}</p>
      </div>
      <PinPad
        next={safeNext(next)}
        locale={locale}
        deactivated={await isDeactivatedDevice((await cookies()).get(DEVICE_COOKIE)?.value)}
      />
      <p className="mt-8 text-center text-sm text-ink-muted">{t('forgot')}</p>
    </main>
  );
}
