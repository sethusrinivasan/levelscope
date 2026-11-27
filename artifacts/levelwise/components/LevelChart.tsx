import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { Candle, PriceLevel } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { F, fmt } from '@/components/ui';

export const RANGES = ['1M', '3M', '6M', '1Y'] as const;
export type Range = (typeof RANGES)[number];
const SESSIONS: Record<Range, number> = { '1M': 21, '3M': 63, '6M': 126, '1Y': 252 };

// Display-only EMA series using the same definition the backend documents:
// seed with the n-bar SMA, then alpha = 2/(n+1). Computed over the full history, then sliced.
function emaSeries(closes: number[], n: number): (number | null)[] {
  const out: (number | null)[] = closes.map(() => null);
  if (closes.length < n) return out;
  let e = closes.slice(0, n).reduce((a, b) => a + b, 0) / n;
  out[n - 1] = e;
  const k = 2 / (n + 1);
  for (let i = n; i < closes.length; i++) { e = closes[i] * k + e * (1 - k); out[i] = e; }
  return out;
}

export function LevelChart({ candles, levels, range, selected, onSelect, price }: {
  candles: Candle[]; levels: PriceLevel[]; range: Range; selected: number | null; onSelect: (i: number) => void; price: number;
}) {
  const c = useColors();
  const [w, setW] = useState<number>(0);
  const H = 280;
  const padR = 52, padT = 10, padB = 22;

  const data = useMemo(() => {
    const closes = candles.map((k) => k.close);
    const e = { 20: emaSeries(closes, 20), 50: emaSeries(closes, 50), 200: emaSeries(closes, 200) };
    const start = Math.max(0, candles.length - SESSIONS[range]);
    const view = candles.slice(start);
    let lo = Math.min(price, ...view.map((k) => k.low));
    let hi = Math.max(price, ...view.map((k) => k.high));
    const pad = (hi - lo) * 0.06 || 1;
    lo -= pad; hi += pad;
    return { view, start, lo, hi, e };
  }, [candles, range, price]);

  if (!candles.length) return null;
  const { view, start, lo, hi, e } = data;
  const plotW = Math.max(1, w - padR);
  const plotH = H - padT - padB;
  const y = (p: number) => padT + ((hi - p) / (hi - lo)) * plotH;
  const step = plotW / view.length;
  const x = (i: number) => i * step + step / 2;
  const bw = Math.max(1, Math.min(7, step * 0.62));

  const emaPath = (arr: (number | null)[]) => {
    let d = '';
    view.forEach((_, i) => {
      const v = arr[start + i];
      if (v === null || v === undefined) return;
      d += `${d ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    });
    return d;
  };

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => lo + (hi - lo) * t);
  const visibleLevels = levels.map((l, i) => ({ l, i })).filter(({ l }) => l.price >= lo && l.price <= hi);
  const first = view[0]?.date ?? '';
  const last = view[view.length - 1]?.date ?? '';

  return (
    <View onLayout={(ev) => setW(ev.nativeEvent.layout.width)} style={{ height: H }}>
      {w > 0 && (
        <Svg width={w} height={H}>
          {ticks.map((t, i) => (
            <React.Fragment key={i}>
              <Line x1={0} x2={plotW} y1={y(t)} y2={y(t)} stroke={c.grid} strokeWidth={1} />
              <SvgText x={plotW + 6} y={y(t) + 3} fontSize={9.5} fill={c.mutedForeground}>{fmt(t)}</SvgText>
            </React.Fragment>
          ))}
          {visibleLevels.map(({ l, i }) => {
            const on = selected === i;
            const col = l.kind === 'support' ? c.support : c.resistance;
            return (
              <React.Fragment key={`lv${i}`}>
                {on && <Rect x={0} width={plotW} y={y(l.high)} height={Math.max(2, y(l.low) - y(l.high))} fill={c.highlightSoft} opacity={0.85} />}
                <Line x1={0} x2={plotW} y1={y(l.price)} y2={y(l.price)} stroke={on ? c.highlight : col} strokeWidth={on ? 2 : 1} strokeDasharray={on ? undefined : '4,4'} opacity={selected === null || on ? 0.95 : 0.4} />
              </React.Fragment>
            );
          })}
          {view.map((k, i) => {
            const up = k.close >= k.open;
            const col = up ? c.support : c.resistance;
            const top = y(Math.max(k.open, k.close));
            const bh = Math.max(1, Math.abs(y(k.open) - y(k.close)));
            return (
              <React.Fragment key={k.date}>
                <Line x1={x(i)} x2={x(i)} y1={y(k.high)} y2={y(k.low)} stroke={col} strokeWidth={1} />
                <Rect x={x(i) - bw / 2} y={top} width={bw} height={bh} fill={up ? c.card : col} stroke={col} strokeWidth={1} />
              </React.Fragment>
            );
          })}
          <Path d={emaPath(e[20])} stroke={c.ema20} strokeWidth={1.4} fill="none" />
          <Path d={emaPath(e[50])} stroke={c.ema50} strokeWidth={1.4} fill="none" />
          <Path d={emaPath(e[200])} stroke={c.ema200} strokeWidth={1.4} fill="none" />
          <Line x1={0} x2={plotW} y1={y(price)} y2={y(price)} stroke={c.ink} strokeWidth={0.8} />
          <Rect x={plotW + 1} y={y(price) - 8} width={padR - 2} height={16} rx={4} fill={c.ink} />
          <SvgText x={plotW + 5} y={y(price) + 3.5} fontSize={9.5} fontWeight="bold" fill={c.primaryForeground}>{fmt(price)}</SvgText>
          <SvgText x={2} y={H - 6} fontSize={9.5} fill={c.mutedForeground}>{first}</SvgText>
          <SvgText x={plotW} y={H - 6} fontSize={9.5} fill={c.mutedForeground} textAnchor="end">{last}</SvgText>
        </Svg>
      )}
      {/* Keep SVG purely visual. SVG's touch mixin forwards native responder
          properties to DOM elements on web, producing unknown-handler errors. */}
      {w > 0 && (
        <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          {visibleLevels.map(({ l, i }) => (
            <Pressable
              key={`hit${i}`}
              testID={`chart-level-${i}`}
              accessibilityRole="button"
              accessibilityLabel={`Inspect ${l.kind} at ${fmt(l.price)}`}
              onPress={() => onSelect(i)}
              style={{ position: 'absolute', left: 0, top: Math.max(0, y(l.price) - 8), width: plotW, height: 16 }}
            />
          ))}
        </View>
      )}
    </View>
  );
}

export function ChartLegend() {
  const c = useColors();
  const items = [
    { l: 'EMA20', col: c.ema20 }, { l: 'EMA50', col: c.ema50 }, { l: 'EMA200', col: c.ema200 },
    { l: 'Support', col: c.support }, { l: 'Resistance', col: c.resistance },
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {items.map((i) => (
        <View key={i.l} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={{ width: 12, height: 2.5, borderRadius: 2, backgroundColor: i.col }} />
          <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>{i.l}</Text>
        </View>
      ))}
    </View>
  );
}
