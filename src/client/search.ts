/** Lower-case and strip accents so "kase" finds "Käse" and "MULLBEUTEL" finds "Müllbeutel". */
const fold = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss').toLowerCase();

/**
 * True when every word of the query appears somewhere in the given fields (name, code, …).
 * An empty query matches everything.
 */
export function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = fold(fields.filter(Boolean).join(' '));
  return terms.every((t) => haystack.includes(t));
}
