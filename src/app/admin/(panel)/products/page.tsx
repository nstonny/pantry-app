import { getTranslations } from 'next-intl/server';
import { listBusinesses } from '@/server/admin/businesses';
import { UploadForm } from './UploadForm';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('admin.products');
  return { title: t('title') };
}

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ business?: string }>;
}) {
  const t = await getTranslations('admin.products');
  const { business } = await searchParams;
  const businesses = (await listBusinesses()).map((b) => ({ id: b.id, name: b.name }));
  return (
    <>
      <h1 className="text-2xl">{t('title')}</h1>
      <p className="mt-1 max-w-xl text-sm text-ink-muted">{t('intro')}</p>
      <UploadForm businesses={businesses} initialBusiness={business ?? ''} />
    </>
  );
}
