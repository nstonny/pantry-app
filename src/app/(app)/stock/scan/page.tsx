import { getLocale, getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { ScanClient } from './ScanClient';

export async function generateMetadata() {
  const t = await getTranslations('scan');
  return { title: t('title') };
}

export default async function ScanPage() {
  const t = await getTranslations('scan');
  const tc = await getTranslations('common');
  const locale = await getLocale();
  return (
    <>
      <Header title={t('title')} backHref="/stock" backLabel={tc('back')} />
      <ScanClient locale={locale as 'de' | 'en'} />
    </>
  );
}
