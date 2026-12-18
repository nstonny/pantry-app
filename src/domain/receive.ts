import { add, dec, isDecimal, lt, sub, toStr, ZERO } from './decimal';
import { isIncluded } from './message';
import type { OrderStatus } from './reorder';

/** Receiving (rule 9, FR-013). Pure: the service applies the stock change and status. */

export interface ReceivableLine {
  id: string;
  quantity: string;
  removed: boolean;
  receivedQty: string | null;
}

export type ReceivePlan =
  | { ok: true; onHandAfter: string; difference: string }
  | {
      ok: false;
      code: 'order_not_sent' | 'line_not_sent' | 'already_received' | 'invalid_quantity';
    };

/** A line sent to the supplier can be received once, at any quantity ≥ 0; the difference is kept. */
export function planReceiveLine(input: {
  orderStatus: OrderStatus;
  line: ReceivableLine;
  receivedQty: string;
  onHand: string;
}): ReceivePlan {
  if (input.orderStatus !== 'sent' && input.orderStatus !== 'partially_received')
    return { ok: false, code: 'order_not_sent' };
  if (!isIncluded(input.line)) return { ok: false, code: 'line_not_sent' };
  if (input.line.receivedQty !== null) return { ok: false, code: 'already_received' };
  if (!isDecimal(input.receivedQty) || lt(dec(input.receivedQty), ZERO))
    return { ok: false, code: 'invalid_quantity' };
  const received = dec(input.receivedQty);
  return {
    ok: true,
    onHandAfter: toStr(add(dec(input.onHand), received)),
    difference: toStr(sub(received, dec(input.line.quantity))),
  };
}

/** Received once every line that was sent has been received; otherwise Partially received. */
export function orderStatusAfterReceipt(
  lines: ReceivableLine[],
): 'partially_received' | 'received' {
  return lines.filter(isIncluded).every((l) => l.receivedQty !== null)
    ? 'received'
    : 'partially_received';
}
