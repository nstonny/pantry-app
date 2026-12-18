import { describe, expect, it } from 'vitest';
import {
  buildBrief,
  parseCutoffMinutes,
  nothingToOrder,
  type BriefOrder,
  type BriefProduct,
} from '@/domain/brief';
import { dailyUsage, localDate, usageTrend } from '@/domain/usage';
import { renderBriefSummary, renderReason, renderState } from '@/server/messages/brief';

const product = (over: Partial<BriefProduct> = {}): BriefProduct => ({
  id: 'p1',
  name: 'Hafermilch',
  unit: 'L',
  supplierId: 's1',
  supplierName: 'Molkerei Berg',
  onHand: '4',
  minStock: '10',
  dailyUse: '4',
  onDraft: true,
  removedFromDraft: false,
  onOrder: false,
  trend: null,
  ...over,
});
const draft = (over: Partial<BriefOrder> = {}): BriefOrder => ({
  id: 'o1',
  supplierId: 's1',
  supplierName: 'Molkerei Berg',
  lineCount: 2,
  cutoff: '15 Uhr',
  usualDelivery: 'Morgen',
  sentAt: null,
  ...over,
});

describe('brief facts and lists', () => {
  it('lists products at or below minimum with language-neutral reasons and state', () => {
    const { facts, payload } = buildBrief({
      products: [
        product(),
        product({ id: 'p2', name: 'Butter', onHand: '0', onDraft: false, onOrder: true }),
        product({ id: 'p3', name: 'Sahne', onHand: '10', onDraft: false, removedFromDraft: true }),
        product({ id: 'p4', name: 'Mehl', onHand: '30' }),
      ],
      drafts: [draft()],
      onTheWay: [],
    });
    expect(facts.low).toBe(3);
    expect(payload.at_minimum.map((i) => [i.name, i.reason.code, i.state])).toEqual([
      ['Butter', 'empty', 'on_order'],
      ['Hafermilch', 'below_min', 'on_draft'],
      ['Sahne', 'at_min', 'removed'],
    ]);
    expect(payload.at_minimum[1]!.reason).toEqual({
      code: 'below_min',
      on_hand: '4',
      min: '10',
      days_left: '1',
    });
    expect(JSON.stringify(payload)).not.toMatch(/am Minimum|at minimum|Bestellung|left,/);
  });

  it('counts ready drafts, arrivals and finds the earliest cutoff as written', () => {
    const { facts } = buildBrief({
      products: [],
      drafts: [
        draft({ supplierName: 'Hof', cutoff: '3pm' }),
        draft({ id: 'o2', supplierName: 'Berg', cutoff: '11:30 Uhr' }),
        draft({ id: 'o3', supplierName: 'Leer', lineCount: 0 }),
      ],
      onTheWay: [draft({ id: 'o4', sentAt: '2026-11-07T08:00:00Z' })],
    });
    expect(facts).toMatchObject({
      ready: 2,
      ready_suppliers: ['Berg', 'Hof'],
      earliest_cutoff: { supplier: 'Berg', cutoff: '11:30 Uhr' },
      arriving: 1,
    });
  });

  it('reads common cutoff spellings', () => {
    expect(parseCutoffMinutes('15 Uhr')).toBe(900);
    expect(parseCutoffMinutes('3pm')).toBe(900);
    expect(parseCutoffMinutes('3:30 pm')).toBe(930);
    expect(parseCutoffMinutes('12am')).toBe(0);
    expect(parseCutoffMinutes('am Vortag')).toBeNull();
  });

  it('has nothing to order only when nothing is low and no order is ready', () => {
    expect(nothingToOrder(buildBrief({ products: [], drafts: [], onTheWay: [] }).facts)).toBe(true);
    expect(
      nothingToOrder(buildBrief({ products: [product()], drafts: [], onTheWay: [] }).facts),
    ).toBe(false);
  });
});

describe('brief text in German and English', () => {
  const { facts, payload } = buildBrief({
    products: [
      product({ onHand: '1.5' }),
      product({ id: 'p2', name: 'Butter', onHand: '0' }),
    ],
    drafts: [
      draft({ supplierName: 'Molkerei Berg', cutoff: '15 Uhr' }),
      draft({ id: 'o2', supplierName: 'Bäckerei Hof', cutoff: '' }),
    ],
    onTheWay: [draft({ id: 'o3' })],
  });

  it('renders the summary in German', () => {
    expect(renderBriefSummary(facts, 'de')).toBe(
      '2 Artikel sind am Minimum. 2 Bestellungen sind bereit: Bäckerei Hof und Molkerei Berg. Erster Bestellschluss: Molkerei Berg, 15 Uhr. 1 Lieferung ist unterwegs.',
    );
  });

  it('renders the summary in English', () => {
    expect(renderBriefSummary(facts, 'en')).toBe(
      '2 items are at minimum. 2 orders are ready: Bäckerei Hof and Molkerei Berg. First cutoff: Molkerei Berg, 15 Uhr. 1 delivery is on the way.',
    );
  });

  it('renders each reason with the language number format', () => {
    const milk = payload.at_minimum.find((i) => i.name === 'Hafermilch')!;
    expect(renderReason(milk, 'de')).toBe('1,5 L da, Minimum 10 L');
    expect(renderReason(milk, 'en')).toBe('1.5 L left, minimum 10 L');
    expect(
      renderReason(
        payload.at_minimum.find((i) => i.name === 'Butter')!,
        'de',
      ),
    ).toBe('Nichts mehr da, Minimum 10 L');
    expect(renderState(milk, 'en')).toBe('On the order');
  });

  it('says when nothing is low', () => {
    const empty = buildBrief({ products: [], drafts: [], onTheWay: [] }).facts;
    expect(renderBriefSummary(empty, 'de')).toBe('Nichts ist am Minimum.');
    expect(renderBriefSummary(empty, 'en')).toBe('Nothing is at minimum.');
  });
});

describe('derived usage', () => {
  const tz = 'Europe/Berlin';
  const at = (iso: string) => new Date(iso);

  it('spreads usage between two counts over the days between, plus receipts', () => {
    const series = dailyUsage({
      movements: [
        { kind: 'count', before: 0, after: 20, at: at('2026-11-01T08:00:00Z') },
        { kind: 'receipt', before: 12, after: 32, at: at('2026-11-02T09:00:00Z') },
        { kind: 'count', before: 32, after: 24, at: at('2026-11-03T08:00:00Z') },
      ],
      dailyUse: 4,
      days: 4,
      endDate: '2026-11-04',
      timeZone: tz,
    });
    // 20 + 20 received − 24 counted = 16 used over 2 and 3 November.
    expect(series).toEqual([
      { date: '2026-11-01', usage: 4, derived: false },
      { date: '2026-11-02', usage: 8, derived: true },
      { date: '2026-11-03', usage: 8, derived: true },
      { date: '2026-11-04', usage: 4, derived: false },
    ]);
  });

  it('uses the local date of the business time zone', () => {
    expect(localDate(at('2026-11-06T23:30:00Z'), 'Europe/Berlin')).toBe('2026-11-07');
    expect(localDate(at('2026-11-06T23:30:00Z'), 'America/New_York')).toBe('2026-11-06');
  });

  it('flags a move of more than 25 % between the last two weeks', () => {
    const series = (a: number, b: number) => [
      ...Array(7).fill({ usage: a }),
      ...Array(7).fill({ usage: b }),
    ];
    expect(usageTrend(series(4, 5.6))).toEqual({ direction: 'up', percent: 40 });
    expect(usageTrend(series(4, 2))).toEqual({ direction: 'down', percent: 50 });
    expect(usageTrend(series(4, 4.8))).toBeNull();
    expect(usageTrend(series(0, 3))).toBeNull();
    expect(usageTrend([{ usage: 1 }])).toBeNull();
  });
});
