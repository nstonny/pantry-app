import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { Tag } from '@/client/components/Tag';
import { formatDateTime, formatQuantity } from '@/i18n/format';
import { getBusiness } from '@/server/business';
import { ApiError } from '@/server/http';
import { getProduct } from '@/server/services/products';
import { ItemSteppers } from './ItemSteppers';

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations('product');
  const tStock = await getTranslations('stock');
  const tc = await getTranslations('common');
  const locale = await getLocale();
  const { timeZone } = await getBusiness();
  const product = await getProduct(id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  return (
    <>
      <Header
        title={product.name}
        eyebrow={product.supplier_name}
        backHref="/stock"
        backLabel={tStock('title')}
        actions={
          <Link
            href={`/stock/${id}/edit`}
            className="inline-flex min-h-11 items-center px-2 text-accent-ink"
          >
            {t('edit')}
          </Link>
        }
      />
      <section className="border-b border-rule px-4 py-5">
        <div className="flex items-baseline justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-ink-muted">{t('onHand')}</div>
            <div className={`font-display text-5xl tabular ${product.low ? 'text-danger' : ''}`}>
              {tc('quantity', {
                value: formatQuantity(locale, product.on_hand),
                unit: product.unit,
              })}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs font-medium text-ink-muted">{t('daysLeft')}</div>
            <div className="text-2xl tabular">
              {tStock('daysLeft', {
                days: formatQuantity(locale, product.days_left),
                count: Number(product.days_left),
              })}
            </div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          {product.low ? <Tag tone="danger">{tStock('low')}</Tag> : null}
          {product.on_order ? <Tag tone="ok">{tStock('onOrder')}</Tag> : null}
          <span>
            {product.last_counted_at
              ? t('lastCounted', {
                  when: formatDateTime(locale, new Date(product.last_counted_at), timeZone),
                })
              : t('neverCounted')}
          </span>
        </div>
        <Link
          href={`/stock/${id}/count`}
          className="mt-4 flex min-h-11 w-full items-center justify-center rounded-sm bg-accent-ink px-4 text-white"
        >
          {t('count')}
        </Link>
      </section>
      <section className="px-4 py-4">
        <h2 className="mb-1 text-xl">{t('threeNumbers')}</h2>
        <p className="mb-3 text-sm text-ink-muted">{t('threeNumbersHint')}</p>
        <ItemSteppers locale={locale} product={product} />
      </section>
    </>
  );
}
