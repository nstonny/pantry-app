import { describe, expect, it } from 'vitest';
import { orderStatusAfterReceipt, planReceiveLine, type ReceivableLine } from '@/domain/receive';

const line = (over: Partial<ReceivableLine> = {}): ReceivableLine => ({
  id: 'l1',
  quantity: '36',
  removed: false,
  receivedQty: null,
  ...over,
});

describe('rule 9: receive a line once, at any quantity', () => {
  it('AC5: a 36 L line received at 30 → +30 on hand, difference −6', () => {
    expect(
      planReceiveLine({ orderStatus: 'sent', line: line(), receivedQty: '30', onHand: '4' }),
    ).toEqual({
      ok: true,
      onHandAfter: '34',
      difference: '-6',
    });
  });

  it('over-delivery is stored as a positive difference', () => {
    expect(
      planReceiveLine({
        orderStatus: 'partially_received',
        line: line(),
        receivedQty: '40',
        onHand: '0',
      }),
    ).toMatchObject({ ok: true, difference: '4', onHandAfter: '40' });
  });

  it('accepts receiving 0 (nothing came)', () => {
    expect(
      planReceiveLine({ orderStatus: 'sent', line: line(), receivedQty: '0', onHand: '2' }),
    ).toMatchObject({ ok: true, onHandAfter: '2', difference: '-36' });
  });

  it('a line can be received only once', () => {
    expect(
      planReceiveLine({
        orderStatus: 'partially_received',
        line: line({ receivedQty: '30' }),
        receivedQty: '6',
        onHand: '0',
      }),
    ).toEqual({ ok: false, code: 'already_received' });
  });

  it('only sent or partially received orders, and only lines that were sent', () => {
    expect(
      planReceiveLine({ orderStatus: 'draft', line: line(), receivedQty: '1', onHand: '0' }),
    ).toEqual({ ok: false, code: 'order_not_sent' });
    expect(
      planReceiveLine({ orderStatus: 'received', line: line(), receivedQty: '1', onHand: '0' }),
    ).toEqual({ ok: false, code: 'order_not_sent' });
    expect(
      planReceiveLine({
        orderStatus: 'sent',
        line: line({ removed: true }),
        receivedQty: '1',
        onHand: '0',
      }),
    ).toEqual({ ok: false, code: 'line_not_sent' });
    expect(
      planReceiveLine({
        orderStatus: 'sent',
        line: line({ quantity: '0' }),
        receivedQty: '1',
        onHand: '0',
      }),
    ).toEqual({ ok: false, code: 'line_not_sent' });
  });

  it('refuses negative or malformed quantities', () => {
    expect(
      planReceiveLine({ orderStatus: 'sent', line: line(), receivedQty: '-1', onHand: '0' }),
    ).toEqual({ ok: false, code: 'invalid_quantity' });
    expect(
      planReceiveLine({ orderStatus: 'sent', line: line(), receivedQty: '1,5', onHand: '0' }),
    ).toEqual({ ok: false, code: 'invalid_quantity' });
  });
});

describe('order status after receipts (FR-013)', () => {
  it('the first receipt sets Partially received', () => {
    expect(
      orderStatusAfterReceipt([line({ receivedQty: '30' }), line({ id: 'l2', receivedQty: null })]),
    ).toBe('partially_received');
  });

  it('AC6: receiving the rest sets Received; excluded lines do not count', () => {
    expect(
      orderStatusAfterReceipt([
        line({ receivedQty: '30' }),
        line({ id: 'l2', receivedQty: '6' }),
        line({ id: 'l3', removed: true }),
        line({ id: 'l4', quantity: '0' }),
      ]),
    ).toBe('received');
  });

  it('a single-line order goes straight to Received', () => {
    expect(orderStatusAfterReceipt([line({ receivedQty: '36' })])).toBe('received');
  });
});
