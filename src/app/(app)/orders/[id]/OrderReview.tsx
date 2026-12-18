'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/client/api';
import { mutate } from '@/client/outbox';
import { Button } from '@/client/components/Button';
import { SearchBox } from '@/client/components/SearchBox';
import { Stepper } from '@/client/components/Stepper';
import { matchesQuery } from '@/client/search';
import { Tag } from '@/client/components/Tag';
import type { Locale } from '@/i18n/config';
import { formatQuantity } from '@/i18n/format';
import type { OrderView } from '@/server/services/orders';

interface Props {
  locale: Locale;
  order: OrderView;
  addable: { id: string; code: string | null; name: string; unit: string; max_order: string }[];
}

/** Order review (T054): −/+ by step, × to remove, put back, and add from the same supplier. */
export function OrderReview({ locale, order: initial, addable }: Props) {
  const t = useTranslations('orders');
  const tc = useTranslations('common');
  const te = useTranslations('errors');
  const router = useRouter();
  const [order, setOrder] = useState(initial);
  // Each server render after a mutation brings the latest order: adopt it (React's
  // "adjust state when a prop changes" pattern) instead of remounting.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setOrder(initial);
  }
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [addQuery, setAddQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const to = useTranslations('outbox');
  const draft = order.status === 'draft';
  const active = order.lines.filter((l) => !l.removed);
  const removed = order.lines.filter((l) => l.removed);

  async function call(method: string, url: string, body: unknown) {
    setError(null);
    const res = await api<OrderView>(method, url, body);
    if (res.ok) {
      setOrder(res.data);
      router.refresh();
    } else setError(res.error.message || te('unknown'));
    return res.ok;
  }

  /** Draft line edits go through the outbox; offline they stay applied here and sync later. */
  async function editLine(lineId: string, body: { quantity: string } | { removed: boolean }) {
    setError(null);
    setOrder((o) => ({
      ...o,
      lines: o.lines.map((l) => (l.id === lineId ? { ...l, ...body } : l)),
    }));
    const res = await mutate<OrderView>(
      'line_edit',
      'PATCH',
      `/api/orders/${order.id}/lines/${lineId}`,
      body,
    );
    if (res.status === 'done') {
      setOrder(res.data);
      router.refresh();
    } else if (res.status === 'queued') setQueued(true);
    else setError(res.message || te('unknown'));
  }

  const setQuantity = (lineId: string, quantity: string) => {
    setOrder((o) => ({
      ...o,
      lines: o.lines.map((l) => (l.id === lineId ? { ...l, quantity } : l)),
    }));
    void editLine(lineId, { quantity });
  };

  return (
    <div className="pb-8">
      {!draft ? (
        <p className="border-b border-rule px-4 py-3 text-sm text-ink-muted">{t('notDraft')}</p>
      ) : null}
      {queued ? <p className="px-4 py-2 text-sm text-accent-ink">{to('savedOffline')}</p> : null}
      {error ? (
        <p role="alert" className="px-4 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {active.length === 0 ? <p className="px-4 py-6 text-ink-muted">{t('noLines')}</p> : null}
      <SearchBox value={query} onChange={setQuery} className="px-4 pb-2 pt-1" />
      {active.length > 0 && !active.some((l) => matchesQuery(query, l.name, l.code)) ? (
        <p className="px-4 py-6 text-center text-ink-muted">{tc('noMatches')}</p>
      ) : null}
      <ul>
        {active
          .filter((l) => matchesQuery(query, l.name, l.code))
          .map((l) => (
            <li key={l.id} className="flex items-center gap-2 border-b border-rule px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate">{l.name}</div>
                {l.code ? <div className="truncate text-xs text-ink-muted">{l.code}</div> : null}
                <div className="text-xs text-ink-muted">
                  <Tag>{l.source === 'auto' ? t('auto') : t('manual')}</Tag>
                </div>
              </div>
              {draft ? (
                <>
                  <Stepper
                    label={t('quantityLabel', { product: l.name })}
                    value={l.quantity}
                    step={l.step}
                    min="0"
                    locale={locale}
                    unit={l.unit}
                    onChange={(q) => setQuantity(l.id, q)}
                  />
                  <button
                    type="button"
                    aria-label={t('removeLine', { product: l.name })}
                    onClick={() => void editLine(l.id, { removed: true })}
                    className="flex size-11 items-center justify-center text-xl text-ink-muted"
                  >
                    ×
                  </button>
                </>
              ) : (
                <span className="tabular">
                  {tc('quantity', { value: formatQuantity(locale, l.quantity), unit: l.unit })}
                </span>
              )}
            </li>
          ))}
      </ul>

      {draft && removed.length > 0 ? (
        <section className="px-4 pt-4">
          <h2 className="mb-1 text-lg text-ink-muted">{t('removedHeading')}</h2>
          <ul>
            {removed.map((l) => (
              <li
                key={l.id}
                className="flex items-center justify-between border-b border-rule py-2 text-ink-muted"
              >
                <span className="line-through">{l.name}</span>
                <Button variant="quiet" onClick={() => void editLine(l.id, { removed: false })}>
                  {t('restore')}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {draft ? (
        <section className="px-4 pt-5">
          {!adding ? (
            <Button block onClick={() => setAdding(true)}>
              {t('addFromSupplier')}
            </Button>
          ) : (
            <div className="rounded-sm border border-rule">
              <div className="flex items-center justify-between border-b border-rule px-3 py-2">
                <h2 className="text-lg">{t('addFromSupplier')}</h2>
                <Button variant="quiet" onClick={() => setAdding(false)}>
                  {tc('close')}
                </Button>
              </div>
              <p className="px-3 pt-2 text-xs text-ink-muted">{t('addHint')}</p>
              {addable.length === 0 ? (
                <p className="px-3 py-3 text-sm text-ink-muted">{t('noAddable')}</p>
              ) : (
                <>
                  <SearchBox value={addQuery} onChange={setAddQuery} className="p-3" />
                  {!addable.some((p) => matchesQuery(addQuery, p.name, p.code)) ? (
                    <p className="px-3 pb-3 text-sm text-ink-muted">{tc('noMatches')}</p>
                  ) : null}
                  <ul>
                    {addable
                      .filter((p) => matchesQuery(addQuery, p.name, p.code))
                      .map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            className="flex min-h-12 w-full items-center justify-between border-b border-rule px-3 text-left last:border-b-0"
                            onClick={async () => {
                              if (
                                await call('POST', `/api/orders/${order.id}/lines`, {
                                  product_id: p.id,
                                })
                              )
                                setAdding(false);
                            }}
                          >
                            <span className="min-w-0">
                              {p.name}
                              {p.code ? (
                                <span className="ml-2 text-xs text-ink-muted">{p.code}</span>
                              ) : null}
                            </span>
                            <span className="text-sm text-ink-muted tabular">
                              {tc('quantity', {
                                value: formatQuantity(locale, p.max_order),
                                unit: p.unit,
                              })}
                            </span>
                          </button>
                        </li>
                      ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
