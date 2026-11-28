import React, { useMemo, useState } from 'react';
import { GestureResponderEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { Candle, PriceLevel } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { F, fmt } from '@/components/ui';

export const RANGES = ['1W', '1M', '3M', '6M', '1Y'] as const;
export type Range = (typeof RANGES)[number];
const SESSIONS: Record<Range, number> = { '1W': 5, '1M': 21, '3M': 63, '6M': 126, '1Y': 252 };

function emaSeries(closes: number[], n: number): (number | null)[] {
  const out: (number | null)[] = closes.map(() => null);
  if (closes.length < n) return out;
  let e = closes.slice(0, n).reduce((a, b) => a + b, 0) / n;
  out[n - 1] = e;
  const k = 2 / (n + 1);
  for (let i = n; i < closes.length; i++) {
    e = closes[i] * k + e * (1 - k);
    out[i] = e;
  }
  return out;
}

function fmtVol(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '—';
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return String(Math.round(v));
}

export function LevelChart({
  candles,
  levels,
  range,
  selected,
  onSelect,
  price,
  showVolume = true,
}: {
  candles: Candle[];
  levels: PriceLevel[];
  range: Range;
  selected: number | null;
  onSelect: (i: number) => void;
  price: number;
  showVolume?: boolean;
}) {
  const c = useColors();
  const [w, setW] = useState<number>(0);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const H = 280;
  const padR = 52,
    padT = 10,
    padB = 22;

  const data = useMemo(() => {
    const closes = candles.map((k) => k.close);
    const e = {
      20: emaSeries(closes, 20),
      50: emaSeries(closes, 50),
      200: emaSeries(closes, 200),
    };
    const start = Math.max(0, candles.length - SESSIONS[range]);
    const view = candles.slice(start);
    let lo = Math.min(price, ...view.map((k) => k.low));
    let hi = Math.max(price, ...view.map((k) => k.high));
    const pad = (hi - lo) * 0.06 || 1;
    lo -= pad;
    hi += pad;
    return { view, start, lo, hi, e };
  }, [candles, range, price]);

  if (!candles.length) return null;
  const { view, start, lo, hi, e } = data;
  const maxVol = useMemo(() => Math.max(1, ...view.map((k) => k.volume || 0)), [view]);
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
  const visibleLevels = levels
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => l.price >= lo && l.price <= hi);

  // Identify nearest support and resistance levels to price (at least 3 nearest on both sides)
  const supportLevels = useMemo(() => {
    return levels
      .filter((l) => l.kind === 'support' || l.price < price)
      .sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price));
  }, [levels, price]);

  const resistanceLevels = useMemo(() => {
    return levels
      .filter((l) => l.kind === 'resistance' || l.price > price)
      .sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price));
  }, [levels, price]);

  // Color code from lighter to darker (rank 0 = nearest, rank 1 = mid, rank 2 = furthest)
  const supFills = ['rgba(46, 125, 107, 0.12)', 'rgba(46, 125, 107, 0.24)', 'rgba(46, 125, 107, 0.38)'];
  const supStrokes = ['rgba(46, 125, 107, 0.55)', 'rgba(46, 125, 107, 0.80)', 'rgba(28, 85, 72, 0.98)'];

  const resFills = ['rgba(176, 74, 54, 0.12)', 'rgba(176, 74, 54, 0.24)', 'rgba(176, 74, 54, 0.38)'];
  const resStrokes = ['rgba(176, 74, 54, 0.55)', 'rgba(176, 74, 54, 0.80)', 'rgba(135, 40, 24, 0.98)'];

  const first = view[0]?.date ?? '';
  const last = view[view.length - 1]?.date ?? '';

  const hoveredCandle = hoverIdx !== null && hoverIdx >= 0 && hoverIdx < view.length ? view[hoverIdx] : null;
  const hoverX = hoverIdx !== null ? x(hoverIdx) : 0;
  const hoverY = hoveredCandle ? y(hoveredCandle.close) : 0;
  const hoverDiff = hoveredCandle ? hoveredCandle.close - hoveredCandle.open : 0;
  const hoverPct = hoveredCandle && hoveredCandle.open > 0 ? (hoverDiff / hoveredCandle.open) * 100 : 0;
  const isUp = hoverDiff >= 0;

  const handlePointer = (evt: any) => {
    const locX = evt?.nativeEvent?.locationX ?? evt?.nativeEvent?.offsetX;
    if (typeof locX === 'number' && plotW > 0 && view.length > 0) {
      const clamped = Math.max(0, Math.min(locX, plotW));
      const idx = Math.min(view.length - 1, Math.max(0, Math.floor(clamped / step)));
      setHoverIdx(idx);
    }
  };

  const clearHover = () => setHoverIdx(null);

  const pointerProps: any =
    Platform.OS === 'web'
      ? {
          onPointerMove: handlePointer,
          onPointerLeave: clearHover,
        }
      : {
          onTouchMove: handlePointer,
          onTouchEnd: clearHover,
          onTouchCancel: clearHover,
        };

  return (
    <View
      onLayout={(ev) => setW(ev.nativeEvent.layout.width)}
      style={{ height: H, position: 'relative' }}
      {...pointerProps}
    >
      {w > 0 && (
        <Svg width={w} height={H}>
          {ticks.map((t, i) => (
            <React.Fragment key={i}>
              <Line x1={0} x2={plotW} y1={y(t)} y2={y(t)} stroke={c.grid} strokeWidth={1} />
              <SvgText x={plotW + 6} y={y(t) + 3} fontSize={9.5} fill={c.mutedForeground}>
                {fmt(t)}
              </SvgText>
            </React.Fragment>
          ))}
          {visibleLevels.map(({ l, i }) => {
            const on = selected === i;
            const isSup = l.kind === 'support' || l.price < price;
            const rank = isSup ? supportLevels.indexOf(l) : resistanceLevels.indexOf(l);
            const actualRank = rank >= 0 ? rank : isSup ? supportLevels.findIndex((x) => x.price === l.price) : resistanceLevels.findIndex((x) => x.price === l.price);
            const cleanRank = actualRank >= 0 ? actualRank : 0;
            const isNearest3 = cleanRank < 3;
            const shadeIdx = Math.min(2, cleanRank);

            const bandFill = on ? c.highlightSoft : (isSup ? supFills[shadeIdx] : resFills[shadeIdx]);
            const bandStroke = on ? c.highlight : (isSup ? supStrokes[shadeIdx] : resStrokes[shadeIdx]);

            const topY = y(Math.max(l.high, l.price));
            const botY = y(Math.min(l.low, l.price));
            const spanH = Math.max(0, botY - topY);
            const minH = isNearest3 ? 7 : 4;
            const bandH = Math.max(minH, spanH);
            const bandY = topY - (bandH - spanH) / 2;
            const labelTag = isNearest3 ? `${isSup ? 'S' : 'R'}${cleanRank + 1}` : null;

            return (
              <React.Fragment key={`lv${i}`}>
                {/* Horizontal Band Rect */}
                <Rect
                  x={0}
                  width={plotW}
                  y={bandY}
                  height={bandH}
                  fill={bandFill}
                  opacity={on ? 0.9 : 0.85}
                />
                {/* Center Level Line */}
                <Line
                  x1={0}
                  x2={plotW}
                  y1={y(l.price)}
                  y2={y(l.price)}
                  stroke={bandStroke}
                  strokeWidth={on ? 2 : isNearest3 ? 1.4 : 1}
                  strokeDasharray={on ? undefined : isNearest3 ? '6,3' : '3,3'}
                  opacity={selected === null || on ? 0.95 : 0.55}
                />
                {/* Axis Tag indicator */}
                {labelTag && (
                  <SvgText
                    x={plotW + 3}
                    y={y(l.price) + 3}
                    fontSize={8.5}
                    fontWeight="bold"
                    fill={bandStroke}
                  >
                    {labelTag}
                  </SvgText>
                )}
              </React.Fragment>
            );
          })}
          {/* Volume Graph Overlay */}
          {showVolume && maxVol > 0 && (
            <React.Fragment key="volume-overlay">
              {view.map((k, i) => {
                const vol = k.volume || 0;
                if (vol <= 0) return null;
                const volH = Math.max(1.5, (vol / maxVol) * (plotH * 0.26));
                const volY = padT + plotH - volH;
                const upDay = k.close >= k.open;
                const volCol = upDay ? 'rgba(46, 125, 107, 0.35)' : 'rgba(176, 74, 54, 0.35)';
                return (
                  <Rect
                    key={`v${i}`}
                    x={x(i) - bw / 2}
                    y={volY}
                    width={bw}
                    height={volH}
                    fill={volCol}
                  />
                );
              })}
              <SvgText
                x={4}
                y={padT + plotH - (plotH * 0.26) - 4}
                fontSize={8.5}
                fill={c.mutedForeground}
                opacity={0.65}
              >
                Vol (peak {fmtVol(maxVol)})
              </SvgText>
            </React.Fragment>
          )}
          {view.map((k, i) => {
            const up = k.close >= k.open;
            const col = up ? c.support : c.resistance;
            const top = y(Math.max(k.open, k.close));
            const bh = Math.max(1, Math.abs(y(k.open) - y(k.close)));
            return (
              <React.Fragment key={k.date}>
                <Line x1={x(i)} x2={x(i)} y1={y(k.high)} y2={y(k.low)} stroke={col} strokeWidth={1} />
                <Rect
                  x={x(i) - bw / 2}
                  y={top}
                  width={bw}
                  height={bh}
                  fill={up ? c.card : col}
                  stroke={col}
                  strokeWidth={1}
                />
              </React.Fragment>
            );
          })}
          <Path d={emaPath(e[20])} stroke={c.ema20} strokeWidth={1.4} fill="none" />
          <Path d={emaPath(e[50])} stroke={c.ema50} strokeWidth={1.4} fill="none" />
          <Path d={emaPath(e[200])} stroke={c.ema200} strokeWidth={1.4} fill="none" />

          {/* Regular current price line & axis pill */}
          <Line x1={0} x2={plotW} y1={y(price)} y2={y(price)} stroke={c.ink} strokeWidth={0.8} />
          <Rect x={plotW + 1} y={y(price) - 8} width={padR - 2} height={16} rx={4} fill={c.ink} />
          <SvgText
            x={plotW + 5}
            y={y(price) + 3.5}
            fontSize={9.5}
            fontWeight="bold"
            fill={c.primaryForeground}
          >
            {fmt(price)}
          </SvgText>

          {/* Interactive Hover Crosshair & Indicators */}
          {hoveredCandle && hoverIdx !== null && (
            <React.Fragment key="crosshair">
              {/* Vertical crosshair line */}
              <Line
                x1={hoverX}
                x2={hoverX}
                y1={padT}
                y2={padT + plotH}
                stroke={c.mutedForeground}
                strokeWidth={1}
                strokeDasharray="3,3"
                opacity={0.65}
              />
              {/* Horizontal crosshair line to axis */}
              <Line
                x1={0}
                x2={plotW}
                y1={hoverY}
                y2={hoverY}
                stroke={c.mutedForeground}
                strokeWidth={0.8}
                strokeDasharray="3,3"
                opacity={0.5}
              />
              {/* Hovered Price Dot on Candle Close */}
              <Rect
                x={hoverX - 3.5}
                y={hoverY - 3.5}
                width={7}
                height={7}
                rx={3.5}
                fill={isUp ? c.support : c.resistance}
                stroke={c.card}
                strokeWidth={1.5}
              />
              {/* Hovered Price Pill on Axis */}
              <Rect
                x={plotW + 1}
                y={hoverY - 8}
                width={padR - 2}
                height={16}
                rx={4}
                fill={c.highlight}
              />
              <SvgText
                x={plotW + 5}
                y={hoverY + 3.5}
                fontSize={9.5}
                fontWeight="bold"
                fill={c.primaryForeground}
              >
                {fmt(hoveredCandle.close)}
              </SvgText>
            </React.Fragment>
          )}

          <SvgText x={2} y={H - 6} fontSize={9.5} fill={c.mutedForeground}>
            {first}
          </SvgText>
          <SvgText x={plotW} y={H - 6} fontSize={9.5} fill={c.mutedForeground} textAnchor="end">
            {last}
          </SvgText>
        </Svg>
      )}

      {/* Level Hit Targets and Hover Stats Tooltip Card */}
      {w > 0 && (
        <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          {visibleLevels.map(({ l, i }) => (
            <Pressable
              key={`hit${i}`}
              testID={`chart-level-${i}`}
              accessibilityRole="button"
              accessibilityLabel={`Inspect ${l.kind} at ${fmt(l.price)}`}
              onPress={() => onSelect(i)}
              style={{
                position: 'absolute',
                left: 0,
                top: Math.max(0, y(l.price) - 8),
                width: plotW,
                height: 16,
              }}
            />
          ))}

          {/* Interactive Date & OHLCV Stats Tooltip */}
          {hoveredCandle && hoverIdx !== null && (
            <View
              pointerEvents="none"
              style={[
                styles.tooltip,
                {
                  backgroundColor: c.card,
                  borderColor: c.border,
                  shadowColor: c.ink,
                  ...(hoverX > plotW * 0.52
                    ? { left: Math.max(8, hoverX - 180) }
                    : { left: Math.min(plotW - 170, hoverX + 16) }),
                  top: Math.min(plotH - 85, Math.max(padT + 4, hoverY - 45)),
                },
              ]}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                <Text style={{ fontFamily: F.b, fontSize: 11, color: c.foreground }}>
                  {hoveredCandle.date}
                </Text>
                <Text
                  style={{
                    fontFamily: F.b,
                    fontSize: 10.5,
                    color: isUp ? c.support : c.resistance,
                  }}
                >
                  {isUp ? '+' : ''}{fmt(hoverDiff)} ({isUp ? '+' : ''}{fmt(hoverPct, 2)}%)
                </Text>
              </View>

              <View style={styles.grid}>
                <View style={styles.col}>
                  <Text style={[styles.statLabel, { color: c.mutedForeground }]}>Open</Text>
                  <Text style={[styles.statVal, { color: c.foreground }]}>{fmt(hoveredCandle.open)}</Text>
                </View>
                <View style={styles.col}>
                  <Text style={[styles.statLabel, { color: c.mutedForeground }]}>High</Text>
                  <Text style={[styles.statVal, { color: c.foreground }]}>{fmt(hoveredCandle.high)}</Text>
                </View>
                <View style={styles.col}>
                  <Text style={[styles.statLabel, { color: c.mutedForeground }]}>Low</Text>
                  <Text style={[styles.statVal, { color: c.foreground }]}>{fmt(hoveredCandle.low)}</Text>
                </View>
                <View style={styles.col}>
                  <Text style={[styles.statLabel, { color: c.mutedForeground }]}>Close</Text>
                  <Text style={[styles.statVal, { color: c.foreground, fontFamily: F.b }]}>{fmt(hoveredCandle.close)}</Text>
                </View>
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, paddingTop: 3, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
                <Text style={{ fontFamily: F.r, fontSize: 9.5, color: c.mutedForeground }}>
                  Vol: <Text style={{ fontFamily: F.m, color: c.foreground }}>{fmtVol(hoveredCandle.volume)}</Text>
                </Text>
                {e[20][start + hoverIdx] !== null && (
                  <Text style={{ fontFamily: F.r, fontSize: 9.5, color: c.ema20 }}>
                    EMA20: <Text style={{ fontFamily: F.m }}>{fmt(e[20][start + hoverIdx]!)}</Text>
                  </Text>
                )}
              </View>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = {
  tooltip: {
    position: 'absolute' as const,
    width: 172,
    paddingVertical: 7,
    paddingHorizontal: 9,
    borderRadius: 8,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 4,
    zIndex: 99,
  },
  grid: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    gap: 4,
  },
  col: {
    alignItems: 'flex-start' as const,
  },
  statLabel: {
    fontFamily: F.r,
    fontSize: 9,
  },
  statVal: {
    fontFamily: F.m,
    fontSize: 10,
  },
};

export function ChartLegend({ showVolume = true }: { showVolume?: boolean }) {
  const c = useColors();
  const items = [
    { l: 'EMA20', col: c.ema20 },
    { l: 'EMA50', col: c.ema50 },
    { l: 'EMA200', col: c.ema200 },
  ];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
      {items.map((i) => (
        <View key={i.l} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <View style={{ width: 12, height: 2.5, borderRadius: 2, backgroundColor: i.col }} />
          <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>
            {i.l}
          </Text>
        </View>
      ))}

      {/* Resistance 3-level graduated legend */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ flexDirection: 'row', gap: 2 }}>
          <View style={{ width: 6, height: 6, borderRadius: 2, backgroundColor: 'rgba(176, 74, 54, 0.45)' }} />
          <View style={{ width: 6, height: 6, borderRadius: 2, backgroundColor: 'rgba(176, 74, 54, 0.75)' }} />
          <View style={{ width: 6, height: 6, borderRadius: 2, backgroundColor: 'rgba(135, 40, 24, 0.98)' }} />
        </View>
        <Text style={{ fontFamily: F.m, fontSize: 11, color: c.resistance }}>
          Resistance (R1 near → R3 far)
        </Text>
      </View>

      {/* Support 3-level graduated legend */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ flexDirection: 'row', gap: 2 }}>
          <View style={{ width: 6, height: 6, borderRadius: 2, backgroundColor: 'rgba(46, 125, 107, 0.45)' }} />
          <View style={{ width: 6, height: 6, borderRadius: 2, backgroundColor: 'rgba(46, 125, 107, 0.75)' }} />
          <View style={{ width: 6, height: 6, borderRadius: 2, backgroundColor: 'rgba(28, 85, 72, 0.98)' }} />
        </View>
        <Text style={{ fontFamily: F.m, fontSize: 11, color: c.support }}>
          Support (S1 near → S3 far)
        </Text>
      </View>

      {showVolume && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: 'rgba(46, 125, 107, 0.5)' }} />
          <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>
            Volume (overlay)
          </Text>
        </View>
      )}
    </View>
  );
}
