import React, { useMemo } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGetStockAnalysis, getGetStockAnalysisQueryKey } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { Card, Disclaimer, Eyebrow, F, fmt } from '@/components/ui';
import { currentAnalysis } from '@/lib/current-analysis';
import { BUILD_INFO } from '@/lib/build-info';
import { DataFreshness } from '@/components/DataFreshness';

function DetailRow({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: 12,
        paddingVertical: 8,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderColor: c.border,
      }}
    >
      <Text style={{ fontFamily: F.m, fontSize: 12.5, color: c.mutedForeground }}>{label}</Text>
      <Text
        style={{
          flex: 1,
          textAlign: 'right',
          fontFamily: F.s,
          fontSize: 12.5,
          color: c.foreground,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

export default function AboutDataScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { symbol } = useApp();
  const q = useGetStockAnalysis(symbol, {
    query: { queryKey: getGetStockAnalysisQueryKey(symbol), enabled: !!symbol },
  });
  const data = useMemo(() => (q.data ? currentAnalysis(q.data) : undefined), [q.data]);

  const firstBar = data?.candles?.[0]?.date ?? '—';
  const lastBar = data?.candles?.at(-1)?.date ?? data?.asOf ?? '—';

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingTop: 16,
        paddingBottom: Platform.OS === 'web' ? 48 : insets.bottom + 32,
        paddingLeft: 18 + insets.left,
        paddingRight: 18 + insets.right,
        gap: 16,
      }}
    >
      <View style={{ gap: 4 }}>
        <Eyebrow>About this data</Eyebrow>
        <Text style={{ fontFamily: F.b, fontSize: 26, letterSpacing: -0.7, color: c.foreground }}>
          {data ? `${data.symbol} · ${data.name}` : `${symbol} Data Details`}
        </Text>
        <Text style={{ fontFamily: F.r, fontSize: 13.5, lineHeight: 20, color: c.mutedForeground }}>
          Transparency details for market quotes, completed daily candles, incremental refresh ranges, and local cache state.
        </Text>
      </View>

      {data ? (
        <>
          <Card style={{ gap: 10 }}>
            <Eyebrow>Ticker Feed Summary</Eyebrow>
            <Text style={{ fontFamily: F.r, fontSize: 13.5, lineHeight: 20, color: c.secondaryForeground }}>
              {data.dataNote}
            </Text>
            <DataFreshness fetchedAt={data.fetchedAt} />
            <View style={{ marginTop: 4 }}>
              <DetailRow label="Source" value={data.source} />
              <DetailRow label="Exchange / Currency" value={`${data.exchange} · ${data.currency}`} />
              <DetailRow label="Daily Candle Range" value={`${firstBar} → ${lastBar} (${data.candles.length} bars)`} />
              <DetailRow label="Last Completed Session" value={data.asOf} />
              <DetailRow
                label="Regular Quote Timestamp"
                value={data.marketPriceAsOf ? new Date(data.marketPriceAsOf).toLocaleString() : 'Daily close fallback'}
              />
              {(data.extendedSessions?.length
                ? data.extendedSessions
                : data.extendedHours
                  ? [data.extendedHours]
                  : []
              ).map((sess) => (
                <DetailRow
                  key={sess.session}
                  label={sess.label}
                  value={`${fmt(sess.price)} (${sess.change >= 0 ? '+' : ''}${fmt(sess.change)}) as of ${new Date(sess.asOf).toLocaleString()}`}
                />
              ))}
              <DetailRow label="Last Fetched" value={new Date(data.fetchedAt).toLocaleString()} />
              <DetailRow label="Clustering Tolerance" value={fmt(data.tolerance)} />
            </View>
          </Card>

          <Card style={{ gap: 8 }}>
            <Eyebrow>Applied Methodology</Eyebrow>
            {data.methodology.map((line, i) => (
              <Text
                key={i}
                style={{ fontFamily: F.r, fontSize: 13, lineHeight: 19, color: c.secondaryForeground }}
              >
                {i + 1}. {line}
              </Text>
            ))}
          </Card>
        </>
      ) : (
        <Card style={{ gap: 8 }}>
          <Eyebrow>No cached ticker selected</Eyebrow>
          <Text style={{ fontFamily: F.r, fontSize: 13.5, lineHeight: 20, color: c.mutedForeground }}>
            Load or refresh a ticker from the Analyze tab to inspect its candle history, quote timestamps, and clustering tolerance here.
          </Text>
        </Card>
      )}

      <Card style={{ gap: 8, backgroundColor: c.secondary }}>
        <Eyebrow>Caching, Refresh & Build</Eyebrow>
        <Text style={{ fontFamily: F.r, fontSize: 13, lineHeight: 19, color: c.secondaryForeground }}>
          Analyses and portfolios stay strictly in local device storage (`AsyncStorage` / browser storage). When you run Refresh price & recalculate, each tracked ticker requests only new daily bars and quotes starting from its last retrieved data point, then recalculates all indicators and support/resistance zones. Cached results are marked stale after 24 hours.
        </Text>
        <DetailRow label="App Version" value={`v${BUILD_INFO.version}`} />
        <DetailRow label="Build Number" value={`#${BUILD_INFO.buildNumber}`} />
        <DetailRow label="Build Timestamp" value={BUILD_INFO.formattedTimestamp} />
      </Card>

      <Disclaimer />
    </ScrollView>
  );
}
