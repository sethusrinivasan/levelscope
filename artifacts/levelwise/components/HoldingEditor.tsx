import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { useApp, type Holding } from '@/context/AppContext';
import { F, tap } from '@/components/ui';
import { parseDecimal } from '@/lib/portfolio';

export function HoldingEditor({ symbol, currency, existing, onDone }: { symbol: string; currency?: string; existing?: Holding; onDone: () => void }) {
  const c = useColors();
  const { saveHolding } = useApp();
  const [shares, setShares] = useState<string>(existing ? String(existing.shares) : '');
  const [cost, setCost] = useState<string>(existing ? String(existing.averageCost) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    const sh = parseDecimal(shares);
    const ac = parseDecimal(cost);
    if (sh === null || sh <= 0) return setError('Shares must be a positive number, for example 12 or 0.5. To remove a position, use Clear holding.');
    if (ac === null || ac < 0) return setError('Average purchase price must be a number of 0 or more, for example 184.20.');
    if (!currency) return setError('Currency is unknown until this ticker\'s analysis has loaded. Load or refresh it first.');
    if (existing && existing.currency !== currency) return setError(`Saved holding is in ${existing.currency} but the quote is ${currency}. Clear the holding before re-entering it.`);
    tap(); setSaving(true);
    const ok = await saveHolding(symbol, { shares: sh, averageCost: ac, currency });
    setSaving(false);
    if (ok) onDone(); else setError('Not saved to this device. Your previous values are unchanged.');
  };

  const field = { flex: 1, fontFamily: F.s, fontSize: 15, color: c.foreground, borderWidth: 1, borderColor: c.input, backgroundColor: c.background, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9 } as const;
  return (
    <View testID={`holding-editor-${symbol}`} style={[s.box, { backgroundColor: c.secondary }]}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text nativeID={`shares-label-${symbol}`} style={s.label(c.mutedForeground)}>Shares owned</Text>
          <TextInput testID={`shares-input-${symbol}`} accessibilityLabel={`Shares owned of ${symbol}`} value={shares} onChangeText={setShares}
            keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={c.mutedForeground} editable={!saving} style={field} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={s.label(c.mutedForeground)}>Avg price {currency ? `(${currency})` : ''}</Text>
          <TextInput testID={`cost-input-${symbol}`} accessibilityLabel={`Average purchase price of ${symbol}`} value={cost} onChangeText={setCost}
            keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={c.mutedForeground} editable={!saving} style={field}
            returnKeyType="done" onSubmitEditing={() => { void save(); }} />
        </View>
      </View>
      {!currency && <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>Waiting for analysis to confirm the trading currency.</Text>}
      {error && <Text testID={`holding-error-${symbol}`} accessibilityRole="alert" style={{ fontFamily: F.m, fontSize: 12, lineHeight: 17, color: c.resistance }}>{error}</Text>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable testID={`holding-cancel-${symbol}`} accessibilityRole="button" disabled={saving} onPress={onDone}
          style={({ pressed }) => [s.btn, { borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1 }]}>
          <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>Cancel</Text>
        </Pressable>
        <Pressable testID={`holding-save-${symbol}`} accessibilityRole="button" disabled={saving} onPress={() => { void save(); }}
          style={({ pressed }) => [s.btn, { flex: 1, backgroundColor: c.ink, opacity: pressed || saving ? 0.7 : 1 }]}>
          {saving && <ActivityIndicator size="small" color={c.primaryForeground} />}
          <Text style={{ fontFamily: F.s, fontSize: 13, color: c.primaryForeground }}>{saving ? 'Saving...' : 'Save holding'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = {
  box: { borderRadius: 12, padding: 12, gap: 10 },
  btn: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  label: (col: string) => ({ fontFamily: F.s, fontSize: 10.5, letterSpacing: 0.6, textTransform: 'uppercase' as const, color: col }),
};
