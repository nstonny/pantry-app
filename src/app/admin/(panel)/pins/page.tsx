import Link from 'next/link';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Lamp } from '@/client/admin/Lamp';
import { pinOverview } from '@/server/admin/businesses';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('admin.pins');
  return { title: t('title') };
}

export default async function PinsPage() {
  const t = await getTranslations('admin.pins');
  const ts = await getTranslations('admin.state');
  const format = await getFormatter();
  const rows = await pinOverview();
  return (
    <>
      <h1>{t('title')}</h1>
      <p className="mt-1 max-w-xl text-sm text-ink-muted">{t('intro')}</p>
      {rows.length === 0 ? (
        <p className="mt-4 text-ink-muted">{ts('noPins')}</p>
      ) : (
        <div className="card mt-4 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead>
              <tr className="label">
                <th className="px-4 py-2">{t('business')}</th>
                <th className="px-4 py-2">{t('pin')}</th>
                <th className="px-4 py-2">{t('devices')}</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-rule hover:bg-accent-soft">
                  <td className="px-4 py-2 font-medium">{r.name}</td>
                  <td className="px-4 py-2">
                    {r.current_pin ? (
                      <span className="tabular mr-3 text-base font-semibold tracking-widest">
                        {r.current_pin}
                      </span>
                    ) : null}
                    <Lamp state={r.has_pin ? 'ok' : 'warn'}>
                      {r.has_pin
                        ? r.pin_changed_at
                          ? t('changedAt', {
                              date: format.dateTime(new Date(r.pin_changed_at), {
                                dateStyle: 'medium',
                              }),
                            })
                          : t('set')
                        : t('none')}
                    </Lamp>
                    {r.has_pin && !r.current_pin ? (
                      <p className="mt-1 text-xs text-ink-muted">{t('notKept')}</p>
                    ) : null}
                  </td>
                  <td className="tabular px-4 py-2">{r.active ? r.devices : t('locked')}</td>
                  <td className="px-4 py-2 text-right">
                    <Link className="font-semibold underline" href={`/admin/businesses/${r.id}`}>
                      {t('manage')}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
