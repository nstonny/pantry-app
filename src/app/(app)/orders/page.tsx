import { getLocale, getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { ListRow } from '@/client/components/ListRow';
import { SendButton } from '@/client/components/SendButton';
import { Tag } from '@/client/components/Tag';
import { formatDate } from '@/i18n/format';
import { getBusiness } from '@/server/business';
import { listOrders, type OrderView } from '@/server/services/orders';

export async function generateMetadata() {
  const t = await getTranslations('orders');
  return { title: t('title') };
}

export default async function OrdersPage() {
  const t = await getTranslations('orders');
  const tc = await getTranslations('channel');
  const locale = await getLocale();
  const { timeZone } = await getBusiness();
  const all = await listOrders();
  const ready = all.filter((o) => o.status === 'draft');
  const onTheWay = all.filter((o) => o.status === 'sent' || o.status === 'partially_received');
  const received = all.filter((o) => o.status === 'received').slice(0, 10);

  const row = (o: OrderView) => (
    <ListRow
      key={o.id}
      href={`/orders/${o.id}`}
      title={o.supplier_name}
      subtitle={`${t('lineCount', { count: o.line_count })} · ${tc(o.channel)}${o.sent_at ? ` · ${formatDate(locale, new Date(o.sent_at), timeZone)}` : ''}`}
      trailing={
        <Tag tone={o.status === 'draft' ? 'accent' : o.status === 'received' ? 'ok' : 'neutral'}>
          {t(`status.${o.status}`)}
        </Tag>
      }
    />
  );

  const section = (title: string, orders: OrderView[], withSend = false) =>
    orders.length === 0 ? null : (
      <section key={title} className="card mx-4 mt-4 overflow-hidden">
        <h2 className="px-4 pb-1 pt-4 text-lg">{title}</h2>
        <ul>
          {orders.map((o) =>
            withSend ? (
              <li key={o.id} className="border-b border-rule last:border-b-0">
                <ul>{row(o)}</ul>
                <div className="px-4 pb-3">
                  <SendButton
                    orderId={o.id}
                    channel={o.channel}
                    disabled={o.line_count === 0}
                    block
                  />
                </div>
              </li>
            ) : (
              row(o)
            ),
          )}
        </ul>
      </section>
    );

  return (
    <>
      <Header title={t('title')} />
      {all.length === 0 ? (
        <p className="px-4 py-10 text-center text-ink-muted">{t('empty')}</p>
      ) : null}
      {section(t('ready'), ready, true)}
      {section(t('onTheWay'), onTheWay)}
      {section(t('received'), received)}
    </>
  );
}
