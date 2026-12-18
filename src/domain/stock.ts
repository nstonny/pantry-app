import { dec, div, isZero, lte, round1, toStr } from './decimal';

/** The fields the stock rules read. Quantities are API decimal strings. */
export interface StockFigures {
  on_hand: string;
  min_stock: string;
  daily_use: string;
  name?: string;
}

/** Rule 1: a product is low when on hand is at or below its minimum. */
export function isLow(p: StockFigures): boolean {
  return lte(dec(p.on_hand), dec(p.min_stock));
}

/** On hand ÷ daily use, rounded to one decimal (daily use is always > 0). */
export function daysLeft(p: StockFigures): string {
  return toStr(round1(div(dec(p.on_hand), dec(p.daily_use))));
}

/** On hand ÷ minimum; a minimum of 0 sorts last (+∞) unless on hand is also 0. */
export function sortKey(p: StockFigures): number {
  const onHand = dec(p.on_hand);
  const min = dec(p.min_stock);
  if (isZero(min)) return isZero(onHand) ? 0 : Number.POSITIVE_INFINITY;
  return Number(toStr(div(onHand, min)));
}

/** Stock list order: lowest ratio first, then by name. */
export function compareForStock(a: StockFigures, b: StockFigures): number {
  const ka = sortKey(a);
  const kb = sortKey(b);
  if (ka !== kb) return ka < kb ? -1 : 1;
  return (a.name ?? '').localeCompare(b.name ?? '');
}
