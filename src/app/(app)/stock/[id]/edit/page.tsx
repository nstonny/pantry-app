import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { ApiError } from '@/server/http';
import { getProduct } from '@/server/services/products';
import { listSuppliers } from '@/server/services/suppliers';
import { ProductForm } from '../../ProductForm';
import { DeleteProduct } from './DeleteProduct';

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations('product');
  const tc = await getTranslations('common');
  const locale = await getLocale();
  const product = await getProduct(id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const suppliers = (await listSuppliers()).map((s) => ({ id: s.id, name: s.name }));
  return (
    <>
      <Header
        title={t('editTitle')}
        eyebrow={product.name}
        backHref={`/stock/${id}`}
        backLabel={tc('back')}
      />
      <ProductForm locale={locale} suppliers={suppliers} product={product} />
      <div className="px-4 pb-8 pt-4">
        <DeleteProduct id={id} />
      </div>
    </>
  );
}
