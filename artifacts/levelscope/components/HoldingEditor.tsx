import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { useApp, type Holding } from '@/context/AppContext';
import { F, tap, fmt } from '@/components/ui';
import { isHoldingPeriodLongTerm, parseDecimal, type PurchaseLot, TAX_RATES } from '@/lib/portfolio';

interface EditableLot {
  id: string;
  date: string; // bought date
  shares: string;
  price: string;
  soldDate: string; // sold date (empty string "" if not sold)
  soldPrice: string;
}

export function HoldingEditor({
  symbol,
  currency,
  existing,
  onDone,
}: {
  symbol: string;
  currency?: string;
  existing?: Holding;
  onDone: () => void;
}) {
  const c = useColors();
  const { saveHolding } = useApp();
  const todayStr = new Date().toISOString().slice(0, 10);

  const [lots, setLots] = useState<EditableLot[]>(() => {
    if (existing?.lots && existing.lots.length > 0) {
      return existing.lots.map((l, i) => ({
        id: l.id || `lot-${i + 1}-${Date.now()}`,
        date: l.date || existing.purchaseDate || todayStr,
        shares: String(l.shares),
        price: String(l.price),
        soldDate: l.soldDate ?? '',
        soldPrice: l.soldPrice !== undefined ? String(l.soldPrice) : '',
      }));
    }
    return [
      {
        id: 'lot-1',
        date: existing?.purchaseDate || todayStr,
        shares: existing ? String(existing.shares) : '',
        price: existing ? String(existing.averageCost) : '',
        soldDate: '',
        soldPrice: '',
      },
    ];
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Compute live totals across all valid lots
  const { totalShares, openShares, weightedAvgPrice, longShares, shortShares, totalTaxLiability, validCount } = React.useMemo(() => {
    let tShares = 0;
    let oShares = 0;
    let tInvested = 0;
    let lShares = 0;
    let sShares = 0;
    let tTax = 0;
    let vCount = 0;

    for (const lot of lots) {
      const sh = parseDecimal(lot.shares);
      const pr = parseDecimal(lot.price);
      if (sh !== null && sh > 0 && pr !== null && pr >= 0) {
        vCount++;
        tShares += sh;
        tInvested += sh * pr;
        const isSold = Boolean(lot.soldDate && lot.soldDate.trim() !== '');
        const effectiveDate = isSold ? lot.soldDate.trim() : todayStr;
        const isLong = isHoldingPeriodLongTerm(lot.date, effectiveDate);
        if (!isSold) oShares += sh;

        if (isLong) {
          lShares += sh;
        } else {
          sShares += sh;
        }

        const sp = parseDecimal(lot.soldPrice);
        if (isSold && sp !== null && sp >= 0) {
          const gain = (sp - pr) * sh;
          if (gain > 0) {
            tTax += gain * (isLong ? TAX_RATES.longTermRate : TAX_RATES.shortTermRate);
          }
        }
      }
    }

    const avgPrice = tShares > 0 ? tInvested / tShares : 0;
    return {
      totalShares: tShares,
      openShares: oShares > 0 ? oShares : tShares,
      weightedAvgPrice: avgPrice,
      longShares: lShares,
      shortShares: sShares,
      totalTaxLiability: tTax,
      validCount: vCount,
    };
  }, [lots, todayStr]);

  const updateLot = (id: string, field: keyof EditableLot, value: string) => {
    setLots((prev) =>
      prev.map((lot) => (lot.id === id ? { ...lot, [field]: value } : lot))
    );
  };

  const addLot = () => {
    tap();
    setLots((prev) => [
      ...prev,
      {
        id: `lot-${prev.length + 1}-${Date.now()}`,
        date: todayStr,
        shares: '',
        price: '',
        soldDate: '',
        soldPrice: '',
      },
    ]);
  };

  const removeLot = (id: string) => {
    tap();
    setLots((prev) => (prev.length > 1 ? prev.filter((lot) => lot.id !== id) : prev));
  };

  const save = async () => {
    setError(null);
    if (!currency) {
      return setError("Currency is unknown until this ticker's analysis has loaded. Load or refresh it first.");
    }
    if (existing && existing.currency !== currency) {
      return setError(`Saved holding is in ${existing.currency} but the quote is ${currency}. Clear the holding before re-entering it.`);
    }

    const parsedLots: PurchaseLot[] = [];
    for (let i = 0; i < lots.length; i++) {
      const lot = lots[i]!;
      const dateTrimmed = lot.date.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateTrimmed)) {
        return setError(`Lot #${i + 1}: Bought date must be in YYYY-MM-DD format (e.g. 2024-05-15).`);
      }
      const sh = parseDecimal(lot.shares);
      if (sh === null || sh <= 0) {
        return setError(`Lot #${i + 1}: Shares must be a positive number. For example 10 or 2.5.`);
      }
      const pr = parseDecimal(lot.price);
      if (pr === null || pr < 0) {
        return setError(`Lot #${i + 1}: Purchase price must be a non-negative number.`);
      }

      const soldTrimmed = lot.soldDate.trim();
      if (soldTrimmed !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(soldTrimmed)) {
        return setError(`Lot #${i + 1}: Sold date must be in YYYY-MM-DD format, or leave empty if not sold.`);
      }

      let parsedSoldPrice: number | undefined = undefined;
      if (soldTrimmed !== '') {
        const sp = parseDecimal(lot.soldPrice);
        if (sp !== null && sp >= 0) {
          parsedSoldPrice = sp;
        }
      }

      parsedLots.push({
        id: lot.id,
        date: dateTrimmed,
        shares: sh,
        price: pr,
        soldDate: soldTrimmed, // empty string if not sold
        soldPrice: parsedSoldPrice,
      });
    }

    if (parsedLots.length === 0) {
      return setError('Please enter at least one purchase lot.');
    }

    const tShares = parsedLots.reduce((acc, l) => acc + l.shares, 0);
    const tInvested = parsedLots.reduce((acc, l) => acc + l.shares * l.price, 0);
    const avgCost = tShares > 0 ? tInvested / tShares : 0;

    tap();
    setSaving(true);
    const ok = await saveHolding(symbol, {
      shares: tShares,
      averageCost: avgCost,
      currency,
      purchaseDate: parsedLots[0]?.date,
      lots: parsedLots,
    });
    setSaving(false);
    if (ok) onDone();
    else setError('Not saved to this device. Your previous values are unchanged.');
  };

  const field = {
    fontFamily: F.s,
    fontSize: 13.5,
    color: c.foreground,
    borderWidth: 1,
    borderColor: c.input,
    backgroundColor: c.background,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  } as const;

  return (
    <View testID={`holding-editor-${symbol}`} style={[s.box, { backgroundColor: c.secondary }]}>
      {/* Header and Summary */}
      <View style={{ gap: 4 }}>
        <Text style={{ fontFamily: F.b, fontSize: 13.5, color: c.foreground }}>
          Purchase & Sale Lots for {symbol}
        </Text>
        <Text style={{ fontFamily: F.r, fontSize: 11.5, color: c.mutedForeground }}>
          Record bought and sold dates. If not sold, leave Sold Date empty. Short-term (held ≤ 1 yr) and long-term (held &gt; 1 yr) positions calculate tax liabilities automatically.
        </Text>
      </View>

      {/* Aggregate preview when valid inputs exist */}
      {validCount > 0 && (
        <View style={{ backgroundColor: c.card, borderRadius: 8, padding: 8, gap: 4, borderWidth: 1, borderColor: c.border }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>
              Total Position: <Text style={{ fontFamily: F.b, color: c.foreground }}>{fmt(totalShares, 4)} shares</Text>
            </Text>
            <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>
              Avg Cost: <Text style={{ fontFamily: F.b, color: c.foreground }}>{fmt(weightedAvgPrice)} {currency ?? ''}</Text>
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
            {longShares > 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: 'rgba(46, 125, 107, 0.15)' }}>
                <Text style={{ fontFamily: F.b, fontSize: 10, color: c.support }}>
                  {fmt(longShares, 4)} Long-Term Shares (&gt;1 yr)
                </Text>
              </View>
            )}
            {shortShares > 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: 'rgba(217, 119, 6, 0.15)' }}>
                <Text style={{ fontFamily: F.b, fontSize: 10, color: '#d97706' }}>
                  {fmt(shortShares, 4)} Short-Term Shares (≤1 yr)
                </Text>
              </View>
            )}
            {totalTaxLiability > 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: 'rgba(176, 74, 54, 0.15)' }}>
                <Text style={{ fontFamily: F.b, fontSize: 10, color: c.resistance }}>
                  Est. Realized Tax: {fmt(totalTaxLiability)} {currency ?? ''}
                </Text>
              </View>
            )}
          </View>
        </View>
      )}

      {/* Lots List */}
      <View style={{ gap: 8 }}>
        {lots.map((lot, idx) => {
          const isSold = Boolean(lot.soldDate && lot.soldDate.trim() !== '');
          const effectiveDate = isSold ? lot.soldDate.trim() : todayStr;
          const isLong = isHoldingPeriodLongTerm(lot.date, effectiveDate);
          const isPrimary = idx === 0;

          return (
            <View
              key={lot.id}
              style={{
                backgroundColor: c.card,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: c.border,
                padding: 10,
                gap: 8,
              }}
            >
              {/* Lot Header */}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={{ fontFamily: F.b, fontSize: 12, color: c.foreground }}>
                    Lot #{idx + 1}
                  </Text>
                  <View
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 1.5,
                      borderRadius: 4,
                      backgroundColor: isSold ? 'rgba(100, 116, 139, 0.15)' : 'rgba(46, 125, 107, 0.15)',
                    }}
                  >
                    <Text style={{ fontFamily: F.b, fontSize: 9.5, color: isSold ? c.mutedForeground : c.support }}>
                      {isSold ? 'Closed (Sold)' : 'Open (Unsold)'}
                    </Text>
                  </View>
                  <View
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 1.5,
                      borderRadius: 4,
                      backgroundColor: isLong ? 'rgba(46, 125, 107, 0.15)' : 'rgba(217, 119, 6, 0.15)',
                    }}
                  >
                    <Text style={{ fontFamily: F.b, fontSize: 9.5, color: isLong ? c.support : '#d97706' }}>
                      {isLong ? 'Long-Term (>1 yr)' : 'Short-Term (≤1 yr)'}
                    </Text>
                  </View>
                </View>

                {lots.length > 1 && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove lot ${idx + 1}`}
                    onPress={() => removeLot(lot.id)}
                    style={({ pressed }) => ({
                      padding: 4,
                      opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <Feather name="trash-2" size={13} color={c.resistance} />
                  </Pressable>
                )}
              </View>

              {/* Row 1: Bought Date, Shares, Purchase Price */}
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <View style={{ flex: 1.2, gap: 3 }}>
                  <Text style={s.label(c.mutedForeground)}>Bought Date</Text>
                  <TextInput
                    value={lot.date}
                    onChangeText={(val) => updateLot(lot.id, 'date', val)}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={c.mutedForeground}
                    editable={!saving}
                    style={field}
                  />
                </View>

                <View style={{ flex: 1, gap: 3 }}>
                  <Text nativeID={isPrimary ? `shares-label-${symbol}` : undefined} style={s.label(c.mutedForeground)}>
                    Shares
                  </Text>
                  <TextInput
                    testID={isPrimary ? `shares-input-${symbol}` : undefined}
                    accessibilityLabel={`Shares owned of ${symbol}`}
                    value={lot.shares}
                    onChangeText={(val) => updateLot(lot.id, 'shares', val)}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor={c.mutedForeground}
                    editable={!saving}
                    style={field}
                  />
                </View>

                <View style={{ flex: 1.1, gap: 3 }}>
                  <Text style={s.label(c.mutedForeground)}>
                    Price {currency ? `(${currency})` : ''}
                  </Text>
                  <TextInput
                    testID={isPrimary ? `cost-input-${symbol}` : undefined}
                    accessibilityLabel={`Average purchase price of ${symbol}`}
                    value={lot.price}
                    onChangeText={(val) => updateLot(lot.id, 'price', val)}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor={c.mutedForeground}
                    editable={!saving}
                    style={field}
                  />
                </View>
              </View>

              {/* Row 2: Sold Date & Sold Price (Optional - empty string if not sold) */}
              <View style={{ flexDirection: 'row', gap: 6, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 6 }}>
                <View style={{ flex: 1.2, gap: 3 }}>
                  <Text style={s.label(c.mutedForeground)}>Sold Date (leave empty if not sold)</Text>
                  <TextInput
                    value={lot.soldDate}
                    onChangeText={(val) => updateLot(lot.id, 'soldDate', val)}
                    placeholder="Empty if open"
                    placeholderTextColor={c.mutedForeground}
                    editable={!saving}
                    style={field}
                  />
                </View>

                <View style={{ flex: 1.1, gap: 3 }}>
                  <Text style={s.label(c.mutedForeground)}>
                    Sold Price {currency ? `(${currency})` : ''}
                  </Text>
                  <TextInput
                    value={lot.soldPrice}
                    onChangeText={(val) => updateLot(lot.id, 'soldPrice', val)}
                    keyboardType="decimal-pad"
                    placeholder="If sold"
                    placeholderTextColor={c.mutedForeground}
                    editable={!saving}
                    style={field}
                  />
                </View>
              </View>
            </View>
          );
        })}
      </View>

      {/* Add Lot Button */}
      <Pressable
        accessibilityRole="button"
        onPress={addLot}
        disabled={saving}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          paddingVertical: 8,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: c.border,
          borderStyle: 'dashed',
          backgroundColor: c.card,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Feather name="plus" size={13} color={c.foreground} />
        <Text style={{ fontFamily: F.s, fontSize: 12, color: c.foreground }}>
          Add Another Purchase Date / Lot
        </Text>
      </Pressable>

      {/* Tax Guidelines Callout */}
      <View style={{ backgroundColor: c.card, borderRadius: 8, padding: 9, gap: 4, borderWidth: 1, borderColor: c.border }}>
        <Text style={{ fontFamily: F.b, fontSize: 10.5, letterSpacing: 0.4, textTransform: 'uppercase', color: c.mutedForeground }}>
          Tax Holding Period Guidelines
        </Text>
        <Text style={{ fontFamily: F.r, fontSize: 11, lineHeight: 15, color: c.mutedForeground }}>
          • <Text style={{ fontFamily: F.b, color: c.foreground }}>Short-term position</Text> (held 1 year or less): Gains are taxed at your ordinary federal income tax rate (10% to 37%).
        </Text>
        <Text style={{ fontFamily: F.r, fontSize: 11, lineHeight: 15, color: c.mutedForeground }}>
          • <Text style={{ fontFamily: F.b, color: c.foreground }}>Long-term position</Text> (held more than 1 year): Gains qualify for lower federal rates of 0%, 15%, or 20%, depending on your taxable income.
        </Text>
      </View>

      {!currency && (
        <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>
          Waiting for analysis to confirm the trading currency.
        </Text>
      )}

      {error && (
        <Text
          testID={`holding-error-${symbol}`}
          accessibilityRole="alert"
          style={{ fontFamily: F.m, fontSize: 12, lineHeight: 17, color: c.resistance }}
        >
          {error}
        </Text>
      )}

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable
          testID={`holding-cancel-${symbol}`}
          accessibilityRole="button"
          disabled={saving}
          onPress={onDone}
          style={({ pressed }) => [s.btn, { borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1 }]}
        >
          <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>Cancel</Text>
        </Pressable>
        <Pressable
          testID={`holding-save-${symbol}`}
          accessibilityRole="button"
          disabled={saving}
          onPress={() => { void save(); }}
          style={({ pressed }) => [s.btn, { flex: 1, backgroundColor: c.ink, opacity: pressed || saving ? 0.7 : 1 }]}
        >
          {saving && <ActivityIndicator size="small" color={c.primaryForeground} />}
          <Text style={{ fontFamily: F.s, fontSize: 13, color: c.primaryForeground }}>
            {saving ? 'Saving...' : 'Save holding'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = {
  box: { borderRadius: 12, padding: 12, gap: 10 },
  btn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  label: (col: string) => ({
    fontFamily: F.s,
    fontSize: 10,
    letterSpacing: 0.5,
    textTransform: 'uppercase' as const,
    color: col,
  }),
};
