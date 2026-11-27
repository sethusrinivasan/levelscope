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

export function WatchRow({ symbol, index, count }: { symbol: string; index: number; count: number }) {
  const c = useColors();
  const { setSymbol, remove, move, holdings, clearHolding } = useApp();
  const q = useGetStockAnalysis(symbol, { query: { queryKey: getGetStockAnalysisQueryKey(symbol) } });
  const d = q.data ? currentAnalysis(q.data) : undefined;
  const quote = valuationPrice(d);
  const holding = holdings[symbol];
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const sup = d?.levels.filter((l) => l.kind === 'support').sort((a, b) => b.price - a.price)[0];
  const res = d?.levels.filter((l) => l.kind === 'resistance').sort((a, b) => a.price - b.price)[0];
  const up = (d?.change ?? 0) >= 0;
  const pos = holding ? positionPL(holding, d) : null;

  const run = async (fn: () => Promise<boolean>) => { setBusy(true); await fn(); setBusy(false); setConfirm(null); };
  const askRemove = () => { tap(); if (holding) setConfirm('remove'); else void run(() => remove(symbol)); };

  return (
    <View testID={`watch-${symbol}`} style={{ backgroundColor: c.card, borderRadius: c.radius, borderWidth: 1, borderColor: c.border, padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ gap: 2 }}>
          <Arrow testID={`move-up-${symbol}`} icon="chevron-up" label={`Move ${symbol} up`} disabled={index === 0 || busy} onPress={() => { tap(); void move(symbol, -1); }} />
          <Arrow testID={`move-down-${symbol}`} icon="chevron-down" label={`Move ${symbol} down`} disabled={index === count - 1 || busy} onPress={() => { tap(); void move(symbol, 1); }} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: F.b, fontSize: 17, color: c.foreground }}>{symbol}</Text>
          <Text numberOfLines={1} style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>{d?.name ?? (q.isError ? 'Feed unavailable' : 'Loading daily data')}</Text>
        </View>
        {d ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: F.b, fontSize: 16, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(d.price)}</Text>
            <Text style={{ fontFamily: F.s, fontSize: 12, color: up ? c.support : c.resistance }}>{up ? '+' : ''}{fmt(d.changePercent)}%</Text>
          </View>
        ) : q.isError ? (
          <Pressable testID={`retry-${symbol}`} accessibilityLabel={`Retry loading ${symbol}`} onPress={() => q.refetch()} hitSlop={8}><Feather name="refresh-cw" size={16} color={c.resistance} /></Pressable>
        ) : <Pulse style={{ width: 64, height: 30 }} />}
        <Pressable testID={`remove-${symbol}`} accessibilityRole="button" accessibilityLabel={`Remove ${symbol} from watchlist`} disabled={busy} onPress={askRemove} hitSlop={10} style={{ padding: 4 }}>
          <Feather name="x" size={18} color={c.mutedForeground} />
        </Pressable>
      </View>
      {d && <DataFreshness fetchedAt={d.fetchedAt} compact showCachedLabel={false} />}
      {quote && <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
        {quote.basis === 'market' ? `Regular-market quote · ${fmtTime(quote.asOf)} · May be delayed` : `Daily close fallback · ${quote.asOf}`}
      </Text>}
      {d && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Mini label="Support" v={sup?.price} conf={sup?.confluence} col={c.support} bg={c.supportSoft} />
          <Mini label="Resistance" v={res?.price} conf={res?.confluence} col={c.resistance} bg={c.resistanceSoft} />
          <Mini label="RSI 14" v={d.indicators.rsi14} col={c.primary} bg={c.secondary} d={1} />
        </View>
      )}

      {holding && pos && !editing && (
        <View testID={`position-${symbol}`} style={{ borderRadius: 10, borderWidth: 1, borderColor: c.border, padding: 10, gap: 6 }}>
          <Text style={{ fontFamily: F.s, fontSize: 12, color: c.foreground }}>
            {fmt(holding.shares, holding.shares % 1 ? 4 : 0)} shares at {fmt(holding.averageCost)} {holding.currency}
          </Text>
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
      ) : (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Btn testID={`open-${symbol}`} label="Open analysis" icon="bar-chart-2" primary onPress={() => { tap(); setSymbol(symbol); router.navigate('/'); }} />
          <Btn testID={`edit-holding-${symbol}`} label={holding ? 'Edit holding' : 'Add holding'} icon="edit-2" onPress={() => { tap(); setEditing(true); }} />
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
