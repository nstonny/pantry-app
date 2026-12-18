'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { mutate } from '@/client/outbox';
import { Button } from '@/client/components/Button';
import { Keypad, type KeypadKey } from '@/client/components/Keypad';
import type { Locale } from '@/i18n/config';
import { formatQuantity, formatSignedQuantity, parseQuantity } from '@/i18n/format';
import { dec, sub, toStr } from '@/domain/decimal';

interface Props {
  locale: Locale;
  productId: string;
  unit: string;
  previous: string;
}

/** Count screen: decimal keypad (comma in German, point in English; both accepted) and variance. */
export function CountPad({ locale, productId, unit, previous }: Props) {
  const t = useTranslations('count');
  const tc = useTranslations('common');
  const te = useTranslations('errors');
  const to = useTranslations('outbox');
  const router = useRouter();
  const sep = locale === 'de' ? ',' : '.';
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [variance, setVariance] = useState<string | null>(null);
  const [error, setError] = useState<'invalid' | 'network' | null>(null);
  const [queued, setQueued] = useState(false);

  function press(key: KeypadKey | ',' | '.') {
    setError(null);
    setVariance(null);
    setQueued(false);
    setTyped((cur) => {
      if (key === 'backspace') return cur.slice(0, -1);
      if (key === 'decimal' || key === ',' || key === '.')
        return cur.includes(',') || cur.includes('.') ? cur : `${cur || '0'}${sep}`;
      const [, frac = ''] = cur.split(/[.,]/);
      if (/[.,]/.test(cur) && frac.length >= 3) return cur;
      return cur === '0' ? key : cur + key;
    });
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (/^[0-9]$/.test(e.key)) press(e.key as KeypadKey);
      else if (e.key === ',' || e.key === '.') press(e.key);
      else if (e.key === 'Backspace') press('backspace');
      else if (e.key === 'Enter') void save();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function save() {
    const quantity = parseQuantity(typed);
    if (quantity === null) {
      setError('invalid');
      return;
    }
    setBusy(true);
    const res = await mutate<{ variance: string }>(
      'count',
      'POST',
      `/api/products/${productId}/counts`,
      {
        quantity,
        counted_at: new Date().toISOString(),
        client_mutation_id: crypto.randomUUID(),
      },
    );
    setBusy(false);
    if (res.status === 'done') {
      setVariance(res.data.variance);
      router.refresh();
    } else if (res.status === 'queued') {
      // Offline: shown against the figure on screen; the server records it on reconnect.
      setVariance(toStr(sub(dec(quantity), dec(previous))));
      setQueued(true);
    } else setError(res.httpStatus === 422 ? 'invalid' : 'network');
  }

  const shown = typed === '' ? '0' : typed.replace(/[.,]/, sep);

  return (
    <div className="px-4 py-4">
      <p className="text-sm text-ink-muted">
        {t('previous', {
          value: tc('quantity', { value: formatQuantity(locale, previous), unit }),
        })}
      </p>
      <div className="my-4 flex items-baseline justify-center gap-2" aria-live="polite">
        <output
          aria-label={t('entered')}
          className={`font-display text-6xl tabular ${typed === '' ? 'text-ink-muted' : ''}`}
        >
          {shown}
        </output>
        <span className="text-xl text-ink-muted">{unit}</span>
      </div>
      <div role="status" className="mb-3 min-h-6 text-center">
        {variance !== null ? (
          <p className="font-medium">
            {/^-?0+(\.0*)?$/.test(variance)
              ? t('noChange')
              : t('variance', { value: formatSignedQuantity(locale, variance) })}
          </p>
        ) : null}
        {queued ? <p className="text-sm text-accent-ink">{to('savedOffline')}</p> : null}
        {error === 'invalid' ? <p className="text-danger">{t('invalid')}</p> : null}
        {error === 'network' ? <p className="text-danger">{te('network')}</p> : null}
      </div>
      <Keypad locale={locale} onKey={press} disabled={busy} />
      {variance === null ? (
        <Button
          variant="primary"
          block
          className="mt-4"
          onClick={() => void save()}
          disabled={busy || typed === ''}
        >
          {t('save')}
        </Button>
      ) : (
        <Button
          variant="outline"
          block
          className="mt-4"
          onClick={() => router.push(`/stock/${productId}`)}
        >
          {t('done')}
        </Button>
      )}
    </div>
  );
}
