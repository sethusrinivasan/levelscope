import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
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
import { PortfolioSummary } from '@/components/PortfolioSummary';
import { FutureEventsCard } from '@/components/FutureEventsCard';
import { PriceLadder } from '@/components/PriceLadder';
import { fmtTime, normalizeTicker, valuationPrice } from '@/lib/portfolio';
import { currentAnalysis } from '@/lib/current-analysis';
import { router } from 'expo-router';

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
  const { symbol, setSymbol, watchlist, isSaved, add, ready } = useApp();
  const [addMsg, setAddMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const addTicker = async (raw: string) => {
    const t = normalizeTicker(raw);
    if (!t) { setAddMsg({ ok: false, text: 'Enter one valid Yahoo symbol before adding.' }); return; }
    if (isSaved(t)) { setAddMsg({ ok: true, text: `${t} is already on your watchlist.` }); return; }
    tap(); setAdding(true);
    const ok = await add(t);
    setAdding(false);
    setAddMsg(ok ? { ok: true, text: `${t} added to your watchlist.` } : { ok: false, text: `${t} was not saved. Please try again.` });
  };
  const [draft, setDraft] = useState<string>(symbol);
  const draftTicker = normalizeTicker(draft);
  const [range, setRange] = useState<Range>('6M');
  const [selected, setSelected] = useState<number | null>(null);
  const [showVolume, setShowVolume] = useState<boolean>(true);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);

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
  const data = useMemo(() => q.data ? currentAnalysis(q.data) : undefined, [q.data]);

  // Navigate next/previous stocks with arrow keys on web without leaving the page
  useEffect(() => {
    if (Platform.OS !== 'web' || !watchlist?.length) return;
    const handleKey = (e: any) => {
      const activeTag = (document?.activeElement?.tagName ?? '').toUpperCase();
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') {
        const idx = watchlist.indexOf(symbol);
        const prev = idx > 0 ? watchlist[idx - 1] : watchlist[watchlist.length - 1];
        if (prev) { tap(); setSymbol(prev); setSelected(null); }
      } else if (e.key === 'ArrowRight') {
        const idx = watchlist.indexOf(symbol);
        const next = idx >= 0 && idx < watchlist.length - 1 ? watchlist[idx + 1] : watchlist[0];
        if (next) { tap(); setSymbol(next); setSelected(null); }
      } else if (e.key === 'Escape' && isFullScreen) {
        tap();
        setIsFullScreen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [symbol, watchlist, setSymbol, isFullScreen]);

  const topPad = Platform.OS === 'web' ? 67 : insets.top + 8;
  const bottomPad = Platform.OS === 'web' ? 118 : insets.bottom + 96;

  const submit = () => {
    const s = draft.trim().toUpperCase();
    if (normalizeTicker(s)) { tap(); setSymbol(s); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        contentContainerStyle={{ paddingTop: topPad, paddingBottom: bottomPad, paddingLeft: 18 + insets.left, paddingRight: 18 + insets.right, gap: 18 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refresh.isPending} onRefresh={() => { void reload(); }} tintColor={c.primary} />}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
            <Text style={{ fontFamily: F.b, fontSize: 22, letterSpacing: -0.6, color: c.foreground }}>LevelScope</Text>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.highlight }} />
          </View>
          <Pressable testID="save-toggle" accessibilityRole="button" accessibilityLabel={isSaved(symbol) ? `${symbol} is saved. Open watchlist` : `Add ${symbol} to watchlist`} disabled={!ready || adding}
            onPress={() => { if (isSaved(symbol)) { tap(); router.navigate('/watchlist'); } else void addTicker(symbol); }} hitSlop={10} style={({ pressed }) => [styles.saveBtn, { borderColor: c.border, backgroundColor: isSaved(symbol) ? c.primary : c.card, opacity: pressed ? 0.75 : 1 }]}>
            <Feather name="bookmark" size={14} color={isSaved(symbol) ? c.primaryForeground : c.foreground} />
            <Text style={{ fontFamily: F.s, fontSize: 13, color: isSaved(symbol) ? c.primaryForeground : c.foreground }}>{isSaved(symbol) ? 'Saved' : 'Add to watchlist'}</Text>
          </Pressable>
        </View>

        <View style={{ gap: 7 }}>
          <Pressable testID="refresh-analysis" accessibilityRole="button" accessibilityLabel="Refresh latest quote, daily data and recalculate analysis"
            disabled={refresh.isPending || q.isLoading} onPress={() => { void reload(); }}
            style={({ pressed }) => ({ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingVertical: 12, borderRadius: 12, backgroundColor: c.primary, opacity: pressed || refresh.isPending || q.isLoading ? 0.65 : 1 })}>
            {refresh.isPending ? <ActivityIndicator size="small" color={c.primaryForeground} /> : <Feather name="refresh-cw" size={16} color={c.primaryForeground} />}
            <Text style={{ fontFamily: F.s, fontSize: 13, color: c.primaryForeground }}>{refresh.isPending ? 'Updating quote & recalculating…' : 'Refresh price & recalculate'}</Text>
          </Pressable>
          {refreshError && <Text accessibilityRole="alert" style={{ fontFamily: F.r, fontSize: 12, color: c.resistance }}>{refreshError}</Text>}
          {data && <>
            <DataFreshness fetchedAt={data.fetchedAt} />
          </>}
        </View>

        <View style={[styles.search, { backgroundColor: c.card, borderColor: c.input }]}>
          <Feather name="search" size={16} color={c.mutedForeground} />
          <TextInput
            testID="symbol-input"
            value={draft}
            onChangeText={(t) => { setDraft(t.toUpperCase()); setAddMsg(null); }}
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
        {(draftTicker && !isSaved(draftTicker)) || addMsg ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: -8, flexWrap: 'wrap' }}>
            {draftTicker && !isSaved(draftTicker) && (
              <Pressable testID="search-add-watchlist" accessibilityRole="button" accessibilityLabel={`Add ${draftTicker} to watchlist`} disabled={!ready || adding}
                onPress={() => { void addTicker(draftTicker); }}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, opacity: pressed || adding ? 0.7 : 1 })}>
                <Feather name="plus" size={13} color={c.foreground} />
                <Text style={{ fontFamily: F.s, fontSize: 12.5, color: c.foreground }}>{adding ? 'Adding...' : `Add ${draftTicker} to watchlist`}</Text>
              </Pressable>
            )}
            {addMsg && <Text testID="search-add-message" style={{ fontFamily: F.m, fontSize: 12, color: addMsg.ok ? c.support : c.resistance }}>{addMsg.text}</Text>}
          </View>
        ) : null}

        <PortfolioSummary />

        <PortfolioNavigator symbol={symbol} watchlist={watchlist} onSelect={setSymbol} />

        {q.isLoading ? <LoadingState /> : q.isError || !data ? (
          <ErrorPanel
            title={`Couldn't load ${symbol}`}
            message={refreshError ?? loadErrorMessage(q.error)}
            onRetry={() => { void reload(); }}
          />
        ) : (
          <Analysis
            data={data}
            range={range}
            setRange={setRange}
            selected={selected}
            setSelected={setSelected}
            showVolume={showVolume}
            setShowVolume={setShowVolume}
            onOpenFullScreen={() => setIsFullScreen(true)}
          />
        )}
        <Disclaimer />
      </ScrollView>

      <FullScreenModal
        visible={isFullScreen}
        onClose={() => setIsFullScreen(false)}
        symbol={symbol}
        watchlist={watchlist}
        onSelectSymbol={setSymbol}
        data={data}
        isLoading={q.isLoading}
        isError={q.isError}
        errorMessage={refreshError ?? loadErrorMessage(q.error)}
        onRetry={() => { void reload(); }}
        range={range}
        setRange={setRange}
        showVolume={showVolume}
        setShowVolume={setShowVolume}
        selected={selected}
        setSelected={setSelected}
      />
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

/**
 * FullScreenModal provides an immersive, high-resolution chart canvas.
 * Key capabilities:
 * - Persistent modal state across symbol transitions (does not kick the user out while loading).
 * - Bi-directional portfolio cycling (< Prev and Next >) with wrap-around.
 * - Horizontal quick-select ticker chip carousel.
 * - Corporate calendar & significant upcoming events docked cleanly towards the bottom.
 * - Desktop keyboard navigation (Left/Right arrows to cycle stocks, Escape to exit).
 */
function FullScreenModal({
  visible,
  onClose,
  symbol,
  watchlist,
  onSelectSymbol,
  data,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  range,
  setRange,
  showVolume,
  setShowVolume,
  selected,
  setSelected,
}: {
  visible: boolean;
  onClose: () => void;
  symbol: string;
  watchlist: string[];
  onSelectSymbol: (s: string) => void;
  data: StockAnalysis | undefined;
  isLoading: boolean;
  isError: boolean;
  errorMessage: string | null;
  onRetry: () => void;
  range: Range;
  setRange: (r: Range) => void;
  showVolume: boolean;
  setShowVolume: (v: boolean) => void;
  selected: number | null;
  setSelected: (i: number | null) => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  // Dynamically compute comfortable chart height adapting to viewport dimensions
  const fullScreenHeight = Math.max(380, Math.min(620, windowHeight - (Platform.OS === 'web' ? 240 : insets.top + insets.bottom + 180)));

  // Wrap-around indices for seamless portfolio cycling
  const currentIndex = watchlist.indexOf(symbol);
  const prevIndex = currentIndex > 0 ? currentIndex - 1 : watchlist.length - 1;
  const nextIndex = currentIndex >= 0 && currentIndex < watchlist.length - 1 ? currentIndex + 1 : 0;
  const prevSymbol = watchlist.length > 0 ? watchlist[prevIndex] : symbol;
  const nextSymbol = watchlist.length > 0 ? watchlist[nextIndex] : symbol;

  const cyclePrev = () => {
    if (prevSymbol) {
      tap();
      onSelectSymbol(prevSymbol);
      setSelected(null);
    }
  };

  const cycleNext = () => {
    if (nextSymbol) {
      tap();
      onSelectSymbol(nextSymbol);
      setSelected(null);
    }
  };

  // Extract nearest support floor and resistance ceiling
  const { nearestSup, nearestRes } = useMemo(() => {
    if (!data) return { nearestSup: null, nearestRes: null };
    let s: { l: PriceLevel; i: number } | null = null;
    let r: { l: PriceLevel; i: number } | null = null;
    data.levels.forEach((l, i) => {
      if (l.kind === 'support' && (!s || l.price > s.l.price)) s = { l, i };
      if (l.kind === 'resistance' && (!r || l.price < r.l.price)) r = { l, i };
    });
    return { nearestSup: s as { l: PriceLevel; i: number } | null, nearestRes: r as { l: PriceLevel; i: number } | null };
  }, [data]);

  const sel = selected !== null && data ? data.levels[selected] : null;
  const select = (i: number) => { tap(); setSelected(selected === i ? null : i); };
  const up = data ? data.change >= 0 : true;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
      transparent={false}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: c.background,
          paddingTop: Math.max(16, insets.top),
          paddingBottom: Math.max(16, insets.bottom),
          paddingHorizontal: 16,
          gap: 10,
        }}
      >
        {/* Top Info & Exit Bar */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: 10,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderColor: c.border,
          }}
        >
          <View style={{ gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
              <Text style={{ fontFamily: F.b, fontSize: 24, letterSpacing: -0.5, color: c.foreground }}>{symbol}</Text>
              {data && (
                <>
                  <Text style={{ fontFamily: F.b, fontSize: 18, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(data.price)}</Text>
                  <Text style={{ fontFamily: F.s, fontSize: 13, color: up ? c.support : c.resistance, fontVariant: ['tabular-nums'] }}>
                    {up ? '+' : ''}{fmt(data.change)} ({up ? '+' : ''}{fmt(data.changePercent)}%)
                  </Text>
                </>
              )}
            </View>
            {data?.extendedHours && (
              <View testID="fullscreen-extended-hours" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 }}>
                <View style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3, backgroundColor: c.secondary, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
                  <Text style={{ fontFamily: F.s, fontSize: 10, color: c.mutedForeground }}>{data.extendedHours.label}</Text>
                </View>
                <Text style={{ fontFamily: F.b, fontSize: 12.5, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(data.extendedHours.price)}</Text>
                <Text style={{ fontFamily: F.s, fontSize: 11.5, color: data.extendedHours.change >= 0 ? c.support : c.resistance, fontVariant: ['tabular-nums'] }}>
                  {data.extendedHours.change >= 0 ? '+' : ''}{fmt(data.extendedHours.change)} ({data.extendedHours.change >= 0 ? '+' : ''}{fmt(data.extendedHours.changePercent)}%)
                </Text>
              </View>
            )}
          </View>

          <Pressable
            testID="exit-fullscreen-btn"
            accessibilityRole="button"
            accessibilityLabel="Toggle back from full screen"
            onPress={() => { tap(); onClose(); }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 12,
              paddingVertical: 7,
              borderRadius: 8,
              backgroundColor: c.secondary,
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <Feather name="minimize-2" size={14} color={c.foreground} />
            <Text style={{ fontFamily: F.s, fontSize: 12, color: c.foreground }}>Exit Full Screen</Text>
          </Pressable>
        </View>

        {/* Portfolio Cycle Navigation Bar */}
        {watchlist && watchlist.length > 0 && (
          <View style={{ gap: 8, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Pressable
                testID="fullscreen-nav-prev"
                accessibilityRole="button"
                accessibilityLabel={`Previous stock in portfolio: ${prevSymbol}`}
                onPress={cyclePrev}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  paddingVertical: 6,
                  paddingHorizontal: 10,
                  borderRadius: 8,
                  backgroundColor: c.secondary,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Feather name="chevron-left" size={15} color={c.foreground} />
                <Text style={{ fontFamily: F.s, fontSize: 12, color: c.foreground }}>
                  Prev: {prevSymbol}
                </Text>
              </Pressable>

              <View testID="fullscreen-portfolio-pos" style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Feather name="briefcase" size={12} color={c.mutedForeground} />
                <Text style={{ fontFamily: F.m, fontSize: 11.5, color: c.mutedForeground }}>
                  {currentIndex >= 0 ? `${currentIndex + 1} of ${watchlist.length} in Portfolio` : `${watchlist.length} in Portfolio`}
                </Text>
              </View>

              <Pressable
                testID="fullscreen-nav-next"
                accessibilityRole="button"
                accessibilityLabel={`Next stock in portfolio: ${nextSymbol}`}
                onPress={cycleNext}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  paddingVertical: 6,
                  paddingHorizontal: 10,
                  borderRadius: 8,
                  backgroundColor: c.secondary,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Text style={{ fontFamily: F.s, fontSize: 12, color: c.foreground }}>
                  Next: {nextSymbol}
                </Text>
                <Feather name="chevron-right" size={15} color={c.foreground} />
              </Pressable>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
              {watchlist.map((t) => {
                const active = t === symbol;
                return (
                  <Pressable
                    key={`fs-chip-${t}`}
                    testID={`fullscreen-nav-chip-${t}`}
                    accessibilityRole="button"
                    accessibilityLabel={`View ${t} in full screen`}
                    onPress={() => {
                      if (t !== symbol) {
                        tap();
                        onSelectSymbol(t);
                        setSelected(null);
                      }
                    }}
                    style={({ pressed }) => ({
                      paddingHorizontal: 11,
                      paddingVertical: 5,
                      borderRadius: 14,
                      backgroundColor: active ? c.primary : c.card,
                      borderWidth: 1,
                      borderColor: active ? c.primary : c.border,
                      opacity: pressed ? 0.75 : 1,
                    })}
                  >
                    <Text style={{ fontFamily: active ? F.b : F.m, fontSize: 11.5, color: active ? c.primaryForeground : c.foreground }}>
                      {t}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Full Screen Controls */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 200 }}>
            <Segmented testID="range-filter-fullscreen" options={RANGES} value={range} onChange={setRange} />
          </View>
          <Pressable
            testID="toggle-volume-fullscreen"
            accessibilityRole="button"
            accessibilityLabel={showVolume ? 'Hide volume overlay' : 'Show volume overlay'}
            onPress={() => { tap(); setShowVolume(!showVolume); }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              paddingHorizontal: 10,
              paddingVertical: 7,
              borderRadius: 9,
              backgroundColor: showVolume ? c.primary : c.secondary,
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <Feather name="bar-chart-2" size={13} color={showVolume ? c.primaryForeground : c.foreground} />
            <Text style={{ fontFamily: F.s, fontSize: 11.5, color: showVolume ? c.primaryForeground : c.foreground }}>
              Vol {showVolume ? 'ON' : 'OFF'}
            </Text>
          </Pressable>
        </View>

        {/* Content Body */}
        {isLoading && !data ? (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40, gap: 12 }}>
            <ActivityIndicator size="large" color={c.primary} />
            <Text style={{ fontFamily: F.m, fontSize: 14, color: c.mutedForeground }}>
              Loading {symbol} analysis…
            </Text>
          </View>
        ) : isError || !data ? (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 12 }}>
            <ErrorPanel
              title={`Couldn't load ${symbol}`}
              message={errorMessage ?? 'The server returned no usable daily-price data. Tap Retry to request fresh data.'}
              onRetry={onRetry}
            />
          </View>
        ) : (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
            <LevelChart
              candles={data.candles}
              levels={data.levels}
              range={range}
              selected={selected}
              onSelect={select}
              price={data.price}
              showVolume={showVolume}
              height={fullScreenHeight}
            />
            <ChartLegend showVolume={showVolume} />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <NearestTile label="Nearest support" item={nearestSup} color={c.support} soft={c.supportSoft} onPress={select} />
              <NearestTile label="Nearest resistance" item={nearestRes} color={c.resistance} soft={c.resistanceSoft} onPress={select} />
            </View>

            {sel && selected !== null && (
              <Inspector level={sel} tolerance={data.tolerance} price={data.price} onClose={() => setSelected(null)} key={`fs-${selected}`} />
            )}

            {/* Calendar & Significant Future Events towards bottom */}
            <View testID="fullscreen-future-events" style={{ marginTop: 4 }}>
              <FutureEventsCard symbol={symbol} />
            </View>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

function Analysis({
  data,
  range,
  setRange,
  selected,
  setSelected,
  showVolume,
  setShowVolume,
  onOpenFullScreen,
}: {
  data: StockAnalysis;
  range: Range;
  setRange: (r: Range) => void;
  selected: number | null;
  setSelected: (i: number | null) => void;
  showVolume: boolean;
  setShowVolume: (v: boolean) => void;
  onOpenFullScreen: () => void;
}) {
  const c = useColors();
  const quote = valuationPrice(data);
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

  const { supportBands, resistanceBands } = useMemo(() => {
    const sups = data.levels
      .filter((l) => l.kind === 'support' || l.price < data.price)
      .sort((a, b) => Math.abs(a.price - data.price) - Math.abs(b.price - data.price))
      .slice(0, 3);
    const res = data.levels
      .filter((l) => l.kind === 'resistance' || l.price > data.price)
      .sort((a, b) => Math.abs(a.price - data.price) - Math.abs(b.price - data.price))
      .slice(0, 3);
    return { supportBands: sups, resistanceBands: res };
  }, [data.levels, data.price]);

  const sel = selected !== null ? data.levels[selected] : null;
  const select = (i: number) => { tap(); setSelected(selected === i ? null : i); };

  return (
    <View style={{ gap: 18 }}>
      <FadeIn>
        <Text style={{ fontFamily: F.b, fontSize: 26, letterSpacing: -0.7, color: c.foreground, marginTop: 6 }} numberOfLines={2}>{data.name}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 10, marginTop: 6 }}>
          <Text adjustsFontSizeToFit numberOfLines={1} style={{ flexShrink: 1, fontFamily: F.b, fontSize: 38, letterSpacing: -1.4, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(data.price)}</Text>
          <Text style={{ fontFamily: F.s, fontSize: 15, color: up ? c.support : c.resistance, fontVariant: ['tabular-nums'] }}>
            {up ? '+' : ''}{fmt(data.change)} ({up ? '+' : ''}{fmt(data.changePercent)}%)
          </Text>
        </View>
        {data.extendedHours && (
          <View testID="extended-hours-badge" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
            <View style={{ paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 4, backgroundColor: c.secondary, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
              <Text style={{ fontFamily: F.s, fontSize: 10.5, color: c.mutedForeground }}>
                {data.extendedHours.label}
              </Text>
            </View>
            <Text style={{ fontFamily: F.b, fontSize: 13.5, color: c.foreground, fontVariant: ['tabular-nums'] }}>
              {fmt(data.extendedHours.price)}
            </Text>
            <Text style={{ fontFamily: F.s, fontSize: 12, color: data.extendedHours.change >= 0 ? c.support : c.resistance, fontVariant: ['tabular-nums'] }}>
              {data.extendedHours.change >= 0 ? '+' : ''}{fmt(data.extendedHours.change)} ({data.extendedHours.change >= 0 ? '+' : ''}{fmt(data.extendedHours.changePercent)}%)
            </Text>
            <Text style={{ fontFamily: F.r, fontSize: 10.5, color: c.mutedForeground }}>
              · {fmtTime(data.extendedHours.asOf)}
            </Text>
          </View>
        )}
        <Text testID="quote-timestamp" style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground, marginTop: 4 }}>
          {data.symbol} · prev close {fmt(data.previousClose)} · {quote?.basis === 'market' ? `as of ${fmtTime(quote.asOf)}` : `as of ${data.asOf}`} · Yahoo Finance
        </Text>
      </FadeIn>

      <FadeIn delay={80}>
        <Card style={{ paddingHorizontal: 12, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <View style={{ flex: 1, minWidth: 200 }}>
              <Segmented testID="range-filter" options={RANGES} value={range} onChange={setRange} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Pressable
                testID="toggle-volume"
                accessibilityRole="button"
                accessibilityLabel={showVolume ? 'Hide volume overlay' : 'Show volume overlay'}
                onPress={() => { tap(); setShowVolume(!showVolume); }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 9,
                  backgroundColor: showVolume ? c.primary : c.secondary,
                  opacity: pressed ? 0.75 : 1,
                })}
              >
                <Feather name="bar-chart-2" size={13} color={showVolume ? c.primaryForeground : c.foreground} />
                <Text style={{ fontFamily: F.s, fontSize: 11.5, color: showVolume ? c.primaryForeground : c.foreground }}>
                  Vol {showVolume ? 'ON' : 'OFF'}
                </Text>
              </Pressable>

              <Pressable
                testID="toggle-fullscreen"
                accessibilityRole="button"
                accessibilityLabel="Expand graph to full screen"
                onPress={() => { tap(); onOpenFullScreen(); }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 9,
                  backgroundColor: c.secondary,
                  opacity: pressed ? 0.75 : 1,
                })}
              >
                <Feather name="maximize-2" size={13} color={c.foreground} />
                <Text style={{ fontFamily: F.s, fontSize: 11.5, color: c.foreground }}>
                  Full Screen
                </Text>
              </Pressable>
            </View>
          </View>
          <LevelChart
            candles={data.candles}
            levels={data.levels}
            range={range}
            selected={selected}
            onSelect={select}
            price={data.price}
            showVolume={showVolume}
          />
          <ChartLegend showVolume={showVolume} />
          <Text style={{ fontFamily: F.r, fontSize: 11.5, lineHeight: 16, color: c.mutedForeground }}>
            Range only changes what you see. Levels and indicators are always computed on the full {data.candles.length}-session history.
          </Text>
        </Card>
      </FadeIn>

      <FadeIn delay={140} style={{ flexDirection: 'row', gap: 10 }}>
        <NearestTile label="Nearest support" item={nearestSup} color={c.support} soft={c.supportSoft} onPress={select} />
        <NearestTile label="Nearest resistance" item={nearestRes} color={c.resistance} soft={c.resistanceSoft} onPress={select} />
      </FadeIn>

      {/* Dedicated 3-Level Support & Resistance Horizontal Bands Card */}
      <FadeIn delay={170}>
        <HorizontalBandsCard
          supportBands={supportBands}
          resistanceBands={resistanceBands}
          currentPrice={data.price}
          levels={data.levels}
          onSelect={select}
        />
      </FadeIn>

      {sel && selected !== null && <Inspector level={sel} tolerance={data.tolerance} price={data.price} onClose={() => setSelected(null)} key={selected} />}

      {/* Calendar & Significant Future Events (Earnings, Dividend, Catalysts, Big News) */}
      <FadeIn delay={190}>
        <FutureEventsCard symbol={data.symbol} />
      </FadeIn>

      <FadeIn delay={200}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          <Text style={styles.h2(c.foreground)}>Price ladder</Text>
          <Text style={{ fontFamily: F.m, fontSize: 12, color: c.mutedForeground }}>{data.levels.length} points · Tap to inspect</Text>
        </View>
        <PriceLadder data={data} selected={selected} onSelect={select} />
      </FadeIn>

      <FadeIn delay={260}>
        <Text style={[styles.h2(c.foreground), { marginBottom: 10 }]}>Daily indicators</Text>
        <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground, marginBottom: 10 }}>Completed sessions through {data.asOf}; excludes intraday movements.</Text>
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
    <Pressable disabled={!item} onPress={() => item && onPress(item.i)} style={({ pressed }) => ({ flex: 1, minWidth: 0, backgroundColor: soft, borderRadius: c.radius, padding: 14, opacity: pressed ? 0.8 : 1, borderLeftWidth: 3, borderLeftColor: color })}>
      <Text style={{ fontFamily: F.s, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color }} numberOfLines={2}>{label}</Text>
      {item ? (
        <>
          <Text style={{ fontFamily: F.b, fontSize: 22, color: c.foreground, marginTop: 4, fontVariant: ['tabular-nums'] }}>{fmt(item.l.price)}</Text>
          <Text style={{ fontFamily: F.m, fontSize: 12, color: c.mutedForeground }}>{fmt(Math.abs(item.l.distancePercent))}% away · Weight {item.l.confluence}/4</Text>
        </>
      ) : (
        <Text style={{ fontFamily: F.r, fontSize: 13, color: c.mutedForeground, marginTop: 6 }}>No nearby zone found</Text>
      )}
    </Pressable>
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
            <Text style={styles.statLabel(c.mutedForeground)}>Weight</Text>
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
          These candidates sat within {fmt(tolerance)} of each other (the larger of 0.5% of the latest close or half of ATR14), so they were clustered. The level is their arithmetic mean. Weight counts supporting method families (1–4): swing, pivot, Fibonacci and EMA each add 1 at most, so three EMAs count once and repeated swing points count once. It is not a probability, percent confidence or recommendation, and it does not weight the level price. Touches are counted separately.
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
          <View key={i.k} style={{ flexGrow: 1, flexBasis: '46%', minWidth: 140, backgroundColor: c.card, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, padding: 12 }}>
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
  stat: { flex: 1, borderRadius: 12, padding: 12 },
  h2: (col: string) => ({ fontFamily: F.b, fontSize: 18, letterSpacing: -0.4, color: col }),
  statLabel: (col: string) => ({ fontFamily: F.s, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' as const, color: col }),
  statValue: (col: string) => ({ fontFamily: F.b, fontSize: 26, color: col }),
  statNote: (col: string) => ({ fontFamily: F.r, fontSize: 11, lineHeight: 15, color: col }),
};

/**
 * PortfolioNavigator lets users quickly switch between portfolio stocks
 * in standard view, featuring wrapped Next/Prev buttons and horizontal chips.
 */
function PortfolioNavigator({
  symbol,
  watchlist,
  onSelect,
}: {
  symbol: string;
  watchlist: string[];
  onSelect: (s: string) => void;
}) {
  const c = useColors();
  if (!watchlist || watchlist.length === 0) return null;
  const currentIndex = watchlist.indexOf(symbol);
  const prevIndex = currentIndex > 0 ? currentIndex - 1 : watchlist.length - 1;
  const nextIndex = currentIndex >= 0 && currentIndex < watchlist.length - 1 ? currentIndex + 1 : 0;
  const prevSymbol = watchlist[prevIndex];
  const nextSymbol = watchlist[nextIndex];

  return (
    <Card style={{ padding: 10, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable
          testID="portfolio-nav-prev"
          accessibilityRole="button"
          accessibilityLabel={`Previous stock in portfolio: ${prevSymbol}`}
          onPress={() => { tap(); onSelect(prevSymbol); }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingVertical: 6,
            paddingHorizontal: 10,
            borderRadius: 8,
            backgroundColor: c.secondary,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Feather name="chevron-left" size={15} color={c.foreground} />
          <Text style={{ fontFamily: F.s, fontSize: 12, color: c.foreground }}>
            Prev: {prevSymbol}
          </Text>
        </Pressable>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Feather name="briefcase" size={12} color={c.mutedForeground} />
          <Text style={{ fontFamily: F.m, fontSize: 11.5, color: c.mutedForeground }}>
            {currentIndex >= 0 ? `${currentIndex + 1} of ${watchlist.length} in Portfolio` : `${watchlist.length} in Portfolio`}
          </Text>
        </View>

        <Pressable
          testID="portfolio-nav-next"
          accessibilityRole="button"
          accessibilityLabel={`Next stock in portfolio: ${nextSymbol}`}
          onPress={() => { tap(); onSelect(nextSymbol); }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingVertical: 6,
            paddingHorizontal: 10,
            borderRadius: 8,
            backgroundColor: c.secondary,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text style={{ fontFamily: F.s, fontSize: 12, color: c.foreground }}>
            Next: {nextSymbol}
          </Text>
          <Feather name="chevron-right" size={15} color={c.foreground} />
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
        {watchlist.map((t) => {
          const active = t === symbol;
          return (
            <Pressable
              key={t}
              testID={`portfolio-nav-chip-${t}`}
              accessibilityRole="button"
              accessibilityLabel={`View ${t}`}
              onPress={() => { tap(); onSelect(t); }}
              style={({ pressed }) => ({
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 16,
                backgroundColor: active ? c.primary : c.card,
                borderWidth: 1,
                borderColor: active ? c.primary : c.border,
                opacity: pressed ? 0.75 : 1,
              })}
            >
              <Text style={{ fontFamily: active ? F.b : F.m, fontSize: 12, color: active ? c.primaryForeground : c.foreground }}>
                {t}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </Card>
  );
}

/**
 * HorizontalBandsCard renders a dedicated 3-level graduated display:
 * - 3 Resistance ceilings (R3 far, R2 mid, R1 near) in red gradations.
 * - Current price separator banner.
 * - 3 Support floors (S1 near, S2 mid, S3 far) in green gradations.
 * Each band displays the price, tolerance range, distance %, and confluence weight.
 */
function HorizontalBandsCard({
  supportBands,
  resistanceBands,
  currentPrice,
  levels,
  onSelect,
}: {
  supportBands: PriceLevel[];
  resistanceBands: PriceLevel[];
  currentPrice: number;
  levels: PriceLevel[];
  onSelect: (index: number) => void;
}) {
  const c = useColors();

  // Color code from lighter to darker (index 0 = nearest/lighter, index 2 = furthest/darker)
  const resTheme = [
    { bg: 'rgba(176, 74, 54, 0.12)', border: 'rgba(176, 74, 54, 0.50)', text: '#d9534f' },
    { bg: 'rgba(176, 74, 54, 0.24)', border: 'rgba(176, 74, 54, 0.75)', text: '#c9302c' },
    { bg: 'rgba(176, 74, 54, 0.38)', border: 'rgba(135, 40, 24, 0.98)', text: '#a91b0d' },
  ];

  const supTheme = [
    { bg: 'rgba(46, 125, 107, 0.12)', border: 'rgba(46, 125, 107, 0.50)', text: '#3c9d87' },
    { bg: 'rgba(46, 125, 107, 0.24)', border: 'rgba(46, 125, 107, 0.75)', text: '#2e7d6b' },
    { bg: 'rgba(46, 125, 107, 0.38)', border: 'rgba(28, 85, 72, 0.98)', text: '#1b5e50' },
  ];

  // Resistance displayed descending from furthest (R3) down to nearest (R1)
  const resReversed = [...resistanceBands].map((band, idx) => ({ band, rank: idx })).reverse();

  return (
    <Card style={{ gap: 10, padding: 14 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={styles.h2(c.foreground)}>Nearest Support & Resistance Bands</Text>
        <Text style={{ fontFamily: F.m, fontSize: 11.5, color: c.mutedForeground }}>
          3 levels each side · Lighter to darker
        </Text>
      </View>

      {/* Resistance Levels (Top / Red: R3 far, R2 mid, R1 near) */}
      <View style={{ gap: 6 }}>
        <Text style={{ fontFamily: F.s, fontSize: 10.5, letterSpacing: 0.8, color: c.resistance, textTransform: 'uppercase' }}>
          Resistance (Ceiling)
        </Text>
        {resReversed.length > 0 ? (
          resReversed.map(({ band, rank }) => {
            const theme = resTheme[Math.min(2, rank)];
            const dist = band.price - currentPrice;
            const distPct = currentPrice > 0 ? (dist / currentPrice) * 100 : 0;
            const originalIdx = levels.indexOf(band);
            return (
              <Pressable
                key={`res-band-${band.price}-${rank}`}
                testID={`band-res-${rank + 1}`}
                accessibilityRole="button"
                accessibilityLabel={`Inspect Resistance R${rank + 1} at ${fmt(band.price)}`}
                onPress={() => originalIdx >= 0 && onSelect(originalIdx)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: theme.bg,
                  borderLeftWidth: 4,
                  borderLeftColor: theme.border,
                  borderRadius: 8,
                  paddingVertical: 7,
                  paddingHorizontal: 10,
                  opacity: pressed ? 0.75 : 1,
                })}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: theme.border }}>
                    <Text style={{ fontFamily: F.b, fontSize: 10.5, color: '#ffffff' }}>
                      R{rank + 1}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: F.b, fontSize: 14, color: c.foreground, fontVariant: ['tabular-nums'] }}>
                    {fmt(band.price)}
                  </Text>
                  <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                    Band: {fmt(band.low)} – {fmt(band.high)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontFamily: F.s, fontSize: 12, color: theme.text, fontVariant: ['tabular-nums'] }}>
                    +{fmt(dist)} (+{fmt(distPct, 2)}%)
                  </Text>
                  <Text style={{ fontFamily: F.r, fontSize: 10, color: c.mutedForeground }}>
                    Weight {band.confluence}/4
                  </Text>
                </View>
              </Pressable>
            );
          })
        ) : (
          <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground, paddingVertical: 4 }}>
            No resistance levels found above current price
          </Text>
        )}
      </View>

      {/* Current Price Marker */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: c.ink,
          borderRadius: 8,
          paddingVertical: 6,
          paddingHorizontal: 12,
          marginVertical: 2,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.highlight }} />
          <Text style={{ fontFamily: F.s, fontSize: 12, color: c.primaryForeground }}>
            Current Price
          </Text>
        </View>
        <Text style={{ fontFamily: F.b, fontSize: 15, color: c.primaryForeground, fontVariant: ['tabular-nums'] }}>
          {fmt(currentPrice)}
        </Text>
      </View>

      {/* Support Levels (Bottom / Green: S1 near, S2 mid, S3 far) */}
      <View style={{ gap: 6 }}>
        <Text style={{ fontFamily: F.s, fontSize: 10.5, letterSpacing: 0.8, color: c.support, textTransform: 'uppercase' }}>
          Support (Floor)
        </Text>
        {supportBands.length > 0 ? (
          supportBands.map((band, rank) => {
            const theme = supTheme[Math.min(2, rank)];
            const dist = currentPrice - band.price;
            const distPct = currentPrice > 0 ? (dist / currentPrice) * 100 : 0;
            const originalIdx = levels.indexOf(band);
            return (
              <Pressable
                key={`sup-band-${band.price}-${rank}`}
                testID={`band-sup-${rank + 1}`}
                accessibilityRole="button"
                accessibilityLabel={`Inspect Support S${rank + 1} at ${fmt(band.price)}`}
                onPress={() => originalIdx >= 0 && onSelect(originalIdx)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: theme.bg,
                  borderLeftWidth: 4,
                  borderLeftColor: theme.border,
                  borderRadius: 8,
                  paddingVertical: 7,
                  paddingHorizontal: 10,
                  opacity: pressed ? 0.75 : 1,
                })}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: theme.border }}>
                    <Text style={{ fontFamily: F.b, fontSize: 10.5, color: '#ffffff' }}>
                      S{rank + 1}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: F.b, fontSize: 14, color: c.foreground, fontVariant: ['tabular-nums'] }}>
                    {fmt(band.price)}
                  </Text>
                  <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                    Band: {fmt(band.low)} – {fmt(band.high)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontFamily: F.s, fontSize: 12, color: theme.text, fontVariant: ['tabular-nums'] }}>
                    -{fmt(dist)} (-{fmt(distPct, 2)}%)
                  </Text>
                  <Text style={{ fontFamily: F.r, fontSize: 10, color: c.mutedForeground }}>
                    Weight {band.confluence}/4
                  </Text>
                </View>
              </Pressable>
            );
          })
        ) : (
          <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground, paddingVertical: 4 }}>
            No support levels found below current price
          </Text>
        )}
      </View>
    </Card>
  );
}
