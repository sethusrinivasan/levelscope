import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { getGetStockAnalysisQueryKey, getGetStockAnalysisQueryOptions } from '@workspace/api-client-react';
import type { StockAnalysis } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/context/AppContext';
import type { Holding } from '@/context/AppContext';
import { Card, Eyebrow, F, fmt, tap } from '@/components/ui';
import { parsePortfolioCsv, SAMPLE_PORTFOLIO_CSV } from '@/lib/portfolio-import';
import type { ImportedPosition } from '@/lib/portfolio-import';
import { MAX_CSV_BYTES, pickPortfolioFile } from '@/lib/pick-portfolio-file';

type Row = ImportedPosition & { currency: string; existing: Holding | null };
type Preview = { source: string; rowCount: number; rows: Row[] };

const REPLACE_TEXT = 'Replaces holdings for tickers in this file; other holdings stay unchanged. Import the complete purchase history for each included ticker.';

function errText(e: unknown) {
  return e instanceof Error ? e.message : 'Something went wrong reading the CSV.';
}

export function PortfolioImport() {
  const c = useColors();
  const client = useQueryClient();
  const { holdings, importHoldings, ready } = useApp();
  const revision = useRef(0);
  const [open, setOpen] = useState(false);
  const [paste, setPaste] = useState(false);
  const [showFormat, setShowFormat] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ title: string; lines: string[] } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, setPending] = useState<{ text: string; source: string } | null>(null);
  const [result, setResult] = useState<string | null>(null);

  const build = async (csv: string, source: string) => {
    const generation = ++revision.current;
    setError(null); setResult(null); setPreview(null); setPending({ text: csv, source });
    if (csv.length > MAX_CSV_BYTES) return setError({ title: 'CSV too large', lines: ['Limit is 1 MB.'] });
    let parsed;
    try { parsed = parsePortfolioCsv(csv); } catch (e) { return setError({ title: 'CSV not imported', lines: [errText(e)] }); }
    setBusy(`Checking currencies 0/${parsed.positions.length}...`);
    const queue = parsed.positions.map((p) => p.symbol);
    const cur: Record<string, string> = {};
    const bad: string[] = [];
    let done = 0;
    const worker = async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        try {
          const cached = client.getQueryData<StockAnalysis>(getGetStockAnalysisQueryKey(s));
          const data = cached ?? await client.fetchQuery({ ...getGetStockAnalysisQueryOptions(s), staleTime: Infinity });
          if (!data?.currency) throw new Error('no currency');
          cur[s] = data.currency;
        } catch (e) { bad.push(`${s} (${errText(e)})`); }
        done += 1;
        if (generation === revision.current) setBusy(`Checking currencies ${done}/${parsed.positions.length}...`);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (generation !== revision.current) return;
    setBusy(null);
    if (bad.length) return setError({ title: 'Could not verify every symbol. Nothing was imported.', lines: bad.sort() });
    const rows: Row[] = parsed.positions.map((p) => ({ ...p, currency: cur[p.symbol], existing: holdings[p.symbol] ?? null }));
    const mismatch = rows.filter((r) => r.existing && r.existing.currency && r.existing.currency !== r.currency);
    if (mismatch.length) return setError({ title: 'Currency mismatch. Nothing was imported.', lines: mismatch.map((r) => `${r.symbol}: saved in ${r.existing!.currency}, Yahoo quotes ${r.currency}`) });
    setPreview({ source, rowCount: parsed.rowCount, rows });
  };

  const pickFile = () => {
    tap(); setError(null); setResult(null);
    // Picker is invoked synchronously from the press for web user activation.
    pickPortfolioFile().then((r) => {
      if (r.kind === 'cancel') return;
      void build(r.text, r.name);
    }).catch((e) => setError({ title: 'File not read', lines: [errText(e)] }));
  };

  const confirm = async () => {
    if (!preview) return;
    tap(); setBusy('Saving...'); setError(null);
    const map: Record<string, Holding> = {};
    preview.rows.forEach((r) => { map[r.symbol] = { shares: r.shares, averageCost: r.averageCost, currency: r.currency }; });
    let ok = false;
    try { ok = await importHoldings(map); } catch { ok = false; }
    setBusy(null);
    if (!ok) return setError({ title: 'Import not saved', lines: ['Your portfolio is unchanged. Review and try again.'] });
    const n = preview.rows.length;
    setPreview(null); setPending(null); setText('');
    setResult(`Imported ${n} holding${n === 1 ? '' : 's'} from ${preview.source}. Home totals now use these positions with cached prices.`);
  };

  const cancel = () => { tap(); setPreview(null); setPending(null); setError(null); };
  const changeText = (value: string) => {
    revision.current++;
    setText(value); setPreview(null); setPending(null); setError(null); setResult(null);
  };

  const totals = preview ? Object.entries(preview.rows.reduce<Record<string, number>>((a, r) => { a[r.currency] = (a[r.currency] ?? 0) + r.invested; return a; }, {})) : [];

  return (
    <Card style={{ gap: 12 }}>
      <Pressable testID="import-toggle" accessibilityRole="button" accessibilityLabel="Import portfolio" accessibilityState={{ expanded: open }} onPress={() => { tap(); setOpen(!open); }} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Eyebrow>Import portfolio</Eyebrow>
          <Text style={{ fontFamily: F.r, fontSize: 12.5, color: c.mutedForeground, marginTop: 3 }}>CSV UTF-8 purchase history. Read on this device, never uploaded.</Text>
        </View>
        <Feather name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.mutedForeground} />
      </Pressable>
      {open && (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable testID="import-file" accessibilityRole="button" disabled={!!busy || !ready} onPress={pickFile}
              style={({ pressed }) => [s.btn, { flex: 1, backgroundColor: c.ink, opacity: pressed || busy ? 0.7 : 1 }]}>
              <Feather name="file-text" size={14} color={c.primaryForeground} />
              <Text style={{ fontFamily: F.s, fontSize: 13, color: c.primaryForeground }}>Choose CSV file</Text>
            </Pressable>
            <Pressable testID="import-paste-toggle" accessibilityRole="button" onPress={() => { tap(); setPaste(!paste); }}
              style={({ pressed }) => [s.btn, { paddingHorizontal: 14, backgroundColor: c.secondary, opacity: pressed ? 0.7 : 1 }]}>
              <Feather name="clipboard" size={14} color={c.foreground} />
              <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>{paste ? 'Hide paste' : 'Paste'}</Text>
            </Pressable>
          </View>
          <Pressable testID="import-format-toggle" accessibilityRole="button" onPress={() => setShowFormat(!showFormat)}>
            <Text style={{ fontFamily: F.s, fontSize: 12, color: c.highlight }}>{showFormat ? 'Hide format' : 'Show format'}</Text>
          </Pressable>
          {showFormat && (
            <View style={[s.box, { backgroundColor: c.secondary, gap: 6 }]}>
              <Text style={{ fontFamily: F.r, fontSize: 12, lineHeight: 17, color: c.foreground }}>
                Header row: Date,StockTicker,Quantity,PurchasePrice. Dates YYYY-MM-DD or M/D/YYYY. One positive purchase per row; identical rows count as separate purchases. Max 1 MB, 5000 rows, 100 tickers. Excel files must be saved as CSV UTF-8.
              </Text>
              <Text selectable style={{ fontFamily: F.m, fontSize: 11.5, color: c.mutedForeground }}>{SAMPLE_PORTFOLIO_CSV}</Text>
              <Pressable testID="import-use-sample" disabled={!!busy} onPress={() => { setPaste(true); changeText(SAMPLE_PORTFOLIO_CSV); }}>
                <Text style={{ fontFamily: F.s, fontSize: 12, color: c.highlight }}>Paste sample into editor</Text>
              </Pressable>
            </View>
          )}
          {paste && (
            <View style={{ gap: 8 }}>
              <TextInput testID="import-csv-input" accessibilityLabel="Portfolio CSV text" editable={!busy} multiline value={text} onChangeText={changeText}
                placeholder={'Date,StockTicker,Quantity,PurchasePrice\n2024-01-15,MSFT,1,400'} placeholderTextColor={c.mutedForeground}
                autoCapitalize="none" autoCorrect={false} textAlignVertical="top"
                style={{ minHeight: 120, maxHeight: 240, borderWidth: 1, borderColor: c.input, borderRadius: 12, padding: 12, fontFamily: F.m, fontSize: 13, color: c.foreground, backgroundColor: c.background }} />
              <Pressable testID="import-paste-preview" accessibilityRole="button" disabled={!ready || !!busy || !text.trim()} onPress={() => { tap(); void build(text, 'pasted text'); }}
                style={({ pressed }) => [s.btn, { backgroundColor: c.secondary, opacity: pressed || busy || !text.trim() ? 0.6 : 1 }]}>
                <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>Preview pasted CSV</Text>
              </Pressable>
            </View>
          )}
          {busy && <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><ActivityIndicator size="small" color={c.mutedForeground} /><Text style={{ fontFamily: F.m, fontSize: 12, color: c.mutedForeground }}>{busy}</Text></View>}
          {error && (
            <View testID="import-error" accessibilityRole="alert" style={[s.box, { backgroundColor: c.resistanceSoft, gap: 4 }]}>
              <Text style={{ fontFamily: F.s, fontSize: 13, color: c.resistance }}>{error.title}</Text>
              {error.lines.map((l) => <Text key={l} style={{ fontFamily: F.r, fontSize: 12, lineHeight: 17, color: c.foreground }}>{l}</Text>)}
              {pending && !busy && !preview && (
                <Pressable testID="import-retry" onPress={() => { void build(pending.text, pending.source); }}>
                  <Text style={{ fontFamily: F.s, fontSize: 12, color: c.resistance, marginTop: 4 }}>Retry</Text>
                </Pressable>
              )}
            </View>
          )}
          {result && <Text testID="import-result" style={{ fontFamily: F.m, fontSize: 12.5, color: c.support }}>{result}</Text>}
          {preview && (
            <View testID="import-preview" style={{ gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, paddingTop: 12 }}>
              <Text style={{ fontFamily: F.b, fontSize: 15, color: c.foreground }}>Review before importing</Text>
              <Text style={{ fontFamily: F.m, fontSize: 12, color: c.mutedForeground }}>{preview.source}: {preview.rowCount} row{preview.rowCount === 1 ? '' : 's'}, {preview.rows.length} ticker{preview.rows.length === 1 ? '' : 's'}</Text>
              <Text style={{ fontFamily: F.r, fontSize: 12, lineHeight: 17, color: c.mutedForeground }}>
                Shares = sum of quantities. Invested = sum of quantity × purchase price. Weighted average = invested ÷ shares.
              </Text>
              {preview.rows.map((r) => (
                <View key={r.symbol} testID={`import-position-${r.symbol}`} style={[s.box, { backgroundColor: c.secondary, gap: 4 }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontFamily: F.b, fontSize: 14, color: c.foreground }}>{r.symbol}</Text>
                    <Text style={{ fontFamily: F.m, fontSize: 12, color: c.mutedForeground }}>{r.currency} · {r.rowCount} purchase{r.rowCount === 1 ? '' : 's'}</Text>
                  </View>
                  <Text style={{ fontFamily: F.m, fontSize: 12.5, color: c.foreground, fontVariant: ['tabular-nums'] }}>
                    {fmt(r.shares, 4)} sh @ {fmt(r.averageCost, 4)} avg = {fmt(r.invested)} {r.currency}
                  </Text>
                  <Text style={{ fontFamily: F.r, fontSize: 11.5, color: c.mutedForeground }}>{r.firstDate === r.lastDate ? r.firstDate : `${r.firstDate} to ${r.lastDate}`}</Text>
                  {r.existing && (
                    <Text style={{ fontFamily: F.m, fontSize: 12, color: c.resistance }}>
                      Replaces saved {fmt(r.existing.shares, 4)} sh @ {fmt(r.existing.averageCost, 4)} with {fmt(r.shares, 4)} sh @ {fmt(r.averageCost, 4)}
                    </Text>
                  )}
                </View>
              ))}
              {totals.map(([cur, v]) => <Text key={cur} style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>Invested {fmt(v)} {cur}</Text>)}
              <Text style={{ fontFamily: F.m, fontSize: 12, lineHeight: 17, color: c.foreground }}>{REPLACE_TEXT}</Text>
              <Text style={{ fontFamily: F.r, fontSize: 11.5, lineHeight: 16, color: c.mutedForeground }}>
                Purchase prices are read in each ticker's Yahoo quote currency. Fees, dividends, splits and sales are not modeled. Dates are validated only.
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable testID="import-cancel" accessibilityRole="button" disabled={!!busy} onPress={cancel}
                  style={({ pressed }) => [s.btn, { flex: 1, backgroundColor: c.secondary, opacity: pressed ? 0.7 : 1 }]}>
                  <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>Cancel</Text>
                </Pressable>
                <Pressable testID="import-confirm" accessibilityRole="button" disabled={!!busy} onPress={() => { void confirm(); }}
                  style={({ pressed }) => [s.btn, { flex: 2, backgroundColor: c.ink, opacity: pressed || busy ? 0.7 : 1 }]}>
                  <Text style={{ fontFamily: F.s, fontSize: 13, color: c.primaryForeground }}>Import {preview.rows.length} holding{preview.rows.length === 1 ? '' : 's'}</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      )}
    </Card>
  );
}

const s = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 11, borderRadius: 11 },
  box: { padding: 10, borderRadius: 10 },
});
