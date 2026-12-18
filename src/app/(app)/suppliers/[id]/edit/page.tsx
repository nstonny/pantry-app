import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { ApiError } from '@/server/http';
import { getSupplier } from '@/server/services/suppliers';
import { SupplierForm } from '../../SupplierForm';

export default async function EditSupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations('suppliers');
  const tc = await getTranslations('common');
  const supplier = await getSupplier(id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  return (
    <>
      <Header
        title={t('editTitle')}
        eyebrow={supplier.name}
        backHref={`/suppliers/${id}`}
        backLabel={tc('back')}
      />
      <SupplierForm supplier={supplier} />
    </>
  );
}
