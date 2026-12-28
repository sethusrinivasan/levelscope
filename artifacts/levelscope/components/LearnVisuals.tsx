import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useColors } from '@/hooks/useColors';
import { F } from '@/components/ui';

type Palette = ReturnType<typeof useColors>;

function Caption({ text, c }: { text: string; c: Palette }) {
  return (
    <Text style={{ fontFamily: F.r, fontSize: 11, lineHeight: 15, color: c.mutedForeground }}>
      {text}
    </Text>
  );
}

function LegendItem({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  const c = useColors();
  return (
    <View style={styles.legendItem}>
      <View
        style={{
          width: 12,
          height: dashed ? 0 : 3,
          borderRadius: 2,
          backgroundColor: dashed ? 'transparent' : color,
          borderTopWidth: dashed ? 1.5 : 0,
          borderStyle: dashed ? 'dashed' : 'solid',
          borderColor: color,
        }}
      />
      <Text style={{ fontFamily: F.m, fontSize: 10.5, color: c.mutedForeground }}>{label}</Text>
    </View>
  );
}

function VisualShell({
  title,
  caption,
  legend,
  children,
}: {
  title: string;
  caption?: string;
  legend?: React.ReactNode;
  children: React.ReactNode;
}) {
  const c = useColors();
  return (
    <View style={[styles.shell, { backgroundColor: c.background, borderColor: c.border }]}>
      <View style={styles.shellHeader}>
        <Text style={{ fontFamily: F.s, fontSize: 10.5, letterSpacing: 0.6, color: c.mutedForeground, textTransform: 'uppercase' }}>
          {title}
        </Text>
        {legend && <View style={styles.legendRow}>{legend}</View>}
      </View>
      <View style={{ width: '100%' }}>{children}</View>
      {caption && <Caption text={caption} c={c} />}
    </View>
  );
}

/** 01 · 5-bar Swing High confirmation + 2 trailing unconfirmed bars (AAPL Jun 2026). */
function SwingDiagram() {
  const c = useColors();
  const W = 320;
  const H = 148;
  const bars = [
    { lbl: '06-04', h: 313.54, l: 306.8, o: 308.4, cl: 312.6, state: 'neighbor' as const },
    { lbl: '06-05', h: 315.17, l: 309.2, o: 312.2, cl: 314.1, state: 'neighbor' as const },
    { lbl: '06-08', h: 317.4, l: 305.5, o: 314.0, cl: 306.8, state: 'swing' as const },
    { lbl: '06-09', h: 300.75, l: 294.2, o: 300.1, cl: 295.4, state: 'neighbor' as const },
    { lbl: '06-10', h: 294.75, l: 287.38, o: 294.0, cl: 289.2, state: 'neighbor' as const },
    { lbl: 'i-1', h: 288.37, l: 279.85, o: 286.73, cl: 281.74, state: 'pending' as const },
    { lbl: 'Last', h: 289.94, l: 280.7, o: 281.17, cl: 289.36, state: 'pending' as const },
  ];
  const minP = 276;
  const maxP = 323;
  const y = (p: number) => 22 + ((maxP - p) / (maxP - minP)) * 96;
  const x = (i: number) => 30 + i * 42;

  return (
    <VisualShell
      title="Visual · 5-bar swing overlay"
      legend={
        <>
          <LegendItem color={c.resistance} label="Swing high" dashed />
          <LegendItem color={c.mutedForeground} label="Unconfirmed" />
        </>
      }
      caption="A swing high stands strictly above the 2 candles on both sides. The final 2 bars cannot yet be confirmed."
    >
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {/* Pending zone shading */}
        <Rect x={x(5) - 18} y={14} width={80} height={110} rx={6} fill={c.secondary} opacity={0.75} />
        <SvgText x={x(5.5)} y={26} fontSize={8.5} fill={c.mutedForeground} textAnchor="middle" fontWeight="600">
          Pending (2)
        </SvgText>

        {/* Horizontal swing line */}
        <Line x1={12} y1={y(317.4)} x2={W - 10} y2={y(317.4)} stroke={c.resistance} strokeWidth={1.3} strokeDasharray="4,3" />
        <SvgText x={W - 12} y={y(317.4) - 4} fontSize={8.5} fill={c.resistance} textAnchor="end" fontWeight="700">
          $317.40
        </SvgText>

        {/* 5-bar comparison bracket */}
        <Path
          d={`M ${x(0) - 10} 126 L ${x(0) - 10} 131 L ${x(4) + 10} 131 L ${x(4) + 10} 126`}
          stroke={c.primary}
          strokeWidth={1.2}
          fill="none"
        />
        <SvgText x={x(2)} y={142} fontSize={8.5} fill={c.primary} textAnchor="middle" fontWeight="600">
          5-bar window (i-2 .. i+2)
        </SvgText>

        {/* Candlesticks */}
        {bars.map((b, i) => {
          const cx = x(i);
          const up = b.cl >= b.o;
          const color =
            b.state === 'pending'
              ? c.mutedForeground
              : b.state === 'swing'
                ? c.resistance
                : up
                  ? c.support
                  : c.ink;
          const top = Math.min(y(b.o), y(b.cl));
          const bot = Math.max(y(b.o), y(b.cl));
          const bh = Math.max(3, bot - top);
          return (
            <React.Fragment key={b.lbl}>
              <Line x1={cx} y1={y(b.h)} x2={cx} y2={y(b.l)} stroke={color} strokeWidth={1.4} opacity={b.state === 'pending' ? 0.55 : 0.9} />
              <Rect
                x={cx - 6}
                y={top}
                width={12}
                height={bh}
                rx={1.5}
                fill={up ? color : color}
                fillOpacity={b.state === 'pending' ? 0.35 : 0.9}
              />
              {b.state === 'swing' && (
                <>
                  <Circle cx={cx} cy={y(b.h)} r={5.5} fill="none" stroke={c.resistance} strokeWidth={1.6} />
                  <SvgText x={cx} y={y(b.h) - 9} fontSize={8.5} fill={c.resistance} textAnchor="middle" fontWeight="700">
                    ✓ High
                  </SvgText>
                </>
              )}
              <SvgText x={cx} y={122} fontSize={8} fill={c.mutedForeground} textAnchor="middle">
                {b.lbl}
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </VisualShell>
  );
}

/** 02 · Prior-day candle projected into symmetric classic floor pivots (AAPL 2026-06-29 -> 06-30). */
function FloorPivotDiagram() {
  const c = useColors();
  const W = 320;
  const H = 152;
  const minP = 272;
  const maxP = 295;
  const y = (p: number) => 16 + ((maxP - p) / (maxP - minP)) * 120;

  const levels = [
    { lbl: 'R2', p: 291.84, col: c.resistance },
    { lbl: 'R1', p: 286.79, col: c.resistance },
    { lbl: 'P', p: 283.32, col: c.highlight },
    { lbl: 'S1', p: 278.27, col: c.support },
    { lbl: 'S2', p: 274.8, col: c.support },
  ];

  return (
    <VisualShell
      title="Visual · Prior candle → pivot ladder"
      legend={
        <>
          <LegendItem color={c.resistance} label="R1/R2" />
          <LegendItem color={c.highlight} label="Pivot P" />
          <LegendItem color={c.support} label="S1/S2" />
        </>
      }
      caption="Only the previous completed candle (AAPL 2026-06-29, range $8.52) creates the symmetric grid for the next session."
    >
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {/* Resistance & support shaded bands */}
        <Rect x={122} y={y(291.84)} width={186} height={y(283.32) - y(291.84)} fill={c.resistanceSoft} opacity={0.65} />
        <Rect x={122} y={y(283.32)} width={186} height={y(274.8) - y(283.32)} fill={c.supportSoft} opacity={0.65} />

        {/* Divider */}
        <Line x1={116} y1={10} x2={116} y2={140} stroke={c.border} strokeWidth={1} strokeDasharray="3,3" />
        <SvgText x={58} y={13} fontSize={8.5} fill={c.mutedForeground} textAnchor="middle" fontWeight="600">
          Prior day (06-29)
        </SvgText>
        <SvgText x={215} y={13} fontSize={8.5} fill={c.mutedForeground} textAnchor="middle" fontWeight="600">
          Next-session pivots
        </SvgText>

        {/* Prior candle */}
        <Line x1={62} y1={y(288.37)} x2={62} y2={y(279.85)} stroke={c.ink} strokeWidth={1.8} />
        <Rect x={51} y={y(286.73)} width={22} height={y(281.74) - y(286.73)} rx={2} fill={c.ink} />
        <SvgText x={46} y={y(288.37) + 3} fontSize={8} fill={c.foreground} textAnchor="end">H 288.37</SvgText>
        <SvgText x={46} y={y(281.74) + 3} fontSize={8} fill={c.foreground} textAnchor="end">C 281.74</SvgText>
        <SvgText x={46} y={y(279.85) + 3} fontSize={8} fill={c.foreground} textAnchor="end">L 279.85</SvgText>

        {/* Range bracket H-L */}
        <Path
          d={`M 82 ${y(288.37)} L 88 ${y(288.37)} L 88 ${y(279.85)} L 82 ${y(279.85)}`}
          stroke={c.primary}
          strokeWidth={1.2}
          fill="none"
        />
        <SvgText x={92} y={y(284.1) + 3} fontSize={7.5} fill={c.primary} fontWeight="600">$8.52</SvgText>

        {/* Connector arrow */}
        <Line x1={108} y1={y(283.32)} x2={122} y2={y(283.32)} stroke={c.highlight} strokeWidth={1.4} strokeDasharray="2,2" />

        {/* Projected levels */}
        {levels.map((lv) => (
          <React.Fragment key={lv.lbl}>
            <Line
              x1={122}
              y1={y(lv.p)}
              x2={308}
              y2={y(lv.p)}
              stroke={lv.col}
              strokeWidth={lv.lbl === 'P' ? 1.8 : 1.2}
              strokeDasharray={lv.lbl === 'P' ? undefined : '4,2'}
            />
            <SvgText x={128} y={y(lv.p) - 3} fontSize={8.5} fill={lv.col} fontWeight="700">
              {lv.lbl}
            </SvgText>
            <SvgText x={304} y={y(lv.p) - 3} fontSize={8.5} fill={c.foreground} textAnchor="end" fontWeight="600">
              ${lv.p.toFixed(2)}
            </SvgText>
          </React.Fragment>
        ))}
      </Svg>
    </VisualShell>
  );
}

/** 03 · 126-session Fibonacci retracement ladder with price path overlay (AAPL). */
function FibonacciDiagram() {
  const c = useColors();
  const W = 320;
  const H = 166;
  const low = 243.42;
  const high = 317.4;
  const y = (p: number) => 16 + ((high - p) / (high - low)) * 134;

  const fibs = [
    { r: '0.0%', p: 317.4 },
    { r: '23.6%', p: 299.94 },
    { r: '38.2%', p: 289.14 },
    { r: '50.0%', p: 280.41 },
    { r: '61.8%', p: 271.68 },
    { r: '78.6%', p: 259.25 },
    { r: '100%', p: 243.42 },
  ];

  const pathPts = [
    [16, 266], [38, 255], [58, 243.42], [86, 262], [110, 276],
    [136, 268], [160, 294], [182, 286], [204, 317.4], [228, 287.38],
  ];
  const d = pathPts.map(([px, pp], i) => `${i === 0 ? 'M' : 'L'} ${px} ${y(pp)}`).join(' ');

  return (
    <VisualShell
      title="Visual · 126-session range ladder"
      legend={
        <>
          <LegendItem color={c.primary} label="Price path" />
          <LegendItem color={c.highlight} label="38.2–61.8% pocket" />
        </>
      }
      caption="Horizontal rungs divide the 6-month high–low span ($73.98) into fixed ratios — a ruler, not a forecast."
    >
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {/* Golden pocket band */}
        <Rect x={10} y={y(289.14)} width={242} height={y(271.68) - y(289.14)} fill={c.highlightSoft} opacity={0.8} />

        {/* Fib lines */}
        {fibs.map((f) => {
          const core = f.r === '38.2%' || f.r === '50.0%' || f.r === '61.8%';
          return (
            <React.Fragment key={f.r}>
              <Line
                x1={10}
                y1={y(f.p)}
                x2={252}
                y2={y(f.p)}
                stroke={core ? c.highlight : c.border}
                strokeWidth={core ? 1.2 : 1}
                strokeDasharray={f.r === '0.0%' || f.r === '100%' ? undefined : '4,3'}
              />
              <SvgText x={256} y={y(f.p) + 3} fontSize={8} fill={core ? c.foreground : c.mutedForeground} fontWeight={core ? '700' : '500'}>
                {f.r}
              </SvgText>
              <SvgText x={314} y={y(f.p) + 3} fontSize={8} fill={c.mutedForeground} textAnchor="end">
                ${f.p.toFixed(0)}
              </SvgText>
            </React.Fragment>
          );
        })}

        {/* Stylized 126-session path */}
        <Path d={d} stroke={c.primary} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <Circle cx={58} cy={y(243.42)} r={3.5} fill={c.support} />
        <Circle cx={204} cy={y(317.4)} r={3.5} fill={c.resistance} />
        <Circle cx={228} cy={y(287.38)} r={3.5} fill={c.primary} />
      </Svg>
    </VisualShell>
  );
}

/** 04 · EMA20 / EMA50 / EMA200 speed overlay + alpha decay hint. */
function EmaDiagram() {
  const c = useColors();
  const W = 320;
  const H = 152;
  const minP = 258;
  const maxP = 320;
  const y = (p: number) => 16 + ((maxP - p) / (maxP - minP)) * 102;
  const x = (i: number) => 16 + i * 28.5;

  const close = [272, 278, 274, 286, 294, 305, 315, 311, 298, 281.7, 289.4];
  const ema20 = [271, 272.5, 273, 275.5, 280, 286, 293, 296.5, 296, 293.1, 292.8];
  const ema50 = [268, 269, 270, 272, 274.5, 278, 283, 286.5, 288.8, 289.7, 289.7];
  const ema200 = [261, 261.8, 262.6, 263.4, 264.2, 265, 265.9, 266.7, 267.5, 268.4, 268.6];

  const toPath = (arr: number[]) => arr.map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(v)}`).join(' ');

  return (
    <VisualShell
      title="Visual · Moving average overlays"
      legend={
        <>
          <LegendItem color={c.ema20} label="EMA20 (α=9.5%)" />
          <LegendItem color={c.ema50} label="EMA50 (α=3.9%)" />
          <LegendItem color={c.ema200} label="EMA200 (α=1.0%)" />
        </>
      }
      caption="Shorter EMAs hug price closely; longer EMAs smooth out swings and react more slowly."
    >
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {[270, 290, 310].map((g) => (
          <React.Fragment key={g}>
            <Line x1={12} y1={y(g)} x2={W - 12} y2={y(g)} stroke={c.grid} strokeWidth={1} />
            <SvgText x={14} y={y(g) - 2} fontSize={7.5} fill={c.mutedForeground}>${g}</SvgText>
          </React.Fragment>
        ))}

        {/* Raw price line */}
        <Path d={toPath(close)} stroke={c.ink} strokeWidth={1.6} strokeOpacity={0.45} fill="none" strokeLinejoin="round" />
        {/* EMA overlays */}
        <Path d={toPath(ema200)} stroke={c.ema200} strokeWidth={2} fill="none" strokeLinecap="round" />
        <Path d={toPath(ema50)} stroke={c.ema50} strokeWidth={2} fill="none" strokeLinecap="round" />
        <Path d={toPath(ema20)} stroke={c.ema20} strokeWidth={2.2} fill="none" strokeLinecap="round" />

        {/* Cutoff dots */}
        <Circle cx={x(10)} cy={y(292.8)} r={3} fill={c.ema20} />
        <Circle cx={x(10)} cy={y(289.7)} r={3} fill={c.ema50} />
        <Circle cx={x(10)} cy={y(268.6)} r={3} fill={c.ema200} />

        {/* Bottom reactivity bars */}
        <SvgText x={16} y={136} fontSize={8} fill={c.mutedForeground} fontWeight="600">
          Weight on today’s close:
        </SvgText>
        <Rect x={128} y={129} width={52} height={8} rx={3} fill={c.ema20} />
        <SvgText x={184} y={136} fontSize={7.5} fill={c.foreground}>20d</SvgText>
        <Rect x={208} y={129} width={22} height={8} rx={3} fill={c.ema50} />
        <SvgText x={234} y={136} fontSize={7.5} fill={c.foreground}>50d</SvgText>
        <Rect x={258} y={129} width={6} height={8} rx={2} fill={c.ema200} />
        <SvgText x={268} y={136} fontSize={7.5} fill={c.foreground}>200d</SvgText>
      </Svg>
    </VisualShell>
  );
}

/** 05 · RSI 14 oscillator with 30/50/70 reference bands & AAPL cutoff dot. */
function RsiDiagram() {
  const c = useColors();
  const W = 320;
  const H = 140;
  const y = (r: number) => 14 + ((100 - r) / 100) * 108;
  const x = (i: number) => 24 + i * 24.5;
  const pts = [36, 26, 38, 49, 58, 66, 76, 71, 56, 44, 41, 46.91];
  const d = pts.map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(v)}`).join(' ');

  return (
    <VisualShell
      title="Visual · RSI 14 oscillator (0–100)"
      legend={
        <>
          <LegendItem color={c.resistance} label=">70 Overbought" />
          <LegendItem color={c.support} label="<30 Oversold" />
        </>
      }
      caption="Wilder’s smoothing maps average gains vs. losses to a 0–100 gauge. AAPL ended 2026-06-30 at 46.91 (balanced)."
    >
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        <Rect x={22} y={y(100)} width={W - 34} height={y(70) - y(100)} fill={c.resistanceSoft} opacity={0.8} />
        <Rect x={22} y={y(30)} width={W - 34} height={y(0) - y(30)} fill={c.supportSoft} opacity={0.8} />

        {[100, 70, 50, 30, 0].map((v) => (
          <React.Fragment key={v}>
            <Line
              x1={22}
              y1={y(v)}
              x2={W - 12}
              y2={y(v)}
              stroke={v === 70 ? c.resistance : v === 30 ? c.support : v === 50 ? c.highlight : c.border}
              strokeWidth={v === 50 || v === 70 || v === 30 ? 1 : 0.8}
              strokeDasharray={v === 50 ? '4,3' : undefined}
              opacity={0.7}
            />
            <SvgText x={18} y={y(v) + 3} fontSize={7.5} fill={c.mutedForeground} textAnchor="end">{v}</SvgText>
          </React.Fragment>
        ))}

        <Path d={d} stroke={c.primary} strokeWidth={2.2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <Circle cx={x(11)} cy={y(46.91)} r={4.5} fill={c.highlight} stroke={c.card} strokeWidth={1.5} />
        <Rect x={x(11) - 66} y={y(46.91) + 7} width={72} height={18} rx={5} fill={c.ink} />
        <SvgText x={x(11) - 30} y={y(46.91) + 19} fontSize={8.5} fill={c.primaryForeground} textAnchor="middle" fontWeight="700">
          46.91 · Neutral
        </SvgText>
      </Svg>
    </VisualShell>
  );
}

/** 06 · Tolerance floor + no-chain clustering wall (AAPL R1 vs blocked EMA20). */
function ClusteringDiagram() {
  const c = useColors();
  const W = 320;
  const H = 148;
  const minP = 287.8;
  const maxP = 293.8;
  const x = (p: number) => 18 + ((p - minP) / (maxP - minP)) * (W - 36);

  const members = [
    { lbl: 'Swing', p: 288.62, y: 74, col: c.ink },
    { lbl: 'Fib', p: 289.14, y: 54, col: c.highlight },
    { lbl: 'EMA50', p: 289.67, y: 74, col: c.ema50 },
    { lbl: 'R2', p: 291.84, y: 54, col: c.resistance },
  ];

  return (
    <VisualShell
      title="Visual · No-chain clustering (AAPL R1)"
      legend={
        <>
          <LegendItem color={c.primary} label="Mean $289.82" dashed />
          <LegendItem color={c.resistance} label="Blocked" />
        </>
      }
      caption="Tolerance = max(0.5% price $1.45, 0.5×ATR14 $4.13) = $4.13. EMA20 ($292.77) misses the cluster minimum by just $0.02."
    >
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {/* Top tolerance comparison bars */}
        <SvgText x={16} y={16} fontSize={8} fill={c.mutedForeground} fontWeight="600">0.5% × price ($1.45)</SvgText>
        <Rect x={122} y={9} width={52} height={8} rx={3} fill={c.border} />
        <SvgText x={16} y={30} fontSize={8} fill={c.foreground} fontWeight="700">0.5 × ATR14 ($4.13) ✓</SvgText>
        <Rect x={122} y={23} width={148} height={8} rx={3} fill={c.primary} />

        {/* Allowed zone box [288.62, 292.75] */}
        <Rect x={x(288.62)} y={42} width={x(292.75) - x(288.62)} height={54} rx={6} fill={c.supportSoft} opacity={0.8} />
        {/* Hard wall at zoneMin + tolerance */}
        <Line x1={x(292.75)} y1={40} x2={x(292.75)} y2={100} stroke={c.resistance} strokeWidth={1.8} />
        <SvgText x={x(292.75)} y={110} fontSize={7.5} fill={c.resistance} textAnchor="middle" fontWeight="700">
          Wall $292.75
        </SvgText>

        {/* Cluster mean */}
        <Line x1={x(289.82)} y1={42} x2={x(289.82)} y2={98} stroke={c.primary} strokeWidth={1.6} strokeDasharray="3,2" />
        <SvgText x={x(289.82)} y={110} fontSize={7.5} fill={c.primary} textAnchor="middle" fontWeight="700">
          Mean $289.82
        </SvgText>

        {/* Price axis */}
        <Line x1={16} y1={96} x2={W - 16} y2={96} stroke={c.border} strokeWidth={1.2} />
        {[288, 289, 290, 291, 292, 293].map((t) => (
          <SvgText key={t} x={x(t)} y={128} fontSize={7.5} fill={c.mutedForeground} textAnchor="middle">
            ${t}
          </SvgText>
        ))}

        {/* Cluster member dots */}
        {members.map((m) => (
          <React.Fragment key={m.lbl}>
            <Line x1={x(m.p)} y1={m.y} x2={x(m.p)} y2={96} stroke={m.col} strokeWidth={1} strokeOpacity={0.5} />
            <Circle cx={x(m.p)} cy={m.y} r={4} fill={m.col} />
            <SvgText x={x(m.p)} y={m.y - 7} fontSize={7.5} fill={c.foreground} textAnchor="middle" fontWeight="600">
              {m.lbl}
            </SvgText>
          </React.Fragment>
        ))}

        {/* Blocked EMA20 dot */}
        <Circle cx={x(292.77)} cy={64} r={4.5} fill={c.card} stroke={c.resistance} strokeWidth={2} />
        <SvgText x={x(292.77) + 4} y={54} fontSize={7.5} fill={c.resistance} textAnchor="middle" fontWeight="700">
          EMA20
        </SvgText>
        <SvgText x={x(292.77) + 2} y={80} fontSize={7} fill={c.resistance} textAnchor="middle">
          +$4.15 ✕
        </SvgText>

        <SvgText x={x(288.62)} y={142} fontSize={7.5} fill={c.mutedForeground} textAnchor="start">
          anchor min = $288.62 (+$4.13 limit)
        </SvgText>
      </Svg>
    </VisualShell>
  );
}

/** 07 · Zone overlap touches vs unique indicator family Weight (1..4). */
function WeightTouchDiagram() {
  const c = useColors();
  const W = 320;
  const H = 138;
  const bandTop = 44;
  const bandH = 34;

  const candles = [
    { x: 24, h: 102, l: 118, touch: false },
    { x: 52, h: 70, l: 108, touch: true },
    { x: 80, h: 52, l: 92, touch: true },
    { x: 108, h: 20, l: 38, touch: false },
    { x: 136, h: 48, l: 84, touch: true },
    { x: 164, h: 36, l: 68, touch: true },
    { x: 192, h: 86, l: 110, touch: false },
    { x: 220, h: 58, l: 96, touch: true },
    { x: 248, h: 18, l: 34, touch: false },
    { x: 276, h: 40, l: 74, touch: true },
  ];

  const families = [
    { label: 'Swing', active: true, col: c.ink },
    { label: 'Fib', active: false, col: c.highlight },
    { label: 'EMA', active: true, col: c.ema20 },
    { label: 'Pivot', active: false, col: c.resistance },
  ];

  return (
    <VisualShell
      title="Visual · Overlap touches vs. family weight"
      caption="Touches count every candle whose high–low wick enters the shaded band [zoneLow − tol/2, zoneHigh + tol/2]. Weight counts unique families (max 4)."
    >
      <View style={{ gap: 8 }}>
        <Svg width="100%" height={H - 22} viewBox={`0 0 ${W} 116`}>
          <Rect x={10} y={bandTop} width={W - 20} height={bandH} rx={4} fill={c.highlightSoft} opacity={0.85} />
          <Line x1={10} y1={bandTop + bandH / 2} x2={W - 10} y2={bandTop + bandH / 2} stroke={c.highlight} strokeWidth={1.3} strokeDasharray="4,3" />
          <SvgText x={W - 14} y={bandTop - 4} fontSize={7.5} fill={c.mutedForeground} textAnchor="end">
            Touch band (± tol/2)
          </SvgText>

          {candles.map((cd, i) => {
            const col = cd.touch ? c.primary : c.mutedForeground;
            return (
              <React.Fragment key={i}>
                <Line x1={cd.x} y1={cd.h} x2={cd.x} y2={cd.l} stroke={col} strokeWidth={cd.touch ? 2.4 : 1.4} opacity={cd.touch ? 1 : 0.45} />
                <Rect x={cd.x - 4} y={cd.h + 5} width={8} height={Math.max(5, (cd.l - cd.h) * 0.45)} rx={1.5} fill={col} opacity={cd.touch ? 0.9 : 0.35} />
                {cd.touch && <Circle cx={cd.x} cy={bandTop + bandH / 2} r={3} fill={c.highlight} />}
              </React.Fragment>
            );
          })}
        </Svg>
        <View style={styles.familyRow}>
          <Text style={{ fontFamily: F.s, fontSize: 10.5, color: c.foreground }}>Example Weight 2/4:</Text>
          {families.map((fam) => (
            <View
              key={fam.label}
              style={[
                styles.familyChip,
                {
                  backgroundColor: fam.active ? fam.col : 'transparent',
                  borderColor: fam.active ? fam.col : c.border,
                },
              ]}
            >
              <Text style={{ fontFamily: F.m, fontSize: 10, color: fam.active ? c.primaryForeground : c.mutedForeground }}>
                {fam.active ? '✓ ' : ''}{fam.label}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </VisualShell>
  );
}

/** 08 · Bullish vs Mixed vs Bearish EMA ordering stacks. */
function TrendDiagram() {
  const c = useColors();
  const cards = [
    {
      name: 'Bullish',
      badge: c.support,
      bg: c.supportSoft,
      order: [
        { k: 'Close', col: c.ink },
        { k: 'EMA20', col: c.ema20 },
        { k: 'EMA50', col: c.ema50 },
        { k: 'EMA200', col: c.ema200 },
      ],
      note: 'Aligned up',
    },
    {
      name: 'Mixed',
      badge: c.highlight,
      bg: c.highlightSoft,
      order: [
        { k: 'EMA20', col: c.ema20 },
        { k: 'EMA50', col: c.ema50 },
        { k: 'Close', col: c.ink },
        { k: 'EMA200', col: c.ema200 },
      ],
      note: 'AAPL 06-30',
    },
    {
      name: 'Bearish',
      badge: c.resistance,
      bg: c.resistanceSoft,
      order: [
        { k: 'EMA200', col: c.ema200 },
        { k: 'EMA50', col: c.ema50 },
        { k: 'EMA20', col: c.ema20 },
        { k: 'Close', col: c.ink },
      ],
      note: 'Aligned down',
    },
  ];

  return (
    <VisualShell
      title="Visual · EMA stack alignment rules"
      caption="With ≥200 completed bars, strict top-to-bottom ordering sets Bullish or Bearish. Any crossover or tangle is labeled Mixed."
    >
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {cards.map((card) => (
          <View key={card.name} style={[styles.trendCard, { backgroundColor: card.bg, borderColor: c.border }]}>
            <Text style={{ fontFamily: F.b, fontSize: 11.5, color: card.badge }}>{card.name}</Text>
            <View style={{ gap: 4, width: '100%', marginVertical: 4 }}>
              {card.order.map((item) => (
                <View key={item.k} style={[styles.stackBar, { backgroundColor: item.col }]}>
                  <Text style={{ fontFamily: F.m, fontSize: 9.5, color: c.primaryForeground, textAlign: 'center' }}>
                    {item.k}
                  </Text>
                </View>
              ))}
            </View>
            <Text style={{ fontFamily: F.r, fontSize: 9.5, color: c.mutedForeground }}>{card.note}</Text>
          </View>
        ))}
      </View>
    </VisualShell>
  );
}

export function LessonVisual({ lesson }: { lesson: string }) {
  switch (lesson) {
    case '01': return <SwingDiagram />;
    case '02': return <FloorPivotDiagram />;
    case '03': return <FibonacciDiagram />;
    case '04': return <EmaDiagram />;
    case '05': return <RsiDiagram />;
    case '06': return <ClusteringDiagram />;
    case '07': return <WeightTouchDiagram />;
    case '08': return <TrendDiagram />;
    default: return null;
  }
}

/** Visual horizontal bar chart of the worked AAPL ladder around $289.36 close. */
export function WorkedLadderChart() {
  const c = useColors();
  const W = 320;
  const H = 192;
  const minP = 262;
  const maxP = 321;
  const y = (p: number) => 12 + ((maxP - p) / (maxP - minP)) * 168;

  const zones = [
    { side: 'R5', p: 317.25, w: 2 },
    { side: 'R4', p: 305.02, w: 1 },
    { side: 'R3', p: 301.85, w: 2 },
    { side: 'R2', p: 293.84, w: 2 },
    { side: 'R1', p: 289.82, w: 4 },
    { side: 'S1', p: 286.18, w: 2 },
    { side: 'S2', p: 280.05, w: 3 },
    { side: 'S3', p: 275.81, w: 2 },
    { side: 'S4', p: 270.98, w: 2 },
    { side: 'S5', p: 266.28, w: 2 },
  ];

  return (
    <VisualShell
      title="Visual · Zone ladder map (bar width = weight)"
      legend={
        <>
          <LegendItem color={c.resistance} label="Resistance" />
          <LegendItem color={c.support} label="Support" />
          <LegendItem color={c.ink} label="Close $289.36" dashed />
        </>
      }
      caption="Notice the wide empty gap above $317.25 and how tightly R1 ($289.82, w=4/4) sits above the cutoff close."
    >
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        <Line x1={38} y1={y(289.36)} x2={W - 10} y2={y(289.36)} stroke={c.ink} strokeWidth={1.3} strokeDasharray="3,3" />
        <SvgText x={W - 10} y={y(289.36) + 10} fontSize={7.5} fill={c.ink} textAnchor="end" fontWeight="700">
          Close $289.36
        </SvgText>

        {zones.map((z) => {
          const isR = z.side.startsWith('R');
          const barW = 46 + z.w * 36;
          const col = isR ? c.resistance : c.support;
          const cy = y(z.p);
          return (
            <React.Fragment key={z.side}>
              <SvgText x={32} y={cy + 3} fontSize={8} fill={col} textAnchor="end" fontWeight="700">
                {z.side}
              </SvgText>
              <Rect x={38} y={cy - 4.5} width={barW} height={9} rx={3} fill={col} fillOpacity={z.w === 4 ? 0.92 : 0.65} />
              <SvgText x={44 + barW} y={cy + 3} fontSize={7.5} fill={c.foreground} fontWeight={z.w === 4 ? '700' : '500'}>
                ${z.p.toFixed(2)} (w={z.w})
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </VisualShell>
  );
}

/** Out-of-sample AAPL trajectory (2026-07-01 -> 2026-12-18) overlaid on cutoff zones. */
export function BacktestDiagram() {
  const c = useColors();
  const W = 320;
  const H = 178;
  const minP = 282;
  const maxP = 366;
  const y = (p: number) => 16 + ((maxP - p) / (maxP - minP)) * 140;

  const zones = [
    { lbl: 'R5', p: 317.25, col: c.resistance },
    { lbl: 'R4', p: 305.02, col: c.resistance },
    { lbl: 'R3', p: 301.85, col: c.resistance },
    { lbl: 'R1', p: 289.82, col: c.highlight },
    { lbl: 'S1', p: 286.18, col: c.support },
  ];

  // Key verified milestone path points across 120 sessions
  const pathPts: [number, number, string?][] = [
    [20, 289.36, 'Cut'],
    [32, 294.38],
    [48, 308.63],
    [72, 316.9],
    [94, 323.5],
    [118, 328.4],
    [136, 300.57, '08-12'],
    [164, 316.85],
    [194, 336.0],
    [232, 360.83, 'Peak'],
    [262, 342.0],
    [282, 337.76, 'End'],
  ];
  const d = pathPts.map(([px, pp], i) => `${i === 0 ? 'M' : 'L'} ${px} ${y(pp)}`).join(' ');

  return (
    <VisualShell
      title="Visual · Price vs. static cutoff zones"
      legend={
        <>
          <LegendItem color={c.primary} label="Actual path" />
          <LegendItem color={c.resistance} label="Cutoff R-zones" dashed />
        </>
      }
      caption="After clearing R5 ($317.25), price entered unmapped territory (+13.7% to $360.83). Old R3/R4 flipped into August support."
    >
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {/* Price-discovery blind spot above R5 */}
        <Rect x={16} y={y(366)} width={W - 30} height={y(317.25) - y(366)} fill={c.resistanceSoft} opacity={0.42} />
        <SvgText x={22} y={y(356)} fontSize={7.5} fill={c.resistance} fontWeight="700">
          Price-discovery blind spot (&gt; R5)
        </SvgText>

        {/* Static cutoff horizontal zone overlays */}
        {zones.map((z) => (
          <React.Fragment key={z.lbl}>
            <Line x1={16} y1={y(z.p)} x2={W - 14} y2={y(z.p)} stroke={z.col} strokeWidth={1} strokeDasharray="4,3" opacity={0.85} />
            <SvgText x={W - 14} y={y(z.p) - 2} fontSize={7.5} fill={z.col} textAnchor="end" fontWeight="700">
              {z.lbl} ${z.p.toFixed(0)}
            </SvgText>
          </React.Fragment>
        ))}

        {/* Forward price trajectory */}
        <Path d={d} stroke={c.primary} strokeWidth={2.2} fill="none" strokeLinejoin="round" strokeLinecap="round" />

        {/* Key anchor callouts */}
        <Circle cx={20} cy={y(289.36)} r={3.2} fill={c.highlight} />
        <Circle cx={136} cy={y(300.57)} r={3.2} fill={c.support} />
        <SvgText x={136} y={y(300.57) + 12} fontSize={7.5} fill={c.support} textAnchor="middle" fontWeight="700">
          $300.57 (R3 hold)
        </SvgText>
        <Circle cx={232} cy={y(360.83)} r={3.5} fill={c.resistance} />
        <SvgText x={232} y={y(360.83) - 6} fontSize={7.5} fill={c.resistance} textAnchor="middle" fontWeight="700">
          Peak $360.83
        </SvgText>
        <Circle cx={282} cy={y(337.76)} r={3.5} fill={c.primary} />
        <SvgText x={282} y={y(337.76) - 6} fontSize={7.5} fill={c.primary} textAnchor="middle" fontWeight="700">
          $337.76
        </SvgText>

        {/* Bottom time labels */}
        <SvgText x={20} y={170} fontSize={7.5} fill={c.mutedForeground}>Jul 1</SvgText>
        <SvgText x={136} y={170} fontSize={7.5} fill={c.mutedForeground} textAnchor="middle">Aug 12</SvgText>
        <SvgText x={282} y={170} fontSize={7.5} fill={c.mutedForeground} textAnchor="end">Dec 18</SvgText>
      </Svg>
    </VisualShell>
  );
}

const styles = StyleSheet.create({
  shell: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 10,
    gap: 6,
  },
  shellHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  familyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  familyChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  trendCard: {
    flex: 1,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 7,
    alignItems: 'center',
    gap: 2,
  },
  stackBar: {
    borderRadius: 4,
    paddingVertical: 2.5,
    paddingHorizontal: 3,
  },
});
