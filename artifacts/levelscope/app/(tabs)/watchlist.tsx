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

export default function WatchlistScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const {
    watchlist,
    ready,
    add,
    isSaved,
    presetWatchlists,
    savedWatchlists,
    activeWatchlistName,
    saveWatchlistAs,
    loadWatchlist,
    deleteWatchlist,
  } = useApp();
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  const [draft, setDraft] = useState<string>('');
  const [listNameDraft, setListNameDraft] = useState<string>('');
  const [listMsg, setListMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);

  const isWide = width > 740;
  const activeMeta = [...presetWatchlists, ...savedWatchlists].find(
    (w) => w.name === activeWatchlistName,
  );

  const handleLoadList = async (name: string) => {
    tap();
    const res = await loadWatchlist(name);
    if (!res.ok) {
      setListMsg({ ok: false, text: res.error || 'Could not load watchlist.' });
      return;
    }
    const keptNote =
      res.keptHeld && res.keptHeld.length > 0
        ? ` · kept ${res.keptHeld.length} held (${res.keptHeld.join(', ')})`
        : '';
    setListMsg({
      ok: true,
      text: `Loaded "${res.name}" (${res.count} ticker${res.count === 1 ? '' : 's'}${keptNote}).`,
    });
  };

  const handleSaveList = async () => {
    tap();
    const res = await saveWatchlistAs(listNameDraft);
    if (!res.ok) {
      setListMsg({ ok: false, text: res.error || 'Could not save watchlist.' });
      return;
    }
    setListNameDraft('');
    setListMsg({ ok: true, text: `Saved current tickers as "${res.name}".` });
  };

  const handleDeleteList = async (name: string) => {
    tap();
    const res = await deleteWatchlist(name);
    if (!res.ok) {
      setListMsg({ ok: false, text: res.error || 'Could not delete watchlist.' });
      return;
    }
    setListMsg({ ok: true, text: `Deleted saved watchlist "${name}".` });
  };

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

      {/* Named & Preset Watchlists */}
      <View
        testID="watchlist-library"
        style={{
          backgroundColor: c.card,
          borderColor: c.border,
          borderWidth: 1,
          borderRadius: 10,
          padding: 9,
          gap: 7,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
          <Text style={{ fontFamily: F.s, fontSize: 11, letterSpacing: 0.4, color: c.mutedForeground, textTransform: 'uppercase' }}>
            Lists &amp; Presets
          </Text>
          {activeWatchlistName && (
            <Text style={{ fontFamily: F.m, fontSize: 10.5, color: c.primary }}>
              Active: {activeWatchlistName}
            </Text>
          )}
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {presetWatchlists.map((preset) => {
            const active = activeWatchlistName === preset.name;
            return (
              <Pressable
                key={preset.name}
                testID={`watchlist-preset-${preset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                accessibilityRole="button"
                accessibilityLabel={`Load ${preset.name} watchlist (${preset.tickers.length} tickers)`}
                disabled={!ready}
                onPress={() => { void handleLoadList(preset.name); }}
                style={({ pressed }) => ({
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: active ? c.primary : c.border,
                  backgroundColor: active ? c.primary : c.secondary,
                  opacity: pressed || !ready ? 0.72 : 1,
                })}
              >
                <Text style={{ fontFamily: F.s, fontSize: 11.5, color: active ? c.primaryForeground : c.foreground }}>
                  {preset.name} ({preset.tickers.length})
                </Text>
              </Pressable>
            );
          })}

          {savedWatchlists.map((saved) => {
            const active = activeWatchlistName === saved.name;
            return (
              <View key={saved.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                <Pressable
                  testID={`watchlist-saved-${saved.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Load saved watchlist ${saved.name}`}
                  disabled={!ready}
                  onPress={() => { void handleLoadList(saved.name); }}
                  style={({ pressed }) => ({
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: active ? c.highlight : c.border,
                    backgroundColor: active ? c.highlightSoft : c.card,
                    opacity: pressed || !ready ? 0.72 : 1,
                  })}
                >
                  <Text style={{ fontFamily: F.s, fontSize: 11.5, color: c.foreground }}>
                    {saved.name} ({saved.tickers.length})
                  </Text>
                </Pressable>
                {mode === 'edit' && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete saved watchlist ${saved.name}`}
                    onPress={() => { void handleDeleteList(saved.name); }}
                    hitSlop={6}
                    style={{ padding: 3 }}
                  >
                    <Feather name="x" size={13} color={c.resistance} />
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: c.input, backgroundColor: c.background, borderRadius: 8, paddingLeft: 10, paddingRight: 4 }}>
          <Feather name="bookmark" size={13} color={c.mutedForeground} />
          <TextInput
            testID="save-watchlist-input"
            accessibilityLabel="Name for saving current watchlist"
            value={listNameDraft}
            onChangeText={(t) => { setListNameDraft(t); setListMsg(null); }}
            onSubmitEditing={() => { void handleSaveList(); }}
            placeholder="Save current list as name…"
            placeholderTextColor={c.mutedForeground}
            returnKeyType="done"
            style={{ flex: 1, fontFamily: F.r, fontSize: 12.5, color: c.foreground, paddingVertical: 6 }}
          />
          <Pressable
            testID="save-watchlist-btn"
            accessibilityRole="button"
            disabled={!ready}
            onPress={() => { void handleSaveList(); }}
            style={({ pressed }) => ({
              backgroundColor: c.primary,
              borderRadius: 6,
              paddingHorizontal: 10,
              paddingVertical: 5,
              opacity: pressed || !ready ? 0.72 : 1,
            })}
          >
            <Text style={{ fontFamily: F.s, color: c.primaryForeground, fontSize: 11.5 }}>
              Save
            </Text>
          </Pressable>
        </View>

        {activeMeta?.description && (
          <Text style={{ fontFamily: F.r, fontSize: 11, lineHeight: 15, color: c.mutedForeground }}>
            {activeMeta.description}
          </Text>
        )}

        {listMsg && (
          <Text
            testID="watchlist-preset-status"
            accessibilityRole={listMsg.ok ? undefined : 'alert'}
            style={{ fontFamily: F.m, fontSize: 11, color: listMsg.ok ? c.support : c.resistance }}
          >
            {listMsg.text}
          </Text>
        )}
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

      <Disclaimer />
    </KeyboardAwareScrollViewCompat>
  );
}
