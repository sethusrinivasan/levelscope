import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import {
  useOrderBook,
  type AnalyzedOrder,
  type OrderSide,
} from '@/context/OrderBookContext';
import {
  Card,
  Disclaimer,
  Eyebrow,
  F,
  Pulse,
  Segmented,
  fmt,
  tap,
} from '@/components/ui';
import { signed } from '@/components/PortfolioSummary';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';

type OrderFilter = 'All' | 'Open' | 'Executed' | 'Flagged';
const FILTERS: readonly OrderFilter[] = ['All', 'Open', 'Executed', 'Flagged'];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function OrderBookScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { watchlist, holdings, setSymbol } = useApp();
  const {
    analyzedOrders,
    ready,
    saveOrder,
    executeOrder,
    deleteOrder,
    syncFromPortfolio,
  } = useOrderBook();

  const [filter, setFilter] = useState<OrderFilter>('All');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [draftSymbol, setDraftSymbol] = useState('NVDA');
  const [draftSide, setDraftSide] = useState<OrderSide>('buy');
  const [draftPlacedDate, setDraftPlacedDate] = useState(todayIso);
  const [draftExecutedDate, setDraftExecutedDate] = useState('');
  const [draftQty, setDraftQty] = useState('');
  const [draftCostBasis, setDraftCostBasis] = useState('');
  const [draftCurrency, setDraftCurrency] = useState('USD');
  const [draftNotes, setDraftNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const hasHoldings = useMemo(
    () => Object.values(holdings).some((h) => h.shares > 0),
    [holdings],
  );

  const summary = useMemo(() => {
    let openCount = 0;
    let executedCount = 0;
    let warningFlags = 0;
    let realizedPL = 0;
    for (const o of analyzedOrders) {
      if (o.isOpen) openCount += 1;
      else executedCount += 1;
      warningFlags += o.taxFlags.filter((f) => f.severity === 'warning').length;
      if (o.realizedPL !== null) realizedPL += o.realizedPL;
    }
    return {
      total: analyzedOrders.length,
      openCount,
      executedCount,
      warningFlags,
      realizedPL,
    };
  }, [analyzedOrders]);

  const filteredOrders = useMemo(() => {
    const list = analyzedOrders.filter((o) => {
      if (filter === 'Open') return o.isOpen;
      if (filter === 'Executed') return !o.isOpen;
      if (filter === 'Flagged') return o.taxFlags.some((f) => f.severity === 'warning');
      return true;
    });
    return list.slice().sort((a, b) => {
      if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
      const dA = a.executedDate ?? a.placedDate;
      const dB = b.executedDate ?? b.placedDate;
      const dCmp = dB.localeCompare(dA);
      if (dCmp !== 0) return dCmp;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [analyzedOrders, filter]);

  const openNewForm = () => {
    tap();
    setEditingId(undefined);
    setDraftSymbol(watchlist[0] || 'NVDA');
    setDraftSide('buy');
    setDraftPlacedDate(todayIso());
    setDraftExecutedDate('');
    setDraftQty('');
    setDraftCostBasis('');
    setDraftCurrency('USD');
    setDraftNotes('');
    setFormError(null);
    setShowForm(true);
  };

  const openEditForm = (order: AnalyzedOrder) => {
    tap();
    setEditingId(order.id);
    setDraftSymbol(order.symbol);
    setDraftSide(order.side);
    setDraftPlacedDate(order.placedDate);
    setDraftExecutedDate(order.executedDate ?? '');
    setDraftQty(String(order.quantity));
    setDraftCostBasis(String(order.costBasis));
    setDraftCurrency(order.currency);
    setDraftNotes(order.notes ?? '');
    setFormError(null);
    setShowForm(true);
  };

  const handleSave = async () => {
    if (saving) return;
    setFormError(null);
    setStatusMsg(null);
    setSaving(true);
    try {
      const ok = await saveOrder({
        id: editingId,
        symbol: draftSymbol,
        side: draftSide,
        placedDate: draftPlacedDate,
        executedDate: draftExecutedDate.trim() === '' ? null : draftExecutedDate.trim(),
        quantity: draftQty,
        costBasis: draftCostBasis,
        currency: draftCurrency,
        notes: draftNotes,
      });
      if (ok) {
        setShowForm(false);
        setEditingId(undefined);
        setStatusMsg(
          draftExecutedDate.trim() === ''
            ? `Saved open ${draftSide.toUpperCase()} order for ${draftSymbol.trim().toUpperCase()}.`
            : `Saved executed ${draftSide.toUpperCase()} order for ${draftSymbol.trim().toUpperCase()}.`,
        );
      }
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save order.');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncPortfolio = async () => {
    tap();
    const added = await syncFromPortfolio();
    setStatusMsg(
      added > 0
        ? `Imported ${added} order(s) from saved portfolio lots.`
        : 'All saved portfolio lots are already in the Order Book.',
    );
  };

  const topPad = Platform.OS === 'web' ? 67 : insets.top + 8;
  const bottomPad = Platform.OS === 'web' ? 118 : insets.bottom + 96;

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: c.background }}
      keyboardShouldPersistTaps="handled"
      bottomOffset={24}
      contentContainerStyle={{
        paddingTop: topPad,
        paddingBottom: bottomPad,
        paddingLeft: 18 + insets.left,
        paddingRight: 18 + insets.right,
        gap: 16,
      }}
    >
      {/* Header matching Portfolio & Watchlist style */}
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 180 }}>
          <Eyebrow>Transactions & Tax Rules</Eyebrow>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
            <Text style={{ fontFamily: F.b, fontSize: 30, letterSpacing: -1, color: c.foreground }}>
              Order Book
            </Text>
            <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: c.secondary }}>
              <Text style={{ fontFamily: F.b, fontSize: 12, color: c.mutedForeground }}>
                {summary.total}
              </Text>
            </View>
          </View>
          <Text style={{ fontFamily: F.r, fontSize: 13, color: c.mutedForeground, marginTop: 4 }}>
            Track placed and executed buy/sell orders, cost basis, open orders, and holding-period tax flags.
          </Text>
        </View>

        <View style={{ flexDirection: 'row', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
          {hasHoldings && (
            <Pressable
              testID="orderbook-sync-btn"
              accessibilityRole="button"
              onPress={() => { void handleSyncPortfolio(); }}
              style={({ pressed }) => [
                styles.headerBtn,
                { borderColor: c.border, backgroundColor: c.card, opacity: pressed ? 0.75 : 1 },
              ]}
            >
              <Feather name="download-cloud" size={13} color={c.foreground} />
              <Text style={{ fontFamily: F.s, fontSize: 12.5, color: c.foreground }}>Sync Lots</Text>
            </Pressable>
          )}
          <Pressable
            testID="orderbook-add-btn"
            accessibilityRole="button"
            onPress={() => (showForm ? setShowForm(false) : openNewForm())}
            style={({ pressed }) => [
              styles.headerBtn,
              {
                borderColor: c.primary,
                backgroundColor: c.primary,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <Feather name={showForm ? 'x' : 'plus'} size={13} color={c.primaryForeground} />
            <Text style={{ fontFamily: F.s, fontSize: 12.5, color: c.primaryForeground }}>
              {showForm ? 'Cancel' : 'New Order'}
            </Text>
          </Pressable>
        </View>
      </View>

      {statusMsg && (
        <Text style={{ fontFamily: F.m, fontSize: 12, color: c.support }}>
          {statusMsg}
        </Text>
      )}

      {/* Summary Strip */}
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <StatTile label="Open Orders" value={String(summary.openCount)} tone={summary.openCount > 0 ? c.highlight : c.foreground} />
          <StatTile label="Executed" value={String(summary.executedCount)} />
          <StatTile label="Tax Warnings" value={String(summary.warningFlags)} tone={summary.warningFlags > 0 ? '#d97706' : c.support} />
          <StatTile
            label="Matched P/L"
            value={signed(summary.realizedPL)}
            tone={summary.realizedPL >= 0 ? c.support : c.resistance}
          />
        </View>
        <Text style={{ fontFamily: F.r, fontSize: 11.5, lineHeight: 16, color: c.mutedForeground }}>
          Rules checked automatically (FIFO per ticker): IRC §1222 (&gt;1 year + 1 day long-term threshold), 30-day approaching LTCG alert, IRS §1091 ±30-day wash-sale window, open-order unstarted holding period, cross-year execution cutoff, 61-day qualified dividend window, 3.8% NIIT surtax check, and $3,000/yr loss cap.
        </Text>
      </Card>

      {/* Add / Edit Order Form */}
      {showForm && (
        <Card style={{ gap: 12, borderColor: c.primary, borderWidth: 1 }}>
          <Eyebrow>{editingId ? 'Edit Order' : 'Record Stock Order'}</Eyebrow>

          <Segmented
            testID="order-side-toggle"
            options={['BUY', 'SELL'] as const}
            value={draftSide === 'buy' ? 'BUY' : 'SELL'}
            onChange={(val) => setDraftSide(val === 'BUY' ? 'buy' : 'sell')}
          />

          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <View style={{ flex: 1, minWidth: 120, gap: 4 }}>
              <Text style={fieldLabelStyle(c.mutedForeground)}>Ticker Symbol</Text>
              <TextInput
                testID="order-symbol-input"
                value={draftSymbol}
                onChangeText={(t) => setDraftSymbol(t.toUpperCase())}
                placeholder="NVDA"
                placeholderTextColor={c.mutedForeground}
                autoCapitalize="characters"
                autoCorrect={false}
                style={inputStyle(c)}
              />
            </View>
            <View style={{ width: 90, gap: 4 }}>
              <Text style={fieldLabelStyle(c.mutedForeground)}>Currency</Text>
              <TextInput
                testID="order-currency-input"
                value={draftCurrency}
                onChangeText={(t) => setDraftCurrency(t.toUpperCase())}
                placeholder="USD"
                placeholderTextColor={c.mutedForeground}
                autoCapitalize="characters"
                style={inputStyle(c)}
              />
            </View>
          </View>

          {watchlist.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {watchlist.slice(0, 10).map((sym) => (
                <Pressable
                  key={sym}
                  onPress={() => { tap(); setDraftSymbol(sym); }}
                  style={{
                    paddingHorizontal: 9,
                    paddingVertical: 4,
                    borderRadius: 12,
                    backgroundColor: draftSymbol === sym ? c.primary : c.secondary,
                  }}
                >
                  <Text style={{ fontFamily: F.s, fontSize: 11.5, color: draftSymbol === sym ? c.primaryForeground : c.foreground }}>
                    {sym}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}

          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <View style={{ flex: 1, minWidth: 130, gap: 4 }}>
              <Text style={fieldLabelStyle(c.mutedForeground)}>Quantity (Shares)</Text>
              <TextInput
                testID="order-qty-input"
                value={draftQty}
                onChangeText={setDraftQty}
                placeholder="10"
                placeholderTextColor={c.mutedForeground}
                keyboardType="decimal-pad"
                style={inputStyle(c)}
              />
            </View>
            <View style={{ flex: 1, minWidth: 130, gap: 4 }}>
              <Text style={fieldLabelStyle(c.mutedForeground)}>Cost Basis / Price</Text>
              <TextInput
                testID="order-price-input"
                value={draftCostBasis}
                onChangeText={setDraftCostBasis}
                placeholder="145.50"
                placeholderTextColor={c.mutedForeground}
                keyboardType="decimal-pad"
                style={inputStyle(c)}
              />
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <View style={{ flex: 1, minWidth: 140, gap: 4 }}>
              <Text style={fieldLabelStyle(c.mutedForeground)}>Order Placed Date</Text>
              <TextInput
                testID="order-placed-input"
                value={draftPlacedDate}
                onChangeText={setDraftPlacedDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={c.mutedForeground}
                style={inputStyle(c)}
              />
            </View>
            <View style={{ flex: 1, minWidth: 160, gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={fieldLabelStyle(c.mutedForeground)}>Executed Date (blank = Open)</Text>
                <Pressable onPress={() => setDraftExecutedDate(draftExecutedDate ? '' : todayIso())}>
                  <Text style={{ fontFamily: F.s, fontSize: 10.5, color: c.primary }}>
                    {draftExecutedDate ? 'Set Open (null)' : 'Fill Today'}
                  </Text>
                </Pressable>
              </View>
              <TextInput
                testID="order-executed-input"
                value={draftExecutedDate}
                onChangeText={setDraftExecutedDate}
                placeholder="Null (Open Order)"
                placeholderTextColor={c.mutedForeground}
                style={inputStyle(c)}
              />
            </View>
          </View>

          <View style={{ gap: 4 }}>
            <Text style={fieldLabelStyle(c.mutedForeground)}>Notes (optional)</Text>
            <TextInput
              testID="order-notes-input"
              value={draftNotes}
              onChangeText={setDraftNotes}
              placeholder="Limit order @ support zone, tax lot note..."
              placeholderTextColor={c.mutedForeground}
              style={inputStyle(c)}
            />
          </View>

          {formError && (
            <Text accessibilityRole="alert" style={{ fontFamily: F.m, fontSize: 12, color: c.resistance }}>
              {formError}
            </Text>
          )}

          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Pressable
              onPress={() => setShowForm(false)}
              style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 9, backgroundColor: c.secondary }}
            >
              <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>Cancel</Text>
            </Pressable>
            <Pressable
              testID="order-save-btn"
              disabled={saving}
              onPress={() => { void handleSave(); }}
              style={{ paddingHorizontal: 16, paddingVertical: 9, borderRadius: 9, backgroundColor: c.primary, opacity: saving ? 0.65 : 1 }}
            >
              <Text style={{ fontFamily: F.s, fontSize: 13, color: c.primaryForeground }}>
                {saving ? 'Saving...' : editingId ? 'Update Order' : 'Save Order'}
              </Text>
            </Pressable>
          </View>
        </Card>
      )}

      {/* Filter Segmented Control */}
      <Segmented testID="orderbook-filter" options={FILTERS} value={filter} onChange={setFilter} />

      {/* Orders List */}
      {!ready ? (
        <Pulse style={{ height: 140 }} />
      ) : filteredOrders.length === 0 ? (
        <Card style={{ alignItems: 'center', paddingVertical: 30, gap: 10 }}>
          <Feather name="file-text" size={22} color={c.highlight} />
          <Text style={{ fontFamily: F.b, fontSize: 17, color: c.foreground }}>
            {summary.total === 0 ? 'No orders recorded yet' : `No ${filter.toLowerCase()} orders`}
          </Text>
          <Text style={{ fontFamily: F.r, fontSize: 13, color: c.mutedForeground, textAlign: 'center', maxWidth: 320 }}>
            Tap New Order to log a buy or sell order (leave Executed Date blank for open orders){hasHoldings ? ', or tap Sync Lots to import existing portfolio lots' : ''}.
          </Text>
        </Card>
      ) : (
        <View style={{ gap: 12 }}>
          {filteredOrders.map((order) => (
            <Card key={order.id} style={{ gap: 10 }}>
              {/* Top Row */}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', flex: 1 }}>
                  <Text style={{ fontFamily: F.b, fontSize: 18, color: c.foreground }}>{order.symbol}</Text>
                  <View
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 5,
                      backgroundColor: order.side === 'buy' ? c.supportSoft : c.resistanceSoft,
                    }}
                  >
                    <Text style={{ fontFamily: F.b, fontSize: 10.5, color: order.side === 'buy' ? c.support : c.resistance }}>
                      {order.side.toUpperCase()}
                    </Text>
                  </View>
                  <View
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 5,
                      backgroundColor: order.isOpen ? c.highlightSoft : c.secondary,
                    }}
                  >
                    <Text style={{ fontFamily: F.s, fontSize: 10.5, color: order.isOpen ? c.highlight : c.mutedForeground }}>
                      {order.isOpen ? 'OPEN ORDER' : 'EXECUTED'}
                    </Text>
                  </View>
                </View>

                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontFamily: F.b, fontSize: 16, color: c.foreground, fontVariant: ['tabular-nums'] }}>
                    {fmt(order.totalAmount)} {order.currency}
                  </Text>
                  <Text style={{ fontFamily: F.m, fontSize: 11.5, color: c.mutedForeground, fontVariant: ['tabular-nums'] }}>
                    {fmt(order.quantity, 4)} sh @ {fmt(order.costBasis)}
                  </Text>
                </View>
              </View>

              {/* Order Dates & Holding Period Metrics */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
                <MetaCell label="Order Placed" value={order.placedDate} />
                <MetaCell
                  label="Order Executed"
                  value={order.executedDate ?? 'Open (null)'}
                  highlight={order.isOpen}
                />
                <MetaCell label="Cost Basis / Sh" value={`${fmt(order.costBasis)} ${order.currency}`} />
                {!order.isOpen && order.holdingDays !== null && (
                  <MetaCell label="Holding Period" value={`${order.holdingDays} day(s)`} />
                )}
                {!order.isOpen && order.longTermEligibleDate && (
                  <MetaCell label="LTCG Eligible (>1y)" value={order.longTermEligibleDate} />
                )}
                {order.side === 'sell' && order.matchedCostBasisPerShare !== null && (
                  <MetaCell label="Matched Basis" value={`${fmt(order.matchedCostBasisPerShare)} ${order.currency}`} />
                )}
                {order.side === 'sell' && order.realizedPL !== null && (
                  <MetaCell
                    label="Realized P/L"
                    value={`${signed(order.realizedPL)} ${order.currency}`}
                    color={order.realizedPL >= 0 ? c.support : c.resistance}
                  />
                )}
              </View>

              {order.notes && (
                <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>
                  Note: {order.notes}
                </Text>
              )}

              {/* Taxation Rules & Holding Period Flags */}
              {order.taxFlags.length > 0 && (
                <View style={{ gap: 6, backgroundColor: c.secondary, borderRadius: 10, padding: 10 }}>
                  <Eyebrow>Taxation Rules & Flags</Eyebrow>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                    {order.taxFlags.map((flag, idx) => {
                      const bg =
                        flag.severity === 'warning'
                          ? 'rgba(217, 119, 6, 0.16)'
                          : flag.severity === 'positive'
                            ? 'rgba(46, 125, 107, 0.16)'
                            : c.card;
                      const fg =
                        flag.severity === 'warning'
                          ? '#b45309'
                          : flag.severity === 'positive'
                            ? c.support
                            : c.foreground;
                      return (
                        <View
                          key={`${flag.code}-${idx}`}
                          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: bg }}
                        >
                          <Text style={{ fontFamily: F.b, fontSize: 10.5, color: fg }}>
                            {flag.label}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                  {order.taxFlags.map((flag, idx) => (
                    <Text key={`detail-${flag.code}-${idx}`} style={{ fontFamily: F.r, fontSize: 11.5, lineHeight: 16, color: c.secondaryForeground }}>
                      • <Text style={{ fontFamily: F.s }}>{flag.label}:</Text> {flag.detail}
                    </Text>
                  ))}
                </View>
              )}

              {/* Row Actions */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
                {order.isOpen && (
                  <Pressable
                    testID={`execute-order-${order.id}`}
                    onPress={() => {
                      tap();
                      void executeOrder(order.id);
                    }}
                    style={({ pressed }) => [
                      styles.rowBtn,
                      { backgroundColor: c.primary, opacity: pressed ? 0.75 : 1 },
                    ]}
                  >
                    <Feather name="check" size={12} color={c.primaryForeground} />
                    <Text style={{ fontFamily: F.s, fontSize: 11.5, color: c.primaryForeground }}>
                      Execute Today
                    </Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => openEditForm(order)}
                  style={({ pressed }) => [
                    styles.rowBtn,
                    { backgroundColor: c.secondary, opacity: pressed ? 0.75 : 1 },
                  ]}
                >
                  <Feather name="edit-2" size={12} color={c.foreground} />
                  <Text style={{ fontFamily: F.s, fontSize: 11.5, color: c.foreground }}>Edit</Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    tap();
                    setSymbol(order.symbol);
                    router.navigate('/');
                  }}
                  style={({ pressed }) => [
                    styles.rowBtn,
                    { backgroundColor: c.ink, opacity: pressed ? 0.75 : 1 },
                  ]}
                >
                  <Feather name="bar-chart-2" size={12} color={c.primaryForeground} />
                  <Text style={{ fontFamily: F.s, fontSize: 11.5, color: c.primaryForeground }}>
                    Analyze {order.symbol}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    tap();
                    void deleteOrder(order.id);
                  }}
                  style={({ pressed }) => [
                    styles.rowBtn,
                    { backgroundColor: 'transparent', opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <Text style={{ fontFamily: F.s, fontSize: 11.5, color: c.resistance }}>Delete</Text>
                </Pressable>
              </View>
            </Card>
          ))}
        </View>
      )}

      <Disclaimer />
    </KeyboardAwareScrollViewCompat>
  );
}

function StatTile({ label, value, tone }: { label: string; value: string; tone?: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, minWidth: 78, backgroundColor: c.secondary, borderRadius: 10, padding: 9 }}>
      <Text style={{ fontFamily: F.s, fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase', color: c.mutedForeground }}>
        {label}
      </Text>
      <Text style={{ fontFamily: F.b, fontSize: 15, color: tone ?? c.foreground, marginTop: 2, fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

function MetaCell({
  label,
  value,
  highlight,
  color,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  color?: string;
}) {
  const c = useColors();
  return (
    <View style={{ minWidth: 110, flexGrow: 1 }}>
      <Text style={{ fontFamily: F.r, fontSize: 10.5, color: c.mutedForeground }}>{label}</Text>
      <Text
        style={{
          fontFamily: highlight ? F.b : F.m,
          fontSize: 12.5,
          color: color ?? (highlight ? c.highlight : c.foreground),
          marginTop: 1,
          fontVariant: ['tabular-nums'],
        }}
      >
        {value}
      </Text>
    </View>
  );
}

function fieldLabelStyle(color: string) {
  return {
    fontFamily: F.m,
    fontSize: 11.5,
    color,
  };
}

function inputStyle(c: { card: string; input: string; foreground: string }) {
  return {
    borderWidth: 1,
    borderColor: c.input,
    backgroundColor: c.card,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontFamily: F.m,
    fontSize: 13.5,
    color: c.foreground,
  };
}

const styles = StyleSheet.create({
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
  },
  rowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
});
