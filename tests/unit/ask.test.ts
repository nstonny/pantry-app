import { describe, expect, it } from 'vitest';
import {
  findProducts,
  noMatchResult,
  parseQuantity,
  resolveCountProposal,
  stockSummary,
  type AskProduct,
} from '@/domain/ask';

const p = (over: Partial<AskProduct> = {}): AskProduct => ({
  id: 'p1',
  code: null,
  name: 'Hafermilch Barista',
  unit: 'L',
  supplier_name: 'Molkerei Berg',
  on_hand: '12',
  min_stock: '10',
  daily_use: '4',
  days_left: '3',
  low: false,
  on_order: false,
  ...over,
});

const catalogue = [
  p(),
  p({ id: 'p2', name: 'Butter', unit: 'Block', on_hand: '9', min_stock: '10', low: true }),
  p({ id: 'p3', name: 'Käse Gouda', code: '4711' }),
  p({ id: 'p4', name: 'Käse Emmentaler' }),
];

describe('parseQuantity', () => {
  it('accepts numbers and decimal strings with point or comma', () => {
    expect(parseQuantity(14)).toBe('14');
    expect(parseQuantity('14')).toBe('14');
    expect(parseQuantity('14,5')).toBe('14.5');
    expect(parseQuantity(' 0 ')).toBe('0');
    expect(parseQuantity('1.250')).toBe('1.25');
  });
  it('rejects negatives, junk and more than three decimals', () => {
    expect(parseQuantity(-1)).toBeNull();
    expect(parseQuantity('abc')).toBeNull();
    expect(parseQuantity('')).toBeNull();
    expect(parseQuantity('1.2345')).toBeNull();
    expect(parseQuantity(Number.NaN)).toBeNull();
    expect(parseQuantity(undefined)).toBeNull();
  });
});

describe('findProducts', () => {
  it('matches accent-insensitively on name and code', () => {
    expect(findProducts(catalogue, 'kase').map((x) => x.id)).toEqual(['p3', 'p4']);
    expect(findProducts(catalogue, '4711').map((x) => x.id)).toEqual(['p3']);
  });
  it('returns everything for an empty query', () => {
    expect(findProducts(catalogue, '')).toHaveLength(4);
  });
  it('ranks an exact name first, then names starting with the query', () => {
    const list = [p({ id: 'a', name: 'Bio Butter' }), p({ id: 'b', name: 'Butter' })];
    expect(findProducts(list, 'butter').map((x) => x.id)).toEqual(['b', 'a']);
  });
});

describe('stockSummary', () => {
  it('flags low stock and keeps only what the assistant needs', () => {
    expect(stockSummary(catalogue[1]!)).toEqual({
      id: 'p2',
      name: 'Butter',
      unit: 'Block',
      supplier: 'Molkerei Berg',
      on_hand: '9',
      min_stock: '10',
      daily_use: '4',
      days_left: '3',
      status: 'at_minimum',
      on_order: false,
    });
    expect(stockSummary(catalogue[0]!).status).toBe('ok');
  });
});

describe('resolveCountProposal', () => {
  it('resolves a unique product by id or by name', () => {
    const byName = resolveCountProposal(catalogue, { product: 'butter', quantity: '14' });
    expect(byName).toEqual({
      ok: true,
      proposal: { productId: 'p2', name: 'Butter', unit: 'Block', before: '9', after: '14' },
    });
    const byId = resolveCountProposal(catalogue, { product: 'p1', quantity: 7 });
    expect(byId.ok && byId.proposal.after).toBe('7');
  });
  it('asks for clarification when several products match', () => {
    const r = resolveCountProposal(catalogue, { product: 'käse', quantity: '5' });
    expect(r).toEqual({
      ok: false,
      reason: 'ambiguous',
      matches: [
        { id: 'p3', name: 'Käse Gouda' },
        { id: 'p4', name: 'Käse Emmentaler' },
      ],
    });
  });
  it('reports unknown products and bad quantities without proposing anything', () => {
    expect(resolveCountProposal(catalogue, { product: 'safran', quantity: '1' })).toEqual({
      ok: false,
      reason: 'not_found',
    });
    expect(resolveCountProposal(catalogue, { product: 'butter', quantity: '-3' })).toEqual({
      ok: false,
      reason: 'invalid_quantity',
    });
  });
});

describe('noMatchResult', () => {
  it('says nothing matched and lists the products that do exist, so the assistant can translate or ask', () => {
    const r = noMatchResult(catalogue, 'oat milk');
    expect(r.total).toBe(0);
    expect(r.products).toEqual([]);
    expect(r.note).toContain('oat milk');
    expect(r.available_products).toEqual([
      'Hafermilch Barista',
      'Butter',
      'Käse Gouda',
      'Käse Emmentaler',
    ]);
  });
  it('caps the list so a long catalogue stays small', () => {
    const many = Array.from({ length: 80 }, (_, i) => p({ id: `x${i}`, name: `Artikel ${i}` }));
    expect(noMatchResult(many, 'zzz').available_products).toHaveLength(40);
  });
});
