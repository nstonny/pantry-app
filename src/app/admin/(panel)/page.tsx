import Link from 'next/link';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Lamp } from '@/client/admin/Lamp';
import { listBusinesses } from '@/server/admin/businesses';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('admin.businesses');
  return { title: t('title') };
}

export default async function BusinessesPage() {
  const t = await getTranslations('admin.businesses');
  const format = await getFormatter();
  const rows = await listBusinesses();
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1>{t('title')}</h1>
        <Link
          href="/admin/businesses/new"
          className="inline-flex min-h-11 items-center rounded-sm bg-accent-ink px-4 font-semibold text-white hover:bg-accent-deep"
        >
          {t('new')}
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="mt-6 text-ink-muted">{t('empty')}</p>
      ) : (
        <ul className="card mt-4 overflow-hidden">
          {rows.map((b) => (
            <li key={b.id} className="border-b border-rule last:border-b-0">
              <Link
                href={`/admin/businesses/${b.id}`}
                className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-paper"
              >
                <span className="font-medium">{b.name || t('unnamed')}</span>
                <span className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                  <span className="tabular">
                    {t('counts', { products: b.products, suppliers: b.suppliers })}
                  </span>
                  <span>{format.dateTime(new Date(b.created_at), { dateStyle: 'medium' })}</span>
                  {!b.active ? <Lamp state="err">{t('deactivated')}</Lamp> : null}
                  {!b.set_up ? <Lamp state="warn">{t('notSetUp')}</Lamp> : null}
                  {b.active && b.set_up ? <Lamp state="ok">{t('active')}</Lamp> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
