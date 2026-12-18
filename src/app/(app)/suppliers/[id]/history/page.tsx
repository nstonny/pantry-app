import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { dec, sub, toStr } from '@/domain/decimal';
import { formatDate, formatQuantity, formatSignedQuantity } from '@/i18n/format';
import { getBusiness } from '@/server/business';
import { ApiError } from '@/server/http';
import { supplierHistory } from '@/server/services/orders';
import { getSupplier } from '@/server/services/suppliers';

/** Supplier history with ordered vs received per line (FR-016, T085). */
export default async function SupplierHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations('history');
  const tc = await getTranslations('common');
  const locale = await getLocale();
  const { timeZone } = await getBusiness();
  const [supplier, orders] = await Promise.all([getSupplier(id), supplierHistory(id)]).catch(
    (e) => {
      if (e instanceof ApiError && e.status === 404) notFound();
      throw e;
    },
  );
  const q = (v: string, unit: string) => tc('quantity', { value: formatQuantity(locale, v), unit });
  return (
    <>
      <Header
        title={t('title')}
        eyebrow={supplier.name}
        backHref={`/suppliers/${id}`}
        backLabel={tc('back')}
      />
      {orders.length === 0 ? (
        <p className="px-4 py-8 text-center text-ink-muted">{t('empty')}</p>
      ) : null}
      {orders.map((o) => (
        <section key={o.id} className="border-b border-rule px-4 py-4">
          <h2 className="mb-2 text-lg">
            {o.received_at
              ? t('receivedOn', { date: formatDate(locale, new Date(o.received_at), timeZone) })
              : t('partial')}
          </h2>
          <table className="w-full text-sm tabular">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-ink-muted">
                <th className="py-1 font-normal" />
                <th className="py-1 text-right font-normal">{t('ordered')}</th>
                <th className="py-1 text-right font-normal">{t('received')}</th>
                <th className="py-1 text-right font-normal">{t('difference')}</th>
              </tr>
            </thead>
            <tbody>
              {o.lines.map((l) => {
                const diff =
                  l.received_qty === null ? null : toStr(sub(dec(l.received_qty), dec(l.quantity)));
                return (
                  <tr key={l.id} className="border-t border-rule">
                    <td className="py-2 pr-2">{l.name}</td>
                    <td className="py-2 text-right">{q(l.quantity, l.unit)}</td>
                    <td className="py-2 text-right">
                      {l.received_qty === null ? '–' : q(l.received_qty, l.unit)}
                    </td>
                    <td
                      className={`py-2 text-right ${diff && diff !== '0' ? 'font-medium text-accent-ink' : 'text-ink-muted'}`}
                    >
                      {diff === null ? '–' : formatSignedQuantity(locale, diff)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}
