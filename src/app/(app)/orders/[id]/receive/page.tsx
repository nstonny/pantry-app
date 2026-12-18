import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { ApiError } from '@/server/http';
import { getOrder } from '@/server/services/orders';
import { ReceiveLines } from './ReceiveLines';

export default async function ReceivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations('receive');
  const tc = await getTranslations('common');
  const locale = await getLocale();
  const order = await getOrder(id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  return (
    <>
      <Header
        title={t('title')}
        eyebrow={order.supplier_name}
        backHref={`/orders/${id}`}
        backLabel={tc('back')}
      />
      <ReceiveLines key={order.status} locale={locale} order={order} />
    </>
  );
}
