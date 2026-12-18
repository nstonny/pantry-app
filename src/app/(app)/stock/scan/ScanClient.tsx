'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Button } from '@/client/components/Button';
import { Tag } from '@/client/components/Tag';
import { mutate } from '@/client/outbox';
import { dec, sub, toStr } from '@/domain/decimal';
import {
  isPreselected,
  isSavable,
  type CheckReason,
  type ReviewStatus,
} from '@/domain/count-sheet';
import type { Locale } from '@/i18n/config';
import { formatQuantity, formatSignedQuantity, parseQuantity } from '@/i18n/format';
import { downscale } from './image';

interface ParsedLine {
  row: number;
  text: string;
  status: ReviewStatus;
  reasons: CheckReason[];
  product_id: string | null;
  quantity: string | null;
  unit_written: string | null;
  client_mutation_id: string;
}
interface ParsedSheet {
  lines: ParsedLine[];
  products: { id: string; name: string; unit: string; on_hand: string }[];
}
type Outcome = 'saved' | 'queued' | 'failed';
interface RowState {
  selected: boolean;
  productId: string | null;
  quantity: string;
  outcome?: Outcome;
}

type Phase =
  | { name: 'pick'; error?: string }
  | { name: 'reading' }
  | { name: 'review'; sheet: ParsedSheet }
  | { name: 'saving'; sheet: ParsedSheet }
  | { name: 'done'; sheet: ParsedSheet };

const tone: Record<ReviewStatus, 'ok' | 'warn' | 'danger' | 'neutral'> = {
  matched: 'ok',
  'needs-checking': 'warn',
  unmatched: 'danger',
  'struck-out': 'neutral',
  duplicate: 'neutral',
};

/**
 * Scan a handwritten count sheet: photo in, proposal out, and only the owner's Confirm saves.
 * Each confirmed line goes through the normal count endpoint (same as the count screen).
 */
export function ScanClient({ locale }: { locale: Locale }) {
  const t = useTranslations('scan');
  const tc = useTranslations('common');
  const te = useTranslations('errors');
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ name: 'pick' });
  const [rows, setRows] = useState<Record<string, RowState>>({});

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setPhase({ name: 'reading' });
    try {
      const form = new FormData();
      form.append('photo', await downscale(file), 'count-sheet.jpg');
      const res = await fetch('/api/count-sheets/parse', { method: 'POST', body: form });
      if (res.status === 401) {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign('/unlock?next=/stock/scan');
        return;
      }
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setPhase({
          name: 'pick',
          error: (body as { error?: { message?: string } } | null)?.error?.message ?? te('unknown'),
        });
        return;
      }
      const sheet = body as ParsedSheet;
      setRows(
        Object.fromEntries(
          sheet.lines.map((l) => [
            l.row + l.client_mutation_id,
            {
              selected: isPreselected(l.status),
              productId: l.product_id,
              quantity: l.quantity === null ? '' : formatQuantity(locale, l.quantity),
            },
          ]),
        ),
      );
      setPhase({ name: 'review', sheet });
    } catch {
      setPhase({ name: 'pick', error: te('network') });
    }
    if (input.current) input.current.value = '';
  }

  const keyOf = (l: ParsedLine) => l.row + l.client_mutation_id;
  const patch = (key: string, p: Partial<RowState>) =>
    setRows((cur) => ({ ...cur, [key]: { ...cur[key]!, ...p } }));

  if (phase.name === 'pick' || phase.name === 'reading') {
    return (
      <div className="px-4 py-4">
        <p className="text-ink-muted">{t('intro')}</p>
        <p className="mt-2 text-sm text-ink-muted">{t('privacy')}</p>
        <input
          ref={input}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          aria-label={t('choose')}
          data-testid="scan-photo"
          onChange={(e) => void onPhoto(e.target.files?.[0])}
        />
        {phase.name === 'pick' && phase.error ? (
          <p role="alert" className="mt-3 text-danger">
            {phase.error}
          </p>
        ) : null}
        <Button
          variant="primary"
          block
          className="mt-4"
          disabled={phase.name === 'reading'}
          onClick={() => input.current?.click()}
        >
          {phase.name === 'reading' ? t('reading') : t('choose')}
        </Button>
      </div>
    );
  }

  const sheet = phase.sheet;
  const productOf = (id: string | null) => sheet.products.find((p) => p.id === id);
  const valid = (l: ParsedLine) => parseQuantity(rows[keyOf(l)]?.quantity ?? '') !== null;
  const toSave = sheet.lines.filter(
    (l) => isSavable(l.status) && rows[keyOf(l)]?.selected && valid(l),
  );
  const canConfirm = phase.name === 'review' && toSave.length > 0;

  async function confirm() {
    setPhase({ name: 'saving', sheet });
    for (const l of toSave) {
      const row = rows[keyOf(l)];
      const quantity = parseQuantity(row?.quantity ?? '');
      if (!row?.productId || quantity === null) continue;
      const res = await mutate('count', 'POST', `/api/products/${row.productId}/counts`, {
        quantity,
        counted_at: new Date().toISOString(),
        client_mutation_id: l.client_mutation_id,
      });
      patch(keyOf(l), {
        outcome: res.status === 'done' ? 'saved' : res.status === 'queued' ? 'queued' : 'failed',
      });
    }
    setPhase({ name: 'done', sheet });
    router.refresh();
  }

  const frozen = phase.name !== 'review';

  return (
    <div className="px-4 py-4">
      <p className="mb-3 text-sm text-ink-muted">{t('reviewHint')}</p>
      <ul className="card divide-y divide-control overflow-hidden">
        {sheet.lines.map((l) => {
          const key = keyOf(l);
          const row = rows[key];
          const product = productOf(row?.productId ?? null);
          const savable = isSavable(l.status) && row;
          const parsed = row ? parseQuantity(row.quantity) : null;
          // Once a valid quantity is typed, the "no quantity" warnings are done.
          const shown = l.reasons.filter(
            (r) => !(r === 'no-quantity' || r === 'bad-quantity') || parsed === null,
          );
          const variance =
            product && parsed !== null ? toStr(sub(dec(parsed), dec(product.on_hand))) : null;
          return (
            <li
              key={key}
              className={`px-3 py-3 ${!savable ? 'opacity-60' : ''}`}
              data-status={l.status}
            >
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-1 size-6 shrink-0"
                  aria-label={t('include', { text: l.text })}
                  disabled={!savable || frozen || parsed === null}
                  checked={Boolean(savable && row.selected && parsed !== null)}
                  onChange={(e) => patch(key, { selected: e.target.checked })}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">{l.text}</span>
                    <Tag tone={tone[l.status]}>{t(`status.${l.status}`)}</Tag>
                    {row?.outcome ? (
                      <Tag tone={row.outcome === 'failed' ? 'danger' : 'ok'}>
                        {t(`outcome.${row.outcome}`)}
                      </Tag>
                    ) : null}
                  </div>
                  {shown.length > 0 ? (
                    <ul className="mt-1 text-sm text-warn">
                      {shown.map((r) => (
                        <li key={r}>{t(`reason.${r}`, { unit: l.unit_written ?? '' })}</li>
                      ))}
                    </ul>
                  ) : null}
                  {savable ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <select
                        className="min-h-11 rounded-sm border border-control bg-surface px-2"
                        aria-label={t('product')}
                        value={row.productId ?? ''}
                        disabled={frozen}
                        onChange={(e) => patch(key, { productId: e.target.value || null })}
                      >
                        {sheet.products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <input
                        inputMode="decimal"
                        className="min-h-11 w-24 rounded-sm border border-control bg-surface px-2 text-right tabular"
                        aria-label={t('quantity')}
                        value={row.quantity}
                        disabled={frozen}
                        onChange={(e) => patch(key, { quantity: e.target.value })}
                      />
                      <span className="text-ink-muted">{product?.unit}</span>
                    </div>
                  ) : null}
                  {savable && product && variance !== null ? (
                    <p className="mt-1 text-sm text-ink-muted">
                      {t('before', {
                        value: tc('quantity', {
                          value: formatQuantity(locale, product.on_hand),
                          unit: product.unit,
                        }),
                      })}
                      {' · '}
                      {/^-?0+(\.0*)?$/.test(variance)
                        ? t('noChange')
                        : t('variance', { value: formatSignedQuantity(locale, variance) })}
                    </p>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {phase.name === 'done' ? (
        <Link
          href="/stock"
          className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-sm border border-control bg-surface px-4 font-semibold text-accent-ink"
        >
          {t('done')}
        </Link>
      ) : (
        <Button
          variant="primary"
          block
          className="mt-4"
          disabled={!canConfirm}
          onClick={() => void confirm()}
        >
          {phase.name === 'saving' ? t('saving') : t('confirm', { count: toSave.length })}
        </Button>
      )}
    </div>
  );
}
