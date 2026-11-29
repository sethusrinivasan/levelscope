import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import type { PriceLevel, StockAnalysis } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { Card, F, fmt } from '@/components/ui';

export const LADDER_SIDE = 10;

/** Nearest N per side around the displayed price. Never mutates data.levels; keeps original indices. */
export function nearestLadder(levels: PriceLevel[], close: number, n = LADDER_SIDE) {
  const all = levels.map((l, i) => ({ l, i }));
  const res = all.filter((r) => r.l.kind === 'resistance').sort((a, b) => Math.abs(a.l.price - close) - Math.abs(b.l.price - close));
  const sup = all.filter((r) => r.l.kind === 'support').sort((a, b) => Math.abs(a.l.price - close) - Math.abs(b.l.price - close));
  return {
    above: res.slice(0, n).sort((a, b) => b.l.price - a.l.price),
    below: sup.slice(0, n).sort((a, b) => b.l.price - a.l.price),
    totalAbove: res.length, totalBelow: sup.length,
  };
}

function Dots({ n, color }: { n: number; color: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {[1, 2, 3, 4].map((i) => <View key={i} style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: i <= n ? color : c.border }} />)}
    </View>
  );
}

export function PriceLadder({ data, selected, onSelect }: { data: StockAnalysis; selected: number | null; onSelect: (i: number) => void }) {
  const c = useColors();
  const { above, below, totalAbove, totalBelow } = useMemo(() => nearestLadder(data.levels, data.price), [data.levels, data.price]);
  if (!data.levels.length) {
    return <Card><Text style={{ fontFamily: F.r, color: c.mutedForeground }}>No clustered levels were found for this symbol's history.</Text></Card>;
  }
  const shortage = [
    above.length < LADDER_SIDE ? `${above.length} resistance level${above.length === 1 ? '' : 's'} above` : null,
    below.length < LADDER_SIDE ? `${below.length} support level${below.length === 1 ? '' : 's'} below` : null,
  ].filter(Boolean);
  const Row = ({ l, i }: { l: PriceLevel; i: number }) => {
    const col = l.kind === 'support' ? c.support : c.resistance;
    const on = selected === i;
    return (
      <Pressable testID={`level-${i}`} accessibilityRole="button" accessibilityLabel={`${l.kind} at ${fmt(l.price)}, weight ${l.confluence} of 4, inspect`} onPress={() => onSelect(i)}
        style={({ pressed }) => [s.row, { borderColor: c.border, backgroundColor: on ? c.highlightSoft : pressed ? c.muted : 'transparent' }]}>
        <View style={{ width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: on ? c.highlight : col }} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: F.b, fontSize: 16, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(l.price)}</Text>
          <Text style={{ fontFamily: F.r, fontSize: 11.5, color: c.mutedForeground }}>{l.evidence.map((e) => e.label).slice(0, 3).join(' · ')}{l.evidence.length > 3 ? ` +${l.evidence.length - 3}` : ''}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4, flexShrink: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ fontFamily: F.s, fontSize: 11, color: c.foreground }}>W {l.confluence}/4</Text>
            <Dots n={l.confluence} color={col} />
          </View>
          <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground, fontVariant: ['tabular-nums'] }}>{l.touches} touches · {l.distancePercent > 0 ? '+' : ''}{fmt(l.distancePercent)}%</Text>
        </View>
      </Pressable>
    );
  };
  const Head = ({ text, col }: { text: string; col: string }) => (
    <Text style={{ fontFamily: F.s, fontSize: 10.5, letterSpacing: 1, color: col, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 }}>{text}</Text>
  );
  return (
    <View style={{ gap: 8 }}>
      <Text testID="ladder-counts" style={{ fontFamily: F.m, fontSize: 12, color: c.mutedForeground }}>
        Showing nearest {above.length} of {totalAbove} resistance above and {below.length} of {totalBelow} support below. The chart still shows all {data.levels.length}.
      </Text>
      {shortage.length > 0 && <Text testID="ladder-shortage" style={{ fontFamily: F.r, fontSize: 12, lineHeight: 17, color: c.mutedForeground }}>
        Only {shortage.join(' and ')} were found in the available history. No artificial levels are added.
      </Text>}
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <Head text={`RESISTANCE ABOVE · ${above.length}`} col={c.resistance} />
        {above.map((r) => <Row key={r.i} {...r} />)}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: c.ink }}>
          <Feather name="chevrons-right" size={14} color={c.highlight} />
          <Text style={{ fontFamily: F.s, fontSize: 12, color: c.primaryForeground, letterSpacing: 0.6 }}>LATEST DAILY CLOSE</Text>
          <Text style={{ marginLeft: 'auto', fontFamily: F.b, fontSize: 14, color: c.primaryForeground, fontVariant: ['tabular-nums'] }}>{fmt(data.price)}</Text>
        </View>
        <Head text={`SUPPORT BELOW · ${below.length}`} col={c.support} />
        {below.map((r) => <Row key={r.i} {...r} />)}
      </Card>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
});
