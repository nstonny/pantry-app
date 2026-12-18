import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { listSuppliers } from '@/server/services/suppliers';
import { ProductForm } from '../ProductForm';

export async function generateMetadata() {
  const t = await getTranslations('product');
  return { title: t('newTitle') };
}

export default async function NewProductPage({
  searchParams,
}: {
  searchParams: Promise<{ supplier?: string }>;
}) {
  const { supplier } = await searchParams;
  const t = await getTranslations('product');
  const tStock = await getTranslations('stock');
  const tSup = await getTranslations('suppliers');
  const tc = await getTranslations('common');
  const locale = await getLocale();
  const suppliers = (await listSuppliers()).map((s) => ({ id: s.id, name: s.name }));
  return (
    <>
      <Header title={t('newTitle')} backHref="/stock" backLabel={tc('back')} />
      {suppliers.length === 0 ? (
        <div className="px-4 py-10 text-center">
          <p className="mb-4 text-ink-muted">{tStock('needSupplierFirst')}</p>
          <Link
            href="/suppliers/new"
            className="inline-flex min-h-11 items-center rounded-sm bg-accent-ink px-4 text-white"
          >
            {tSup('emptyAction')}
          </Link>
        </div>
      ) : (
        <ProductForm
          locale={locale}
          suppliers={suppliers}
          defaultSupplierId={suppliers.some((s) => s.id === supplier) ? supplier : undefined}
        />
      )}
    </>
  );
}
