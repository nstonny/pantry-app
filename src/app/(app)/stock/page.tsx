import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { SearchableList } from '@/client/components/SearchableList';
import { ListRow } from '@/client/components/ListRow';
import { Tag } from '@/client/components/Tag';
import { formatQuantity } from '@/i18n/format';
import { listProducts, type StockFilter } from '@/server/services/products';
import { listSuppliers } from '@/server/services/suppliers';

export async function generateMetadata() {
  const t = await getTranslations('stock');
  return { title: t('title') };
}

const filters: StockFilter[] = ['all', 'at_minimum', 'above'];

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const { filter: raw } = await searchParams;
  const filter: StockFilter = (filters as string[]).includes(raw ?? '')
    ? (raw as StockFilter)
    : 'all';
  const t = await getTranslations('stock');
  const tCommon = await getTranslations('common');
  const locale = await getLocale();
  const [all, suppliers] = await Promise.all([listProducts('all'), listSuppliers()]);
  const products =
    filter === 'all' ? all : all.filter((p) => (filter === 'at_minimum' ? p.low : !p.low));

  if (all.length === 0) {
    return (
      <>
        <Header title={t('title')} />
        <div className="px-4 py-10 text-center">
          <p className="mb-2 text-ink-muted">{t('empty')}</p>
          {suppliers.length === 0 ? (
            <>
              <p className="mb-4 text-sm text-ink-muted">{t('needSupplierFirst')}</p>
              <Link
                href="/suppliers/new"
                className="inline-flex min-h-11 items-center rounded-sm bg-accent-ink px-4 text-white"
              >
                {(await getTranslations('suppliers'))('emptyAction')}
              </Link>
            </>
          ) : (
            <Link
              href="/stock/new"
              className="mt-2 inline-flex min-h-11 items-center rounded-sm bg-accent-ink px-4 text-white"
            >
              {t('emptyAction')}
            </Link>
          )}
        </div>
      </>
    );
  }

  return (
    <>
      <Header
        title={t('title')}
        actions={
          <Link
            href="/stock/new"
            className="inline-flex min-h-11 items-center rounded-sm border border-control bg-surface px-3 text-sm font-semibold text-accent-ink"
          >
            {t('add')}
          </Link>
        }
      />
      <div className="px-4 pb-2">
        <Link
          href="/stock/scan"
          className="inline-flex min-h-11 w-full items-center justify-center rounded-sm border border-control bg-surface px-3 text-sm font-semibold text-accent-ink"
        >
          {t('scan')}
        </Link>
      </div>
      <nav aria-label={t('filters.label')} className="flex gap-2 px-4 pb-2">
        {filters.map((f) => (
          <Link
            key={f}
            href={f === 'all' ? '/stock' : `/stock?filter=${f}`}
            aria-current={f === filter ? 'page' : undefined}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm border px-3 text-sm ${f === filter ? 'border-accent bg-accent-ink text-white' : 'border-control'}`}
          >
            {t(`filters.${f}`)}
          </Link>
        ))}
      </nav>
      {products.length === 0 ? (
        <p className="px-4 py-8 text-center text-ink-muted">{t('noneInFilter')}</p>
      ) : (
        <SearchableList
          listClassName="card mx-4 mt-1 overflow-hidden"
          rows={products.map((p) => ({
            id: p.id,
            name: p.name,
            code: p.code,
            node: (
              <ListRow
                key={p.id}
                href={`/stock/${p.id}`}
                title={
                  <span className="flex items-center gap-2">
                    <span className="truncate">{p.name}</span>
                    {p.on_order ? <Tag tone="ok">{t('onOrder')}</Tag> : null}
                  </span>
                }
                subtitle={[
                  p.code,
                  p.supplier_name,
                  t('minShort', { min: formatQuantity(locale, p.min_stock) }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={
                  <>
                    <div className={p.low ? 'font-semibold text-danger' : ''}>
                      {tCommon('quantity', {
                        value: formatQuantity(locale, p.on_hand),
                        unit: p.unit,
                      })}
                    </div>
                    <div className="text-xs text-ink-muted">
                      {t('daysLeft', {
                        days: formatQuantity(locale, p.days_left),
                        count: Number(p.days_left),
                      })}
                    </div>
                  </>
                }
              />
            ),
          }))}
        />
      )}
    </>
  );
}
