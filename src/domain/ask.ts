/**
 * Pure helpers behind the Ask tab's assistant tools: finding products by spoken or typed name,
 * summarising stock compactly, and turning "set butter to 14" into a proposal the owner confirms.
 * No framework or database imports (constitution IV).
 */
import { matchesQuery } from '@/client/search';
import { isDecimal, norm } from './decimal';

/** The subset of a product the assistant sees (a ProductView from GET /api/products). */
export interface AskProduct {
  id: string;
  code: string | null;
  name: string;
  unit: string;
  supplier_name?: string;
  on_hand: string;
  min_stock: string;
  daily_use: string;
  days_left: string;
  low: boolean;
  on_order: boolean;
}

const fold = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss').toLowerCase().trim();

/** A non-negative quantity (at most three decimals) as an API decimal string, or null. */
export function parseQuantity(input: unknown): string | null {
  let text: string;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    text = String(input);
  } else if (typeof input === 'string') {
    text = input.trim().replace(',', '.');
  } else {
    return null;
  }
  if (!isDecimal(text) || text.startsWith('-')) return null;
  return norm(text);
}

/** Products matching the query (every word, accents ignored); best matches first. */
export function findProducts(products: AskProduct[], query: string): AskProduct[] {
  const q = fold(query);
  const hits = products.filter((x) => matchesQuery(query, x.name, x.code));
  if (!q) return hits;
  const rank = (x: AskProduct) => {
    const name = fold(x.name);
    return name === q ? 0 : name.startsWith(q) ? 1 : 2;
  };
  // Array.prototype.sort is stable, so equal ranks keep the catalogue order.
  return [...hits].sort((a, b) => rank(a) - rank(b));
}

export interface StockSummary {
  id: string;
  name: string;
  unit: string;
  supplier: string | null;
  on_hand: string;
  min_stock: string;
  daily_use: string;
  days_left: string;
  status: 'ok' | 'at_minimum';
  on_order: boolean;
}

export function stockSummary(x: AskProduct): StockSummary {
  return {
    id: x.id,
    name: x.name,
    unit: x.unit,
    supplier: x.supplier_name ?? null,
    on_hand: x.on_hand,
    min_stock: x.min_stock,
    daily_use: x.daily_use,
    days_left: x.days_left,
    status: x.low ? 'at_minimum' : 'ok',
    on_order: x.on_order,
  };
}

export interface CountProposal {
  productId: string;
  name: string;
  unit: string;
  before: string;
  after: string;
}

export type ProposalResult =
  | { ok: true; proposal: CountProposal }
  | { ok: false; reason: 'not_found' }
  | { ok: false; reason: 'invalid_quantity' }
  | { ok: false; reason: 'ambiguous'; matches: { id: string; name: string }[] };

/**
 * Resolves a product reference (id or name) and a new on-hand figure into a proposal. Nothing is
 * written here: the owner confirms the proposal in the UI (constitution I).
 */
export function resolveCountProposal(
  products: AskProduct[],
  input: { product: unknown; quantity: unknown },
): ProposalResult {
  const quantity = parseQuantity(input.quantity);
  if (quantity === null) return { ok: false, reason: 'invalid_quantity' };
  const ref = typeof input.product === 'string' ? input.product.trim() : '';
  const byId = products.find((x) => x.id === ref);
  let target = byId;
  if (!target) {
    const hits = findProducts(products, ref);
    const exact = hits.filter((x) => fold(x.name) === fold(ref));
    const pool = exact.length === 1 ? exact : hits;
    if (pool.length === 0 || !ref) return { ok: false, reason: 'not_found' };
    if (pool.length > 1) {
      return {
        ok: false,
        reason: 'ambiguous',
        matches: pool.map((x) => ({ id: x.id, name: x.name })),
      };
    }
    target = pool[0];
  }
  return {
    ok: true,
    proposal: {
      productId: target!.id,
      name: target!.name,
      unit: target!.unit,
      before: target!.on_hand,
      after: quantity,
    },
  };
}

export interface NoMatchResult {
  total: 0;
  products: [];
  note: string;
  /** Names the owner actually has, so the assistant can translate ("oat milk" -> Hafermilch) or ask. */
  available_products: string[];
}

const MAX_NAMES = 40;

/**
 * What a stock lookup returns when nothing matches: an empty list alone reads like a failure, so
 * the result says plainly that nothing matched and lists the products that do exist.
 */
export function noMatchResult(products: AskProduct[], query: string): NoMatchResult {
  return {
    total: 0,
    products: [],
    note: `No product matches "${query}". The lookup worked; this business has no product with that name. Product names are the owner's own and may be in German: pick the closest one from available_products, or ask the owner which one they mean.`,
    available_products: products.slice(0, MAX_NAMES).map((x) => x.name),
  };
}
