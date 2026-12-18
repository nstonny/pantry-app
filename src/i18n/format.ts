import { intlTags, type Locale } from './config';

/**
 * Locale-aware formatting and parsing (FR-024). The API always exchanges decimals as strings with
 * a point ("1.5"); locale only affects display and input.
 */

const quantityFormatters = new Map<Locale, Intl.NumberFormat>();

function quantityFormatter(locale: Locale): Intl.NumberFormat {
  let f = quantityFormatters.get(locale);
  if (!f) {
    f = new Intl.NumberFormat(intlTags[locale], {
      maximumFractionDigits: 3,
      useGrouping: false,
    });
    quantityFormatters.set(locale, f);
  }
  return f;
}

/** "1.5" → "1,5" (de) or "1.5" (en). Negative values use a true minus sign. */
export function formatQuantity(locale: Locale, value: string): string {
  const negative = value.startsWith('-');
  const abs = negative ? value.slice(1) : value;
  const [whole = '0', frac = ''] = abs.split('.');
  const trimmed = frac.replace(/0+$/, '');
  const sep = quantityFormatter(locale).format(1.5).charAt(1);
  return `${negative ? '−' : ''}${String(BigInt(whole))}${trimmed ? sep + trimmed : ''}`;
}

/** Signed variant for variances: "+3", "−6", "0". */
export function formatSignedQuantity(locale: Locale, value: string): string {
  const formatted = formatQuantity(locale, value);
  if (value.startsWith('-') || /^0+(\.0*)?$/.test(value)) return formatted;
  return `+${formatted}`;
}

const INPUT = /^(\d*)(?:[.,](\d*))?$/;

/**
 * Reads a quantity typed in either language: both "," and "." are accepted as the decimal
 * separator. Returns an API decimal string, or null when invalid. Up to 3 decimal places.
 */
export function parseQuantity(input: string): string | null {
  const m = INPUT.exec(input.trim());
  if (!m) return null;
  const whole = m[1] ?? '';
  const frac = (m[2] ?? '').replace(/0+$/, '');
  if (whole === '' && (m[2] ?? '') === '') return null;
  if (frac.length > 3) return null;
  const w = whole === '' ? '0' : String(BigInt(whole));
  return frac ? `${w}.${frac}` : w;
}

function parts(locale: Locale, date: Date, timeZone: string, opts: Intl.DateTimeFormatOptions) {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat(intlTags[locale], { timeZone, ...opts }).formatToParts(
    date,
  )) {
    out[p.type] = p.value;
  }
  return out;
}

/** 06.11.2026 (de) or 06/11/2026 (en). */
export function formatDate(locale: Locale, date: Date, timeZone: string): string {
  const p = parts(locale, date, timeZone, { day: '2-digit', month: '2-digit', year: 'numeric' });
  const sep = locale === 'de' ? '.' : '/';
  return `${p.day}${sep}${p.month}${sep}${p.year}`;
}

/** 14:30 in both languages (24-hour clock). */
export function formatTime(locale: Locale, date: Date, timeZone: string): string {
  const p = parts(locale, date, timeZone, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${p.hour}:${p.minute}`;
}

export function formatDateTime(locale: Locale, date: Date, timeZone: string): string {
  return `${formatDate(locale, date, timeZone)} ${formatTime(locale, date, timeZone)}`;
}
