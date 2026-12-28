import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGetStockAnalysis, getGetStockAnalysisQueryKey } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { Card, Disclaimer, ErrorPanel, Eyebrow, F, Pulse, fmt, tap } from '@/components/ui';
import { DataFreshness } from '@/components/DataFreshness';
import { BacktestDiagram, LessonVisual, WorkedLadderChart } from '@/components/LearnVisuals';
import { WEIGHT_DEFINITION, displayMethodology } from '@/lib/analysis-wording';

const LESSONS: { n: string; t: string; body: string; f?: string }[] = [
  { n: '01', t: 'Swing extremes', body: 'Across the loaded daily history (two years, extended to five when needed to find 20 zones), a swing high is strictly above the highs of the two candles on each side; a swing low is strictly below the lows of those four candles. The two most recent bars cannot yet be confirmed swings. Older levels may be less relevant.', f: 'high[i] > high[i±1], high[i±2]\nlow[i] < low[i±1], low[i±2]' },
  { n: '02', t: 'Floor pivots', body: 'Pivots use only the previous completed daily candle, never the session in progress. They frame a symmetric range around the prior day’s midpoint for the next session.', f: 'P = (H + L + C) / 3\nR1 = 2P − L    S1 = 2P − H\nR2 = P + (H − L)    S2 = P − (H − L)' },
  { n: '03', t: 'Fibonacci retracements', body: 'Measured between the highest high and lowest low of the last 126 completed sessions (about six months) at standard ratios and range endpoints. These represent a mathematical range ladder, not directional predictions.', f: 'level(r) = H126 − (H126 − L126) × r\nr ∈ {0, 0.236, 0.382, 0.5, 0.618, 0.786, 1}' },
  { n: '04', t: 'Exponential moving averages', body: 'EMA20, EMA50 and EMA200 are seeded with the simple average of the first n closes, then each new close is blended in. Longer periods react more slowly to single-day moves. Each EMA is added only when enough bars exist.', f: 'α = 2 / (n + 1)\nEMAt = α · Closet + (1 − α) · EMAt−1' },
  { n: '05', t: 'RSI 14 (Wilder)', body: 'Average daily gains and losses are seeded with a 14-change mean and smoothed with Wilder’s method. RSI rescales that ratio to 0–100 (50 is balanced; 100 if no losses; 50 if flat). Above 70 is often called overbought and below 30 oversold — descriptions, not signals.', f: 'avg = (prev × 13 + current) / 14\nRSI = 100 − 100 / (1 + avgGain / avgLoss)' },
  { n: '06', t: 'ATR 14 and no-chain clustering', body: 'True Range captures the widest move including overnight gaps; Wilder-smoothed ATR14 sets zone width dynamically. Sorted candidates join the current zone only when within tolerance of the zone’s minimum price — preventing single-link chaining. Zone price is the arithmetic mean of its candidates.', f: 'TR = max(H − L, |H − Cprev|, |L − Cprev|)\ntolerance = max(0.005 × close, 0.5 × ATR14)\njoin if candidate − zoneMin ≤ tolerance' },
  { n: '07', t: 'Level weights vs touches', body: WEIGHT_DEFINITION + ' Example: a zone with two swing lows, EMA20 and EMA50 has Weight 2/4. Touches are a separate count of daily candles in the last 126 sessions whose high–low range overlaps [zoneLow − tolerance/2, zoneHigh + tolerance/2]. Consecutive days count separately. Distance % = 100 × (zonePrice / close − 1). Levels above the displayed price are resistance; at or below are support.', f: 'Weight = |unique families| ∈ {1..4}\nDistance % = 100 × (zonePrice / close − 1)' },
  { n: '08', t: 'Trend classification & adaptive history', body: 'With at least 200 completed bars, Trend requires strict alignment across price and EMA20, EMA50, and EMA200; any other ordering is labeled Mixed. Newer listings adapt automatically down to 2 daily bars. LevelScope uses unadjusted Yahoo Finance daily OHLCV bars, so dividends and splits can drift slightly against adjusted charts.', f: 'Bullish: Close > EMA20 > EMA50 > EMA200\nBearish: Close < EMA20 < EMA50 < EMA200\nOtherwise: Mixed' },
];

const WORKED_EXAMPLE_STEPS: { label: string; detail: string; formula?: string }[] = [
  {
    label: 'Cutoff snapshot (2026-06-30)',
    detail: '2 years of unadjusted daily AAPL bars from Yahoo Finance: 2024-07-01 → 2026-06-30 (501 completed bars). 126-session range window: 2025-12-29 → 2026-06-30.',
    formula: '2026-06-29: O 286.73  H 288.37  L 279.85  C 281.74\n2026-06-30: O 281.17  H 289.94  L 280.70  C 289.36\nChange = +$7.62 (+2.70%)',
  },
  {
    label: 'Swing extremes (5-bar window)',
    detail: 'Latest confirmed high and low. The final two bars (2026-06-29 and 2026-06-30) are excluded because they lack two future neighbor bars.',
    formula: 'Swing high · 2026-06-08 = $317.40\n  neighbors H: [313.54, 315.17, *317.40*, 300.75, 294.75]\nSwing low  · 2026-06-10 = $287.38\n  neighbors L: [301.17, 287.78, *287.38*, 289.59, 289.62]',
  },
  {
    label: 'Classic floor pivots (from 2026-06-29)',
    detail: 'Calculated strictly from the prior completed daily bar.',
    formula: 'P  = (288.37 + 279.85 + 281.74) / 3 = $283.32\nS1 = 2(283.32) − 288.37 = $278.27\nR1 = 2(283.32) − 279.85 = $286.79\nS2 = 283.32 − 8.52      = $274.80\nR2 = 283.32 + 8.52      = $291.84',
  },
  {
    label: 'Fibonacci retracements (126 sessions)',
    detail: 'High $317.40 (2026-06-08) to low $243.42 (2026-01-20); range span = $73.98.',
    formula: '  0.0%: $317.40    23.6%: $299.94\n 38.2%: $289.14    50.0%: $280.41\n 61.8%: $271.68    78.6%: $259.25\n100.0%: $243.42',
  },
  {
    label: 'Exponential moving averages',
    detail: 'Seeded from the arithmetic mean of the first n closes, then updated recursively through 2026-06-30.',
    formula: 'EMA20  (α=0.095238): prev $293.13 → $292.77\nEMA50  (α=0.039216): prev $289.68 → $289.67\nEMA200 (α=0.009950): prev $268.43 → $268.64',
  },
  {
    label: 'TR, ATR 14 & dynamic tolerance',
    detail: 'Volatility dominates the tolerance floor: 0.5 × ATR14 is nearly 3× larger than 0.5% of price.',
    formula: 'TR = max(9.24, 8.20, 1.04) = $9.24\nATR14 = (13 × 8.1839 + 9.2400) / 14 = $8.26\ntolerance = max(0.005 × 289.36, 0.5 × 8.2594)\n          = max($1.45, $4.13) = $4.13',
  },
  {
    label: 'No-chain clustering & Weight 4/4 zone (R1)',
    detail: 'EMA20 ($292.77) sits only $0.93 above Classic R2 ($291.84), yet misses the $4.13 cutoff measured from the cluster minimum ($288.62) by $0.02 — so it starts a new zone (R2).',
    formula: 'R1 cluster (min $288.62, max $291.84):\n  Swing high 2025-12-03 : $288.62 (+$0.00)\n  Fibonacci 38.2%       : $289.14 (+$0.52)\n  EMA 50                : $289.67 (+$1.05)\n  Classic R2            : $291.84 (+$3.22)\n  BLOCKED — EMA 20      : $292.77 (+$4.15 > $4.13)\nMean = $289.82 | Weight = 4/4 | +0.16%\nTouch band [$286.56, $293.90] → 16 touches / 126d',
  },
  {
    label: 'RSI 14 & Trend classification',
    detail: 'Close ($289.36) is below EMA20 and EMA50 but above EMA200, producing a Mixed trend with neutral momentum.',
    formula: 'AvgGain = (13×1.7696 + 7.62) / 14 = 2.1875\nAvgLoss = (13×2.6660 + 0.00) / 14 = 2.4755\nRS = 0.8836 → RSI14 = 46.91\nTrend = Mixed',
  },
];

const WORKED_LADDER: { side: string; price: string; meta: string; highlight?: boolean }[] = [
  { side: 'R5', price: '$317.25', meta: 'w=2 · t=5 · +9.64% · Swing 06-03/06-08, Fib 0%' },
  { side: 'R4', price: '$305.02', meta: 'w=1 · t=6 · +5.41% · Swing low 06-01' },
  { side: 'R3', price: '$301.85', meta: 'w=2 · t=16 · +4.32% · Fib 23.6%, 2 Swings' },
  { side: 'R2', price: '$293.84', meta: 'w=2 · t=20 · +1.55% · EMA 20, Swing low 05-18' },
  { side: 'R1', price: '$289.82', meta: 'w=4 · t=16 · +0.16% · Swing, Fib, EMA 50, R2', highlight: true },
  { side: 'S1', price: '$286.18', meta: 'w=2 · t=10 · −1.10% · P, R1, 2 Swings' },
  { side: 'S2', price: '$280.05', meta: 'w=3 · t=14 · −3.22% · S1, Fib 50%, 4 Swings' },
  { side: 'S3', price: '$275.81', meta: 'w=2 · t=30 · −4.68% · S2, 2 Swings' },
  { side: 'S4', price: '$270.98', meta: 'w=2 · t=29 · −6.35% · Fib 61.8%, 2 Swings' },
  { side: 'S5', price: '$266.28', meta: 'w=2 · t=28 · −7.98% · 3 Swings' },
];

const BACKTEST_OUTCOMES: { zone: string; stats: string; outcome: string }[] = [
  { zone: 'R1 $289.82 (w=4)', stats: '2 fwd touches · broke 2026-07-01', outcome: 'Gapped to $293.44, dipped to $289.20, closed at $294.38, and never closed below it again.' },
  { zone: 'R2 $293.84 (w=2)', stats: '2 fwd touches · broke 2026-07-02', outcome: 'Closed decisively above at $308.63 on 75.35M volume.' },
  { zone: 'R3 $301.85 (w=2)', stats: '10 fwd touches · role reversal', outcome: 'Broken day 2, then caught the post-2026-07-31 pullback (2026-08-12 low $300.57).' },
  { zone: 'R4 $305.02 (w=1)', stats: '15 fwd touches · August floor', outcome: 'Heavily retested as support despite single-family Weight 1.' },
  { zone: 'R5 $317.25 (w=2)', stats: '19 fwd touches · broke 2026-07-15', outcome: 'Most contested pivot (only 5 prior touches). Held 8 sessions, retested in August ($316.85), then cleared to $360.83.' },
  { zone: 'S1–S5 ($286–$266)', stats: 'S1: 1 touch · S2–S5: 0 touches', outcome: 'S1 barely grazed by the day-1 overlap band; S2–S5 stayed completely untouched.' },
];

const BACKTEST_CRITIQUES: { title: string; body: string }[] = [
  { title: 'Weight 4/4 is not an unbreakable ceiling', body: 'R1 carried maximum confluence yet broke on day 1. It sat only $0.46 (+0.16%) above the prior close after a +2.70% jump, so normal momentum gapped straight past it.' },
  { title: 'Low historical touches ≠ weak level', body: 'R5 (the 126-day high) had just 5 prior touches yet generated 19 forward touches — more than any other zone. R4 (w=1) saw 15 forward touches.' },
  { title: 'Role reversal vs static labels', body: 'After the 2026-07-31 gap-down (−7.35%, 132.49M volume), the pullback bottomed at $300.57 inside old R3/R4 — static cutoff labels still showed them as resistance.' },
  { title: 'Price-discovery blind spot above highs', body: 'Once AAPL cleared R5 ($317.25), zero resistance zones existed for the next +$43.58 (+13.7%) rally to $360.83 because LevelScope does not project extensions above historical highs.' },
  { title: 'Lagging indicators missed the regime shift', body: 'At cutoff, Trend was Mixed and RSI14 was 46.91 — neutral right before a +24.7% peak rally. EMAs, RSI, and pivots strictly reflect past prices.' },
  { title: 'Catalyst gaps jump over daily zones', body: 'Both the 2026-07-31 (−7.35%) and 2026-11-04 (+5.31%) moves skipped across multiple dollars of prior levels overnight.' },
  { title: 'Unadjusted drift & 1-day pivot noise', body: 'Raw closes drift slightly from dividend-adjusted charts (~1.0% on AAPL from 2024-07-01 to 2026-06-30). Classic R2 ($291.84) from a single prior bar pulled R1’s mean up ~$0.67.' },
];

type WikipediaReference = { label: string; url: `https://en.wikipedia.org/wiki/${string}` };
const REFERENCES: Record<string, WikipediaReference> = {
  '01': { label: 'Support and resistance', url: 'https://en.wikipedia.org/wiki/Support_and_resistance' },
  '02': { label: 'Pivot points', url: 'https://en.wikipedia.org/wiki/Pivot_point_(technical_analysis)' },
  '03': { label: 'Fibonacci retracement', url: 'https://en.wikipedia.org/wiki/Fibonacci_retracement' },
  '04': { label: 'Moving averages', url: 'https://en.wikipedia.org/wiki/Moving_average' },
  '05': { label: 'Relative strength index', url: 'https://en.wikipedia.org/wiki/Relative_strength_index' },
  '06': { label: 'Average true range', url: 'https://en.wikipedia.org/wiki/Average_true_range' },
  '07': { label: 'Support and resistance', url: 'https://en.wikipedia.org/wiki/Support_and_resistance' },
  '08': { label: 'Moving average crossover', url: 'https://en.wikipedia.org/wiki/Moving_average_crossover' },
};

const MONO_FONT = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

function WikipediaLink({ lesson }: { lesson: string }) {
  const c = useColors();
  const [error, setError] = useState(false);
  const reference = REFERENCES[lesson];
  if (!reference) return null;
  return (
    <View>
      <Link
        testID={`wikipedia-${lesson}`}
        href={reference.url}
        target="_blank"
        rel="noopener noreferrer"
        accessibilityRole="link"
        accessibilityLabel={`Read ${reference.label} on Wikipedia, opens an external reference`}
        onPress={Platform.OS === 'web' ? undefined : (event) => {
          event.preventDefault();
          setError(false);
          void WebBrowser.openBrowserAsync(reference.url).catch(() => setError(true));
        }}
        style={{ fontFamily: F.s, fontSize: 13, lineHeight: 22, paddingVertical: 10, color: c.primary, textDecorationLine: 'underline' }}
      >
        Wikipedia: {reference.label} <Feather name="external-link" size={12} color={c.primary} />
      </Link>
      {error && <Text accessibilityRole="alert" style={{ fontFamily: F.r, fontSize: 12, color: c.resistance }}>
        Could not open Wikipedia. Check that a browser is available and try again.
      </Text>}
    </View>
  );
}

export default function LearnScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { symbol } = useApp();
  const [showWorkedExample, setShowWorkedExample] = useState(true);
  const [showBacktest, setShowBacktest] = useState(true);
  const q = useGetStockAnalysis(symbol, { query: { queryKey: getGetStockAnalysisQueryKey(symbol) } });
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingTop: Platform.OS === 'web' ? 67 : insets.top + 8, paddingBottom: Platform.OS === 'web' ? 118 : insets.bottom + 96, paddingLeft: 18 + insets.left, paddingRight: 18 + insets.right, gap: 16 }}>
      <View>
        <Eyebrow>The math, shown</Eyebrow>
        <Text style={{ fontFamily: F.b, fontSize: 30, letterSpacing: -1, color: c.foreground, marginTop: 4 }}>Why a level matters</Text>
        <Text style={{ fontFamily: F.r, fontSize: 14.5, lineHeight: 22, color: c.mutedForeground, marginTop: 8 }}>
          Every level in LevelScope can be traced back to a formula and a real daily candle. Market data is provided by Yahoo Finance; LevelScope calculates the indicators using the transparent methods explained below.
        </Text>
        <Text style={{ fontFamily: F.r, fontSize: 12.5, lineHeight: 19, color: c.mutedForeground, marginTop: 8 }}>
          Wikipedia links open external background references. The formulas here match docs/METHODOLOGY.md; LevelScope’s Weight score and no-chain clustering rules are app-specific.
        </Text>
      </View>

      {LESSONS.map((l) => (
        <Card key={l.n} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
            <Text style={{ fontFamily: F.b, fontSize: 13, color: c.highlight }}>{l.n}</Text>
            <Text style={{ flex: 1, fontFamily: F.b, fontSize: 17, color: c.foreground }}>{l.t}</Text>
          </View>
          <Text style={{ fontFamily: F.r, fontSize: 14, lineHeight: 21, color: c.secondaryForeground }}>{l.body}</Text>
          <LessonVisual lesson={l.n} />
          {l.f && (
            <View style={{ backgroundColor: c.ink, borderRadius: 10, padding: 12 }}>
              <Text style={{ fontFamily: MONO_FONT, fontSize: 12.5, lineHeight: 20, color: c.primaryForeground }}>{l.f}</Text>
            </View>
          )}
          <WikipediaLink lesson={l.n} />
        </Card>
      ))}

      <View style={{ marginTop: 6 }}>
        <Eyebrow>Worked example · Real Yahoo Finance data</Eyebrow>
        <Text style={{ fontFamily: F.b, fontSize: 20, color: c.foreground, marginTop: 4 }}>AAPL step-by-step (2024-07-01 → 2026-06-30)</Text>
      </View>
      <Card style={{ gap: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showWorkedExample ? 'Collapse worked example' : 'Expand worked example'}
          onPress={() => { tap(); setShowWorkedExample((v) => !v); }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, opacity: pressed ? 0.7 : 1 })}
        >
          <Text style={{ flex: 1, fontFamily: F.s, fontSize: 13.5, color: c.foreground }}>
            501 unadjusted daily bars · 27 zones (5 resistance, 22 support)
          </Text>
          <Feather name={showWorkedExample ? 'chevron-up' : 'chevron-down'} size={18} color={c.mutedForeground} />
        </Pressable>
        {showWorkedExample && (
          <View style={{ gap: 12 }}>
            {WORKED_EXAMPLE_STEPS.map((step) => (
              <View key={step.label} style={{ gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, paddingTop: 10 }}>
                <Text style={{ fontFamily: F.b, fontSize: 14, color: c.foreground }}>{step.label}</Text>
                <Text style={{ fontFamily: F.r, fontSize: 13.5, lineHeight: 20, color: c.secondaryForeground }}>{step.detail}</Text>
                {step.formula && (
                  <View style={{ backgroundColor: c.ink, borderRadius: 10, padding: 10 }}>
                    <Text style={{ fontFamily: MONO_FONT, fontSize: 11.5, lineHeight: 18, color: c.primaryForeground }}>{step.formula}</Text>
                  </View>
                )}
              </View>
            ))}
            <View style={{ gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, paddingTop: 10 }}>
              <Text style={{ fontFamily: F.b, fontSize: 14, color: c.foreground }}>Resulting ladder around $289.36 close</Text>
              <Text style={{ fontFamily: F.r, fontSize: 12.5, lineHeight: 18, color: c.mutedForeground }}>
                Only 5 resistance zones existed above price, so the UI shows the actual 5 rather than fabricating 10.
              </Text>
              <WorkedLadderChart />
              {WORKED_LADDER.map((row) => (
                <View
                  key={row.side}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    paddingVertical: 6,
                    paddingHorizontal: 8,
                    borderRadius: 8,
                    backgroundColor: row.highlight ? c.secondary : 'transparent',
                  }}
                >
                  <Text style={{ fontFamily: F.b, fontSize: 12, width: 24, color: row.side.startsWith('R') ? c.resistance : c.support }}>{row.side}</Text>
                  <Text style={{ fontFamily: MONO_FONT, fontSize: 12.5, width: 64, color: c.foreground }}>{row.price}</Text>
                  <Text style={{ flex: 1, fontFamily: F.r, fontSize: 12, lineHeight: 16, color: c.secondaryForeground }}>{row.meta}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </Card>

      <View style={{ marginTop: 6 }}>
        <Eyebrow>Critical out-of-sample backtest</Eyebrow>
        <Text style={{ fontFamily: F.b, fontSize: 20, color: c.foreground, marginTop: 4 }}>What happened next (2026-07-01 → 2026-12-18)</Text>
      </View>
      <Card style={{ gap: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showBacktest ? 'Collapse critical backtest' : 'Expand critical backtest'}
          onPress={() => { tap(); setShowBacktest((v) => !v); }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, opacity: pressed ? 0.7 : 1 })}
        >
          <Text style={{ flex: 1, fontFamily: F.s, fontSize: 13.5, color: c.foreground }}>
            120 sessions · Low $289.20 · High $360.83 · End $337.76 (+16.73%)
          </Text>
          <Feather name={showBacktest ? 'chevron-up' : 'chevron-down'} size={18} color={c.mutedForeground} />
        </Pressable>
        {showBacktest && (
          <View style={{ gap: 12 }}>
            <View style={{ gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, paddingTop: 10 }}>
              <Text style={{ fontFamily: F.b, fontSize: 14, color: c.foreground }}>Level-by-level forward outcomes</Text>
              <BacktestDiagram />
              {BACKTEST_OUTCOMES.map((item) => (
                <View key={item.zone} style={{ backgroundColor: c.secondary, borderRadius: 8, padding: 9, gap: 2 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                    <Text style={{ fontFamily: F.b, fontSize: 12.5, color: c.foreground }}>{item.zone}</Text>
                    <Text style={{ fontFamily: F.m, fontSize: 11, color: c.highlight }}>{item.stats}</Text>
                  </View>
                  <Text style={{ fontFamily: F.r, fontSize: 12.5, lineHeight: 18, color: c.secondaryForeground }}>{item.outcome}</Text>
                </View>
              ))}
            </View>
            <View style={{ gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, paddingTop: 10 }}>
              <Text style={{ fontFamily: F.b, fontSize: 14, color: c.foreground }}>Honest limitations & critical takeaways</Text>
              {BACKTEST_CRITIQUES.map((crit, i) => (
                <View key={crit.title} style={{ flexDirection: 'row', gap: 8 }}>
                  <Text style={{ fontFamily: F.b, fontSize: 12, color: c.highlight, width: 18 }}>{i + 1}</Text>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>{crit.title}</Text>
                    <Text style={{ fontFamily: F.r, fontSize: 12.5, lineHeight: 18, color: c.secondaryForeground }}>{crit.body}</Text>
                  </View>
                </View>
              ))}
              <Text style={{ fontFamily: F.r, fontSize: 12, lineHeight: 18, color: c.mutedForeground, marginTop: 2 }}>
                Takeaway: LevelScope’s math is deterministic and useful for framing historical price memory and risk zones — not predicting direction. Always evaluate levels alongside volume, upcoming events, and current regime changes.
              </Text>
            </View>
          </View>
        )}
      </Card>

      <View style={{ marginTop: 6 }}>
        <Eyebrow>Live from the backend · {symbol}</Eyebrow>
        <Text style={{ fontFamily: F.b, fontSize: 20, color: c.foreground, marginTop: 4 }}>Methodology with current values</Text>
      </View>
      {q.isLoading ? <Pulse style={{ height: 200, borderRadius: 14 }} /> : q.isError || !q.data ? (
        <ErrorPanel title="Methodology unavailable" message="The analysis feed did not respond." onRetry={() => q.refetch()} />
      ) : (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {[['Close', q.data.price], ['ATR14', q.data.indicators.atr14], ['Tolerance', q.data.tolerance], ['Pivot', q.data.indicators.pivot]].map(([k, v]) => (
              <View key={k as string} style={{ backgroundColor: c.secondary, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 }}>
                <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>{k as string}</Text>
                <Text style={{ fontFamily: F.b, fontSize: 14, color: c.foreground }}>{fmt(v as number)}</Text>
              </View>
            ))}
          </View>
          {q.data.methodology.map((m, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
              <Text style={{ fontFamily: F.b, fontSize: 12, color: c.highlight, width: 18 }}>{i + 1}</Text>
              <Text style={{ flex: 1, fontFamily: F.r, fontSize: 13.5, lineHeight: 20, color: c.secondaryForeground }}>{displayMethodology(m)}</Text>
            </View>
          ))}
          <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>{q.data.dataNote}</Text>
        </Card>
      )}
      {q.data && <DataFreshness fetchedAt={q.data.fetchedAt} />}
      <Disclaimer />
    </ScrollView>
  );
}
