'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { mutate } from '@/client/outbox';
import { Button } from '@/client/components/Button';
import { SearchBox } from '@/client/components/SearchBox';
import { Stepper } from '@/client/components/Stepper';
import { matchesQuery } from '@/client/search';
import { dec, sub, toStr } from '@/domain/decimal';
import type { Locale } from '@/i18n/config';
import { formatQuantity, formatSignedQuantity } from '@/i18n/format';
import type { OrderView } from '@/server/services/orders';

/** Receive per line with −/+ (default: as ordered), plus Receive all / remaining (FR-013). */
export function ReceiveLines({ locale, order: initial }: { locale: Locale; order: OrderView }) {
  const t = useTranslations('receive');
  const tc = useTranslations('common');
  const te = useTranslations('errors');
  const router = useRouter();
  const [order, setOrder] = useState(initial);
  const sent = order.lines.filter((l) => !l.removed && Number(l.quantity) > 0);
  const [qty, setQty] = useState<Record<string, string>>(
    Object.fromEntries(sent.map((l) => [l.id, l.quantity])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const to = useTranslations('outbox');
  const open = sent.filter((l) => l.received_qty === null);
  const [query, setQuery] = useState('');
  const visible = sent.filter((l) => matchesQuery(query, l.name, l.code));
  const anyReceived = sent.some((l) => l.received_qty !== null);

  /** Receipts go through the outbox: offline they are queued and shown as received here. */
  async function run(url: string, body: Record<string, unknown>, received: Record<string, string>) {
    setBusy(true);
    setError(null);
    setQueued(false);
    const res = await mutate<OrderView>('receipt', 'POST', url, {
      ...body,
      client_mutation_id: crypto.randomUUID(),
    });
    setBusy(false);
    if (res.status === 'done') {
      setOrder(res.data);
      router.refresh();
    } else if (res.status === 'queued') {
      setQueued(true);
      setOrder((o) => ({
        ...o,
        lines: o.lines.map((l) =>
          received[l.id] !== undefined ? { ...l, received_qty: received[l.id]! } : l,
        ),
      }));
    } else setError(res.message || te('unknown'));
  }

  const q = (value: string, unit: string) =>
    tc('quantity', { value: formatQuantity(locale, value), unit });

  return (
    <div className="pb-8">
      {queued ? <p className="px-4 py-2 text-sm text-accent-ink">{to('savedOffline')}</p> : null}
      {error ? (
        <p role="alert" className="px-4 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {order.status === 'received' ? <p className="px-4 py-3 text-ok">{t('complete')}</p> : null}
      <SearchBox value={query} onChange={setQuery} className="px-4 pb-2 pt-1" />
      {visible.length === 0 ? (
        <p className="px-4 py-6 text-center text-ink-muted">{tc('noMatches')}</p>
      ) : null}
      <ul>
        {visible.map((l) => {
          const done = l.received_qty !== null;
          const diff = done ? toStr(sub(dec(l.received_qty!), dec(l.quantity))) : null;
          return (
            <li
              key={l.id}
              className="border-b border-rule px-4 py-3"
              data-testid={`receive-${l.name}`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate">
                  {l.name}
                  {l.code ? <span className="ml-2 text-xs text-ink-muted">{l.code}</span> : null}
                </span>
                <span className="text-sm text-ink-muted">
                  {t('ordered', { value: q(l.quantity, l.unit) })}
                </span>
              </div>
              {done ? (
                <div className="mt-1 flex items-baseline justify-between gap-2 text-sm">
                  <span>{t('received', { value: q(l.received_qty!, l.unit) })}</span>
                  <span className={diff === '0' ? 'text-ink-muted' : 'font-medium text-accent-ink'}>
                    {diff === '0'
                      ? t('exact')
                      : t('difference', { value: formatSignedQuantity(locale, diff!) })}
                  </span>
                </div>
              ) : (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <Stepper
                    label={t('quantityLabel', { product: l.name })}
                    value={qty[l.id] ?? l.quantity}
                    step={l.step}
                    min="0"
                    locale={locale}
                    unit={l.unit}
                    onChange={(v) => setQty((s) => ({ ...s, [l.id]: v }))}
                  />
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void run(
                        `/api/orders/${order.id}/lines/${l.id}/receive`,
                        { received_qty: qty[l.id] ?? l.quantity },
                        { [l.id]: qty[l.id] ?? l.quantity },
                      )
                    }
                  >
                    {t('receive')}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {open.length > 0 ? (
        <div className="px-4 pt-4">
          <Button
            variant="primary"
            block
            disabled={busy}
            onClick={() =>
              void run(
                `/api/orders/${order.id}/receive`,
                { lines: Object.fromEntries(open.map((l) => [l.id, qty[l.id] ?? l.quantity])) },
                Object.fromEntries(open.map((l) => [l.id, qty[l.id] ?? l.quantity])),
              )
            }
          >
            {anyReceived ? t('receiveRemaining') : t('receiveAll')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
