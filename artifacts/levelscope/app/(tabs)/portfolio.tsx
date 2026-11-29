import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { getGetStockAnalysisQueryKey, getGetStockAnalysisQueryOptions, useRefreshStockAnalysis } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { Card, Disclaimer, Eyebrow, F, FadeIn, Pulse, fmt, tap } from '@/components/ui';
import { DataFreshness } from '@/components/DataFreshness';
import { HoldingEditor } from '@/components/HoldingEditor';
import { PortfolioImport } from '@/components/PortfolioImport';
import { signed } from '@/components/PortfolioSummary';
import { calculateTaxLots, calculateYearlyTaxLiability, fmtTime, groupTotals, positionPL, signTone, valuationPrice, TAX_GUIDELINE, TAX_RATES } from '@/lib/portfolio';
import { buildPortfolioCsv, localSnapshotDate } from '@/lib/portfolio-export';
import { savePortfolioFile } from '@/lib/save-portfolio-file';
import { currentAnalysis } from '@/lib/current-analysis';

export default function PortfolioScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { holdings, watchlist, setSymbol, clearHolding, ready } = useApp();
  const client = useQueryClient();
  const refresh = useRefreshStockAnalysis();

  // All held symbols (from watchlist order first, then any extra holdings)
  const heldSymbols = useMemo(() => {
    const list: string[] = [];
    watchlist.forEach((s) => {
      if (holdings[s] && holdings[s].shares > 0 && !list.includes(s)) list.push(s);
    });
    Object.keys(holdings).forEach((s) => {
      if (holdings[s] && holdings[s].shares > 0 && !list.includes(s)) list.push(s);
    });
    return list;
  }, [holdings, watchlist]);

  const queries = useQueries({
    queries: heldSymbols.map((s) =>
      getGetStockAnalysisQueryOptions(s, { query: { queryKey: getGetStockAnalysisQueryKey(s) } })
    ),
  });

  const [busy, setBusy] = useState(false);
  const [editingSymbol, setEditingSymbol] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [expandedSymbols, setExpandedSymbols] = useState<Record<string, boolean>>({});
  const toggleExpand = (sym: string) => {
    tap();
    setExpandedSymbols((prev) => ({ ...prev, [sym]: !prev[sym] }));
  };
  const [selectedTaxYear, setSelectedTaxYear] = useState<number>(2026);

  // Calculate positions
  const rows = useMemo(() => {
    return heldSymbols.map((s, i) => {
      const qData = queries[i]?.data ? currentAnalysis(queries[i].data) : undefined;
      const h = holdings[s];
      const result = positionPL(h, qData);
      const val = valuationPrice(qData);
      return {
        symbol: s,
        holding: h,
        analysis: qData,
        result,
        valuation: val,
        isLoading: queries[i]?.isLoading,
      };
    });
  }, [heldSymbols, queries, holdings]);

  const currencyTotals = useMemo(() => {
    return groupTotals(rows.map((r) => ({ symbol: r.symbol, result: r.result })));
  }, [rows]);

  const primaryTotal = currencyTotals[0];
  const totalValue = primaryTotal?.priced ? primaryTotal.value : 0;

  const quotesMap = useMemo(() => {
    const map: Record<string, number> = {};
    rows.forEach((r) => {
      const p = r.valuation?.price ?? r.analysis?.price;
      if (p) map[r.symbol] = p;
    });
    return map;
  }, [rows]);

  const yearlyTaxSummaries = useMemo(() => {
    return calculateYearlyTaxLiability(holdings, quotesMap, 2026);
  }, [holdings, quotesMap]);

  const refreshAll = async () => {
    if (busy || !heldSymbols.length) return;
    tap();
    setBusy(true);
    const queue = [...heldSymbols];
    const worker = async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        const key = getGetStockAnalysisQueryKey(s);
        try {
          await client.cancelQueries({ queryKey: key });
          const fresh = await refresh.mutateAsync({ symbol: s });
          client.setQueryData(key, fresh);
        } catch {}
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setBusy(false);
  };

  const exportCsv = async () => {
    if (exporting || !ready || !heldSymbols.length) return;
    tap();
    setExporting(true);
    setExportMsg(null);
    try {
      const now = new Date();
      const date = localSnapshotDate(now);
      const csv = buildPortfolioCsv(holdings, watchlist, date);
      const filename = `levelscope-portfolio-${date}-${now.getTime()}.csv`;
      const destination = await savePortfolioFile(csv, filename);
      setExportMsg({
        ok: true,
        text: destination === 'download'
          ? `CSV download started: ${filename}`
          : 'CSV snapshot saved. Use your device share sheet to save or send.',
      });
    } catch (e) {
      setExportMsg({
        ok: false,
        text: e instanceof Error ? e.message : 'Could not export portfolio CSV.',
      });
    } finally {
      setExporting(false);
    }
  };

  const navigateToAnalyze = (s: string) => {
    tap();
    setSymbol(s);
    router.navigate('/');
  };

  const topPad = Platform.OS === 'web' ? 67 : insets.top + 8;
  const bottomPad = Platform.OS === 'web' ? 118 : insets.bottom + 96;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: topPad,
          paddingBottom: bottomPad,
          paddingLeft: 18 + insets.left,
          paddingRight: 18 + insets.right,
          gap: 16,
        }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={busy} onRefresh={() => { void refreshAll(); }} tintColor={c.primary} />}
      >
        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Eyebrow>Holdings & Performance</Eyebrow>
            <Text style={{ fontFamily: F.b, fontSize: 30, letterSpacing: -1, color: c.foreground, marginTop: 4 }}>
              Portfolio
            </Text>
            <Text style={{ fontFamily: F.r, fontSize: 13, color: c.mutedForeground, marginTop: 4 }}>
              Detailed breakdown of your stock holdings, positions, and unrealized gains / losses.
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
            <Pressable
              testID="portfolio-export-btn"
              accessibilityRole="button"
              accessibilityLabel="Export portfolio to CSV"
              disabled={exporting || !heldSymbols.length}
              onPress={() => { void exportCsv(); }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                paddingHorizontal: 11,
                paddingVertical: 8,
                borderRadius: 20,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.card,
                opacity: pressed || exporting || !heldSymbols.length ? 0.6 : 1,
              })}
            >
              {exporting ? <ActivityIndicator size="small" color={c.foreground} /> : <Feather name="download" size={13} color={c.foreground} />}
              <Text style={{ fontFamily: F.s, fontSize: 12.5, color: c.foreground }}>Export CSV</Text>
            </Pressable>
            <Pressable
              testID="portfolio-refresh-all"
              accessibilityRole="button"
              accessibilityLabel="Refresh latest market quotes"
              disabled={busy || !heldSymbols.length}
              onPress={() => { void refreshAll(); }}
              style={({ pressed }) => ({
                width: 36,
                height: 36,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: c.secondary,
                opacity: pressed || busy || !heldSymbols.length ? 0.6 : 1,
              })}
            >
              {busy ? <ActivityIndicator size="small" color={c.foreground} /> : <Feather name="refresh-cw" size={15} color={c.foreground} />}
            </Pressable>
          </View>
        </View>

        {exportMsg && (
          <Text
            accessibilityRole={exportMsg.ok ? undefined : 'alert'}
            style={{ fontFamily: F.m, fontSize: 12, color: exportMsg.ok ? c.support : c.resistance }}
          >
            {exportMsg.text}
          </Text>
        )}

        {/* Portfolio Totals Cards */}
        {!ready ? (
          <Pulse style={{ height: 120 }} />
        ) : heldSymbols.length === 0 ? (
          <Card style={{ alignItems: 'center', paddingVertical: 36, gap: 12 }}>
            <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: c.highlightSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Feather name="briefcase" size={24} color={c.highlight} />
            </View>
            <Text style={{ fontFamily: F.b, fontSize: 18, color: c.foreground }}>No stock holdings recorded yet</Text>
            <Text style={{ fontFamily: F.r, fontSize: 13.5, lineHeight: 20, color: c.mutedForeground, textAlign: 'center', maxWidth: 320 }}>
              Add shares purchased and purchase prices to your stocks on the Watchlist, or import a CSV file to track your portfolio value and unrealized gain/loss.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
              <Pressable
                testID="portfolio-go-watchlist"
                accessibilityRole="button"
                onPress={() => { tap(); router.navigate('/watchlist'); }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  borderRadius: 10,
                  backgroundColor: c.ink,
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <Feather name="list" size={14} color={c.primaryForeground} />
                <Text style={{ fontFamily: F.s, fontSize: 13, color: c.primaryForeground }}>Go to Watchlist</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowImport(!showImport)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.card,
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <Feather name="upload" size={14} color={c.foreground} />
                <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>Import CSV</Text>
              </Pressable>
            </View>
          </Card>
        ) : (
          <Card style={{ gap: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Eyebrow>Total Portfolio Value</Eyebrow>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10, backgroundColor: 'rgba(46, 125, 107, 0.15)' }}>
                  <Text style={{ fontFamily: F.b, fontSize: 11, color: c.support }}>
                    {heldSymbols.length} Long Position{heldSymbols.length === 1 ? '' : 's'}
                  </Text>
                </View>
              </View>
            </View>

            {currencyTotals.map((tot) => {
              const tone = signTone(tot.pl);
              const col = tone === 'up' ? c.support : tone === 'down' ? c.resistance : c.mutedForeground;
              const incomplete = tot.unpriced.length > 0;
              return (
                <View key={tot.currency} style={{ gap: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                    <Text style={{ fontFamily: F.b, fontSize: 34, letterSpacing: -1.2, color: c.foreground, fontVariant: ['tabular-nums'] }}>
                      {tot.priced ? fmt(tot.value) : '—'}
                    </Text>
                    <Text style={{ fontFamily: F.s, fontSize: 14, color: c.mutedForeground }}>
                      {tot.currency}
                    </Text>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    <SummaryStat label="Total Invested" value={fmt(tot.invested)} />
                    <SummaryStat
                      label="Unrealized P/L"
                      value={!incomplete && tot.priced ? signed(tot.pl) : '—'}
                      color={col}
                    />
                    <SummaryStat
                      label="Return"
                      value={!incomplete && tot.priced ? (tot.pct === null ? 'N/A' : `${signed(tot.pct)}%`) : '—'}
                      color={col}
                    />
                  </View>

                  {incomplete && (
                    <Text style={{ fontFamily: F.m, fontSize: 12, color: c.resistance }}>
                      Valuations incomplete: Waiting for live price for {tot.unpriced.join(', ')}.
                    </Text>
                  )}
                  {tot.oldestAsOf && (
                    <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                      Quotes updated as of {fmtTime(tot.oldestAsOf)}
                    </Text>
                  )}
                </View>
              );
            })}
          </Card>
        )}

        {/* Main View: Tax Liability Summary by Year (Starting 2026) */}
        {heldSymbols.length > 0 && yearlyTaxSummaries.length > 0 && (
          <Card style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 6 }}>
              <View>
                <Eyebrow>Federal Tax Liability</Eyebrow>
                <Text style={{ fontFamily: F.b, fontSize: 18, color: c.foreground, marginTop: 2 }}>
                  Tax Liability by Year
                </Text>
              </View>
              {/* Year Selector Tabs (Starting from 2026) */}
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {yearlyTaxSummaries.map((s) => (
                  <Pressable
                    key={s.year}
                    accessibilityRole="button"
                    accessibilityLabel={`View tax summary for ${s.year}`}
                    onPress={() => { tap(); setSelectedTaxYear(s.year); }}
                    style={({ pressed }) => ({
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 8,
                      backgroundColor: selectedTaxYear === s.year ? c.ink : c.secondary,
                      opacity: pressed ? 0.75 : 1,
                    })}
                  >
                    <Text
                      style={{
                        fontFamily: F.b,
                        fontSize: 12,
                        color: selectedTaxYear === s.year ? c.primaryForeground : c.foreground,
                      }}
                    >
                      {s.year}{s.year === 2026 ? ' (Current)' : ''}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {(() => {
              const currentSummary = yearlyTaxSummaries.find((s) => s.year === selectedTaxYear) ?? yearlyTaxSummaries[0]!;
              return (
                <View style={{ gap: 10 }}>
                  {/* Big Total Tax Liability */}
                  <View style={{ backgroundColor: c.secondary, borderRadius: 10, padding: 12, gap: 4 }}>
                    <Text style={{ fontFamily: F.s, fontSize: 10.5, letterSpacing: 0.5, textTransform: 'uppercase', color: c.mutedForeground }}>
                      Total Estimated Tax Liability ({currentSummary.year})
                    </Text>
                    <Text style={{ fontFamily: F.b, fontSize: 26, letterSpacing: -0.8, color: c.foreground, fontVariant: ['tabular-nums'] }}>
                      {fmt(currentSummary.totalTaxLiability)} USD
                    </Text>
                    <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                      {currentSummary.year === 2026
                        ? `Realized: ${fmt(currentSummary.realizedTaxLiability)} USD · Projected open positions: ${fmt(currentSummary.unrealizedTaxLiability)} USD`
                        : `Realized from closed positions: ${fmt(currentSummary.realizedTaxLiability)} USD`}
                    </Text>
                  </View>

                  {/* 2 Stat Cards: Short-Term vs Long-Term Liability */}
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    {/* Short-Term Ordinary Income Tax Liability */}
                    <View style={{ flex: 1, minWidth: 140, backgroundColor: c.secondary, borderRadius: 8, padding: 10, gap: 3 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#d97706' }} />
                        <Text style={{ fontFamily: F.s, fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase', color: c.mutedForeground }}>
                          Short-Term Tax (10%–37%)
                        </Text>
                      </View>
                      <Text style={{ fontFamily: F.b, fontSize: 16, color: '#d97706', fontVariant: ['tabular-nums'] }}>
                        {fmt(currentSummary.realizedShortTermTax + currentSummary.unrealizedShortTermTax)} USD
                      </Text>
                      <Text style={{ fontFamily: F.r, fontSize: 10.5, color: c.mutedForeground }}>
                        Held ≤ 1 year · ordinary rate
                      </Text>
                    </View>

                    {/* Long-Term Preferential Capital Gains Tax Liability */}
                    <View style={{ flex: 1, minWidth: 140, backgroundColor: c.secondary, borderRadius: 8, padding: 10, gap: 3 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.support }} />
                        <Text style={{ fontFamily: F.s, fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase', color: c.mutedForeground }}>
                          Long-Term Tax (0%/15%/20%)
                        </Text>
                      </View>
                      <Text style={{ fontFamily: F.b, fontSize: 16, color: c.support, fontVariant: ['tabular-nums'] }}>
                        {fmt(currentSummary.realizedLongTermTax + currentSummary.unrealizedLongTermTax)} USD
                      </Text>
                      <Text style={{ fontFamily: F.r, fontSize: 10.5, color: c.mutedForeground }}>
                        Held &gt; 1 year · lower rate
                      </Text>
                    </View>
                  </View>
                </View>
              );
            })()}
          </Card>
        )}

        {/* Detailed Breakdown of Holdings */}
        {heldSymbols.length > 0 && (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text style={{ fontFamily: F.b, fontSize: 18, letterSpacing: -0.4, color: c.foreground }}>
                Holdings Breakdown
              </Text>
              <Text style={{ fontFamily: F.m, fontSize: 12, color: c.mutedForeground }}>
                {heldSymbols.length} position{heldSymbols.length === 1 ? '' : 's'}
              </Text>
            </View>

            {rows.map((row, idx) => {
              const { symbol, holding, analysis, result, valuation } = row;
              const isLong = (holding?.shares ?? 0) >= 0;
              const isEditing = editingSymbol === symbol;
              const isConfirming = confirmClear === symbol;
              const isExpanded = !!expandedSymbols[symbol];

              const plTone = result.ok ? signTone(result.pl) : 'flat';
              const plColor = plTone === 'up' ? c.support : plTone === 'down' ? c.resistance : c.mutedForeground;
              const currentPrice = valuation?.price ?? analysis?.price;
              const invested = holding.shares * holding.averageCost;
              const marketVal = result.ok ? result.value : currentPrice ? holding.shares * currentPrice : 0;
              const weight = totalValue > 0 && marketVal > 0 ? (marketVal / totalValue) * 100 : null;
              const taxLots = calculateTaxLots(holding, currentPrice ?? 0);

              return (
                <FadeIn key={symbol} delay={idx * 40}>
                  <View testID={`portfolio-card-${symbol}`}>
                    <Card
                      style={{
                        padding: 14,
                        gap: 12,
                        borderLeftWidth: 4,
                        borderLeftColor: result.ok ? plColor : c.border,
                      }}
                    >
                    {/* Top Row: Ticker, Hyperlink, Long/Short Badge */}
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <Pressable
                            testID={`portfolio-hyperlink-${symbol}`}
                            accessibilityRole="link"
                            accessibilityLabel={`Analyze ${symbol} on Analyze page`}
                            onPress={() => navigateToAnalyze(symbol)}
                            style={({ pressed }) => ({
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4,
                              opacity: pressed ? 0.7 : 1,
                            })}
                          >
                            <Text style={{ fontFamily: F.b, fontSize: 20, color: c.foreground }}>
                              {symbol}
                            </Text>
                            <Feather name="arrow-up-right" size={16} color={c.highlight} />
                          </Pressable>

                          {/* Long or Short Holding Badge / Tax Lot Classification */}
                          {taxLots.longTermShares > 0 && taxLots.shortTermShares > 0 ? (
                            <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap' }}>
                              <View
                                style={{
                                  paddingHorizontal: 7,
                                  paddingVertical: 2,
                                  borderRadius: 4,
                                  backgroundColor: 'rgba(46, 125, 107, 0.16)',
                                  borderWidth: 1,
                                  borderColor: 'rgba(46, 125, 107, 0.40)',
                                }}
                              >
                                <Text style={{ fontFamily: F.b, fontSize: 10, color: c.support }}>
                                  📈 LONG-TERM ({fmt(taxLots.longTermShares, 2)} sh)
                                </Text>
                              </View>
                              <View
                                style={{
                                  paddingHorizontal: 7,
                                  paddingVertical: 2,
                                  borderRadius: 4,
                                  backgroundColor: 'rgba(217, 119, 6, 0.16)',
                                  borderWidth: 1,
                                  borderColor: 'rgba(217, 119, 6, 0.40)',
                                }}
                              >
                                <Text style={{ fontFamily: F.b, fontSize: 10, color: '#d97706' }}>
                                  ⏱️ SHORT-TERM ({fmt(taxLots.shortTermShares, 2)} sh)
                                </Text>
                              </View>
                            </View>
                          ) : (
                            <View
                              style={{
                                paddingHorizontal: 7,
                                paddingVertical: 2,
                                borderRadius: 4,
                                backgroundColor: taxLots.longTermShares > 0 ? 'rgba(46, 125, 107, 0.16)' : 'rgba(217, 119, 6, 0.16)',
                                borderWidth: 1,
                                borderColor: taxLots.longTermShares > 0 ? 'rgba(46, 125, 107, 0.40)' : 'rgba(217, 119, 6, 0.40)',
                              }}
                            >
                              <Text style={{ fontFamily: F.b, fontSize: 10.5, color: taxLots.longTermShares > 0 ? c.support : '#d97706' }}>
                                {taxLots.longTermShares > 0 ? '📈 LONG-TERM (>1 yr)' : '⏱️ SHORT-TERM (≤1 yr)'}
                              </Text>
                            </View>
                          )}

                          {weight !== null && (
                            <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: c.secondary }}>
                              <Text style={{ fontFamily: F.m, fontSize: 10.5, color: c.mutedForeground }}>
                                {fmt(weight, 1)}% of portfolio
                              </Text>
                            </View>
                          )}
                        </View>

                        <Text numberOfLines={1} style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground, marginTop: 2 }}>
                          {analysis?.name ?? 'Loading stock details...'} · {analysis?.exchange ?? holding.currency}
                        </Text>
                      </View>

                      {/* Current Value & % Return Pill */}
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ fontFamily: F.b, fontSize: 18, color: c.foreground, fontVariant: ['tabular-nums'] }}>
                          {fmt(marketVal)} {holding.currency}
                        </Text>
                        {result.ok ? (
                          <Text style={{ fontFamily: F.b, fontSize: 12.5, color: plColor, fontVariant: ['tabular-nums'] }}>
                            {signed(result.pl)} ({result.pct === null ? 'N/A' : `${signed(result.pct)}%`})
                          </Text>
                        ) : (
                          <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                            P/L calculating...
                          </Text>
                        )}
                      </View>
                    </View>

                    {/* Breakdown Grid: Quantity, Avg Cost, Current Price, Invested */}
                    <View
                      style={{
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        gap: 8,
                        backgroundColor: c.secondary,
                        borderRadius: 10,
                        padding: 10,
                      }}
                    >
                      <GridItem
                        label="Quantity Purchased"
                        value={`${fmt(holding.shares, holding.shares % 1 ? 4 : 0)} shares`}
                      />
                      <GridItem
                        label="Avg Purchase Price"
                        value={`${fmt(holding.averageCost)} ${holding.currency}`}
                      />
                      <GridItem
                        label="Invested Capital"
                        value={`${fmt(invested)} ${holding.currency}`}
                      />
                      <GridItem
                        label="Current Price"
                        value={currentPrice ? `${fmt(currentPrice)} ${holding.currency}` : '—'}
                        highlight
                      />
                      <GridItem
                        label="Unrealized Gain / Loss"
                        value={result.ok ? `${signed(result.pl)} (${result.pct === null ? 'N/A' : `${signed(result.pct)}%`})` : '—'}
                        valueColor={result.ok ? plColor : undefined}
                      />
                    </View>

                    {/* Expansion Button for Tax Lots & Liabilities */}
                    <Pressable
                      testID={`toggle-lots-${symbol}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Toggle tax lots and liability details for ${symbol}`}
                      onPress={() => toggleExpand(symbol)}
                      style={({ pressed }) => ({
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        backgroundColor: c.secondary,
                        borderRadius: 8,
                        paddingVertical: 9,
                        paddingHorizontal: 11,
                        opacity: pressed ? 0.75 : 1,
                      })}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Feather name="layers" size={13} color={c.highlight} />
                        <Text style={{ fontFamily: F.b, fontSize: 12, color: c.foreground }}>
                          Tax Lots & Liability Status ({taxLots.lots.length} lot{taxLots.lots.length === 1 ? '' : 's'})
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>
                          {isExpanded ? 'Collapse' : 'Expand Details'}
                        </Text>
                        <Feather name={isExpanded ? 'chevron-up' : 'chevron-down'} size={14} color={c.mutedForeground} />
                      </View>
                    </Pressable>

                    {/* Detailed Tax Lots Breakdown upon Expansion */}
                    {isExpanded && (
                      <View style={{ backgroundColor: c.secondary, borderRadius: 10, padding: 10, gap: 10 }}>
                        {/* Position Level Summary (Long vs Short Term) */}
                        <View style={{ gap: 6 }}>
                          {taxLots.longTermShares > 0 && (
                            <View style={{ backgroundColor: c.card, borderRadius: 8, padding: 8, gap: 4, borderWidth: 1, borderColor: 'rgba(46, 125, 107, 0.3)' }}>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.support }} />
                                  <Text style={{ fontFamily: F.b, fontSize: 12, color: c.foreground }}>
                                    Long-Term Holding (&gt; 1 year)
                                  </Text>
                                </View>
                                <Text style={{ fontFamily: F.b, fontSize: 12, color: taxLots.longTermPL >= 0 ? c.support : c.resistance }}>
                                  {signed(taxLots.longTermPL)} ({taxLots.longTermPct === null ? 'N/A' : `${signed(taxLots.longTermPct)}%`})
                                </Text>
                              </View>
                              <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                                {fmt(taxLots.longTermShares, 4)} shares · Invested {fmt(taxLots.longTermInvested)} {holding.currency} · Est. Tax: {fmt(taxLots.longTermTaxLiability)} {holding.currency}
                              </Text>
                              <Text style={{ fontFamily: F.m, fontSize: 10.5, color: c.support }}>
                                ✓ Qualifies for lower federal capital gains rates (0%, 15%, or 20%)
                              </Text>
                            </View>
                          )}

                          {taxLots.shortTermShares > 0 && (
                            <View style={{ backgroundColor: c.card, borderRadius: 8, padding: 8, gap: 4, borderWidth: 1, borderColor: 'rgba(217, 119, 6, 0.3)' }}>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#d97706' }} />
                                  <Text style={{ fontFamily: F.b, fontSize: 12, color: c.foreground }}>
                                    Short-Term Holding (≤ 1 year)
                                  </Text>
                                </View>
                                <Text style={{ fontFamily: F.b, fontSize: 12, color: taxLots.shortTermPL >= 0 ? c.support : c.resistance }}>
                                  {signed(taxLots.shortTermPL)} ({taxLots.shortTermPct === null ? 'N/A' : `${signed(taxLots.shortTermPct)}%`})
                                </Text>
                              </View>
                              <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                                {fmt(taxLots.shortTermShares, 4)} shares · Invested {fmt(taxLots.shortTermInvested)} {holding.currency} · Est. Tax: {fmt(taxLots.shortTermTaxLiability)} {holding.currency}
                              </Text>
                              <Text style={{ fontFamily: F.m, fontSize: 10.5, color: '#d97706' }}>
                                ℹ Gains taxed at ordinary federal income tax rates (10% to 37%)
                              </Text>
                            </View>
                          )}
                        </View>

                        {/* Individual Tax Lots Table */}
                        <View style={{ gap: 6 }}>
                          <Text style={{ fontFamily: F.b, fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase', color: c.mutedForeground }}>
                            Individual Purchase & Sale Lots ({taxLots.lots.length})
                          </Text>
                          {taxLots.lots.map((lot, lIdx) => (
                            <View
                              key={lot.id || `lot-${lIdx}`}
                              style={{
                                backgroundColor: c.card,
                                borderRadius: 8,
                                borderWidth: 1,
                                borderColor: c.border,
                                padding: 9,
                                gap: 6,
                              }}
                            >
                              {/* Lot Top: Lot #, Dates, Realized/Unrealized badge, Long/Short badge */}
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                  <Text style={{ fontFamily: F.b, fontSize: 11.5, color: c.foreground }}>
                                    Lot #{lIdx + 1}
                                  </Text>
                                  <View
                                    style={{
                                      paddingHorizontal: 5,
                                      paddingVertical: 1,
                                      borderRadius: 3,
                                      backgroundColor: lot.isSold ? 'rgba(100, 116, 139, 0.15)' : 'rgba(46, 125, 107, 0.15)',
                                    }}
                                  >
                                    <Text style={{ fontFamily: F.b, fontSize: 9, color: lot.isSold ? c.mutedForeground : c.support }}>
                                      {lot.isSold ? 'Sold / Realized' : 'Open / Unrealized'}
                                    </Text>
                                  </View>
                                  <View
                                    style={{
                                      paddingHorizontal: 5,
                                      paddingVertical: 1,
                                      borderRadius: 3,
                                      backgroundColor: lot.isLongTerm ? 'rgba(46, 125, 107, 0.15)' : 'rgba(217, 119, 6, 0.15)',
                                    }}
                                  >
                                    <Text style={{ fontFamily: F.b, fontSize: 9, color: lot.isLongTerm ? c.support : '#d97706' }}>
                                      {lot.isLongTerm ? 'Long (>1y)' : 'Short (≤1y)'}
                                    </Text>
                                  </View>
                                </View>
                                <Text style={{ fontFamily: F.r, fontSize: 10.5, color: c.mutedForeground }}>
                                  Held {lot.holdingDays} days
                                </Text>
                              </View>

                              {/* Dates & Prices */}
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
                                <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                                  Bought: <Text style={{ fontFamily: F.m, color: c.foreground }}>{lot.date}</Text> @ {fmt(lot.price)}
                                </Text>
                                <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                                  {lot.isSold
                                    ? `Sold: ${lot.soldDate} @ ${fmt(lot.exitPrice)}`
                                    : `Open @ ${fmt(lot.exitPrice)} (Current)`}
                                </Text>
                              </View>

                              {/* Shares, Gain/Loss, and Tax Liability */}
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, paddingTop: 5 }}>
                                <Text style={{ fontFamily: F.m, fontSize: 11, color: c.foreground }}>
                                  {fmt(lot.shares, 4)} shares · P/L:{' '}
                                  <Text style={{ fontFamily: F.b, color: lot.pl >= 0 ? c.support : c.resistance }}>
                                    {signed(lot.pl)} ({lot.pct === null ? 'N/A' : `${signed(lot.pct)}%`})
                                  </Text>
                                </Text>
                                <Text style={{ fontFamily: F.b, fontSize: 11, color: lot.taxLiability > 0 ? c.resistance : c.mutedForeground }}>
                                  {lot.taxLiability > 0
                                    ? `Est. Tax: ${fmt(lot.taxLiability)} ${holding.currency}`
                                    : 'Tax: $0.00 (Loss)'}
                                </Text>
                              </View>
                            </View>
                          ))}
                        </View>
                      </View>
                    )}

                    {/* Valuation status timestamp */}
                    {valuation && (
                      <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                        {valuation.basis === 'market'
                          ? `Market quote · ${fmtTime(valuation.asOf)} · May be delayed`
                          : `Daily close fallback · ${valuation.asOf}`}
                      </Text>
                    )}

                    {/* Inline Editor or Confirm Clear */}
                    {isEditing ? (
                      <HoldingEditor
                        symbol={symbol}
                        currency={analysis?.currency ?? holding.currency}
                        existing={holding}
                        onDone={() => setEditingSymbol(null)}
                      />
                    ) : isConfirming ? (
                      <View style={{ backgroundColor: c.resistanceSoft, borderRadius: 10, padding: 10, gap: 8 }}>
                        <Text style={{ fontFamily: F.m, fontSize: 12.5, color: c.foreground }}>
                          Clear holding for {symbol}? This deletes the saved {fmt(holding.shares, 4)} shares record.
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <Pressable
                            onPress={() => setConfirmClear(null)}
                            style={({ pressed }) => ({
                              paddingHorizontal: 12,
                              paddingVertical: 7,
                              borderRadius: 8,
                              backgroundColor: c.card,
                              opacity: pressed ? 0.7 : 1,
                            })}
                          >
                            <Text style={{ fontFamily: F.s, fontSize: 12, color: c.foreground }}>Cancel</Text>
                          </Pressable>
                          <Pressable
                            onPress={async () => {
                              tap();
                              await clearHolding(symbol);
                              setConfirmClear(null);
                            }}
                            style={({ pressed }) => ({
                              paddingHorizontal: 12,
                              paddingVertical: 7,
                              borderRadius: 8,
                              backgroundColor: c.resistance,
                              opacity: pressed ? 0.7 : 1,
                            })}
                          >
                            <Text style={{ fontFamily: F.s, fontSize: 12, color: c.primaryForeground }}>Clear holding</Text>
                          </Pressable>
                        </View>
                      </View>
                    ) : (
                      /* Action Buttons */
                      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, paddingTop: 10 }}>
                        <Pressable
                          testID={`portfolio-analyze-btn-${symbol}`}
                          accessibilityRole="button"
                          accessibilityLabel={`Analyze ${symbol}`}
                          onPress={() => navigateToAnalyze(symbol)}
                          style={({ pressed }) => ({
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 5,
                            paddingHorizontal: 12,
                            paddingVertical: 7,
                            borderRadius: 8,
                            backgroundColor: c.ink,
                            opacity: pressed ? 0.75 : 1,
                          })}
                        >
                          <Feather name="bar-chart-2" size={13} color={c.primaryForeground} />
                          <Text style={{ fontFamily: F.s, fontSize: 12, color: c.primaryForeground }}>
                            Analyze {symbol}
                          </Text>
                        </Pressable>

                        <Pressable
                          testID={`portfolio-edit-btn-${symbol}`}
                          accessibilityRole="button"
                          accessibilityLabel={`Edit holding for ${symbol}`}
                          onPress={() => { tap(); setEditingSymbol(symbol); }}
                          style={({ pressed }) => ({
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 5,
                            paddingHorizontal: 12,
                            paddingVertical: 7,
                            borderRadius: 8,
                            backgroundColor: c.secondary,
                            opacity: pressed ? 0.75 : 1,
                          })}
                        >
                          <Feather name="edit-2" size={13} color={c.foreground} />
                          <Text style={{ fontFamily: F.s, fontSize: 12, color: c.foreground }}>
                            Edit
                          </Text>
                        </Pressable>

                        <Pressable
                          testID={`portfolio-clear-btn-${symbol}`}
                          accessibilityRole="button"
                          accessibilityLabel={`Clear holding for ${symbol}`}
                          onPress={() => { tap(); setConfirmClear(symbol); }}
                          style={({ pressed }) => ({
                            paddingHorizontal: 10,
                            paddingVertical: 7,
                            borderRadius: 8,
                            opacity: pressed ? 0.75 : 1,
                          })}
                        >
                          <Text style={{ fontFamily: F.s, fontSize: 12, color: c.resistance }}>
                            Clear
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </Card>
                </View>
              </FadeIn>
              );
            })}
          </View>
        )}

        {/* CSV Import Section */}
        <PortfolioImport />

        <Text style={{ fontFamily: F.r, fontSize: 11.5, lineHeight: 16, color: c.mutedForeground }}>
          Holdings breakdown uses the latest Yahoo Finance market quotes, possibly delayed, or the last daily close when intraday data is not cached. Unrealized gain/loss does not include dividends, trading commissions, or tax obligations.
        </Text>

        <Disclaimer />
      </ScrollView>
    </View>
  );
}

function SummaryStat({ label, value, color }: { label: string; value: string; color?: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, minWidth: 90, backgroundColor: c.secondary, borderRadius: 10, padding: 10 }}>
      <Text style={{ fontFamily: F.s, fontSize: 10.5, letterSpacing: 0.5, textTransform: 'uppercase', color: c.mutedForeground }}>
        {label}
      </Text>
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        style={{ fontFamily: F.b, fontSize: 16, color: color ?? c.foreground, marginTop: 3, fontVariant: ['tabular-nums'] }}
      >
        {value}
      </Text>
    </View>
  );
}

function GridItem({
  label,
  value,
  highlight,
  valueColor,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  valueColor?: string;
}) {
  const c = useColors();
  return (
    <View style={{ flexGrow: 1, flexBasis: '46%', minWidth: 120 }}>
      <Text style={{ fontFamily: F.r, fontSize: 10.5, color: c.mutedForeground }}>
        {label}
      </Text>
      <Text
        style={{
          fontFamily: highlight ? F.b : F.m,
          fontSize: 13,
          color: valueColor ?? c.foreground,
          marginTop: 2,
          fontVariant: ['tabular-nums'],
        }}
      >
        {value}
      </Text>
    </View>
  );
}
