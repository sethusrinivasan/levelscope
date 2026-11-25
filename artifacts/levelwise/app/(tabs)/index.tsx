import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useGetStockAnalysis, useRefreshStockAnalysis, getGetStockAnalysisQueryKey } from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import type { PriceLevel, StockAnalysis } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { Card, Disclaimer, ErrorPanel, Eyebrow, F, FadeIn, Pulse, Segmented, fmt, tap } from '@/components/ui';
import { ChartLegend, LevelChart, RANGES, Range } from '@/components/LevelChart';
import { DataFreshness } from '@/components/DataFreshness';

const FAMILY: Record<string, string> = { swing: 'Swing extreme', pivot: 'Floor pivot', fibonacci: 'Fibonacci', fib: 'Fibonacci', ema: 'Moving average' };
const familyName = (m: string) => FAMILY[m.toLowerCase()] ?? m.charAt(0).toUpperCase() + m.slice(1);

function loadErrorMessage(error: unknown): string {
  const detail = error as { data?: { error?: string }; message?: string } | null;
  if (typeof detail?.data?.error === 'string') return detail.data.error;
  if (error instanceof TypeError || /network request failed|failed to fetch|networkerror/i.test(detail?.message ?? '')) {
    return 'The app could not reach the stock-data server. Check your connection and tap Retry. This does not mean the ticker is invalid.';
  }
  if (detail?.message) return detail.message;
  return 'The server returned no usable daily-price data. Tap Retry to request fresh data.';
}

export default function AnalyzeScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { symbol, setSymbol, isSaved, toggle } = useApp();
  const [draft, setDraft] = useState<string>(symbol);
  const [range, setRange] = useState<Range>('6M');
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => { setDraft(symbol); setSelected(null); }, [symbol]);

  const q = useGetStockAnalysis(symbol, { query: { queryKey: getGetStockAnalysisQueryKey(symbol), enabled: !!symbol } });
  const queryClient = useQueryClient();
  const refresh = useRefreshStockAnalysis();
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const reload = async () => {
    if (refresh.isPending) return;
    const requestedSymbol = symbol;
    setRefreshError(null);
    tap();
    try {
      // Stop an older GET from overwriting this newly fetched analysis.
      await queryClient.cancelQueries({ queryKey: getGetStockAnalysisQueryKey(requestedSymbol) });
      const fresh = await refresh.mutateAsync({ symbol: requestedSymbol });
      queryClient.setQueryData(getGetStockAnalysisQueryKey(requestedSymbol), fresh);
      setSelected(null);
    } catch (error) {
      setRefreshError(`${loadErrorMessage(error)} Any displayed analysis is unchanged.`);
    }
  };
  const data = q.data;

  const topPad = Platform.OS === 'web' ? 67 : insets.top + 8;
  const bottomPad = Platform.OS === 'web' ? 118 : insets.bottom + 96;

  const submit = () => {
    const s = draft.trim().toUpperCase();
    if (/^[A-Z0-9.\-^=]{1,15}$/.test(s)) { tap(); setSymbol(s); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        contentContainerStyle={{ paddingTop: topPad, paddingBottom: bottomPad, paddingHorizontal: 18, gap: 18 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refresh.isPending} onRefresh={() => { void reload(); }} tintColor={c.primary} />}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
            <Text style={{ fontFamily: F.b, fontSize: 22, letterSpacing: -0.6, color: c.foreground }}>Levelwise</Text>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.highlight }} />
          </View>
          <Pressable testID="save-toggle" onPress={() => { tap(); toggle(symbol); }} hitSlop={10} style={({ pressed }) => [styles.saveBtn, { borderColor: c.border, backgroundColor: isSaved(symbol) ? c.primary : c.card, opacity: pressed ? 0.75 : 1 }]}>
            <Feather name="bookmark" size={14} color={isSaved(symbol) ? c.primaryForeground : c.foreground} />
            <Text style={{ fontFamily: F.s, fontSize: 13, color: isSaved(symbol) ? c.primaryForeground : c.foreground }}>{isSaved(symbol) ? 'Saved' : 'Save'}</Text>
          </Pressable>
        </View>

        <View style={{ gap: 7 }}>
          <Pressable testID="refresh-analysis" accessibilityRole="button" accessibilityLabel="Refresh daily data and recalculate analysis"
            disabled={refresh.isPending || q.isLoading} onPress={() => { void reload(); }}
            style={({ pressed }) => ({ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingVertical: 12, borderRadius: 12, backgroundColor: c.primary, opacity: pressed || refresh.isPending || q.isLoading ? 0.65 : 1 })}>
            {refresh.isPending ? <ActivityIndicator size="small" color={c.primaryForeground} /> : <Feather name="refresh-cw" size={16} color={c.primaryForeground} />}
            <Text style={{ fontFamily: F.s, fontSize: 13, color: c.primaryForeground }}>{refresh.isPending ? 'Loading daily data & recalculating…' : 'Refresh data & recalculate'}</Text>
          </Pressable>
          {refreshError && <Text accessibilityRole="alert" style={{ fontFamily: F.r, fontSize: 12, color: c.resistance }}>{refreshError}</Text>}
          {data && <>
            <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>{data.candles.length} daily bars · {data.levels.length} support/resistance points</Text>
            <DataFreshness fetchedAt={data.fetchedAt} />
          </>}
        </View>

        <View style={[styles.search, { backgroundColor: c.card, borderColor: c.input }]}>
          <Feather name="search" size={16} color={c.mutedForeground} />
          <TextInput
            testID="symbol-input"
            value={draft}
            onChangeText={(t) => setDraft(t.toUpperCase())}
            onSubmitEditing={submit}
            placeholder="Any Yahoo symbol: PLTR, AAPL, SHOP.TO"
            placeholderTextColor={c.mutedForeground}
            autoCapitalize="characters"
            autoCorrect={false}
            returnKeyType="search"
            style={{ flex: 1, fontFamily: F.s, fontSize: 16, color: c.foreground, paddingVertical: 12 }}
          />
          <Pressable testID="symbol-submit" onPress={submit} style={({ pressed }) => [styles.go, { backgroundColor: c.ink, opacity: pressed ? 0.8 : 1 }]}>
            <Feather name="arrow-right" size={16} color={c.primaryForeground} />
          </Pressable>
        </View>

        {q.isLoading ? <LoadingState /> : q.isError || !data ? (
          <ErrorPanel
            title={`Couldn't load ${symbol}`}
            message={refreshError ?? loadErrorMessage(q.error)}
            onRetry={() => { void reload(); }}
          />
        ) : (
          <Analysis data={data} range={range} setRange={setRange} selected={selected} setSelected={setSelected} />
        )}
        <Disclaimer />
      </ScrollView>
    </View>
  );
}

function LoadingState() {
  return (
    <View style={{ gap: 14 }}>
      <Pulse style={{ height: 22, width: '55%' }} />
      <Pulse style={{ height: 44, width: '40%' }} />
      <Pulse style={{ height: 300, width: '100%', borderRadius: 14 }} />
      <Pulse style={{ height: 70, width: '100%', borderRadius: 14 }} />
      <Pulse style={{ height: 180, width: '100%', borderRadius: 14 }} />
    </View>
  );
}

function Analysis({ data, range, setRange, selected, setSelected }: {
  data: StockAnalysis; range: Range; setRange: (r: Range) => void; selected: number | null; setSelected: (i: number | null) => void;
}) {
  const c = useColors();
  const up = data.change >= 0;
  const { nearestSup, nearestRes } = useMemo(() => {
    let s: { l: PriceLevel; i: number } | null = null;
    let r: { l: PriceLevel; i: number } | null = null;
    data.levels.forEach((l, i) => {
      if (l.kind === 'support' && (!s || l.price > s.l.price)) s = { l, i };
      if (l.kind === 'resistance' && (!r || l.price < r.l.price)) r = { l, i };
    });
    return { nearestSup: s as { l: PriceLevel; i: number } | null, nearestRes: r as { l: PriceLevel; i: number } | null };
  }, [data.levels]);
  const sel = selected !== null ? data.levels[selected] : null;
  const select = (i: number) => { tap(); setSelected(selected === i ? null : i); };

  return (
    <View style={{ gap: 18 }}>
      <FadeIn>
        <Eyebrow>{data.exchange} · {data.currency} · daily close {data.asOf}</Eyebrow>
        <Text style={{ fontFamily: F.b, fontSize: 26, letterSpacing: -0.7, color: c.foreground, marginTop: 6 }} numberOfLines={2}>{data.name}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 6 }}>
          <Text style={{ fontFamily: F.b, fontSize: 38, letterSpacing: -1.4, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(data.price)}</Text>
          <Text style={{ fontFamily: F.s, fontSize: 15, color: up ? c.support : c.resistance, fontVariant: ['tabular-nums'] }}>
            {up ? '+' : ''}{fmt(data.change)} ({up ? '+' : ''}{fmt(data.changePercent)}%)
          </Text>
        </View>
        <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground, marginTop: 4 }}>
          {data.symbol} · prev close {fmt(data.previousClose)} · {data.source}
        </Text>
      </FadeIn>

      <FadeIn delay={80}>
        <Card style={{ paddingHorizontal: 12, gap: 12 }}>
          <Segmented testID="range-filter" options={RANGES} value={range} onChange={setRange} />
          <LevelChart candles={data.candles} levels={data.levels} range={range} selected={selected} onSelect={select} price={data.price} />
          <ChartLegend />
          <Text style={{ fontFamily: F.r, fontSize: 11.5, lineHeight: 16, color: c.mutedForeground }}>
            Range only changes what you see. Levels and indicators are always computed on the full {data.candles.length}-session history.
          </Text>
        </Card>
      </FadeIn>

      <FadeIn delay={140} style={{ flexDirection: 'row', gap: 10 }}>
        <NearestTile label="Nearest support" item={nearestSup} color={c.support} soft={c.supportSoft} onPress={select} />
        <NearestTile label="Nearest resistance" item={nearestRes} color={c.resistance} soft={c.resistanceSoft} onPress={select} />
      </FadeIn>

      {sel && selected !== null && <Inspector level={sel} tolerance={data.tolerance} price={data.price} onClose={() => setSelected(null)} key={selected} />}

      <FadeIn delay={200}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
          <Text style={styles.h2(c.foreground)}>Price ladder</Text>
          <Text style={{ fontFamily: F.m, fontSize: 12, color: c.mutedForeground }}>{data.levels.length} points · Tap to inspect</Text>
        </View>
        {data.levels.length < 20 && <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground, marginBottom: 10 }}>Fewer than 20 distinct zones were found in the available history. No artificial levels are added.</Text>}
        <Ladder data={data} selected={selected} onSelect={select} />
      </FadeIn>

      <FadeIn delay={260}>
        <Text style={[styles.h2(c.foreground), { marginBottom: 10 }]}>Indicators</Text>
        <Indicators data={data} />
      </FadeIn>

      <FadeIn delay={300}>
        <Card style={{ gap: 6, backgroundColor: c.secondary }}>
          <Eyebrow>About this data</Eyebrow>
          <Text style={{ fontFamily: F.r, fontSize: 13, lineHeight: 19, color: c.secondaryForeground }}>{data.dataNote}</Text>
          <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>Fetched {new Date(data.fetchedAt).toLocaleString()}</Text>
        </Card>
      </FadeIn>
    </View>
  );
}

function NearestTile({ label, item, color, soft, onPress }: { label: string; item: { l: PriceLevel; i: number } | null; color: string; soft: string; onPress: (i: number) => void }) {
  const c = useColors();
  return (
    <Pressable disabled={!item} onPress={() => item && onPress(item.i)} style={({ pressed }) => ({ flex: 1, backgroundColor: soft, borderRadius: c.radius, padding: 14, opacity: pressed ? 0.8 : 1, borderLeftWidth: 3, borderLeftColor: color })}>
      <Text style={{ fontFamily: F.s, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color }}>{label}</Text>
      {item ? (
        <>
          <Text style={{ fontFamily: F.b, fontSize: 22, color: c.foreground, marginTop: 4, fontVariant: ['tabular-nums'] }}>{fmt(item.l.price)}</Text>
          <Text style={{ fontFamily: F.m, fontSize: 12, color: c.mutedForeground }}>{fmt(Math.abs(item.l.distancePercent))}% away · conf {item.l.confluence}/4</Text>
        </>
      ) : (
        <Text style={{ fontFamily: F.r, fontSize: 13, color: c.mutedForeground, marginTop: 6 }}>No nearby zone found</Text>
      )}
    </Pressable>
  );
}

function Dots({ n, color }: { n: number; color: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {[1, 2, 3, 4].map((i) => <View key={i} style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: i <= n ? color : c.border }} />)}
    </View>
  );
}

function Ladder({ data, selected, onSelect }: { data: StockAnalysis; selected: number | null; onSelect: (i: number) => void }) {
  const c = useColors();
  const rows = data.levels.map((l, i) => ({ l, i })).sort((a, b) => b.l.price - a.l.price);
  const res = rows.filter((r) => r.l.kind === 'resistance');
  const sup = rows.filter((r) => r.l.kind === 'support');
  if (!rows.length) {
    return <Card><Text style={{ fontFamily: F.r, color: c.mutedForeground }}>No clustered levels were found for this symbol's history.</Text></Card>;
  }
  const Row = ({ l, i }: { l: PriceLevel; i: number }) => {
    const col = l.kind === 'support' ? c.support : c.resistance;
    const on = selected === i;
    return (
      <Pressable testID={`level-${i}`} onPress={() => onSelect(i)} style={({ pressed }) => [styles.row, { borderColor: c.border, backgroundColor: on ? c.highlightSoft : pressed ? c.muted : 'transparent' }]}>
        <View style={{ width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: on ? c.highlight : col }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.b, fontSize: 16, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(l.price)}</Text>
          <Text style={{ fontFamily: F.r, fontSize: 11.5, color: c.mutedForeground }}>{l.evidence.map((e) => e.label).slice(0, 3).join(' · ')}{l.evidence.length > 3 ? ` +${l.evidence.length - 3}` : ''}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Dots n={l.confluence} color={col} />
          <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground, fontVariant: ['tabular-nums'] }}>{l.touches} touches · {l.distancePercent > 0 ? '+' : ''}{fmt(l.distancePercent)}%</Text>
        </View>
      </Pressable>
    );
  };
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      {res.map((r) => <Row key={r.i} {...r} />)}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: c.ink }}>
        <Feather name="chevrons-right" size={14} color={c.highlight} />
        <Text style={{ fontFamily: F.s, fontSize: 12, color: c.primaryForeground, letterSpacing: 0.6 }}>LATEST DAILY CLOSE</Text>
        <Text style={{ marginLeft: 'auto', fontFamily: F.b, fontSize: 14, color: c.primaryForeground, fontVariant: ['tabular-nums'] }}>{fmt(data.price)}</Text>
      </View>
      {sup.map((r) => <Row key={r.i} {...r} />)}
    </Card>
  );
}

function Inspector({ level, tolerance, price, onClose }: { level: PriceLevel; tolerance: number; price: number; onClose: () => void }) {
  const c = useColors();
  const col = level.kind === 'support' ? c.support : c.resistance;
  const families = Array.from(new Set(level.evidence.map((e) => e.method.toLowerCase())));
  return (
    <FadeIn>
      <Card style={{ borderColor: c.highlight, borderWidth: 1.5, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Eyebrow style={{ color: col }}>{level.kind} level inspector</Eyebrow>
            <Text style={{ fontFamily: F.b, fontSize: 30, letterSpacing: -1, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(level.price)}</Text>
            <Text style={{ fontFamily: F.r, fontSize: 12.5, color: c.mutedForeground }}>
              Band {fmt(level.low)} – {fmt(level.high)} · {fmt(Math.abs(level.price - price))} ({fmt(Math.abs(level.distancePercent))}%) {level.kind === 'support' ? 'below' : 'above'} close
            </Text>
          </View>
          <Pressable testID="close-inspector" onPress={onClose} hitSlop={12}><Feather name="x" size={20} color={c.mutedForeground} /></Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={[styles.stat, { backgroundColor: c.secondary }]}>
            <Text style={styles.statLabel(c.mutedForeground)}>Confluence</Text>
            <Text style={styles.statValue(c.foreground)}>{level.confluence}<Text style={{ fontSize: 14, color: c.mutedForeground }}> / 4</Text></Text>
            <Text style={styles.statNote(c.mutedForeground)}>{families.map(familyName).join(', ')}</Text>
          </View>
          <View style={[styles.stat, { backgroundColor: c.secondary }]}>
            <Text style={styles.statLabel(c.mutedForeground)}>Touches</Text>
            <Text style={styles.statValue(c.foreground)}>{level.touches}</Text>
            <Text style={styles.statNote(c.mutedForeground)}>126-session bars overlapping the band, expanded by half the tolerance</Text>
          </View>
        </View>
        <View style={{ gap: 0 }}>
          <Eyebrow style={{ marginBottom: 6 }}>Evidence ({level.evidence.length} candidate prices)</Eyebrow>
          {level.evidence.map((e, i) => (
            <View key={`${e.method}-${e.label}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: c.border, gap: 10 }}>
              <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5, backgroundColor: c.muted }}>
                <Text style={{ fontFamily: F.s, fontSize: 10.5, color: c.secondaryForeground }}>{familyName(e.method)}</Text>
              </View>
              <Text style={{ flex: 1, fontFamily: F.m, fontSize: 13, color: c.foreground }}>{e.label}</Text>
              <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(e.price)}</Text>
            </View>
          ))}
        </View>
        <Text style={{ fontFamily: F.r, fontSize: 12, lineHeight: 18, color: c.mutedForeground }}>
          These candidates sat within {fmt(tolerance)} of each other (the larger of 0.5% of the latest close or half of ATR14), so they were clustered. The level is their arithmetic mean. Confluence counts distinct method families (1–4); it is not a probability. Touches are counted separately.
        </Text>
      </Card>
    </FadeIn>
  );
}

function Indicators({ data }: { data: StockAnalysis }) {
  const c = useColors();
  const ind = data.indicators;
  const rsiTone = ind.rsi14 >= 70 ? 'Overbought zone' : ind.rsi14 <= 30 ? 'Oversold zone' : 'Neutral band';
  const rel = (v: number) => `${data.price >= v ? 'Close above' : 'Close below'} by ${fmt(Math.abs((data.price - v) / v) * 100)}%`;
  const items = [
    { k: 'EMA 20', v: fmt(ind.ema20), n: rel(ind.ema20), col: c.ema20 },
    { k: 'EMA 50', v: fmt(ind.ema50), n: rel(ind.ema50), col: c.ema50 },
    { k: 'EMA 200', v: fmt(ind.ema200), n: rel(ind.ema200), col: c.ema200 },
    { k: 'RSI 14', v: fmt(ind.rsi14, 1), n: rsiTone, col: c.primary },
    { k: 'ATR 14', v: fmt(ind.atr14), n: `${fmt((ind.atr14 / data.price) * 100)}% of close`, col: c.primary },
    { k: 'Pivot', v: fmt(ind.pivot), n: 'From previous completed day', col: c.highlight },
    { k: '6M high', v: fmt(ind.rangeHigh), n: 'Highest high · 126 sessions', col: c.resistance },
    { k: '6M low', v: fmt(ind.rangeLow), n: 'Lowest low · 126 sessions', col: c.support },
  ];
  return (
    <View style={{ gap: 10 }}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.ink, borderColor: c.ink }}>
        <Feather name="trending-up" size={16} color={c.highlight} />
        <Text style={{ fontFamily: F.s, fontSize: 12, letterSpacing: 1, color: c.highlight }}>TREND</Text>
        <Text style={{ fontFamily: F.b, fontSize: 15, color: c.primaryForeground, flex: 1 }}>{ind.trend}</Text>
      </Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {items.map((i) => (
          <View key={i.k} style={{ width: '48.3%', backgroundColor: c.card, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, padding: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: i.col }} />
              <Text style={{ fontFamily: F.s, fontSize: 11.5, color: c.mutedForeground }}>{i.k}</Text>
            </View>
            <Text style={{ fontFamily: F.b, fontSize: 18, color: c.foreground, marginTop: 4, fontVariant: ['tabular-nums'] }}>{i.v}</Text>
            <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>{i.n}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = {
  saveBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, borderWidth: 1 },
  search: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, borderWidth: 1, borderRadius: 14, paddingLeft: 14, paddingRight: 6 },
  go: { width: 36, height: 36, borderRadius: 10, alignItems: 'center' as const, justifyContent: 'center' as const },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
  stat: { flex: 1, borderRadius: 12, padding: 12 },
  h2: (col: string) => ({ fontFamily: F.b, fontSize: 18, letterSpacing: -0.4, color: col }),
  statLabel: (col: string) => ({ fontFamily: F.s, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' as const, color: col }),
  statValue: (col: string) => ({ fontFamily: F.b, fontSize: 26, color: col }),
  statNote: (col: string) => ({ fontFamily: F.r, fontSize: 11, lineHeight: 15, color: col }),
};
