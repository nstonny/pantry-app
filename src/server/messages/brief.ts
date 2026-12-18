import type { AtMinimumItem, BriefFacts } from '@/domain/brief';
import { intlTags, type Locale } from '@/i18n/config';
import { formatQuantity } from '@/i18n/format';
import { getTranslator } from './translator';

/** Brief summary and reasons from the catalogue (FR-026). */

function list(locale: Locale, items: string[]): string {
  return new Intl.ListFormat(intlTags[locale], { style: 'long', type: 'conjunction' }).format(
    items,
  );
}

export function renderBriefSummary(facts: BriefFacts, locale: Locale): string {
  const t = getTranslator(locale);
  const parts = [t('briefText.low', { count: facts.low })];
  if (facts.ready > 0)
    parts.push(
      t('briefText.ready', { count: facts.ready, suppliers: list(locale, facts.ready_suppliers) }),
    );
  if (facts.earliest_cutoff) parts.push(t('briefText.cutoff', facts.earliest_cutoff));
  if (facts.arriving > 0) parts.push(t('briefText.arriving', { count: facts.arriving }));
  for (const tr of facts.trends) {
    parts.push(
      t('briefText.trend', { product: tr.product, direction: tr.direction, percent: tr.percent }),
    );
  }
  return parts.join(' ');
}

export function renderReason(item: AtMinimumItem, locale: Locale): string {
  const t = getTranslator(locale);
  return t(`briefText.reason.${item.reason.code}`, {
    onHand: formatQuantity(locale, item.reason.on_hand),
    min: formatQuantity(locale, item.reason.min),
    unit: item.unit,
  });
}

export function renderState(item: AtMinimumItem, locale: Locale): string {
  return getTranslator(locale)(`briefText.state.${item.state}`);
}

/** Product names read out before "and N more", so a long list stays short to listen to. */
const SPEECH_MAX_NAMES = 10;

/**
 * What the Brief says out loud: the summary sentence, then the names of the products at minimum
 * (names only, no quantities).
 */
export function renderBriefSpeech(
  brief: { nothing_to_order: boolean; summary: string; at_minimum: { name: string }[] },
  locale: Locale,
): string {
  const t = getTranslator(locale);
  if (brief.nothing_to_order) return t('briefText.speech.nothing');
  const parts = [brief.summary];
  const names = brief.at_minimum.map((i) => i.name);
  if (names.length > 0) {
    const shown = names.slice(0, SPEECH_MAX_NAMES);
    parts.push(t('briefText.speech.atMinimum', { products: list(locale, shown) }));
    if (names.length > shown.length) {
      parts.push(t('briefText.speech.more', { count: names.length - shown.length }));
    }
  }
  return parts.join(' ');
}
