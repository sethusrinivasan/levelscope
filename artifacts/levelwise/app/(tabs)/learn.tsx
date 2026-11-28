import React, { useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGetStockAnalysis, getGetStockAnalysisQueryKey } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { Card, Disclaimer, ErrorPanel, Eyebrow, F, Pulse, fmt } from '@/components/ui';
import { DataFreshness } from '@/components/DataFreshness';
import { WEIGHT_DEFINITION, displayMethodology } from '@/lib/analysis-wording';

const LESSONS: { n: string; t: string; body: string; f?: string }[] = [
  { n: '01', t: 'Swing extremes', body: 'Across the loaded daily history (two years, extended to five when needed to find 20 zones), a swing high exceeds the two candles on each side; a swing low is the mirror image. Older levels may be less relevant.', f: 'high[i] > high[i±1], high[i±2]' },
  { n: '02', t: 'Floor pivots', body: 'Pivots use the previous completed daily candle, never the session in progress.', f: 'P = (H + L + C) / 3\nR1 = 2P − L    S1 = 2P − H\nR2 = P + (H − L)    S2 = P − (H − L)' },
  { n: '03', t: 'Fibonacci retracements', body: 'Measured between the highest high and lowest low of the last 126 sessions, at the classic ratios and range endpoints.', f: 'level = high − (high − low) × r\nr ∈ {0, 0.236, 0.382, 0.5, 0.618, 0.786, 1}' },
  { n: '04', t: 'Exponential moving averages', body: 'EMA20, EMA50 and EMA200 are seeded with the simple average of the first n closes, then each new close is blended in.', f: 'α = 2 / (n + 1)\nEMAt = α · Closet + (1 − α) · EMAt−1' },
  { n: '05', t: 'RSI 14 (Wilder)', body: 'Average gains and losses are smoothed with Wilder’s method over 14 sessions. Above 70 is often called overbought, below 30 oversold — descriptions, not signals.', f: 'avg = (prev × 13 + current) / 14\nRSI = 100 − 100 / (1 + avgGain / avgLoss)' },
  { n: '06', t: 'ATR 14 and clustering', body: 'Average True Range measures typical daily movement. Candidate prices from all methods that sit close together are clustered; the level is their arithmetic mean.', f: 'TR = max(H − L, |H − Cprev|, |L − Cprev|)\ntolerance = max(0.005 × close, 0.5 × ATR14)' },
  { n: '07', t: 'Level weights vs touches', body: WEIGHT_DEFINITION + ' Example: a zone with two swing lows, EMA20 and EMA50 has Weight 2/4. Touches are a separate count of daily candles that traded into the level band. Levels above the displayed market price are resistance; at or below are support. The completed daily close is used only when no usable quote is available.' },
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
};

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
          Wikipedia links open external background references. The formulas here describe LevelScope's implementation; its Weight score and clustering rules are app-specific.
        </Text>
      </View>

      {LESSONS.map((l) => (
        <Card key={l.n} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
            <Text style={{ fontFamily: F.b, fontSize: 13, color: c.highlight }}>{l.n}</Text>
            <Text style={{ fontFamily: F.b, fontSize: 17, color: c.foreground }}>{l.t}</Text>
          </View>
          <Text style={{ fontFamily: F.r, fontSize: 14, lineHeight: 21, color: c.secondaryForeground }}>{l.body}</Text>
          {l.f && (
            <View style={{ backgroundColor: c.ink, borderRadius: 10, padding: 12 }}>
              <Text style={{ fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), fontSize: 12.5, lineHeight: 20, color: c.primaryForeground }}>{l.f}</Text>
            </View>
          )}
          <WikipediaLink lesson={l.n} />
        </Card>
      ))}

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
