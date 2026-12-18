import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { ApiError } from '@/server/http';
import { getProduct } from '@/server/services/products';
import { CountPad } from './CountPad';

export default async function CountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations('count');
  const tc = await getTranslations('common');
  const locale = await getLocale();
  const product = await getProduct(id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  return (
    <>
      <Header
        title={t('title')}
        eyebrow={product.name}
        backHref={`/stock/${id}`}
        backLabel={tc('back')}
      />
      <CountPad locale={locale} productId={id} unit={product.unit} previous={product.on_hand} />
    </>
  );
}
