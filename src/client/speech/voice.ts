/**
 * The installed voice for a BCP 47 language tag: an exact match (de-DE) first, then any voice of
 * the same language (de-AT), preferring one that runs on the device. Undefined when the device
 * has none, in which case the utterance's own `lang` lets the browser choose.
 */
export function pickVoice<V extends { lang: string; localService: boolean }>(
  voices: readonly V[],
  lang: string,
): V | undefined {
  const norm = (l: string) => l.replace('_', '-').toLowerCase();
  const want = norm(lang);
  const base = want.split('-')[0];
  const rank = (v: V) => {
    const have = norm(v.lang);
    const match = have === want ? 0 : have.split('-')[0] === base ? 2 : null;
    return match === null ? null : match + (v.localService ? 0 : 1);
  };
  let best: V | undefined;
  let bestRank = Infinity;
  for (const v of voices) {
    const r = rank(v);
    if (r !== null && r < bestRank) {
      best = v;
      bestRank = r;
    }
  }
  return best;
}
