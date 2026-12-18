import { nothingToOrder } from '@/domain/brief';
import type { Locale } from '@/i18n/config';
import { getBusiness } from '../business';
import { renderBriefSummary, renderReason, renderState } from '../messages/brief';
import { briefToday } from './brief';

/** The Brief screen and GET /brief/today, rendered from facts and payload in the current locale. */
export async function renderedBriefToday(now = new Date()) {
  const b = await getBusiness();
  const locale: Locale = b.locale;
  const view = await briefToday(now);
  return {
    local_date: view.local_date,
    built: view.built,
    locale,
    summary: renderBriefSummary(view.facts, locale),
    facts: view.facts,
    nothing_to_order: nothingToOrder(view.facts),
    at_minimum: view.payload.at_minimum.map((i) => ({
      ...i,
      reason_text: renderReason(i, locale),
      state_text: renderState(i, locale),
    })),
    ready: view.payload.ready,
    on_the_way: view.payload.on_the_way,
  };
}
export type RenderedBrief = Awaited<ReturnType<typeof renderedBriefToday>>;
