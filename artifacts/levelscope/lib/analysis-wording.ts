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
  if (/^Price is the latest available completed daily close/.test(text)) {
    return 'The displayed price is Yahoo Finance’s latest available regular-market quote (possibly delayed), with its original quote timestamp. Change = quote − previous trading session close; change % = 100 × change / previous session close. If no usable quote is cached, the completed daily close is explicitly labeled as a fallback. Historical indicators use completed daily candles, not an unfinished session. Refresh requests updated quotes and daily history; reopening the app does not silently update cached values.';
  }
  if (/^Zones at or below the latest daily close/.test(text)) {
    return 'Zones at or below the displayed quote are support; zones above it are resistance. Distance %=100×(zone price/displayed price−1). The ladder displays the nearest 10 above and 10 below the displayed price, or the available count if fewer exist. Historical zone candidates and weights do not change merely because a quote crosses a level, but its support/resistance side and distance do. No artificial levels are added.';
  }
  // Replace a legacy confluence definition sentence with the full equal-weight definition.
  if (/^\s*confluence\s+(counts|is)\b/i.test(text)) return WEIGHT_DEFINITION;
  return text
    .replace(/not included in (the )?confluence/gi, (m) => matchCase(m, 'not included in the weight'))
    .replace(/confluence/gi, (m) => matchCase(m, 'weight'));
}
