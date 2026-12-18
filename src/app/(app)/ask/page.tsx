import { getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { AskClient } from './AskClient';

export async function generateMetadata() {
  const t = await getTranslations('ask');
  return { title: t('title') };
}

export default async function AskPage() {
  const t = await getTranslations('ask');
  return (
    <>
      <Header title={t('title')} eyebrow={t('kicker')} />
      <AskClient />
    </>
  );
}
