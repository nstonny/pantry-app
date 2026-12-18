import { getTranslations } from 'next-intl/server';
import { BusinessForm } from '../BusinessForm';

export async function generateMetadata() {
  const t = await getTranslations('admin.businesses');
  return { title: t('new') };
}

export default async function NewBusinessPage() {
  const t = await getTranslations('admin.businesses');
  const zones = Intl.supportedValuesOf('timeZone');
  return (
    <>
      <h1>{t('new')}</h1>
      <BusinessForm
        mode="create"
        timeZones={zones.includes('Europe/Berlin') ? zones : ['Europe/Berlin', ...zones]}
      />
    </>
  );
}
