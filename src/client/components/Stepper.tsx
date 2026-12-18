'use client';

import { useTranslations } from 'next-intl';
import { add, dec, lt, max, sub, toStr } from '@/domain/decimal';
import type { Locale } from '@/i18n/config';
import { formatQuantity } from '@/i18n/format';

export interface StepperProps {
  label: string;
  value: string;
  step: string;
  /** Lowest allowed value (inclusive). */
  min?: string;
  locale: Locale;
  unit?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/** − value + with accessible labels ("Eins weniger" / "One fewer"); never goes below `min`. */
export function Stepper({
  label,
  value,
  step,
  min = '0',
  locale,
  unit,
  onChange,
  disabled,
}: StepperProps) {
  const t = useTranslations('common');
  const current = dec(value);
  const stepDec = dec(step);
  const minDec = dec(min);
  const decrease = () => onChange(toStr(max(sub(current, stepDec), minDec)));
  const increase = () => onChange(toStr(add(current, stepDec)));
  const shown = formatQuantity(locale, value);
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`${t('oneFewer')} – ${label}`}
        onClick={decrease}
        disabled={disabled || !lt(minDec, current)}
        className="flex size-11 items-center justify-center rounded-sm border border-accent text-xl text-accent-ink disabled:opacity-40"
      >
        −
      </button>
      <output
        aria-live="polite"
        aria-label={t('stepperLabel', { label, value: shown })}
        className="min-w-16 text-center text-lg tabular"
      >
        {shown}
        {unit ? <span className="ml-1 text-sm text-ink-muted">{unit}</span> : null}
      </output>
      <button
        type="button"
        aria-label={`${t('oneMore')} – ${label}`}
        onClick={increase}
        disabled={disabled}
        className="flex size-11 items-center justify-center rounded-sm border border-accent text-xl text-accent-ink disabled:opacity-40"
      >
        +
      </button>
    </div>
  );
}
