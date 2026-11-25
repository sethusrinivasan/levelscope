import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useGetStockAnalysis, getGetStockAnalysisQueryKey } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { Card, Disclaimer, Eyebrow, F, FadeIn, Pulse, fmt, tap } from '@/components/ui';
import { DataFreshness } from '@/components/DataFreshness';

export default function WatchlistScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { watchlist, ready, toggle } = useApp();
  const [draft, setDraft] = useState<string>('');
  const add = () => {
    const s = draft.trim().toUpperCase();
    if (/^[A-Z0-9.\-^=]{1,15}$/.test(s) && !watchlist.includes(s)) { tap(); toggle(s); setDraft(''); }
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: Platform.OS === 'web' ? 67 : insets.top + 8, paddingBottom: Platform.OS === 'web' ? 118 : insets.bottom + 96, paddingHorizontal: 18, gap: 16 }}>
      <View>
        <Eyebrow>Saved on this device</Eyebrow>
        <Text style={{ fontFamily: F.b, fontSize: 30, letterSpacing: -1, color: c.foreground, marginTop: 4 }}>Watchlist</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: c.input, backgroundColor: c.card, borderRadius: 14, paddingLeft: 14, paddingRight: 6 }}>
        <Feather name="plus" size={16} color={c.mutedForeground} />
        <TextInput testID="watchlist-input" value={draft} onChangeText={(t) => setDraft(t.toUpperCase())} onSubmitEditing={add}
          placeholder="Add a Yahoo symbol" placeholderTextColor={c.mutedForeground} autoCapitalize="characters" autoCorrect={false} returnKeyType="done"
          style={{ flex: 1, fontFamily: F.s, fontSize: 16, color: c.foreground, paddingVertical: 12 }} />
        <Pressable testID="watchlist-add" onPress={add} style={({ pressed }) => ({ backgroundColor: c.ink, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, opacity: pressed ? 0.8 : 1 })}>
          <Text style={{ fontFamily: F.s, color: c.primaryForeground, fontSize: 13 }}>Add</Text>
        </Pressable>
      </View>
      {!ready ? <Pulse style={{ height: 160 }} /> : watchlist.length === 0 ? (
        <Card style={{ alignItems: 'center', paddingVertical: 36, gap: 10 }}>
          <View style={{ width: 54, height: 54, borderRadius: 16, backgroundColor: c.highlightSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="bookmark" size={22} color={c.highlight} />
          </View>
          <Text style={{ fontFamily: F.b, fontSize: 17, color: c.foreground }}>Nothing saved yet</Text>
          <Text style={{ fontFamily: F.r, fontSize: 13.5, lineHeight: 20, color: c.mutedForeground, textAlign: 'center', maxWidth: 270 }}>
            Add a symbol above, or tap Save on any analysis to keep its levels one tap away.
          </Text>
        </Card>
      ) : (
        <View style={{ gap: 10 }}>
          {watchlist.map((s, i) => <FadeIn key={s} delay={i * 50}><Row symbol={s} /></FadeIn>)}
        </View>
      )}
      <Disclaimer />
    </ScrollView>
  );
}

function Row({ symbol }: { symbol: string }) {
  const c = useColors();
  const { setSymbol, remove } = useApp();
  const q = useGetStockAnalysis(symbol, { query: { queryKey: getGetStockAnalysisQueryKey(symbol) } });
  const d = q.data;
  const sup = d?.levels.filter((l) => l.kind === 'support').sort((a, b) => b.price - a.price)[0];
  const res = d?.levels.filter((l) => l.kind === 'resistance').sort((a, b) => a.price - b.price)[0];
  const up = (d?.change ?? 0) >= 0;
  return (
    <Pressable testID={`watch-${symbol}`} onPress={() => { tap(); setSymbol(symbol); router.navigate('/'); }}
      style={({ pressed }) => ({ backgroundColor: c.card, borderRadius: c.radius, borderWidth: 1, borderColor: c.border, padding: 14, opacity: pressed ? 0.85 : 1, gap: 10 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.b, fontSize: 17, color: c.foreground }}>{symbol}</Text>
          <Text numberOfLines={1} style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>{d?.name ?? (q.isError ? 'Feed unavailable' : 'Loading daily data')}</Text>
        </View>
        {d ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: F.b, fontSize: 16, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(d.price)}</Text>
            <Text style={{ fontFamily: F.s, fontSize: 12, color: up ? c.support : c.resistance }}>{up ? '+' : ''}{fmt(d.changePercent)}%</Text>
          </View>
        ) : q.isError ? (
          <Pressable onPress={() => q.refetch()} hitSlop={8}><Feather name="refresh-cw" size={16} color={c.resistance} /></Pressable>
        ) : <Pulse style={{ width: 64, height: 30 }} />}
        <Pressable testID={`remove-${symbol}`} onPress={() => { tap(); remove(symbol); }} hitSlop={10} style={{ padding: 4 }}>
          <Feather name="x" size={18} color={c.mutedForeground} />
        </Pressable>
      </View>
      {d && <DataFreshness fetchedAt={d.fetchedAt} compact />}
      {d && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Mini label="Support" v={sup?.price} conf={sup?.confluence} col={c.support} bg={c.supportSoft} />
          <Mini label="Resistance" v={res?.price} conf={res?.confluence} col={c.resistance} bg={c.resistanceSoft} />
          <Mini label="RSI 14" v={d.indicators.rsi14} col={c.primary} bg={c.secondary} d={1} />
        </View>
      )}
    </Pressable>
  );
}

function Mini({ label, v, conf, col, bg, d = 2 }: { label: string; v?: number; conf?: number; col: string; bg: string; d?: number }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: bg, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 7 }}>
      <Text style={{ fontFamily: F.s, fontSize: 10, color: col, letterSpacing: 0.5, textTransform: 'uppercase' }}>{label}</Text>
      <Text style={{ fontFamily: F.b, fontSize: 13.5, color: c.foreground, fontVariant: ['tabular-nums'] }}>{fmt(v, d)}{conf ? <Text style={{ fontFamily: F.m, fontSize: 10.5, color: c.mutedForeground }}>  c{conf}</Text> : null}</Text>
    </View>
  );
}
