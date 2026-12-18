import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { ListRow } from '@/client/components/ListRow';
import { Tag } from '@/client/components/Tag';
import { listSuppliers } from '@/server/services/suppliers';

export async function generateMetadata() {
  const t = await getTranslations('suppliers');
  return { title: t('title') };
}

export default async function SuppliersPage() {
  const t = await getTranslations('suppliers');
  const tc = await getTranslations('channel');
  const suppliers = await listSuppliers();
  return (
    <>
      <Header
        title={t('title')}
        actions={
          <Link
            href="/suppliers/new"
            className="inline-flex min-h-11 items-center rounded-sm border border-control bg-surface px-3 text-sm font-semibold text-accent-ink"
          >
            {t('add')}
          </Link>
        }
      />
      {suppliers.length === 0 ? (
        <div className="px-4 py-10 text-center">
          <p className="mb-4 text-ink-muted">{t('empty')}</p>
          <Link
            href="/suppliers/new"
            className="inline-flex min-h-11 items-center rounded-sm bg-accent-ink px-4 text-white"
          >
            {t('emptyAction')}
          </Link>
        </div>
      ) : (
        <ul className="card mx-4 mt-1 overflow-hidden">
          {suppliers.map((s) => (
            <ListRow
              key={s.id}
              href={`/suppliers/${s.id}`}
              title={s.name}
              subtitle={`${tc(s.channel)} · ${t('productCount', { count: s.product_count ?? 0 })}`}
              trailing={s.order_ready ? <Tag tone="accent">{t('orderReady')}</Tag> : null}
            />
          ))}
        </ul>
      )}
    </>
  );
}
