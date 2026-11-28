import React, { useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { Card, Disclaimer, Eyebrow, F, FadeIn, Pulse, tap } from '@/components/ui';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { PortfolioImport } from '@/components/PortfolioImport';
import { WatchRow } from '@/components/WatchRow';
import { normalizeTicker } from '@/lib/portfolio';

export default function WatchlistScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { watchlist, ready, add, isSaved } = useApp();
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  const [draft, setDraft] = useState<string>('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const submit = async () => {
    const s = normalizeTicker(draft);
    if (!s) return setMsg({ ok: false, text: 'Enter one Yahoo symbol: letters, digits, . - ^ = (up to 15 characters).' });
    if (isSaved(s)) return setMsg({ ok: false, text: `${s} is already on your watchlist.` });
    tap(); setAdding(true);
    const ok = await add(s);
    setAdding(false);
    if (ok) { setDraft(''); setMsg({ ok: true, text: `${s} added to your watchlist.` }); }
    else setMsg({ ok: false, text: `${s} was not saved. Please try again.` });
  };
  return (
    <KeyboardAwareScrollViewCompat style={{ flex: 1, backgroundColor: c.background }} keyboardShouldPersistTaps="handled" bottomOffset={24}
      contentContainerStyle={{ paddingTop: Platform.OS === 'web' ? 67 : insets.top + 8, paddingBottom: Platform.OS === 'web' ? 118 : insets.bottom + 96, paddingLeft: 18 + insets.left, paddingRight: 18 + insets.right, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Eyebrow>Saved on this device</Eyebrow>
          <Text style={{ fontFamily: F.b, fontSize: 30, letterSpacing: -1, color: c.foreground, marginTop: 4 }}>Watchlist</Text>
          <Text style={{ fontFamily: F.r, fontSize: 13, color: c.mutedForeground, marginTop: 4 }}>
            {mode === 'view' ? 'View key 3-level bands and live performance. Tap to analyze.' : 'Edit mode: Reorder tickers, edit portfolio holdings, or add stocks.'}
          </Text>
        </View>
        <Pressable
          testID="watchlist-mode-toggle"
          accessibilityRole="button"
          accessibilityLabel={mode === 'view' ? 'Enter edit mode to reorder or edit holdings' : 'Finish editing'}
          onPress={() => { tap(); setMode(mode === 'view' ? 'edit' : 'view'); }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: mode === 'edit' ? c.primary : c.border,
            backgroundColor: mode === 'edit' ? c.primary : c.card,
            opacity: pressed ? 0.75 : 1,
            marginTop: 4,
          })}
        >
          <Feather name={mode === 'edit' ? 'check' : 'edit-2'} size={14} color={mode === 'edit' ? c.primaryForeground : c.foreground} />
          <Text style={{ fontFamily: F.s, fontSize: 13, color: mode === 'edit' ? c.primaryForeground : c.foreground }}>
            {mode === 'edit' ? 'Done' : 'Edit list'}
          </Text>
        </Pressable>
      </View>

      {/* In View mode, show Add Ticker only if list is empty; in Edit mode, show controls */}
      {(mode === 'edit' || watchlist.length === 0) && (
        <>
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: c.input, backgroundColor: c.card, borderRadius: 14, paddingLeft: 14, paddingRight: 6 }}>
              <Feather name="plus" size={16} color={c.mutedForeground} />
              <TextInput testID="watchlist-input" accessibilityLabel="Ticker to add" value={draft} onChangeText={(t) => { setDraft(t.toUpperCase()); setMsg(null); }} onSubmitEditing={() => { void submit(); }}
                placeholder="Add a stock ticker" placeholderTextColor={c.mutedForeground} autoCapitalize="characters" autoCorrect={false} returnKeyType="done"
                style={{ flex: 1, fontFamily: F.s, fontSize: 16, color: c.foreground, paddingVertical: 12 }} />
              <Pressable testID="watchlist-add" accessibilityRole="button" disabled={adding || !ready} onPress={() => { void submit(); }}
                style={({ pressed }) => ({ backgroundColor: c.ink, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, opacity: pressed || adding ? 0.7 : 1 })}>
                <Text style={{ fontFamily: F.s, color: c.primaryForeground, fontSize: 13 }}>{adding ? 'Adding...' : 'Add'}</Text>
              </Pressable>
            </View>
            {msg && <Text testID="watchlist-add-message" accessibilityRole={msg.ok ? undefined : 'alert'} style={{ fontFamily: F.m, fontSize: 12, color: msg.ok ? c.support : c.resistance }}>{msg.text}</Text>}
          </View>
          <PortfolioImport />
        </>
      )}

      {!ready ? <Pulse style={{ height: 160 }} /> : watchlist.length === 0 ? (
        <Card style={{ alignItems: 'center', paddingVertical: 36, gap: 10 }}>
          <View style={{ width: 54, height: 54, borderRadius: 16, backgroundColor: c.highlightSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="bookmark" size={22} color={c.highlight} />
          </View>
          <Text style={{ fontFamily: F.b, fontSize: 17, color: c.foreground }}>Nothing saved yet</Text>
          <Text style={{ fontFamily: F.r, fontSize: 13.5, lineHeight: 20, color: c.mutedForeground, textAlign: 'center', maxWidth: 270 }}>
            Add a symbol above, or tap Add to watchlist on any analysis to keep its levels one tap away.
          </Text>
        </Card>
      ) : (
        <View style={{ gap: 10 }}>
          {watchlist.map((s, i) => (
            <FadeIn key={s} delay={Math.min(i, 8) * 50}>
              <WatchRow symbol={s} index={i} count={watchlist.length} mode={mode} />
            </FadeIn>
          ))}
        </View>
      )}
      <Text style={{ fontFamily: F.r, fontSize: 11.5, lineHeight: 16, color: c.mutedForeground }}>
        Position values use the latest Yahoo Finance market quote stored with each analysis, possibly delayed, or the last daily close when no quote was cached. Unrealized only: no commissions, dividends or realized gains.
      </Text>
      <Disclaimer />
    </KeyboardAwareScrollViewCompat>
  );
}
