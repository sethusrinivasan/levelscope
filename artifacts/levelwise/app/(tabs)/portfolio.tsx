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
import { fmtTime, groupTotals, positionPL, signTone, valuationPrice } from '@/lib/portfolio';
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
      const filename = `levelwise-portfolio-${date}-${now.getTime()}.csv`;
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

              const plTone = result.ok ? signTone(result.pl) : 'flat';
              const plColor = plTone === 'up' ? c.support : plTone === 'down' ? c.resistance : c.mutedForeground;
              const currentPrice = valuation?.price ?? analysis?.price;
              const invested = holding.shares * holding.averageCost;
              const marketVal = result.ok ? result.value : currentPrice ? holding.shares * currentPrice : 0;
              const weight = totalValue > 0 && marketVal > 0 ? (marketVal / totalValue) * 100 : null;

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

                          {/* Long or Short Holding Badge */}
                          <View
                            style={{
                              paddingHorizontal: 7,
                              paddingVertical: 2,
                              borderRadius: 4,
                              backgroundColor: isLong ? 'rgba(46, 125, 107, 0.16)' : 'rgba(176, 74, 54, 0.16)',
                              borderWidth: 1,
                              borderColor: isLong ? 'rgba(46, 125, 107, 0.40)' : 'rgba(176, 74, 54, 0.40)',
                            }}
                          >
                            <Text style={{ fontFamily: F.b, fontSize: 10.5, color: isLong ? c.support : c.resistance }}>
                              {isLong ? '📈 LONG' : '📉 SHORT'}
                            </Text>
                          </View>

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
