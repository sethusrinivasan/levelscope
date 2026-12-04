import React, { useState } from 'react';
import { Platform, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import { Card, Disclaimer, F, FadeIn, Pulse, tap } from '@/components/ui';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { PortfolioImport } from '@/components/PortfolioImport';
import { WatchRow } from '@/components/WatchRow';
import { normalizeTicker } from '@/lib/portfolio';
import { BUILD_INFO } from '@/lib/build-info';

export default function WatchlistScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { watchlist, ready, add, isSaved } = useApp();
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  const [draft, setDraft] = useState<string>('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);

  const isWide = width > 740;

  const submit = async () => {
    const s = normalizeTicker(draft);
    if (!s) return setMsg({ ok: false, text: 'Enter one Yahoo symbol (e.g. NVDA, PLTR, AAPL).' });
    if (isSaved(s)) return setMsg({ ok: false, text: `${s} is already on your watchlist.` });
    tap(); setAdding(true);
    const ok = await add(s);
    setAdding(false);
    if (ok) { setDraft(''); setMsg({ ok: true, text: `${s} added to your watchlist.` }); }
    else setMsg({ ok: false, text: `${s} was not saved. Please try again.` });
  };

  const topPad = Platform.OS === 'web' ? 14 : insets.top + 6;
  const bottomPad = Platform.OS === 'web' ? 24 : insets.bottom + 16;

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.background }}
      keyboardShouldPersistTaps="handled"
      bottomOffset={16}
      contentContainerStyle={{
        paddingTop: topPad,
        paddingBottom: bottomPad,
        paddingLeft: 12 + insets.left,
        paddingRight: 12 + insets.right,
        gap: 8,
      }}
    >
      {/* Compact Header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <Text style={{ fontFamily: F.b, fontSize: 22, letterSpacing: -0.6, color: c.foreground }}>
            Watchlist
          </Text>
          <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 10, backgroundColor: c.secondary }}>
            <Text style={{ fontFamily: F.b, fontSize: 11, color: c.mutedForeground }}>
              {watchlist.length}
            </Text>
          </View>
        </View>

        <Pressable
          testID="watchlist-mode-toggle"
          accessibilityRole="button"
          accessibilityLabel={mode === 'view' ? 'Enter edit mode to reorder or edit holdings' : 'Finish editing'}
          onPress={() => { tap(); setMode(mode === 'view' ? 'edit' : 'view'); }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: 11,
            paddingVertical: 5,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: mode === 'edit' ? c.primary : c.border,
            backgroundColor: mode === 'edit' ? c.primary : c.card,
            opacity: pressed ? 0.75 : 1,
          })}
        >
          <Feather name={mode === 'edit' ? 'check' : 'edit-2'} size={12} color={mode === 'edit' ? c.primaryForeground : c.foreground} />
          <Text style={{ fontFamily: F.s, fontSize: 11.5, color: mode === 'edit' ? c.primaryForeground : c.foreground }}>
            {mode === 'edit' ? 'Done' : 'Edit list'}
          </Text>
        </Pressable>
      </View>

      {/* Edit Mode Controls */}
      {mode === 'edit' && (
        <View style={{ gap: 6, backgroundColor: c.secondary, borderRadius: 8, padding: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: c.input, backgroundColor: c.card, borderRadius: 8, paddingLeft: 10, paddingRight: 4 }}>
            <Feather name="plus" size={14} color={c.mutedForeground} />
            <TextInput
              testID="watchlist-input"
              accessibilityLabel="Ticker to add"
              value={draft}
              onChangeText={(t) => { setDraft(t.toUpperCase()); setMsg(null); }}
              onSubmitEditing={() => { void submit(); }}
              placeholder="Add ticker (e.g. NVDA, PLTR)"
              placeholderTextColor={c.mutedForeground}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              style={{ flex: 1, fontFamily: F.s, fontSize: 13.5, color: c.foreground, paddingVertical: 7 }}
            />
            <Pressable
              testID="watchlist-add"
              accessibilityRole="button"
              disabled={adding || !ready}
              onPress={() => { void submit(); }}
              style={({ pressed }) => ({
                backgroundColor: c.ink,
                borderRadius: 6,
                paddingHorizontal: 10,
                paddingVertical: 5,
                opacity: pressed || adding ? 0.7 : 1,
              })}
            >
              <Text style={{ fontFamily: F.s, color: c.primaryForeground, fontSize: 11.5 }}>
                {adding ? '...' : 'Add'}
              </Text>
            </Pressable>
          </View>
          {msg && (
            <Text
              testID="watchlist-add-message"
              accessibilityRole={msg.ok ? undefined : 'alert'}
              style={{ fontFamily: F.m, fontSize: 11, color: msg.ok ? c.support : c.resistance }}
            >
              {msg.text}
            </Text>
          )}
          <PortfolioImport />
        </View>
      )}

      {/* Watchlist Items (View mode: tight single screen layout, 2-col on wide screens) */}
      {!ready ? (
        <Pulse style={{ height: 120 }} />
      ) : watchlist.length === 0 ? (
        <Card style={{ alignItems: 'center', paddingVertical: 24, gap: 8 }}>
          <Feather name="bookmark" size={20} color={c.highlight} />
          <Text style={{ fontFamily: F.b, fontSize: 15, color: c.foreground }}>Watchlist is empty</Text>
          <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground, textAlign: 'center' }}>
            Tap Edit list above to add tickers to your watchlist.
          </Text>
        </Card>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
          {watchlist.map((s, i) => (
            <View
              key={s}
              style={{
                width: isWide && mode === 'view' ? '49.5%' : '100%',
              }}
            >
              <WatchRow symbol={s} index={i} count={watchlist.length} mode={mode} />
            </View>
          ))}
        </View>
      )}

      {/* Succinct footer disclaimer & build info */}
      <Text style={{ fontFamily: F.r, fontSize: 10, color: c.mutedForeground, textAlign: 'center', marginTop: 4 }}>
        Market data via Yahoo Finance · LevelScope does not offer financial advice or artificial levels.
      </Text>
      <Text testID="watchlist-footer-build-info" style={{ fontFamily: F.m, fontSize: 10, color: c.mutedForeground, textAlign: 'center' }}>
        LevelScope v{BUILD_INFO.version} · Build #{BUILD_INFO.buildNumber} · Built {BUILD_INFO.formattedTimestamp}
      </Text>
    </KeyboardAwareScrollViewCompat>
  );
}
