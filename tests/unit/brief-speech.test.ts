import { describe, expect, it } from 'vitest';
import { renderBriefSpeech } from '@/server/messages/brief';
import { pickVoice } from '@/client/speech/voice';

const brief = (names: string[], over: { nothing_to_order?: boolean } = {}) => ({
  summary: 'Summary.',
  nothing_to_order: false,
  at_minimum: names.map((name) => ({ name })),
  ...over,
});

describe('Brief speech text', () => {
  it('reads the summary, then only the product names at minimum (English)', () => {
    expect(renderBriefSpeech(brief(['Oat milk', 'Flour', 'Salt']), 'en')).toBe(
      'Summary. At or below minimum: Oat milk, Flour and Salt.',
    );
  });

  it('reads in German with German wording', () => {
    expect(renderBriefSpeech(brief(['Hafermilch', 'Mehl']), 'de')).toBe(
      'Summary. Am oder unter dem Minimum: Hafermilch und Mehl.',
    );
  });

  it('omits the list when nothing is at minimum', () => {
    expect(renderBriefSpeech(brief([]), 'en')).toBe('Summary.');
  });

  it('says there is nothing to order in either language', () => {
    expect(renderBriefSpeech(brief([], { nothing_to_order: true }), 'en')).toBe(
      'Nothing to order today.',
    );
    expect(renderBriefSpeech(brief([], { nothing_to_order: true }), 'de')).toBe(
      'Heute ist nichts zu bestellen.',
    );
  });

  it('caps a long list of names and counts the rest', () => {
    const names = Array.from({ length: 13 }, (_, i) => `P${i + 1}`);
    const en = renderBriefSpeech(brief(names), 'en');
    expect(en).toContain('P10');
    expect(en).not.toContain('P11');
    expect(en.endsWith('And 3 more.')).toBe(true);
    expect(renderBriefSpeech(brief(names), 'de').endsWith('Und 3 weitere.')).toBe(true);
  });
});

describe('pickVoice', () => {
  const v = (lang: string, localService = true) => ({ lang, localService });

  it('prefers an exact language match', () => {
    const exact = v('de-DE');
    expect(pickVoice([v('de-AT'), exact, v('en-GB')], 'de-DE')).toBe(exact);
  });

  it('falls back to the same language, then to none', () => {
    const austrian = v('de-AT');
    expect(pickVoice([v('en-GB'), austrian], 'de-DE')).toBe(austrian);
    expect(pickVoice([v('en-GB'), v('fr-FR')], 'de-DE')).toBeUndefined();
    expect(pickVoice([], 'en-GB')).toBeUndefined();
  });

  it('prefers a voice that runs on the device, and accepts underscore tags', () => {
    const local = v('en_GB', true);
    expect(pickVoice([v('en-GB', false), local], 'en-GB')).toBe(local);
  });

  it('prefers an exact network voice over a same-language local one', () => {
    const exact = v('en-GB', false);
    expect(pickVoice([v('en-US', true), exact], 'en-GB')).toBe(exact);
  });
});
