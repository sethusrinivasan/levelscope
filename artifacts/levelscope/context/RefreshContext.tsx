import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { getGetStockAnalysisQueryKey, type StockAnalysis } from '@workspace/api-client-react';
import { useApp } from '@/context/AppContext';
import {
  refreshStockIncremental,
  type RefreshDebugReport,
  type RefreshTickerDebugEntry,
} from '@/lib/refresh-analysis';
import { flightRecorder } from '@/lib/flight-recorder';

const PREFS_KEY = 'levelscope.prefs.v1';

interface UiPrefs {
  showPosition: boolean;
  debugMode: boolean;
}

const DEFAULT_PREFS: UiPrefs = {
  showPosition: false,
  debugMode: false,
};

function formatRefreshError(error: unknown): string {
  const detail = error as { data?: { error?: string }; message?: string } | null;
  if (typeof detail?.data?.error === 'string') return detail.data.error;
  if (error instanceof TypeError || /network request failed|failed to fetch|networkerror/i.test(detail?.message ?? '')) {
    return 'The app could not reach the stock-data server. Check your connection and retry.';
  }
  if (detail?.message) return detail.message;
  return 'The server returned no usable daily-price data.';
}

type RefreshCtx = {
  showPosition: boolean;
  setShowPosition: (show: boolean) => void;
  debugMode: boolean;
  setDebugMode: (enabled: boolean) => void;
  refreshingAll: boolean;
  refreshProgress: { done: number; total: number } | null;
  refreshError: string | null;
  lastRefreshReport: RefreshDebugReport | null;
  clearLastRefreshReport: () => void;
  refreshAllTickers: (options?: { symbols?: string[]; source?: string }) => Promise<RefreshDebugReport | null>;
};

const RefreshContext = createContext<RefreshCtx | null>(null);

export function RefreshProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { symbol, watchlist, holdings } = useApp();
  const [prefs, setPrefs] = useState<UiPrefs>(DEFAULT_PREFS);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [refreshProgress, setRefreshProgress] = useState<{ done: number; total: number } | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [lastRefreshReport, setLastRefreshReport] = useState<RefreshDebugReport | null>(null);
  const refreshingRef = useRef(false);
  const reportSeq = useRef(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(PREFS_KEY);
        if (!active || !raw) return;
        const parsed = JSON.parse(raw) as Partial<UiPrefs>;
        setPrefs({
          showPosition: typeof parsed.showPosition === 'boolean' ? parsed.showPosition : DEFAULT_PREFS.showPosition,
          debugMode: typeof parsed.debugMode === 'boolean' ? parsed.debugMode : DEFAULT_PREFS.debugMode,
        });
      } catch {
        // Ignore malformed preference storage and keep defaults
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const updatePrefs = useCallback((patch: Partial<UiPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      void AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const setShowPosition = useCallback((show: boolean) => {
    updatePrefs({ showPosition: show });
  }, [updatePrefs]);

  const setDebugMode = useCallback((enabled: boolean) => {
    updatePrefs({ debugMode: enabled });
    flightRecorder.record('interaction', 'debug_mode_toggled', { enabled });
  }, [updatePrefs]);

  const clearLastRefreshReport = useCallback(() => {
    setLastRefreshReport(null);
  }, []);

  const refreshAllTickers = useCallback(
    async (options?: { symbols?: string[]; source?: string }): Promise<RefreshDebugReport | null> => {
      if (refreshingRef.current) return null;

      const targetSet = new Set<string>();
      const baseList = options?.symbols
        ? options.symbols
        : [
            symbol,
            ...watchlist,
            ...Object.keys(holdings).filter((s) => (holdings[s]?.shares ?? 0) > 0),
          ];

      for (const item of baseList) {
        const normalized = item.trim().toUpperCase();
        if (normalized) targetSet.add(normalized);
      }

      const targets = Array.from(targetSet);
      if (!targets.length) return null;

      refreshingRef.current = true;
      setRefreshingAll(true);
      setRefreshError(null);
      setRefreshProgress({ done: 0, total: targets.length });

      const startedAt = new Date().toISOString();
      const entriesBySymbol = new Map<string, RefreshTickerDebugEntry>();
      const workQueue = [...targets];
      let done = 0;

      const worker = async () => {
        for (let target = workQueue.shift(); target; target = workQueue.shift()) {
          const queryKey = getGetStockAnalysisQueryKey(target);
          const prev = queryClient.getQueryData<StockAnalysis>(queryKey);
          const fromTimestamp = prev?.marketPriceAsOf ?? prev?.fetchedAt ?? null;
          const fromDate = prev?.asOf ?? null;

          try {
            await queryClient.cancelQueries({ queryKey });
            const fresh = await refreshStockIncremental(target, prev);
            queryClient.setQueryData(queryKey, fresh);

            entriesBySymbol.set(target, {
              symbol: target,
              mode: fresh.refreshMeta?.mode ?? (prev?.candles?.length ? 'incremental' : 'full'),
              fromTimestamp,
              toTimestamp: fresh.marketPriceAsOf ?? fresh.fetchedAt,
              fromDate,
              toDate: fresh.asOf,
              fetchedFromDate: fresh.refreshMeta?.fetchedFromDate ?? (fromDate ?? fresh.candles[0]?.date ?? fresh.asOf),
              fetchedToDate: fresh.refreshMeta?.fetchedToDate ?? fresh.asOf,
              newBarsCount: fresh.refreshMeta?.newBarsCount ?? fresh.candles.length,
              totalBarsCount: fresh.candles.length,
              status: 'ok',
            });
          } catch (error) {
            entriesBySymbol.set(target, {
              symbol: target,
              mode: prev?.candles?.length ? 'incremental' : 'full',
              fromTimestamp,
              toTimestamp: null,
              fromDate,
              toDate: null,
              fetchedFromDate: null,
              fetchedToDate: null,
              newBarsCount: null,
              totalBarsCount: prev?.candles?.length ?? null,
              status: 'error',
              error: formatRefreshError(error),
            });
          } finally {
            done += 1;
            setRefreshProgress({ done, total: targets.length });
          }
        }
      };

      await Promise.all([worker(), worker(), worker()]);

      const finishedAt = new Date().toISOString();
      const entries = targets
        .map((t) => entriesBySymbol.get(t))
        .filter((e): e is RefreshTickerDebugEntry => Boolean(e));

      const failedEntries = entries.filter((e) => e.status === 'error');
      if (failedEntries.length === entries.length && entries[0]?.error) {
        setRefreshError(`${entries[0].error} Any displayed analysis is unchanged.`);
      } else if (failedEntries.length > 0) {
        setRefreshError(
          `Could not refresh: ${failedEntries.map((e) => e.symbol).join(', ')}. Previous cached results are kept.`,
        );
      }

      reportSeq.current += 1;
      const report: RefreshDebugReport = {
        id: reportSeq.current,
        source: options?.source ?? 'Refresh price & recalculate all',
        startedAt,
        finishedAt,
        tickers: targets,
        entries,
      };
      setLastRefreshReport(report);
      flightRecorder.record('api', 'refresh_all_complete', {
        tickers: targets.length,
        ok: entries.length - failedEntries.length,
        errors: failedEntries.length,
      });
      setRefreshingAll(false);
      refreshingRef.current = false;
      return report;
    },
    [symbol, watchlist, holdings, queryClient],
  );

  const value = useMemo(
    () => ({
      showPosition: prefs.showPosition,
      setShowPosition,
      debugMode: prefs.debugMode,
      setDebugMode,
      refreshingAll,
      refreshProgress,
      refreshError,
      lastRefreshReport,
      clearLastRefreshReport,
      refreshAllTickers,
    }),
    [
      prefs.showPosition,
      setShowPosition,
      prefs.debugMode,
      setDebugMode,
      refreshingAll,
      refreshProgress,
      refreshError,
      lastRefreshReport,
      clearLastRefreshReport,
      refreshAllTickers,
    ],
  );

  return <RefreshContext.Provider value={value}>{children}</RefreshContext.Provider>;
}

export function useRefresh() {
  const c = useContext(RefreshContext);
  if (!c) throw new Error('useRefresh must be inside RefreshProvider');
  return c;
}
