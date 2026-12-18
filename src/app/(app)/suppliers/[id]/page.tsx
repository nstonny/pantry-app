import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { SearchableList } from '@/client/components/SearchableList';
import { ListRow } from '@/client/components/ListRow';
import { Tag } from '@/client/components/Tag';
import { formatQuantity } from '@/i18n/format';
import { ApiError } from '@/server/http';
import { listProducts } from '@/server/services/products';
import { getSupplier } from '@/server/services/suppliers';

export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations('suppliers');
  const tc = await getTranslations('channel');
  const tl = await getTranslations('language');
  const tCommon = await getTranslations('common');
  const tStock = await getTranslations('stock');
  const locale = await getLocale();
  const supplier = await getSupplier(id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const products = (await listProducts()).filter((p) => p.supplier_id === id);
  const contact = supplier.channel === 'email' ? supplier.email : supplier.whatsapp;
  return (
    <>
      <Header
        title={supplier.name}
        backHref="/suppliers"
        backLabel={t('title')}
        actions={
          <Link
            href={`/suppliers/${id}/edit`}
            className="inline-flex min-h-11 items-center px-2 text-accent-ink"
          >
            {tCommon('edit')}
          </Link>
        }
      />
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-b border-rule px-4 py-4 text-sm">
        <dt className="text-ink-muted">{t('channel')}</dt>
        <dd>{tc(supplier.channel)}</dd>
        <dt className="text-ink-muted">{t('contact')}</dt>
        <dd className="break-all">{contact}</dd>
        <dt className="text-ink-muted">{t('orderLanguage')}</dt>
        <dd>{tl(supplier.language)}</dd>
        {supplier.lead_days !== null ? (
          <>
            <dt className="text-ink-muted">{t('leadDays')}</dt>
            <dd>{t('leadTime', { days: supplier.lead_days })}</dd>
          </>
        ) : null}
        {supplier.cutoff ? (
          <>
            <dt className="text-ink-muted">{t('cutoff')}</dt>
            <dd>{supplier.cutoff}</dd>
          </>
        ) : null}
        {supplier.usual_delivery ? (
          <>
            <dt className="text-ink-muted">{t('usualDelivery')}</dt>
            <dd>{supplier.usual_delivery}</dd>
          </>
        ) : null}
      </dl>
      <div className="border-b border-rule px-4 py-2">
        <Link
          href={`/suppliers/${id}/history`}
          className="inline-flex min-h-11 items-center text-accent-ink"
        >
          {(await getTranslations('history'))('link')}
        </Link>
      </div>
      <div className="flex items-center justify-between px-4 pb-1 pt-5">
        <h2 className="text-xl">{t('products')}</h2>
        <Link
          href={`/stock/new?supplier=${id}`}
          className="inline-flex min-h-11 items-center text-sm text-accent-ink"
        >
          {t('addProduct')}
        </Link>
      </div>
      {products.length === 0 ? (
        <p className="px-4 py-3 text-ink-muted">{t('noProducts')}</p>
      ) : (
        <SearchableList
          listClassName=""
          rows={products.map((p) => ({
            id: p.id,
            name: p.name,
            code: p.code,
            node: (
              <ListRow
                key={p.id}
                href={`/stock/${p.id}`}
                title={p.name}
                subtitle={[
                  p.code,
                  tStock('minShort', {
                    min: tCommon('quantity', {
                      value: formatQuantity(locale, p.min_stock),
                      unit: p.unit,
                    }),
                  }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={
                  <span className="flex items-center gap-2">
                    {p.low ? <Tag tone="danger">{tStock('low')}</Tag> : null}
                    <span>
                      {tCommon('quantity', {
                        value: formatQuantity(locale, p.on_hand),
                        unit: p.unit,
                      })}
                    </span>
                  </span>
                }
              />
            ),
          }))}
        />
      )}
    </>
  );
}
