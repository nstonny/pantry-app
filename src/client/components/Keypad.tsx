'use client';

import { useTranslations } from 'next-intl';
import type { Locale } from '@/i18n/config';

export type KeypadKey =
  '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'decimal' | 'backspace';

export interface KeypadProps {
  locale: Locale;
  onKey: (key: KeypadKey) => void;
  /** Show the decimal key (comma in German, point in English). Off for the PIN pad. */
  decimal?: boolean;
  disabled?: boolean;
}

const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

/** Phone-style number pad. The decimal key shows "," or "." by language; both are accepted. */
export function Keypad({ locale, onKey, decimal = true, disabled }: KeypadProps) {
  const t = useTranslations('keypad');
  const cell =
    'flex h-14 items-center justify-center rounded-sm border border-control text-2xl tabular active:bg-rule/40 disabled:opacity-40';
  return (
    <div role="group" aria-label={t('label')} className="grid grid-cols-3 gap-2">
      {digits.map((d) => (
        <button key={d} type="button" className={cell} onClick={() => onKey(d)} disabled={disabled}>
          {d}
        </button>
      ))}
      {decimal ? (
        <button
          type="button"
          className={cell}
          aria-label={t('decimal')}
          onClick={() => onKey('decimal')}
          disabled={disabled}
        >
          {locale === 'de' ? ',' : '.'}
        </button>
      ) : (
        <span aria-hidden="true" />
      )}
      <button type="button" className={cell} onClick={() => onKey('0')} disabled={disabled}>
        {0}
      </button>
      <button
        type="button"
        className={cell}
        aria-label={t('backspace')}
        onClick={() => onKey('backspace')}
        disabled={disabled}
      >
        <span aria-hidden="true">⌫</span>
      </button>
    </div>
  );
}
