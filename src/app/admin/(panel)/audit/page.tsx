import { getFormatter, getTranslations } from 'next-intl/server';
import { recentAudit } from '@/server/admin/businesses';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('admin.audit');
  return { title: t('title') };
}

export default async function AuditPage() {
  const t = await getTranslations('admin.audit');
  const ts = await getTranslations('admin.state');
  const format = await getFormatter();
  const rows = await recentAudit();
  return (
    <>
      <h1>{t('title')}</h1>
      {rows.length === 0 ? (
        <p className="mt-4 text-ink-muted">{ts('noAudit')}</p>
      ) : (
        <div className="card mt-4 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead>
              <tr className="label">
                <th className="px-4 py-2">{t('time')}</th>
                <th className="px-4 py-2">{t('admin')}</th>
                <th className="px-4 py-2">{t('business')}</th>
                <th className="px-4 py-2">{t('action')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-rule hover:bg-accent-soft">
                  <td className="tabular px-4 py-2">
                    {format.dateTime(r.at, { dateStyle: 'short', timeStyle: 'medium' })}
                  </td>
                  <td className="px-4 py-2">{r.adminName}</td>
                  <td className="px-4 py-2">{r.businessName || '–'}</td>
                  <td className="code px-4 py-2">{r.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
