import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { getGetStockAnalysisQueryKey, type StockAnalysis } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { useRefresh } from '@/context/RefreshContext';
import { Card, Eyebrow, F, tap } from '@/components/ui';
import { flightRecorder, type FlightEvent } from '@/lib/flight-recorder';

function fmtDebugTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'none (initial)';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function fmtTimeOnly(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toISOString().slice(11, 19);
}

function fmtEventDetail(detail: FlightEvent['detail']): string {
  if (!detail) return '';
  return Object.entries(detail)
    .filter(([, v]) => v !== null && v !== '')
    .map(([k, v]) => `${k}=${String(v)}`)
    .join(' · ');
}

export function DebugRefreshPanel() {
  const c = useColors();
  const queryClient = useQueryClient();
  const { symbol, watchlist, holdings } = useApp();
  const { debugMode, lastRefreshReport, clearLastRefreshReport } = useRefresh();
  const [events, setEvents] = useState<FlightEvent[]>(() => flightRecorder.getEvents());

  useEffect(() => {
    setEvents(flightRecorder.getEvents());
    return flightRecorder.subscribe(() => {
      setEvents(flightRecorder.getEvents());
    });
  }, []);

  if (!debugMode) return null;

  const trackedSymbols = Array.from(
    new Set([
      symbol,
      ...watchlist,
      ...Object.keys(holdings).filter((s) => (holdings[s]?.shares ?? 0) > 0),
    ]),
  );

  const cachedSnapshots = trackedSymbols.map((s) => {
    const data = queryClient.getQueryData<StockAnalysis>(getGetStockAnalysisQueryKey(s));
    return {
      symbol: s,
      asOf: data?.asOf ?? null,
      lastPoint: data?.marketPriceAsOf ?? data?.fetchedAt ?? null,
      bars: data?.candles?.length ?? 0,
    };
  });

  const recentEvents = events.slice(-25).reverse();

  const handleClearLogs = () => {
    tap();
    clearLastRefreshReport();
    void flightRecorder.clear();
  };

  return (
    <View testID="debug-refresh-panel">
      <Card
        style={{ gap: 10, borderColor: c.highlight, borderWidth: 1, backgroundColor: c.secondary }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Feather name="terminal" size={14} color={c.highlight} />
            <Eyebrow style={{ color: c.highlight }}>Debug · Trace &amp; Activity Logs</Eyebrow>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>
              {events.length} log(s) · {lastRefreshReport ? `${lastRefreshReport.tickers.length} refreshed` : `${trackedSymbols.length} tracked`}
            </Text>
            <Pressable
              testID="debug-clear-logs-btn"
              accessibilityRole="button"
              accessibilityLabel="Clear debug and activity logs"
              onPress={handleClearLogs}
              style={({ pressed }) => [
                styles.clearBtn,
                {
                  borderColor: c.border,
                  backgroundColor: c.card,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Feather name="trash-2" size={11} color={c.resistance} />
              <Text style={{ fontFamily: F.s, fontSize: 11, color: c.resistance }}>
                Clear logs
              </Text>
            </Pressable>
          </View>
        </View>

        {lastRefreshReport ? (
          <View style={{ gap: 8 }}>
            <Text style={{ fontFamily: F.s, fontSize: 12.5, color: c.foreground }}>
              Set refreshed ({lastRefreshReport.tickers.length}): {lastRefreshReport.tickers.join(', ')}
            </Text>
            <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>
              {lastRefreshReport.source} · {fmtDebugTimestamp(lastRefreshReport.startedAt)} → {fmtDebugTimestamp(lastRefreshReport.finishedAt)}
            </Text>

            <View style={{ gap: 6 }}>
              {lastRefreshReport.entries.map((entry) => (
                <View
                  key={entry.symbol}
                  style={{
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderColor: c.border,
                    paddingTop: 6,
                    gap: 2,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={{ fontFamily: F.b, fontSize: 12.5, color: c.foreground }}>
                      {entry.symbol} · {entry.mode.toUpperCase()}
                    </Text>
                    <Text
                      style={{
                        fontFamily: F.s,
                        fontSize: 11,
                        color: entry.status === 'ok' ? c.support : c.resistance,
                      }}
                    >
                      {entry.status === 'ok'
                        ? `${entry.newBarsCount ?? 0} new bar(s) · ${entry.totalBarsCount ?? 0} total`
                        : 'ERROR'}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: F.m, fontSize: 11, color: c.secondaryForeground }}>
                    Point range: {fmtDebugTimestamp(entry.fromTimestamp)} → {fmtDebugTimestamp(entry.toTimestamp)}
                  </Text>
                  <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>
                    Candle dates: {entry.fetchedFromDate ?? entry.fromDate ?? '—'} → {entry.fetchedToDate ?? entry.toDate ?? '—'}
                  </Text>
                  {entry.error && (
                    <Text style={{ fontFamily: F.r, fontSize: 11, color: c.resistance }}>
                      {entry.error}
                    </Text>
                  )}
                </View>
              ))}
            </View>
          </View>
        ) : (
          <View style={{ gap: 6 }}>
            <Text style={{ fontFamily: F.r, fontSize: 12, color: c.secondaryForeground }}>
              No refresh executed in this session yet. Current last retrieved data points per ticker:
            </Text>
            {cachedSnapshots.map((snap) => (
              <Text key={snap.symbol} style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>
                {snap.symbol}: bar {snap.asOf ?? 'uncached'} · point {fmtDebugTimestamp(snap.lastPoint)} ({snap.bars} bars)
              </Text>
            ))}
          </View>
        )}

        <View
          testID="debug-activity-logs"
          style={{
            borderTopWidth: StyleSheet.hairlineWidth,
            borderColor: c.border,
            paddingTop: 8,
            gap: 4,
          }}
        >
          <Text style={{ fontFamily: F.s, fontSize: 11.5, color: c.foreground }}>
            Recent activity, auth &amp; API events (local &amp; redacted · newest first)
          </Text>
          {recentEvents.length === 0 ? (
            <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
              No events recorded yet. Interact with Refresh, Google Sign-In, or navigation to see live traces.
            </Text>
          ) : (
            recentEvents.map((ev) => {
              const isErr = ev.kind === 'error' || ev.kind === 'unhandled_rejection' || ev.kind === 'console_error';
              const detailText = fmtEventDetail(ev.detail);
              return (
                <View key={`${ev.seq}-${ev.ts}`} style={{ gap: 1 }}>
                  <Text
                    style={{
                      fontFamily: F.m,
                      fontSize: 10.5,
                      lineHeight: 15,
                      color: isErr ? c.resistance : c.secondaryForeground,
                    }}
                  >
                    {fmtTimeOnly(ev.ts)} [{ev.kind}] {ev.name}
                    {detailText ? ` · ${detailText}` : ''}
                  </Text>
                </View>
              );
            })
          )}
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
