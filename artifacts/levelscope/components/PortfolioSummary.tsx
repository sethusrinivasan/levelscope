import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { getGetStockAnalysisQueryKey, getGetStockAnalysisQueryOptions, useRefreshStockAnalysis } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { Card, Eyebrow, F, fmt, tap } from '@/components/ui';
import { DataFreshness } from '@/components/DataFreshness';
import { fmtTime, groupTotals, positionPL, signTone } from '@/lib/portfolio';

export function signed(n: number | null | undefined, d = 2) {
  if (n === null || n === undefined || !Number.isFinite(n)) return 'N/A';
  return `${n > 0 ? '+' : n < 0 ? '-' : ''}${fmt(Math.abs(n), d)}`;
}

export function PortfolioSummary() {
  const c = useColors();
  const { holdings, ready } = useApp();
  const held = useMemo(() => Object.keys(holdings).filter((s) => holdings[s]?.shares > 0).sort(), [holdings]);
  const queries = useQueries({
    queries: held.map((s) => getGetStockAnalysisQueryOptions(s, { query: { queryKey: getGetStockAnalysisQueryKey(s) } })),
  });
  const client = useQueryClient();
  const refresh = useRefreshStockAnalysis();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const [doneAt, setDoneAt] = useState<string | null>(null);

  const rows = held.map((s, i) => ({ symbol: s, result: positionPL(holdings[s], queries[i]?.data) }));
  const totals = groupTotals(rows);
  const loading = queries.some((q) => q.isLoading);
  const oldestFetch = queries.reduce<string | null>((o, q) => {
    const f = q.data?.fetchedAt;
    return f && (!o || Date.parse(f) < Date.parse(o)) ? f : o;
  }, null);

  const refreshAll = async () => {
    if (busy || !held.length) return;
    tap(); setBusy(true); setFailed([]); setDoneAt(null); setProgress(0);
    const queue = [...held];
    const bad: string[] = [];
    let done = 0;
    const worker = async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        const key = getGetStockAnalysisQueryKey(s);
        try {
          await client.cancelQueries({ queryKey: key });
          const fresh = await refresh.mutateAsync({ symbol: s });
          client.setQueryData(key, fresh);
        } catch { bad.push(s); }
        done += 1; setProgress(done);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setFailed(bad.sort()); setDoneAt(new Date().toISOString()); setBusy(false);
  };

  if (!ready) return null;
  if (!held.length) return (
    <Card style={{ gap: 10 }}>
      <Eyebrow>Your position</Eyebrow>
      <Text style={{ fontFamily: F.b, fontSize: 17, color: c.foreground }}>No shares recorded yet</Text>
      <Text style={{ fontFamily: F.r, fontSize: 13, lineHeight: 19, color: c.mutedForeground }}>
        Enter shares owned and an average purchase price for any watchlist ticker to see invested amount, current value and unrealized gain or loss here.
      </Text>
      <Pressable testID="portfolio-open-watchlist" accessibilityRole="button" onPress={() => { tap(); router.navigate('/watchlist'); }}
        style={({ pressed }) => [s.btn, { backgroundColor: c.ink, opacity: pressed ? 0.8 : 1 }]}>
        <Feather name="list" size={14} color={c.primaryForeground} />
        <Text style={{ fontFamily: F.s, fontSize: 13, color: c.primaryForeground }}>Go to Watchlist</Text>
      </Pressable>
    </Card>
  );

  return (
    <View testID="portfolio-summary"><Card style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Eyebrow>Your position</Eyebrow>
        <Text style={{ fontFamily: F.m, fontSize: 12, color: c.mutedForeground }}>{held.length} held ticker{held.length === 1 ? '' : 's'}</Text>
      </View>
      {loading && <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>Loading first analysis for some holdings...</Text>}
      {totals.map((t) => {
        const tone = signTone(t.pl);
        const col = tone === 'up' ? c.support : tone === 'down' ? c.resistance : c.mutedForeground;
        const incomplete = t.unpriced.length > 0;
        return (
          <View key={t.currency} testID={`portfolio-total-${t.currency}`} style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
              <Text style={{ fontFamily: F.b, fontSize: 30, letterSpacing: -1, color: c.foreground, fontVariant: ['tabular-nums'] }}>{t.priced ? fmt(t.value) : '—'}</Text>
              <Text style={{ fontFamily: F.s, fontSize: 13, color: c.mutedForeground }}>{t.currency} {incomplete ? 'priced subtotal' : 'current value'}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Stat label="Invested" value={fmt(t.invested)} />
              <Stat label="Unrealized P/L" value={!incomplete && t.priced ? signed(t.pl) : '—'} color={col} testID={`portfolio-pl-${t.currency}`} />
              <Stat label="Return" value={!incomplete && t.priced ? (t.pct === null ? 'N/A' : `${signed(t.pct)}%`) : '—'} color={col} />
            </View>
            {incomplete && (
              <View style={[s.note, { backgroundColor: c.resistanceSoft }]}>
                <Feather name="alert-triangle" size={13} color={c.resistance} />
                <Text style={{ flex: 1, fontFamily: F.m, fontSize: 12, lineHeight: 17, color: c.foreground }}>
                  Incomplete valuations: {t.unpriced.join(', ')} {t.unpriced.length === 1 ? 'has' : 'have'} no usable {t.currency} price. Invested includes all holdings; the value is only a priced subtotal. Gain/loss is unavailable until all prices are loaded.
                </Text>
              </View>
            )}
            {t.closeFallback.length > 0 && (
              <Text style={{ fontFamily: F.r, fontSize: 11.5, lineHeight: 16, color: c.mutedForeground }}>
                Valued at last completed daily close (no market quote in cached result): {t.closeFallback.join(', ')}. Refresh to load a quote.
              </Text>
            )}
            {t.oldestAsOf && <Text style={{ fontFamily: F.r, fontSize: 11.5, color: c.mutedForeground }}>Oldest valuation price: {fmtTime(t.oldestAsOf)}</Text>}
          </View>
        );
      })}
      {totals.length > 1 && <Text style={{ fontFamily: F.r, fontSize: 11.5, color: c.mutedForeground }}>Totals are grouped by currency. No currency conversion is applied.</Text>}
      <View style={{ gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, paddingTop: 12 }}>
        <Pressable testID="refresh-portfolio" accessibilityRole="button" accessibilityLabel="Refresh portfolio: reload data for every held ticker"
          disabled={busy} onPress={() => { void refreshAll(); }}
          style={({ pressed }) => [s.btn, { backgroundColor: c.secondary, opacity: pressed || busy ? 0.65 : 1 }]}>
          {busy ? <ActivityIndicator size="small" color={c.foreground} /> : <Feather name="refresh-cw" size={14} color={c.foreground} />}
          <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>{busy ? `Refreshing ${progress}/${held.length}...` : 'Refresh portfolio'}</Text>
        </Pressable>
        {failed.length > 0 && <Text testID="portfolio-refresh-failed" accessibilityRole="alert" style={{ fontFamily: F.m, fontSize: 12, color: c.resistance }}>
          Could not refresh: {failed.join(', ')}. Their previous cached results are kept.
        </Text>}
        {doneAt && !failed.length && <Text style={{ fontFamily: F.m, fontSize: 12, color: c.support }}>All {held.length} holdings refreshed.</Text>}
        {oldestFetch && <DataFreshness fetchedAt={oldestFetch} compact />}
        <Text style={{ fontFamily: F.r, fontSize: 11.5, color: c.mutedForeground }}>
          Cache age reflects the oldest held analysis. Updates only when you refresh. Quotes from Yahoo Finance may be delayed.
        </Text>
        <Text style={{ fontFamily: F.r, fontSize: 11, lineHeight: 15, color: c.mutedForeground }}>
          Unrealized only: excludes commissions, dividends, taxes and realized gains or losses.
        </Text>
      </View>
    </Card></View>
  );
}

function Stat({ label, value, color, testID }: { label: string; value: string; color?: string; testID?: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: c.secondary, borderRadius: 10, padding: 10 }}>
      <Text style={{ fontFamily: F.s, fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', color: c.mutedForeground }}>{label}</Text>
      <Text testID={testID} style={{ fontFamily: F.b, fontSize: 15, color: color ?? c.foreground, fontVariant: ['tabular-nums'], marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 11, borderRadius: 11 },
  note: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: 10, borderRadius: 10 },
});
