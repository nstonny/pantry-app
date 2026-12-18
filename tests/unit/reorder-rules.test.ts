import { describe, expect, it } from 'vitest';
import {
  evaluateProduct,
  planLineEdit,
  planManualAdd,
  type DraftLine,
  type ProductState,
} from '@/domain/reorder';

const product = (over: Partial<ProductState> = {}): ProductState => ({
  id: 'p1',
  supplierId: 's1',
  onHand: '15',
  minStock: '10',
  maxOrder: '20',
  ...over,
});
const line = (over: Partial<DraftLine> = {}): DraftLine => ({
  id: 'l1',
  supplierId: 's1',
  quantity: '20',
  source: 'auto',
  removed: false,
  quantityEdited: false,
  ...over,
});

describe('rule 2: low products join their supplier draft at max order (FR-006)', () => {
  it('AC1: min 10, max 20, count 9 → a line of 20 on the supplier draft', () => {
    expect(
      evaluateProduct({
        product: product({ onHand: '9' }),
        draftLines: [],
        onOpenSentOrder: false,
      }),
    ).toEqual([{ type: 'add_line', supplierId: 's1', productId: 'p1', quantity: '20' }]);
  });

  it('adds when on hand equals the minimum', () => {
    expect(
      evaluateProduct({
        product: product({ onHand: '10' }),
        draftLines: [],
        onOpenSentOrder: false,
      }),
    ).toHaveLength(1);
  });

  it('does nothing above the minimum', () => {
    expect(
      evaluateProduct({
        product: product({ onHand: '10.5' }),
        draftLines: [],
        onOpenSentOrder: false,
      }),
    ).toEqual([]);
  });

  it('does not add a second line when the draft already has one', () => {
    expect(
      evaluateProduct({
        product: product({ onHand: '3' }),
        draftLines: [line()],
        onOpenSentOrder: false,
      }),
    ).toEqual([]);
  });
});

describe('rule 3: a removed line is not re-added on the same draft', () => {
  it('AC2: line removed with ×, then a count of 8 → the line stays off', () => {
    expect(
      evaluateProduct({
        product: product({ onHand: '8' }),
        draftLines: [line({ removed: true })],
        onOpenSentOrder: false,
      }),
    ).toEqual([]);
  });
});

describe('rule 4: no double ordering', () => {
  it('a product on a sent order not yet fully received is not added to a new draft', () => {
    expect(
      evaluateProduct({ product: product({ onHand: '2' }), draftLines: [], onOpenSentOrder: true }),
    ).toEqual([]);
  });
});

describe('rule 11: moving a product to another supplier', () => {
  it('AC8: leaves the old draft and, if low, joins the new supplier draft', () => {
    const actions = evaluateProduct({
      product: product({ supplierId: 's2', onHand: '5' }),
      draftLines: [line({ id: 'old', supplierId: 's1' })],
      onOpenSentOrder: false,
    });
    expect(actions).toEqual([
      { type: 'remove_line', lineId: 'old' },
      { type: 'add_line', supplierId: 's2', productId: 'p1', quantity: '20' },
    ]);
  });

  it('leaves the old draft and stays off the new one when not low', () => {
    expect(
      evaluateProduct({
        product: product({ supplierId: 's2' }),
        draftLines: [line({ id: 'old', supplierId: 's1', removed: true })],
        onOpenSentOrder: false,
      }),
    ).toEqual([{ type: 'remove_line', lineId: 'old' }]);
  });
});

describe('max-order sync', () => {
  it('an untouched auto line follows a new max order', () => {
    expect(
      evaluateProduct({
        product: product({ onHand: '5', maxOrder: '24' }),
        draftLines: [line()],
        onOpenSentOrder: false,
      }),
    ).toEqual([{ type: 'set_quantity', lineId: 'l1', quantity: '24' }]);
  });

  it('a line the owner changed keeps its quantity', () => {
    expect(
      evaluateProduct({
        product: product({ onHand: '5', maxOrder: '24' }),
        draftLines: [line({ quantity: '12', quantityEdited: true })],
        onOpenSentOrder: false,
      }),
    ).toEqual([]);
  });

  it('manual and removed lines are not synced', () => {
    expect(
      evaluateProduct({
        product: product({ maxOrder: '24' }),
        draftLines: [line({ source: 'manual' })],
        onOpenSentOrder: false,
      }),
    ).toEqual([]);
    expect(
      evaluateProduct({
        product: product({ maxOrder: '24' }),
        draftLines: [line({ removed: true })],
        onOpenSentOrder: false,
      }),
    ).toEqual([]);
  });

  it('a line no longer low is kept (the owner decides)', () => {
    expect(
      evaluateProduct({
        product: product({ onHand: '40' }),
        draftLines: [line()],
        onOpenSentOrder: false,
      }),
    ).toEqual([]);
  });
});

describe('rule 5: manual add from the same supplier (AC3)', () => {
  it('adds any product of that supplier at its max order', () => {
    expect(
      planManualAdd({
        orderSupplierId: 's1',
        orderStatus: 'draft',
        product: product(),
        existing: null,
      }),
    ).toEqual({
      ok: true,
      action: { type: 'add_line', quantity: '20' },
    });
  });

  it('takes a given quantity', () => {
    expect(
      planManualAdd({
        orderSupplierId: 's1',
        orderStatus: 'draft',
        product: product(),
        existing: null,
        quantity: '6',
      }),
    ).toEqual({
      ok: true,
      action: { type: 'add_line', quantity: '6' },
    });
  });

  it('only offers products of the order supplier', () => {
    expect(
      planManualAdd({
        orderSupplierId: 's9',
        orderStatus: 'draft',
        product: product(),
        existing: null,
      }),
    ).toEqual({ ok: false, code: 'wrong_supplier' });
  });

  it('brings back a removed line instead of adding a duplicate', () => {
    expect(
      planManualAdd({
        orderSupplierId: 's1',
        orderStatus: 'draft',
        product: product(),
        existing: line({ removed: true, quantity: '20' }),
      }),
    ).toEqual({
      ok: true,
      action: { type: 'restore_line', lineId: 'l1', quantity: '20' },
    });
  });

  it('refuses a product already on the draft, and any non-draft order', () => {
    expect(
      planManualAdd({
        orderSupplierId: 's1',
        orderStatus: 'draft',
        product: product(),
        existing: line(),
      }),
    ).toEqual({ ok: false, code: 'already_on_order' });
    expect(
      planManualAdd({
        orderSupplierId: 's1',
        orderStatus: 'sent',
        product: product(),
        existing: null,
      }),
    ).toEqual({ ok: false, code: 'order_not_draft' });
  });
});

describe('rule 12: draft line edits (FR-008)', () => {
  it('changes quantity and marks it edited', () => {
    expect(planLineEdit({ orderStatus: 'draft', edit: { quantity: '18' } })).toEqual({
      ok: true,
      patch: { quantity: '18', quantityEdited: true },
    });
  });

  it('never goes below 0', () => {
    expect(planLineEdit({ orderStatus: 'draft', edit: { quantity: '-1' } })).toEqual({
      ok: false,
      code: 'invalid_quantity',
    });
    expect(planLineEdit({ orderStatus: 'draft', edit: { quantity: '0' } })).toEqual({
      ok: true,
      patch: { quantity: '0', quantityEdited: true },
    });
  });

  it('removes and restores lines', () => {
    expect(planLineEdit({ orderStatus: 'draft', edit: { removed: true } })).toEqual({
      ok: true,
      patch: { removed: true },
    });
    expect(planLineEdit({ orderStatus: 'draft', edit: { removed: false } })).toEqual({
      ok: true,
      patch: { removed: false },
    });
  });

  it('locks lines once the order is sent', () => {
    expect(planLineEdit({ orderStatus: 'sent', edit: { quantity: '5' } })).toEqual({
      ok: false,
      code: 'order_not_draft',
    });
  });
});
