/** Display-only wording upgrades for server methodology text. Pure; never mutates cached data. */
export const WEIGHT_DEFINITION =
  'Weight counts supporting method families (1–4): swing extremes, floor pivots, Fibonacci and EMAs each contribute 1 when any of their candidates sit in the zone. The three EMAs count as one family and repeated swing points count once. Weight is not a probability, percent confidence, price coefficient or recommendation, and the zone price stays the plain arithmetic mean of its candidates. Touches are counted separately.';

function matchCase(src: string, word: string): string {
  if (src === src.toUpperCase()) return word.toUpperCase();
  if (src[0] === src[0].toUpperCase()) return word[0].toUpperCase() + word.slice(1);
  return word.toLowerCase();
}

export function displayMethodology(text: string): string {
  if (typeof text !== 'string') return '';
  // Replace a legacy confluence definition sentence with the full equal-weight definition.
  if (/^\s*confluence\s+(counts|is)\b/i.test(text)) return WEIGHT_DEFINITION;
  return text
    .replace(/not included in (the )?confluence/gi, (m) => matchCase(m, 'not included in the weight'))
    .replace(/confluence/gi, (m) => matchCase(m, 'weight'));
}
