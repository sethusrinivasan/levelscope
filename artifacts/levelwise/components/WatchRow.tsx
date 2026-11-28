import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useGetStockAnalysis, getGetStockAnalysisQueryKey } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { F, Pulse, fmt, tap } from '@/components/ui';
import { DataFreshness } from '@/components/DataFreshness';
import { HoldingEditor } from '@/components/HoldingEditor';
import { signed } from '@/components/PortfolioSummary';
import { fmtTime, positionPL, reasonText, signTone, valuationPrice } from '@/lib/portfolio';
import { currentAnalysis } from '@/lib/current-analysis';

type Confirm = null | 'remove' | 'clear';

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
  const quote = valuationPrice(d);
  const holding = holdings[symbol];
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const isEdit = mode === 'edit';

  const sup3 = d
    ? d.levels
        .filter((l) => l.kind === 'support' || l.price < d.price)
        .sort((a, b) => Math.abs(a.price - d.price) - Math.abs(b.price - d.price))
        .slice(0, 3)
    : [];

  const res3 = d
    ? d.levels
        .filter((l) => l.kind === 'resistance' || l.price > d.price)
        .sort((a, b) => Math.abs(a.price - d.price) - Math.abs(b.price - d.price))
        .slice(0, 3)
    : [];

  const sup = sup3[0];
  const res = res3[0];
  const up = (d?.change ?? 0) >= 0;
  const pos = holding ? positionPL(holding, d) : null;

  const run = async (fn: () => Promise<boolean>) => { setBusy(true); await fn(); setBusy(false); setConfirm(null); };
  const askRemove = () => { tap(); if (holding) setConfirm('remove'); else void run(() => remove(symbol)); };
  const openAnalysis = () => { tap(); setSymbol(symbol); router.navigate('/'); };

  return (
    <View testID={`watch-${symbol}`} style={{ backgroundColor: c.card, borderRadius: c.radius, borderWidth: 1, borderColor: c.border, padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {isEdit && (
          <View style={{ gap: 2 }}>
            <Arrow testID={`move-up-${symbol}`} icon="chevron-up" label={`Move ${symbol} up`} disabled={index === 0 || busy} onPress={() => { tap(); void move(symbol, -1); }} />
            <Arrow testID={`move-down-${symbol}`} icon="chevron-down" label={`Move ${symbol} down`} disabled={index === count - 1 || busy} onPress={() => { tap(); void move(symbol, 1); }} />
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open analysis for ${symbol}`}
          onPress={openAnalysis}
          style={{ flex: 1, minWidth: 0 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ fontFamily: F.b, fontSize: 17, color: c.foreground }}>{symbol}</Text>
            <Feather name="arrow-up-right" size={13} color={c.mutedForeground} />
          </View>
          <Text numberOfLines={1} style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>{d?.name ?? (q.isError ? 'Feed unavailable' : 'Loading daily data')}</Text>
        </Pressable>
        {d ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Open analysis for ${symbol}`} onPress={openAnalysis} style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: F.b, fontSize: 16, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(d.price)}</Text>
            <Text style={{ fontFamily: F.s, fontSize: 12, color: up ? c.support : c.resistance }}>{up ? '+' : ''}{fmt(d.changePercent)}%</Text>
          </Pressable>
        ) : q.isError ? (
          <Pressable testID={`retry-${symbol}`} accessibilityLabel={`Retry loading ${symbol}`} onPress={() => q.refetch()} hitSlop={8}><Feather name="refresh-cw" size={16} color={c.resistance} /></Pressable>
        ) : <Pulse style={{ width: 64, height: 30 }} />}
        {isEdit && (
          <Pressable testID={`remove-${symbol}`} accessibilityRole="button" accessibilityLabel={`Remove ${symbol} from watchlist`} disabled={busy} onPress={askRemove} hitSlop={10} style={{ padding: 4 }}>
            <Feather name="x" size={18} color={c.mutedForeground} />
          </Pressable>
        )}
      </View>
      {d && <DataFreshness fetchedAt={d.fetchedAt} compact showCachedLabel={false} />}
      {quote && <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
        {quote.basis === 'market' ? `Regular-market quote · ${fmtTime(quote.asOf)} · May be delayed` : `Daily close fallback · ${quote.asOf}`}
      </Text>}

      {/* 3-Level Support & Resistance Horizontal Bands Visualizer */}
      {d && (
        <View style={{ gap: 6, backgroundColor: c.secondary, borderRadius: 10, padding: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontFamily: F.s, fontSize: 10, color: c.mutedForeground, letterSpacing: 0.5, textTransform: 'uppercase' }}>
              3-Level Bands (Lighter near → Darker far)
            </Text>
            <Text style={{ fontFamily: F.m, fontSize: 10, color: c.mutedForeground }}>
              RSI {fmt(d.indicators.rsi14, 1)}
            </Text>
          </View>

          {/* Horizontal Band Meter Bar */}
          <View style={{ height: 6, borderRadius: 3, flexDirection: 'row', overflow: 'hidden', backgroundColor: c.card }}>
            {/* Support side: S3, S2, S1 (dark green to light green) */}
            <View style={{ flex: 1, backgroundColor: 'rgba(28, 85, 72, 0.95)' }} />
            <View style={{ flex: 1, backgroundColor: 'rgba(46, 125, 107, 0.70)' }} />
            <View style={{ flex: 1, backgroundColor: 'rgba(46, 125, 107, 0.40)' }} />
            {/* Current Price Center Marker */}
            <View style={{ width: 5, backgroundColor: c.ink }} />
            {/* Resistance side: R1, R2, R3 (light red to dark red) */}
            <View style={{ flex: 1, backgroundColor: 'rgba(176, 74, 54, 0.40)' }} />
            <View style={{ flex: 1, backgroundColor: 'rgba(176, 74, 54, 0.70)' }} />
            <View style={{ flex: 1, backgroundColor: 'rgba(135, 40, 24, 0.95)' }} />
          </View>

          {/* Resistance Row (R1 near, R2 mid, R3 far: Red lighter to darker) */}
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {res3.map((rLevel, rIdx) => {
              const resShades = [
                { bg: 'rgba(176, 74, 54, 0.14)', text: '#d9534f', border: 'rgba(176, 74, 54, 0.50)' },
                { bg: 'rgba(176, 74, 54, 0.28)', text: '#c9302c', border: 'rgba(176, 74, 54, 0.75)' },
                { bg: 'rgba(176, 74, 54, 0.45)', text: '#a91b0d', border: 'rgba(135, 40, 24, 0.98)' },
              ];
              const theme = resShades[Math.min(2, rIdx)];
              const distPct = d.price > 0 ? ((rLevel.price - d.price) / d.price) * 100 : 0;
              return (
                <View
                  key={`res-${rIdx}`}
                  style={{
                    flex: 1,
                    backgroundColor: theme.bg,
                    borderWidth: 1,
                    borderColor: theme.border,
                    borderRadius: 6,
                    paddingVertical: 4,
                    paddingHorizontal: 4,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ fontFamily: F.b, fontSize: 9.5, color: theme.text }}>
                    R{rIdx + 1}: {fmt(rLevel.price)}
                  </Text>
                  <Text style={{ fontFamily: F.r, fontSize: 8.5, color: c.mutedForeground }}>
                    +{fmt(distPct, 1)}%
                  </Text>
                </View>
              );
            })}
          </View>

          {/* Support Row (S1 near, S2 mid, S3 far: Green lighter to darker) */}
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {sup3.map((sLevel, sIdx) => {
              const supShades = [
                { bg: 'rgba(46, 125, 107, 0.14)', text: '#3c9d87', border: 'rgba(46, 125, 107, 0.50)' },
                { bg: 'rgba(46, 125, 107, 0.28)', text: '#2e7d6b', border: 'rgba(46, 125, 107, 0.75)' },
                { bg: 'rgba(46, 125, 107, 0.45)', text: '#1b5e50', border: 'rgba(28, 85, 72, 0.98)' },
              ];
              const theme = supShades[Math.min(2, sIdx)];
              const distPct = d.price > 0 ? ((d.price - sLevel.price) / d.price) * 100 : 0;
              return (
                <View
                  key={`sup-${sIdx}`}
                  style={{
                    flex: 1,
                    backgroundColor: theme.bg,
                    borderWidth: 1,
                    borderColor: theme.border,
                    borderRadius: 6,
                    paddingVertical: 4,
                    paddingHorizontal: 4,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ fontFamily: F.b, fontSize: 9.5, color: theme.text }}>
                    S{sIdx + 1}: {fmt(sLevel.price)}
                  </Text>
                  <Text style={{ fontFamily: F.r, fontSize: 8.5, color: c.mutedForeground }}>
                    -{fmt(distPct, 1)}%
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {holding && pos && !editing && (
        <View testID={`position-${symbol}`} style={{ borderRadius: 10, borderWidth: 1, borderColor: c.border, padding: 10, gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontFamily: F.s, fontSize: 12, color: c.foreground }}>
              {fmt(holding.shares, holding.shares % 1 ? 4 : 0)} shares at {fmt(holding.averageCost)} {holding.currency}
            </Text>
            <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: 'rgba(46, 125, 107, 0.18)' }}>
              <Text style={{ fontFamily: F.b, fontSize: 10, color: c.support }}>LONG</Text>
            </View>
          </View>
          {pos.ok ? (() => {
            const tone = signTone(pos.pl);
            const col = tone === 'up' ? c.support : tone === 'down' ? c.resistance : c.mutedForeground;
            return (<>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
                <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>Invested {fmt(pos.invested)} · Value {fmt(pos.value)}</Text>
                <Text testID={`position-pl-${symbol}`} style={{ fontFamily: F.b, fontSize: 13, color: col, fontVariant: ['tabular-nums'] }}>
                  {signed(pos.pl)} ({pos.pct === null ? 'N/A' : `${signed(pos.pct)}%`})
                </Text>
              </View>
              <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                {pos.valuation.basis === 'market' ? `Latest market quote, possibly delayed · ${fmtTime(pos.valuation.asOf)}` : `Daily close fallback (no market quote cached) · ${pos.valuation.asOf}`}
              </Text>
            </>);
          })() : (
            <Text style={{ fontFamily: F.m, fontSize: 12, color: c.resistance }}>P/L unavailable: {reasonText(pos)}</Text>
          )}
        </View>
      )}

      {editing ? (
        <HoldingEditor symbol={symbol} currency={d?.currency} existing={holding} onDone={() => setEditing(false)} />
      ) : confirm ? (
        <View testID={`confirm-${confirm}-${symbol}`} style={{ backgroundColor: c.resistanceSoft, borderRadius: 10, padding: 10, gap: 8 }}>
          <Text style={{ fontFamily: F.m, fontSize: 12.5, lineHeight: 18, color: c.foreground }}>
            {confirm === 'remove' ? `Remove ${symbol}? This also deletes your saved holding of ${fmt(holding?.shares, 4)} shares.` : `Clear your saved holding for ${symbol}? The ticker stays on your watchlist.`}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn testID={`confirm-cancel-${symbol}`} label="Cancel" onPress={() => setConfirm(null)} disabled={busy} />
            <Btn testID={`confirm-ok-${symbol}`} label={busy ? 'Working...' : confirm === 'remove' ? 'Remove' : 'Clear holding'} danger disabled={busy}
              onPress={() => void run(() => (confirm === 'remove' ? remove(symbol) : clearHolding(symbol)))} />
          </View>
        </View>
      ) : isEdit ? (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Btn testID={`open-${symbol}`} label="Open analysis" icon="bar-chart-2" primary onPress={openAnalysis} />
          <Btn testID={`edit-holding-${symbol}`} label={holding ? 'Edit holding' : 'Add holding'} icon="edit-2" onPress={() => { tap(); setEditing(true); }} />
          {holding && <Btn testID={`clear-holding-${symbol}`} label="Clear" onPress={() => { tap(); setConfirm('clear'); }} />}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <Btn testID={`open-${symbol}`} label="Open analysis" icon="bar-chart-2" primary onPress={openAnalysis} />
        </View>
      )}
    </View>
  );
}

function Arrow({ icon, label, disabled, onPress, testID }: { icon: 'chevron-up' | 'chevron-down'; label: string; disabled: boolean; onPress: () => void; testID: string }) {
  const c = useColors();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} hitSlop={4}
      style={({ pressed }) => ({ width: 28, height: 22, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: c.secondary, opacity: disabled ? 0.3 : pressed ? 0.6 : 1 })}>
      <Feather name={icon} size={15} color={c.foreground} />
    </Pressable>
  );
}

function Btn({ label, onPress, testID, icon, primary, danger, disabled }: { label: string; onPress: () => void; testID: string; icon?: 'bar-chart-2' | 'edit-2'; primary?: boolean; danger?: boolean; disabled?: boolean }) {
  const c = useColors();
  const bg = danger ? c.resistance : primary ? c.ink : c.secondary;
  const fg = danger || primary ? c.primaryForeground : c.foreground;
  return (
    <Pressable testID={testID} accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: bg, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 9, opacity: pressed || disabled ? 0.7 : 1 })}>
      {icon && <Feather name={icon} size={13} color={fg} />}
      <Text style={{ fontFamily: F.s, fontSize: 12.5, color: fg }}>{label}</Text>
    </Pressable>
  );
}

function Mini({ label, v, conf, col, bg, d = 2 }: { label: string; v?: number; conf?: number; col: string; bg: string; d?: number }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, minWidth: 0, backgroundColor: bg, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 7 }}>
      <Text style={{ fontFamily: F.s, fontSize: 10, color: col, letterSpacing: 0.5, textTransform: 'uppercase' }}>{label}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{ fontFamily: F.b, fontSize: 13.5, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(v, d)}{conf ? <Text style={{ fontFamily: F.m, fontSize: 10.5, color: c.mutedForeground }}>  W {conf}/4</Text> : null}</Text>
    </View>
  );
}
