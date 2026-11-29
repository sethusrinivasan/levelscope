import React, { useMemo, useState } from 'react';
import { GestureResponderEvent, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { Candle, PriceLevel } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { F, fmt } from '@/components/ui';

export interface CandlePattern {
  name: string;
  category: string;
  insight: string;
  expectation: string;
  url: string;
}

/**
 * Detects common single- and multi-bar Japanese candlestick patterns.
 * Identifies:
 * - Doji, Dragonfly Doji, Gravestone Doji (market indecision / inflection)
 * - Bullish & Bearish Engulfing (decisive momentum reversals)
 * - Hammer & Hanging Man (exhaustion / aggressive dip buying)
 * - Shooting Star & Inverted Hammer (overhead supply rejection)
 * - Bullish & Bearish Marubozu (strong full-body conviction)
 * - Spinning Top (equilibrium / consolidation)
 *
 * Returns structured metadata with pattern name, category, explanation (insight),
 * technical expectation, and reference link to Investopedia.
 */
export function detectCandlestickPattern(candles: Candle[], i: number): CandlePattern | null {
  if (i < 0 || i >= candles.length) return null;
  const c = candles[i]!;
  const range = c.high - c.low;
  if (range <= 0) return null;

  const body = Math.abs(c.close - c.open);
  const upperShadow = c.high - Math.max(c.open, c.close);
  const lowerShadow = Math.min(c.open, c.close) - c.low;
  const isGreen = c.close >= c.open;
  const bodyRatio = body / range;

  // 1. Doji variations (very small body relative to range)
  if (bodyRatio <= 0.08) {
    if (lowerShadow >= 0.6 * range && upperShadow <= 0.1 * range) {
      return {
        name: 'Dragonfly Doji',
        category: 'Bullish Reversal',
        insight: 'Open, high, and close clustered near session peak with an extended lower wick from aggressive dip buying.',
        expectation: 'Signals strong rejection of lower levels. Technical analysis expects an upward bounce or reversal; confirm if following sessions trade above this candle.',
        url: 'https://www.investopedia.com/terms/d/dragonfly-doji.asp',
      };
    }
    if (upperShadow >= 0.6 * range && lowerShadow <= 0.1 * range) {
      return {
        name: 'Gravestone Doji',
        category: 'Bearish Reversal',
        insight: 'Open, low, and close clustered near session floor with an extended upper wick after strong selling erased all gains.',
        expectation: 'Signals seller rejection of session highs. Technical analysis expects downward continuation; confirm if price breaks below this candle’s low.',
        url: 'https://www.investopedia.com/terms/g/gravestone-doji.asp',
      };
    }
    return {
      name: 'Doji',
      category: 'Market Indecision',
      insight: 'Close is virtually equal to open after active two-way discovery, reflecting supply-demand equilibrium.',
      expectation: 'Signals temporary trend pause or inflection. Technical analysis expects consolidation followed by a breakout beyond the candle range.',
      url: 'https://www.investopedia.com/terms/d/doji.asp',
    };
  }

  // 2. Multi-candle patterns (requires previous candle)
  if (i > 0) {
    const prev = candles[i - 1]!;
    const prevRange = prev.high - prev.low;
    const prevBody = Math.abs(prev.close - prev.open);
    const prevGreen = prev.close >= prev.open;

    // Bullish Engulfing: prev is red, current is green, current body fully wraps previous body
    if (!prevGreen && isGreen && c.open <= prev.close && c.close >= prev.open && body > prevBody) {
      return {
        name: 'Bullish Engulfing',
        category: 'Bullish Reversal',
        insight: 'A large green body completely envelops the prior red session, showing buyers decisively overpowered sellers.',
        expectation: 'Signals strong bullish momentum. Technical analysis expects upward follow-through, often marking a key support bounce or swing low.',
        url: 'https://www.investopedia.com/terms/b/bullishengulfingpattern.asp',
      };
    }

    // Bearish Engulfing: prev is green, current is red, current body fully wraps previous body
    if (prevGreen && !isGreen && c.open >= prev.close && c.close <= prev.open && body > prevBody) {
      return {
        name: 'Bearish Engulfing',
        category: 'Bearish Reversal',
        insight: 'A large red body completely envelops the prior green session, showing sellers abruptly took control.',
        expectation: 'Signals strong bearish reversal. Technical analysis expects continued downward pressure; watch for potential tests of nearest lower support.',
        url: 'https://www.investopedia.com/terms/b/bearishengulfingp.asp',
      };
    }
  }

  // 3. Hammer & Hanging Man (small body near top, long lower shadow at least 2x body, minimal upper shadow)
  if (lowerShadow >= 2.0 * body && upperShadow <= 0.25 * body && bodyRatio >= 0.15 && bodyRatio <= 0.45) {
    if (i > 0 && candles[i - 1]!.close < candles[i - 1]!.open) {
      return {
        name: 'Hammer',
        category: 'Bullish Reversal',
        insight: 'Small upper body with long lower wick (>=2x body), revealing dip-buyers fiercely rejected an intraday plunge.',
        expectation: 'Signals potential market bottom or upward rebound. Technical analysis expects higher prices; confirmed when the next bar closes above the hammer high.',
        url: 'https://www.investopedia.com/terms/h/hammer.asp',
      };
    }
    return {
      name: 'Hammer / Hanging Man',
      category: 'Reversal Warning',
      insight: 'Small body near top with deep lower wick, showing sharp intraday volatility and buyer defense.',
      expectation: 'Signals potential trend pivot or distribution. Technical analysis expects direction confirmation from the subsequent session’s close.',
      url: 'https://www.investopedia.com/terms/h/hammer.asp',
    };
  }

  // 4. Shooting Star & Inverted Hammer (small body near bottom, long upper shadow at least 2x body)
  if (upperShadow >= 2.0 * body && lowerShadow <= 0.25 * body && bodyRatio >= 0.15 && bodyRatio <= 0.45) {
    if (!isGreen) {
      return {
        name: 'Shooting Star',
        category: 'Bearish Reversal',
        insight: 'Small lower body with long upper wick after a rise, showing buyer exhaustion against heavy overhead supply.',
        expectation: 'Signals resistance rejection. Technical analysis expects a downward correction or pullback below this session’s low.',
        url: 'https://www.investopedia.com/terms/s/shootingstar.asp',
      };
    }
    return {
      name: 'Inverted Hammer',
      category: 'Bullish Reversal',
      insight: 'Small lower body with long upper wick following a drop, showing buyers mounted a strong intraday push.',
      expectation: 'Signals buying accumulation. Technical analysis expects an upward bounce if the next session opens higher with follow-through volume.',
      url: 'https://www.investopedia.com/terms/i/invertedhammer.asp',
    };
  }

  // 5. Marubozu (strong conviction candle, body >= 0.88 of entire range)
  if (bodyRatio >= 0.88) {
    return isGreen
      ? {
          name: 'Bullish Marubozu',
          category: 'Bullish Momentum',
          insight: 'Full-bodied green candle with minimal wicks, driven relentlessly higher from open to close.',
          expectation: 'Signals decisive buyer dominance. Technical analysis expects continuation upward; pullbacks to the candle midpoint often act as support.',
          url: 'https://www.investopedia.com/terms/m/marubozu.asp',
        }
      : {
          name: 'Bearish Marubozu',
          category: 'Bearish Momentum',
          insight: 'Full-bodied red candle with minimal wicks, under persistent distribution from open to close.',
          expectation: 'Signals decisive seller dominance. Technical analysis expects continued downward momentum; candle top acts as firm resistance.',
          url: 'https://www.investopedia.com/terms/m/marubozu.asp',
        };
  }

  // 6. Spinning Top (small body in middle, upper and lower shadows both noticeable)
  if (bodyRatio <= 0.32 && upperShadow >= body * 0.8 && lowerShadow >= body * 0.8) {
    return {
      name: 'Spinning Top',
      category: 'Consolidation',
      insight: 'Small body centered between equal upper and lower shadows, showing active push-and-pull without clear direction.',
      expectation: 'Signals trend deceleration or consolidation. Technical analysis expects sideways movement until a breakout beyond the candle extremes occurs.',
      url: 'https://www.investopedia.com/terms/s/spinning-top.asp',
    };
  }

  // Ordinary candle with no specific meaningful pattern
  return null;
}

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

/**
 * LevelChart renders the primary interactive candlestick chart canvas with:
 * - Exponential Moving Averages (EMA 20, 50, 200).
 * - Support and Resistance horizontal dotted level lines.
 * - Volume overlay bars (toggleable).
 * - Pattern-highlighted candles with amber dashed frames and indicator markers.
 * - Hover crosshair tooltips with OHLCV data.
 * - Click/Tap-to-Pin Pattern Inspector Card beneath the chart (providing a stable,
 *   untruncated view with Investopedia link that doesn't vanish on mouseleave).
 */
export function LevelChart({
  candles,
  levels,
  range,
  selected,
  onSelect,
  price,
  showVolume = true,
  height = 280,
}: {
  candles: Candle[];
  levels: PriceLevel[];
  range: Range;
  selected: number | null;
  onSelect: (i: number) => void;
  price: number;
  showVolume?: boolean;
  height?: number;
}) {
  const c = useColors();
  const [w, setW] = useState<number>(0);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const H = height;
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

  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);

  const candlePatterns = useMemo(() => {
    return view.map((_, idx) => detectCandlestickPattern(view, idx));
  }, [view]);

  const activeIdx = hoverIdx !== null ? hoverIdx : pinnedIdx;
  const activeCandle = activeIdx !== null && activeIdx >= 0 && activeIdx < view.length ? view[activeIdx] : null;
  const activePattern = activeIdx !== null ? candlePatterns[activeIdx] ?? null : null;
  const hoverPattern = hoverIdx !== null ? candlePatterns[hoverIdx] ?? null : null;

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

  const handleClick = (evt: any) => {
    const locX = evt?.nativeEvent?.locationX ?? evt?.nativeEvent?.offsetX;
    if (typeof locX === 'number' && plotW > 0 && view.length > 0) {
      const clamped = Math.max(0, Math.min(locX, plotW));
      const idx = Math.min(view.length - 1, Math.max(0, Math.floor(clamped / step)));
      setPinnedIdx((prev) => (prev === idx ? null : idx));
    }
  };

  const clearHover = () => setHoverIdx(null);

  const pointerProps: any =
    Platform.OS === 'web'
      ? {
          onPointerMove: handlePointer,
          onPointerLeave: clearHover,
          onClick: handleClick,
        }
      : {
          onTouchMove: handlePointer,
          onTouchEnd: clearHover,
          onTouchCancel: clearHover,
        };

  return (
    <View style={{ gap: 8 }}>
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

            const lineColor = on ? c.highlight : isSup ? c.support : c.resistance;
            const labelTag = isNearest3 ? `${isSup ? 'S' : 'R'}${cleanRank + 1}` : null;

            return (
              <React.Fragment key={`lv${i}`}>
                {/* Clean horizontal dotted level line (no cluttered background bands) */}
                <Line
                  x1={0}
                  x2={plotW}
                  y1={y(l.price)}
                  y2={y(l.price)}
                  stroke={lineColor}
                  strokeWidth={on ? 2 : isNearest3 ? 1.4 : 1}
                  strokeDasharray={on ? undefined : isNearest3 ? '5,3' : '3,3'}
                  opacity={selected === null || on ? 0.95 : 0.6}
                />
                {/* Axis Tag indicator */}
                {labelTag && (
                  <SvgText
                    x={plotW + 3}
                    y={y(l.price) + 3}
                    fontSize={8.5}
                    fontWeight="bold"
                    fill={lineColor}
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
            const pat = candlePatterns[i];
            const isHovered = hoverIdx === i;
            const isPinned = pinnedIdx === i;
            const isSelectedCandle = isHovered || isPinned;
            return (
              <React.Fragment key={k.date}>
                {/* Visual border wrapper for candles with pattern commentary to invite curiosity */}
                {pat && (
                  <Rect
                    x={x(i) - Math.max(bw / 2 + 3.5, 6)}
                    y={y(k.high) - 4}
                    width={Math.max(bw + 7, 12)}
                    height={Math.max(14, y(k.low) - y(k.high) + 8)}
                    rx={4}
                    fill={isSelectedCandle ? 'rgba(245, 158, 11, 0.25)' : 'rgba(245, 158, 11, 0.08)'}
                    stroke={isSelectedCandle ? '#F59E0B' : 'rgba(245, 158, 11, 0.65)'}
                    strokeWidth={isSelectedCandle ? 1.8 : 1}
                    strokeDasharray={isSelectedCandle ? undefined : '2,2'}
                  />
                )}
                {pat && (
                  <Rect
                    x={x(i) - (isPinned ? 3 : 2)}
                    y={y(k.high) - (isPinned ? 11 : 9)}
                    width={isPinned ? 6 : 4}
                    height={isPinned ? 6 : 4}
                    rx={isPinned ? 3 : 2}
                    fill={isSelectedCandle ? '#F59E0B' : 'rgba(245, 158, 11, 0.85)'}
                  />
                )}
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
                  borderColor: hoverPattern ? '#F59E0B' : c.border,
                  borderWidth: hoverPattern ? 1.4 : 1,
                  shadowColor: c.ink,
                  width: hoverPattern ? 245 : 180,
                  ...(hoverX > plotW * 0.52
                    ? { left: Math.max(8, hoverX - (hoverPattern ? 255 : 190)) }
                    : { left: Math.min(plotW - (hoverPattern ? 250 : 185), hoverX + 14) }),
                  top: Math.max(padT + (hoverPattern ? 52 : 4), Math.min(plotH - (hoverPattern ? 175 : 95), hoverY - 45)),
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

              {/* Candlestick Pattern in Tooltip with Tap-to-Pin Hint */}
              {hoverPattern && (
                <View style={{ marginTop: 5, paddingTop: 4, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                    <Text style={{ fontFamily: F.b, fontSize: 10.5, color: '#F59E0B' }}>
                      {hoverPattern.name}
                    </Text>
                    <View style={{ paddingHorizontal: 4, paddingVertical: 1, borderRadius: 3, backgroundColor: 'rgba(245, 158, 11, 0.15)' }}>
                      <Text style={{ fontFamily: F.b, fontSize: 8.5, color: '#F59E0B' }}>
                        {hoverPattern.category}
                      </Text>
                    </View>
                  </View>
                  <Text style={{ fontFamily: F.r, fontSize: 9.5, lineHeight: 12.5, color: c.foreground }}>
                    {hoverPattern.insight}
                  </Text>
                  <Text style={{ fontFamily: F.m, fontSize: 9, color: '#F59E0B', marginTop: 1 }}>
                    {pinnedIdx === hoverIdx ? '📌 Pinned · See full card below' : '💡 Click candle to pin & open link below'}
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      )}
    </View>

    {/* Persistent Candle Pattern Inspector Card (pinned or hovered) */}
      {activePattern && (
        <View
          testID="pattern-inspector-card"
          style={{
            backgroundColor: c.card,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: '#F59E0B',
            padding: 12,
            gap: 8,
            shadowColor: c.ink,
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.08,
            shadowRadius: 4,
            elevation: 2,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4, backgroundColor: 'rgba(245, 158, 11, 0.18)' }}>
                <Text style={{ fontFamily: F.b, fontSize: 11, color: '#F59E0B' }}>
                  {activePattern.name}
                </Text>
              </View>
              <Text style={{ fontFamily: F.s, fontSize: 11, color: c.mutedForeground }}>
                · {activePattern.category}
              </Text>
              {activeCandle && (
                <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                  · {activeCandle.date}
                </Text>
              )}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {pinnedIdx !== null ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Unpin pattern card"
                  onPress={() => setPinnedIdx(null)}
                  hitSlop={8}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 3,
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 5,
                    backgroundColor: c.secondary,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <Text style={{ fontFamily: F.s, fontSize: 10.5, color: c.foreground }}>📌 Pinned (✕ Unpin)</Text>
                </Pressable>
              ) : (
                <Text style={{ fontFamily: F.r, fontSize: 10, color: c.mutedForeground }}>
                  💡 Click candle to pin
                </Text>
              )}
            </View>
          </View>

          <View style={{ gap: 4 }}>
            <Text style={{ fontFamily: F.r, fontSize: 11.5, lineHeight: 16, color: c.foreground }}>
              <Text style={{ fontFamily: F.b, color: c.foreground }}>What it is: </Text>
              {activePattern.insight}
            </Text>
            <Text style={{ fontFamily: F.r, fontSize: 11.5, lineHeight: 16, color: c.foreground }}>
              <Text style={{ fontFamily: F.b, color: '#F59E0B' }}>Expected next: </Text>
              {activePattern.expectation}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`Learn more about ${activePattern.name} pattern on Investopedia`}
              onPress={() => {
                if (Platform.OS === 'web' && typeof window !== 'undefined') {
                  window.open(activePattern.url, '_blank', 'noopener,noreferrer');
                } else if (Linking && Linking.openURL) {
                  Linking.openURL(activePattern.url);
                }
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 6,
                backgroundColor: 'rgba(245, 158, 11, 0.15)',
                opacity: pressed ? 0.75 : 1,
              })}
            >
              <Text style={{ fontFamily: F.b, fontSize: 11.5, color: '#F59E0B' }}>
                Learn more about {activePattern.name} on Investopedia ↗
              </Text>
            </Pressable>
          </View>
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
