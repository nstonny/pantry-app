import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Header } from '@/client/components/Header';
import { SendButton } from '@/client/components/SendButton';
import { norm } from '@/domain/decimal';
import { formatDateTime } from '@/i18n/format';
import { getBusiness } from '@/server/business';
import { ApiError } from '@/server/http';
import { addableProducts } from '@/server/services/orders';
import { getOrderDetail } from '@/server/services/send';
import { getSupplier } from '@/server/services/suppliers';
import { FailureBanner } from './FailureBanner';
import { OrderReview } from './OrderReview';

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations('orders');
  const ts = await getTranslations('send');
  const tc = await getTranslations('channel');
  const tl = await getTranslations('language');
  const locale = await getLocale();
  const { timeZone } = await getBusiness();
  const order = await getOrderDetail(id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const supplierRow = await getSupplier(order.supplier_id);
  const draft = order.status === 'draft';
  const addable = draft
    ? (await addableProducts(id)).map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        unit: p.unit,
        max_order: norm(p.max_order),
      }))
    : [];
  const sentChannel = order.sent_via === 'email' ? 'email' : 'whatsapp';
  return (
    <>
      <Header
        title={order.supplier_name}
        eyebrow={t(`status.${order.status}`)}
        backHref="/orders"
        backLabel={t('title')}
      />
      {order.sent_at ? (
        <p className="border-b border-rule px-4 py-2 text-sm text-ink-muted">
          {t('sentOn', { when: formatDateTime(locale, new Date(order.sent_at), timeZone) })}
        </p>
      ) : null}
      {order.delivery_status === 'failed' ? (
        <FailureBanner
          orderId={order.id}
          supplierName={order.supplier_name}
          canEmail={Boolean(supplierRow.email)}
          canWhatsapp={Boolean(supplierRow.whatsapp)}
          sentVia={order.sent_via}
        />
      ) : order.delivery_status ? (
        <p className="border-b border-rule px-4 py-2 text-sm text-ink-muted">
          {(await getTranslations('deliveryStatus'))(order.delivery_status)}
        </p>
      ) : null}
      <OrderReview locale={locale} order={order} addable={addable} />
      <section className="px-4 pb-6" aria-labelledby="preview-heading">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="preview-heading" className="text-xl">
            {ts('previewHeading', { supplier: order.supplier_name })}
          </h2>
          {draft ? (
            <Link
              href={`/suppliers/${order.supplier_id}/edit`}
              className="inline-flex min-h-11 items-center text-sm text-accent-ink"
            >
              {ts('change')}
            </Link>
          ) : null}
        </div>
        <p className="text-sm text-ink-muted">
          {ts('via', { channel: tc(draft ? order.channel : sentChannel) })}
          {order.recipient ? ` · ${ts('to', { recipient: order.recipient })}` : ''}
        </p>
        <p className="mb-2 text-sm text-ink-muted">
          {ts('previewLanguage', { language: tl(order.message_locale ?? order.supplier_language) })}
        </p>
        <pre
          lang={order.message_locale ?? order.supplier_language}
          data-testid="message-preview"
          className="whitespace-pre-wrap rounded-sm border border-rule bg-surface p-3 font-body text-sm"
        >
          {order.message_preview}
        </pre>
      </section>
      {order.status === 'sent' || order.status === 'partially_received' ? (
        <div className="px-4 pb-6">
          <Link
            href={`/orders/${order.id}/receive`}
            className="flex min-h-11 items-center justify-center rounded-sm bg-accent-ink px-4 text-white"
          >
            {(await getTranslations('receive'))('open')}
          </Link>
        </div>
      ) : null}
      {draft ? (
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] border-t border-rule bg-paper px-4 py-3">
          <SendButton
            orderId={order.id}
            channel={order.channel}
            disabled={order.line_count === 0}
            block
          />
          {order.channel === 'whatsapp' ? (
            <p className="mt-1 text-xs text-ink-muted">{ts('whatsappHint')}</p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
