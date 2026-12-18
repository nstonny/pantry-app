import { and, eq, gte, inArray, isNull } from 'drizzle-orm';
import {
  buildBrief,
  type BriefFacts,
  type BriefOrder,
  type BriefPayload,
  type BriefProduct,
} from '@/domain/brief';
import { norm } from '@/domain/decimal';
import { dailyUsage, localDate, usageTrend } from '@/domain/usage';
import { formatTime } from '@/i18n/format';
import type { Locale } from '@/i18n/config';
import { getBusiness } from '../business';
import { currentBusinessId } from '../tenant';
import { db, type DbOrTx } from '../db/client';
import { brief, order, orderLine, product, stockMovement, supplier } from '../db/schema';
import { renderBriefSummary } from '../messages/brief';
import { expectedDelivery } from './suppliers';

/** Loads everything the brief needs, as of now. */
export async function collectBrief(
  now: Date,
  timeZone: string,
  tx: DbOrTx = db(),
): Promise<{ facts: BriefFacts; payload: BriefPayload }> {
  const businessId = await currentBusinessId();
  const rows = await tx
    .select({ p: product, s: supplier })
    .from(product)
    .innerJoin(supplier, eq(supplier.id, product.supplierId))
    .where(and(isNull(product.deletedAt), eq(product.businessId, businessId)));

  const lines = await tx
    .select({
      productId: orderLine.productId,
      status: order.status,
      removed: orderLine.removed,
      quantity: orderLine.quantity,
      receivedAt: orderLine.receivedAt,
      orderId: order.id,
    })
    .from(orderLine)
    .innerJoin(order, eq(order.id, orderLine.orderId))
    .where(
      and(
        eq(order.businessId, businessId),
        inArray(order.status, ['draft', 'sent', 'partially_received']),
      ),
    );

  const since = new Date(now.getTime() - 16 * 24 * 60 * 60 * 1000);
  const moves = await tx
    .select({ m: stockMovement })
    .from(stockMovement)
    .innerJoin(product, eq(product.id, stockMovement.productId))
    .where(and(gte(stockMovement.occurredAt, since), eq(product.businessId, businessId)))
    .then((r) => r.map((x) => x.m));
  const endDate = localDate(now, timeZone);

  const products: BriefProduct[] = rows.map(({ p, s }) => {
    const mine = lines.filter((l) => l.productId === p.id);
    const series = dailyUsage({
      movements: moves
        .filter((m) => m.productId === p.id)
        .map((m) => ({
          kind: m.kind,
          before: Number(m.quantityBefore),
          after: Number(m.quantityAfter),
          at: m.occurredAt,
        })),
      dailyUse: Number(p.dailyUse),
      days: 14,
      endDate,
      timeZone,
    });
    return {
      id: p.id,
      name: p.name,
      unit: p.unit,
      supplierId: s.id,
      supplierName: s.name,
      onHand: norm(p.onHand),
      minStock: norm(p.minStock),
      dailyUse: norm(p.dailyUse),
      onDraft: mine.some((l) => l.status === 'draft' && !l.removed),
      removedFromDraft: mine.some((l) => l.status === 'draft' && l.removed),
      onOrder: mine.some(
        (l) =>
          l.status !== 'draft' && !l.removed && Number(l.quantity) > 0 && l.receivedAt === null,
      ),
      // Only trust a trend when some of the two weeks come from real counts.
      trend: series.some((d) => d.derived) ? usageTrend(series) : null,
    };
  });

  const orders = await tx
    .select({ o: order, s: supplier })
    .from(order)
    .innerJoin(supplier, eq(supplier.id, order.supplierId))
    .where(
      and(
        eq(order.businessId, businessId),
        inArray(order.status, ['draft', 'sent', 'partially_received']),
      ),
    );
  const included = (orderId: string) =>
    lines.filter((l) => l.orderId === orderId && !l.removed && Number(l.quantity) > 0).length;
  const asBriefOrder = ({ o, s }: (typeof orders)[number]): BriefOrder => ({
    id: o.id,
    supplierId: s.id,
    supplierName: s.name,
    lineCount: included(o.id),
    cutoff: s.cutoff,
    usualDelivery: expectedDelivery(s),
    sentAt: o.sentAt?.toISOString() ?? null,
  });

  return buildBrief({
    products,
    drafts: orders.filter((r) => r.o.status === 'draft').map(asBriefOrder),
    onTheWay: orders.filter((r) => r.o.status !== 'draft').map(asBriefOrder),
  });
}

export type TickResult =
  | { kind: 'skipped'; reason: 'setup_incomplete' | 'too_early' | 'already_built' }
  | { kind: 'built'; localDate: string; summary: string };

/** Local "HH:MM" of now in the business time zone. */
export function localTime(now: Date, timeZone: string): string {
  return formatTime('de', now, timeZone);
}

/**
 * brief:tick (T072): once the business's local brief time has passed today and no brief exists
 * for the local date, build and store the snapshot (unique per local date). The brief is shown
 * only in the app (FR-014): nothing is sent by email, WhatsApp or push. The summary is rendered
 * in business.locale at build time.
 */
export async function runBriefTick(now = new Date()): Promise<TickResult> {
  const b = await getBusiness();
  if (!b.setupCompletedAt) return { kind: 'skipped', reason: 'setup_incomplete' };
  if (localTime(now, b.timeZone) < b.briefTime.slice(0, 5))
    return { kind: 'skipped', reason: 'too_early' };
  const today = localDate(now, b.timeZone);
  const existing = await db()
    .select({ id: brief.id })
    .from(brief)
    .where(and(eq(brief.businessId, b.id), eq(brief.localDate, today)));
  if (existing.length) return { kind: 'skipped', reason: 'already_built' };

  const { facts, payload } = await collectBrief(now, b.timeZone);
  const locale: Locale = b.locale;
  const summary = renderBriefSummary(facts, locale);
  const [row] = await db()
    .insert(brief)
    .values({ businessId: b.id, localDate: today, facts, summary, locale, payload })
    .onConflictDoNothing()
    .returning({ id: brief.id });
  if (!row) return { kind: 'skipped', reason: 'already_built' };
  return { kind: 'built', localDate: today, summary };
}

export interface BriefTodayView {
  local_date: string;
  /** Built at brief time today, or computed now when today's brief is not built yet. */
  built: boolean;
  facts: BriefFacts;
  payload: BriefPayload;
}

/**
 * GET /brief/today: summary and lists from the current facts, so the screen always matches what
 * needs doing now; the caller renders them in the current locale. `built` says whether today's
 * snapshot exists yet.
 */
export async function briefToday(now = new Date()): Promise<BriefTodayView> {
  const b = await getBusiness();
  const today = localDate(now, b.timeZone);
  const current = await collectBrief(now, b.timeZone);
  const [stored] = await db()
    .select({ id: brief.id })
    .from(brief)
    .where(and(eq(brief.businessId, b.id), eq(brief.localDate, today)));
  return {
    local_date: today,
    built: Boolean(stored),
    facts: current.facts,
    payload: current.payload,
  };
}
