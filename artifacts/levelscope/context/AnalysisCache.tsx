import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { getGetStockAnalysisQueryKey, type StockAnalysis } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';

const PREFIX = 'levelscope.analysis.v1:';
const LEGACY_PREFIX = 'levelwise.analysis.v1:';
export const ANALYSIS_CACHE_OPTIONS = {
  staleTime: Infinity,
  gcTime: Infinity,
  refetchOnMount: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  refetchInterval: false as const,
};
const isAnalysisKey = (key: readonly unknown[]) =>
  key.length === 1 && typeof key[0] === 'string' && /^\/api\/stocks\/[^/]+\/analysis$/.test(key[0]);

// Read before mounting screens so a returning user never fetches over saved data.
export function AnalysisCache({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  const colors = useColors();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    const writes = new Map<string, Promise<void>>();
    let warned = false;
    const warn = () => {
      if (!warned) {
        warned = true;
        Alert.alert('Analysis cache unavailable', 'Some calculated details could not be saved or restored on this device. Results remain available for this session, but may need loading again after reopening.');
      }
    };
    void (async () => {
      try {
        const allKeys = await AsyncStorage.getAllKeys();
        const keys = allKeys.filter(k => k.startsWith(PREFIX) || k.startsWith(LEGACY_PREFIX));
        const entries = keys.length ? await AsyncStorage.multiGet(keys) : [];
        if (!active) return;
        for (const [key, raw] of entries) {
          try {
            if (!raw) continue;
            const data = JSON.parse(raw) as StockAnalysis;
            const symbol = key.startsWith(PREFIX) ? key.slice(PREFIX.length) : key.slice(LEGACY_PREFIX.length);
            if (data.symbol !== symbol || !Number.isFinite(Date.parse(data.fetchedAt)) ||
                !Array.isArray(data.candles) || !Array.isArray(data.levels) || !data.indicators ||
                typeof data.price !== 'number' || !Array.isArray(data.methodology)) {
              throw new Error('Invalid cached analysis');
            }
            client.setQueryData(getGetStockAnalysisQueryKey(symbol), data, { updatedAt: Date.parse(data.fetchedAt) });
          } catch { warn(); }
        }
      } catch { warn(); }
      if (!active) return;
      unsubscribe = client.getQueryCache().subscribe(event => {
        if (event.type !== 'updated' || event.action.type !== 'success' || !isAnalysisKey(event.query.queryKey)) return;
        const data = event.query.state.data as StockAnalysis | undefined;
        if (!data) return;
        // Use the requested symbol key, which can differ from Yahoo's canonical symbol.
        const symbol = String(event.query.queryKey[0]).split('/')[3];
        const storageKey = PREFIX + symbol;
        const serialized = JSON.stringify({ ...data, symbol });
        // Serialize writes for a ticker so an older result cannot replace a refresh.
        const write = (writes.get(storageKey) ?? Promise.resolve())
          .then(() => AsyncStorage.setItem(storageKey, serialized))
          .catch(warn);
        writes.set(storageKey, write);
      });
      setReady(true);
    })();
    return () => { active = false; unsubscribe?.(); };
  }, [client]);
  if (!ready) return (
    <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center', gap: 12 }}>
      <ActivityIndicator color={colors.primary} />
      <Text style={{ color: colors.foreground }}>Restoring saved analysis…</Text>
    </View>
  );
  return <>{children}</>;
}
