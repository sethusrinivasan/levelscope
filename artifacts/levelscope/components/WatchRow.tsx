import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useGetStockAnalysis, getGetStockAnalysisQueryKey } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { F, Pulse, fmt, tap } from '@/components/ui';
import { HoldingEditor } from '@/components/HoldingEditor';
import { signed } from '@/components/PortfolioSummary';
import { positionPL } from '@/lib/portfolio';
import { currentAnalysis } from '@/lib/current-analysis';

type Confirm = null | 'remove' | 'clear';

function fmtCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${(value / 1e9).toFixed(abs >= 1e11 ? 0 : 1)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(abs >= 1e8 ? 0 : 1)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(0)}K`;
  return String(Math.round(value));
}

function computeAvgVolume30d(candles?: Array<{ volume?: number }>): number | undefined {
  if (!Array.isArray(candles) || candles.length === 0) return undefined;
  const slice = candles.slice(-30);
  let sum = 0;
  let count = 0;
  for (const bar of slice) {
    if (typeof bar?.volume === 'number' && Number.isFinite(bar.volume) && bar.volume >= 0) {
      sum += bar.volume;
      count += 1;
    }
  }
  return count > 0 ? Math.round(sum / count) : undefined;
}

export function WatchRow({
  symbol,
  index,
  count,
  mode = 'view',
}: {
  symbol: string;
  index: number;
  count: number;
  mode?: 'view' | 'edit';
}) {
  const c = useColors();
  const { setSymbol, remove, move, holdings, clearHolding } = useApp();
  const q = useGetStockAnalysis(symbol, { query: { queryKey: getGetStockAnalysisQueryKey(symbol) } });
  const d = q.data ? currentAnalysis(q.data) : undefined;
  const holding = holdings[symbol];
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const isEdit = mode === 'edit';

  const nearestSup = d?.levels
    ? d.levels
        .filter((l) => l.kind === 'support' || l.price < d.price)
        .sort((a, b) => Math.abs(a.price - d.price) - Math.abs(b.price - d.price))[0]
    : undefined;

  const nearestRes = d?.levels
    ? d.levels
        .filter((l) => l.kind === 'resistance' || l.price > d.price)
        .sort((a, b) => Math.abs(a.price - d.price) - Math.abs(b.price - d.price))[0]
    : undefined;

  const up = (d?.change ?? 0) >= 0;
  const pos = holding ? positionPL(holding, d) : null;
  const avgVol = d ? (d.avgVolume30d ?? computeAvgVolume30d(d.candles)) : undefined;
  const mktCap = d?.marketCap;
  const capDate = d?.marketCapAsOf;
  const capPrefix = d?.currency === 'USD' || !d?.currency ? '$' : `${d.currency} `;

  const run = async (fn: () => Promise<boolean>) => {
    setBusy(true);
    await fn();
    setBusy(false);
    setConfirm(null);
  };
  const askRemove = () => {
    tap();
    if (holding) setConfirm('remove');
    else void run(() => remove(symbol));
  };
  const openAnalysis = () => {
    tap();
    setSymbol(symbol);
    router.navigate('/');
  };

  // View mode compact row (optimized to fit on a single page)
  if (!isEdit && !editing && !confirm) {
    return (
      <Pressable
        testID={`watch-${symbol}`}
        accessibilityRole="button"
        accessibilityLabel={`View analysis for ${symbol}`}
        onPress={openAnalysis}
        style={({ pressed }) => ({
          backgroundColor: c.card,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: c.border,
          paddingHorizontal: 10,
          paddingVertical: 7,
          opacity: pressed ? 0.75 : 1,
          minHeight: 42,
          gap: 4,
        })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {/* Ticker & Name */}
          <View style={{ flex: 1.1, minWidth: 0, marginRight: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={{ fontFamily: F.b, fontSize: 14.5, color: c.foreground }}>
                {symbol}
              </Text>
              <Feather name="arrow-up-right" size={11} color={c.mutedForeground} />
            </View>
            <Text numberOfLines={1} style={{ fontFamily: F.r, fontSize: 10.5, color: c.mutedForeground }}>
              {d?.name ?? (q.isError ? 'Unavailable' : 'Loading...')}
            </Text>
          </View>

          {/* Nearest Support & Resistance Levels & Holding Badge */}
          <View style={{ flex: 1.4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, flexWrap: 'wrap' }}>
            {d ? (
              <>
                {nearestSup && (
                  <View style={{ paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 4, backgroundColor: 'rgba(46, 125, 107, 0.14)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(46, 125, 107, 0.40)' }}>
                    <Text style={{ fontFamily: F.b, fontSize: 9.5, color: c.support, fontVariant: ['tabular-nums'] }}>
                      S: {fmt(nearestSup.price)}
                    </Text>
                  </View>
                )}
                {nearestRes && (
                  <View style={{ paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 4, backgroundColor: 'rgba(176, 74, 54, 0.14)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(176, 74, 54, 0.40)' }}>
                    <Text style={{ fontFamily: F.b, fontSize: 9.5, color: c.resistance, fontVariant: ['tabular-nums'] }}>
                      R: {fmt(nearestRes.price)}
                    </Text>
                  </View>
                )}
                {pos && pos.ok && (
                  <View testID={`position-${symbol}`} style={{ paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 4, backgroundColor: c.secondary }}>
                    <Text testID={`position-pl-${symbol}`} style={{ fontFamily: F.s, fontSize: 9.5, color: pos.pl >= 0 ? c.support : c.resistance, fontVariant: ['tabular-nums'] }}>
                      {fmt(holding.shares, holding.shares % 1 ? 1 : 0)}sh {signed(pos.pl)}
                    </Text>
                  </View>
                )}
              </>
            ) : (
              <Pulse style={{ width: 80, height: 16 }} />
            )}
          </View>

          {/* Current Price & 1D Change */}
          <View style={{ flex: 1, alignItems: 'flex-end', minWidth: 70 }}>
            {d ? (
              <>
                <Text style={{ fontFamily: F.b, fontSize: 14, color: c.foreground, fontVariant: ['tabular-nums'] }}>
                  {fmt(d.price)}
                </Text>
                <Text style={{ fontFamily: F.s, fontSize: 10.5, color: up ? c.support : c.resistance }}>
                  {up ? '+' : ''}{fmt(d.changePercent)}%
                </Text>
                {d.extendedHours && (
                  <Text numberOfLines={1} style={{ fontFamily: F.r, fontSize: 9.5, color: d.extendedHours.change >= 0 ? c.support : c.resistance, fontVariant: ['tabular-nums'], marginTop: 1 }}>
                    {d.extendedHours.session === 'post' ? 'AH' : 'Pre'} {fmt(d.extendedHours.price)} ({d.extendedHours.change >= 0 ? '+' : ''}{fmt(d.extendedHours.changePercent)}%)
                  </Text>
                )}
              </>
            ) : q.isError ? (
              <Pressable testID={`retry-${symbol}`} accessibilityLabel={`Retry loading ${symbol}`} onPress={() => q.refetch()} hitSlop={8}>
                <Feather name="refresh-cw" size={13} color={c.resistance} />
              </Pressable>
            ) : (
              <Pulse style={{ width: 50, height: 20 }} />
            )}
          </View>
        </View>

        {d && (avgVol !== undefined || mktCap !== undefined) && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 6,
              borderTopWidth: StyleSheet.hairlineWidth,
              borderColor: c.border,
              paddingTop: 3,
            }}
          >
            <Text
              testID={`watch-meta-${symbol}`}
              numberOfLines={1}
              style={{ fontFamily: F.m, fontSize: 9.5, color: c.mutedForeground, fontVariant: ['tabular-nums'] }}
            >
              Avg Vol {avgVol !== undefined ? fmtCompact(avgVol) : '—'} · Mkt Cap{' '}
              {mktCap !== undefined ? `${capPrefix}${fmtCompact(mktCap)}` : '—'}
            </Text>
            <Text
              numberOfLines={1}
              style={{ fontFamily: F.r, fontSize: 9, color: c.mutedForeground }}
            >
              {mktCap !== undefined && capDate ? `vol ${d.asOf} · shares ${capDate}` : `as of ${d.asOf}`}
            </Text>
          </View>
        )}
      </Pressable>
    );
  }

  // Edit mode row (with reorder controls, delete, and inline holding editor)
  return (
    <View testID={`watch-${symbol}`} style={{ backgroundColor: c.card, borderRadius: 8, borderWidth: 1, borderColor: c.border, padding: 8, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {/* Reordering Chevrons */}
        <View style={{ gap: 2 }}>
          <Arrow testID={`move-up-${symbol}`} icon="chevron-up" label={`Move ${symbol} up`} disabled={index === 0 || busy} onPress={() => { tap(); void move(symbol, -1); }} />
          <Arrow testID={`move-down-${symbol}`} icon="chevron-down" label={`Move ${symbol} down`} disabled={index === count - 1 || busy} onPress={() => { tap(); void move(symbol, 1); }} />
        </View>

        {/* Symbol Info */}
        <Pressable accessibilityRole="button" accessibilityLabel={`Open analysis for ${symbol}`} onPress={openAnalysis} style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={{ fontFamily: F.b, fontSize: 15, color: c.foreground }}>{symbol}</Text>
            <Feather name="arrow-up-right" size={11} color={c.mutedForeground} />
          </View>
          <Text numberOfLines={1} style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
            {d?.name ?? (q.isError ? 'Unavailable' : 'Loading...')}
          </Text>
        </Pressable>

        {/* Price & Change */}
        {d ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: F.b, fontSize: 14, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(d.price)}</Text>
            <Text style={{ fontFamily: F.s, fontSize: 10.5, color: up ? c.support : c.resistance }}>{up ? '+' : ''}{fmt(d.changePercent)}%</Text>
          </View>
        ) : null}

        {/* Delete Ticker Button */}
        <Pressable testID={`remove-${symbol}`} accessibilityRole="button" accessibilityLabel={`Remove ${symbol} from watchlist`} disabled={busy} onPress={askRemove} hitSlop={8} style={{ padding: 4 }}>
          <Feather name="x" size={16} color={c.mutedForeground} />
        </Pressable>
      </View>

      {/* Edit Mode Actions */}
      {editing ? (
        <HoldingEditor symbol={symbol} currency={d?.currency} existing={holding} onDone={() => setEditing(false)} />
      ) : confirm ? (
        <View testID={`confirm-${confirm}-${symbol}`} style={{ backgroundColor: c.resistanceSoft, borderRadius: 8, padding: 8, gap: 6 }}>
          <Text style={{ fontFamily: F.m, fontSize: 11.5, color: c.foreground }}>
            {confirm === 'remove' ? `Remove ${symbol} from watchlist?` : `Clear holding for ${symbol}?`}
          </Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Btn testID={`confirm-cancel-${symbol}`} label="Cancel" onPress={() => setConfirm(null)} disabled={busy} />
            <Btn testID={`confirm-ok-${symbol}`} label={busy ? 'Working...' : confirm === 'remove' ? 'Remove' : 'Clear'} danger disabled={busy}
              onPress={() => void run(() => (confirm === 'remove' ? remove(symbol) : clearHolding(symbol)))} />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'flex-end', borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, paddingTop: 6 }}>
          <Btn testID={`open-${symbol}`} label="Analyze" icon="bar-chart-2" primary onPress={openAnalysis} />
          <Btn testID={`edit-holding-${symbol}`} label={holding ? 'Edit holding' : '+ Holding'} icon="edit-2" onPress={() => { tap(); setEditing(true); }} />
          {holding && <Btn testID={`clear-holding-${symbol}`} label="Clear" onPress={() => { tap(); setConfirm('clear'); }} />}
        </View>
      )}
    </View>
  );
}

function Arrow({ icon, label, disabled, onPress, testID }: { icon: 'chevron-up' | 'chevron-down'; label: string; disabled: boolean; onPress: () => void; testID: string }) {
  const c = useColors();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} hitSlop={4}
      style={({ pressed }) => ({ width: 24, height: 18, borderRadius: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: c.secondary, opacity: disabled ? 0.3 : pressed ? 0.6 : 1 })}>
      <Feather name={icon} size={12} color={c.foreground} />
    </Pressable>
  );
}

function Btn({ label, onPress, testID, icon, primary, danger, disabled }: { label: string; onPress: () => void; testID: string; icon?: 'bar-chart-2' | 'edit-2'; primary?: boolean; danger?: boolean; disabled?: boolean }) {
  const c = useColors();
  const bg = danger ? c.resistance : primary ? c.ink : c.secondary;
  const fg = danger || primary ? c.primaryForeground : c.foreground;
  return (
    <Pressable testID={testID} accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: bg, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, opacity: pressed || disabled ? 0.7 : 1 })}>
      {icon && <Feather name={icon} size={11} color={fg} />}
      <Text style={{ fontFamily: F.s, fontSize: 11, color: fg }}>{label}</Text>
    </Pressable>
  );
}
