import { dec, eq, isDecimal, lt, ZERO } from './decimal';
import { isLow } from './stock';

/**
 * Re-order rules (constitution IV, FR-006 to FR-008). Pure: callers load the state, these
 * functions decide, and the order service applies the actions inside the stock transaction.
 */

export interface ProductState {
  id: string;
  supplierId: string;
  onHand: string;
  minStock: string;
  maxOrder: string;
}

/** A line for this product on any supplier's draft. */
export interface DraftLine {
  id: string;
  supplierId: string;
  quantity: string;
  source: 'auto' | 'manual';
  removed: boolean;
  quantityEdited: boolean;
}

export type ReorderAction =
  | { type: 'add_line'; supplierId: string; productId: string; quantity: string }
  | { type: 'remove_line'; lineId: string }
  | { type: 'set_quantity'; lineId: string; quantity: string };

export interface EvaluateInput {
  product: ProductState;
  /** Every draft line of this product (normally at most one, more only after a supplier move). */
  draftLines: DraftLine[];
  /** On a sent or partially received order with this line not yet received. */
  onOpenSentOrder: boolean;
}

/**
 * Re-evaluates a product after its on hand, minimum, max order or supplier changed.
 * - Rule 11: lines on another supplier's draft are removed (the product moved).
 * - Rule 3: a line on its own draft, even a removed one, blocks a new auto line.
 * - Max-order sync: an untouched auto line follows the max order.
 * - Rules 2 and 4: low and not already on the way → add at max order.
 */
export function evaluateProduct({
  product,
  draftLines,
  onOpenSentOrder,
}: EvaluateInput): ReorderAction[] {
  const actions: ReorderAction[] = [];
  for (const l of draftLines) {
    if (l.supplierId !== product.supplierId) actions.push({ type: 'remove_line', lineId: l.id });
  }
  const own = draftLines.find((l) => l.supplierId === product.supplierId);
  if (own) {
    if (
      own.source === 'auto' &&
      !own.removed &&
      !own.quantityEdited &&
      !eq(dec(own.quantity), dec(product.maxOrder))
    ) {
      actions.push({ type: 'set_quantity', lineId: own.id, quantity: product.maxOrder });
    }
    return actions;
  }
  const low = isLow({ on_hand: product.onHand, min_stock: product.minStock, daily_use: '1' });
  if (low && !onOpenSentOrder) {
    actions.push({
      type: 'add_line',
      supplierId: product.supplierId,
      productId: product.id,
      quantity: product.maxOrder,
    });
  }
  return actions;
}

export type OrderStatus = 'draft' | 'sent' | 'partially_received' | 'received';

export type ManualAddResult =
  | {
      ok: true;
      action:
        | { type: 'add_line'; quantity: string }
        | { type: 'restore_line'; lineId: string; quantity: string };
    }
  | {
      ok: false;
      code: 'wrong_supplier' | 'already_on_order' | 'order_not_draft' | 'invalid_quantity';
    };

/** Rule 5: the owner adds a product of the same supplier, at its max order unless a quantity is given. */
export function planManualAdd(input: {
  orderSupplierId: string;
  orderStatus: OrderStatus;
  product: ProductState;
  existing: DraftLine | null;
  quantity?: string;
}): ManualAddResult {
  if (input.orderStatus !== 'draft') return { ok: false, code: 'order_not_draft' };
  if (input.product.supplierId !== input.orderSupplierId)
    return { ok: false, code: 'wrong_supplier' };
  const quantity = input.quantity ?? input.product.maxOrder;
  if (!isDecimal(quantity) || lt(dec(quantity), ZERO))
    return { ok: false, code: 'invalid_quantity' };
  if (input.existing && !input.existing.removed) return { ok: false, code: 'already_on_order' };
  if (input.existing)
    return { ok: true, action: { type: 'restore_line', lineId: input.existing.id, quantity } };
  return { ok: true, action: { type: 'add_line', quantity } };
}

export type LineEdit = { quantity: string } | { removed: boolean };

export type LineEditResult =
  | { ok: true; patch: { quantity: string; quantityEdited: true } | { removed: boolean } }
  | { ok: false; code: 'order_not_draft' | 'invalid_quantity' };

/** Rule 12 / FR-008: quantity changes (never below 0) and removal, only while the order is a draft. */
export function planLineEdit(input: { orderStatus: OrderStatus; edit: LineEdit }): LineEditResult {
  if (input.orderStatus !== 'draft') return { ok: false, code: 'order_not_draft' };
  if ('removed' in input.edit) return { ok: true, patch: { removed: input.edit.removed } };
  const q = input.edit.quantity;
  if (!isDecimal(q) || lt(dec(q), ZERO)) return { ok: false, code: 'invalid_quantity' };
  return { ok: true, patch: { quantity: q, quantityEdited: true } };
}
