import { describe, expect, it } from 'vitest';
import { matchesQuery } from '@/client/search';

describe('product search', () => {
  it('matches everything for an empty query', () => {
    expect(matchesQuery('', 'Butter', '12')).toBe(true);
    expect(matchesQuery('   ', 'Butter', null)).toBe(true);
  });

  it('finds by name or by product code, in any case', () => {
    expect(matchesQuery('butt', 'Butter', '12')).toBe(true);
    expect(matchesQuery('BUTTER', 'Butter', '12')).toBe(true);
    expect(matchesQuery('3484', 'Hähnchen Schnitzel', '3484')).toBe(true);
    expect(matchesQuery('9999', 'Hähnchen Schnitzel', '3484')).toBe(false);
  });

  it('ignores accents and ß, and needs every word to match', () => {
    expect(matchesQuery('kase', 'Milram Gouda Käse', '3')).toBe(true);
    expect(matchesQuery('mullbeutel', 'Müllbeutel 240L', '1288')).toBe(true);
    expect(matchesQuery('strasse', 'Straße', null)).toBe(true);
    expect(matchesQuery('gouda kase', 'Milram Gouda Käse', '3')).toBe(true);
    expect(matchesQuery('gouda wurst', 'Milram Gouda Käse', '3')).toBe(false);
  });
});
