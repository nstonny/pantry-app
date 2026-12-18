import { dec, div, isZero, lt, round1, toStr } from './decimal';
import { isLow } from './stock';
import type { Trend } from './usage';

/**
 * Morning brief facts and lists (FR-014, research §4). Everything here is language-neutral:
 * counts, ids, quantities, owner-typed names and reason codes with parameters. Text is rendered
 * from the catalogue in src/server/messages/brief.ts.
 */

export interface BriefProduct {
  id: string;
  name: string;
  unit: string;
  supplierId: string;
  supplierName: string;
  onHand: string;
  minStock: string;
  dailyUse: string;
  /** On its supplier's draft (line not removed). */
  onDraft: boolean;
  /** The owner removed it from the current draft. */
  removedFromDraft: boolean;
  /** On a sent order, not yet received. */
  onOrder: boolean;
  trend: Trend | null;
}

export interface BriefOrder {
  id: string;
  supplierId: string;
  supplierName: string;
  lineCount: number;
  cutoff: string;
  usualDelivery: string;
  sentAt: string | null;
}

export type ReasonCode = 'empty' | 'below_min' | 'at_min';
export type ItemState = 'on_draft' | 'on_order' | 'removed' | 'none';

export interface AtMinimumItem {
  product_id: string;
  name: string;
  unit: string;
  supplier_id: string;
  supplier_name: string;
  reason: { code: ReasonCode; on_hand: string; min: string; days_left: string };
  state: ItemState;
}

export interface BriefPayload {
  at_minimum: AtMinimumItem[];
  ready: {
    order_id: string;
    supplier_id: string;
    supplier_name: string;
    line_count: number;
    cutoff: string;
  }[];
  on_the_way: {
    order_id: string;
    supplier_id: string;
    supplier_name: string;
    line_count: number;
    sent_at: string | null;
    usual_delivery: string;
  }[];
}

export interface BriefFacts {
  low: number;
  ready: number;
  ready_suppliers: string[];
  earliest_cutoff: { supplier: string; cutoff: string } | null;
  arriving: number;
  trends: { product: string; direction: 'up' | 'down'; percent: number }[];
}

/** Minutes after midnight for cutoffs like "15 Uhr", "15:30", "3pm", "3:30 pm"; null if unreadable. */
export function parseCutoffMinutes(cutoff: string): number | null {
  const m = /(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|uhr|h)?/i.exec(cutoff);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const suffix = m[3]?.toLowerCase();
  if (suffix === 'pm' && h < 12) h += 12;
  if (suffix === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

function reasonCode(onHand: string, min: string): ReasonCode {
  if (isZero(dec(onHand))) return 'empty';
  return lt(dec(onHand), dec(min)) ? 'below_min' : 'at_min';
}

export function buildBrief(input: {
  products: BriefProduct[];
  drafts: BriefOrder[];
  onTheWay: BriefOrder[];
}): {
  facts: BriefFacts;
  payload: BriefPayload;
} {
  const low = input.products
    .filter((p) => isLow({ on_hand: p.onHand, min_stock: p.minStock, daily_use: p.dailyUse }))
    .sort(
      (a, b) =>
        Number(toStr(dec(a.onHand))) - Number(toStr(dec(b.onHand))) || a.name.localeCompare(b.name),
    );
  const ready = input.drafts
    .filter((d) => d.lineCount > 0)
    .sort((a, b) => a.supplierName.localeCompare(b.supplierName));

  const withCutoff = ready.filter((d) => d.cutoff.trim());
  const parsed = withCutoff
    .map((d) => ({ d, minutes: parseCutoffMinutes(d.cutoff) }))
    .filter((x): x is { d: BriefOrder; minutes: number } => x.minutes !== null)
    .sort((a, b) => a.minutes - b.minutes);
  const earliest = parsed[0]?.d ?? withCutoff[0] ?? null;

  const payload: BriefPayload = {
    at_minimum: low.map((p) => ({
      product_id: p.id,
      name: p.name,
      unit: p.unit,
      supplier_id: p.supplierId,
      supplier_name: p.supplierName,
      reason: {
        code: reasonCode(p.onHand, p.minStock),
        on_hand: toStr(dec(p.onHand)),
        min: toStr(dec(p.minStock)),
        days_left: toStr(round1(div(dec(p.onHand), dec(p.dailyUse)))),
      },
      state: p.onDraft
        ? 'on_draft'
        : p.onOrder
          ? 'on_order'
          : p.removedFromDraft
            ? 'removed'
            : 'none',
    })),
    ready: ready.map((d) => ({
      order_id: d.id,
      supplier_id: d.supplierId,
      supplier_name: d.supplierName,
      line_count: d.lineCount,
      cutoff: d.cutoff,
    })),
    on_the_way: input.onTheWay.map((d) => ({
      order_id: d.id,
      supplier_id: d.supplierId,
      supplier_name: d.supplierName,
      line_count: d.lineCount,
      sent_at: d.sentAt,
      usual_delivery: d.usualDelivery,
    })),
  };

  const facts: BriefFacts = {
    low: low.length,
    ready: ready.length,
    ready_suppliers: ready.map((d) => d.supplierName),
    earliest_cutoff: earliest
      ? { supplier: earliest.supplierName, cutoff: earliest.cutoff.trim() }
      : null,
    arriving: input.onTheWay.length,
    // Usage trends are switched off for now; the calculation (usageTrend) is kept for later.
    trends: [],
  };
  return { facts, payload };
}

/** Nothing at minimum and no order ready to send: the Brief says "Nothing to order today." (FR-014). */
export function nothingToOrder(facts: BriefFacts): boolean {
  return facts.low === 0 && facts.ready === 0;
}
