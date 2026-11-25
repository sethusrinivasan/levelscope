import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';

const KEY = 'levelwise.watchlist.v1';
const STARTER_TICKERS = ['NVDA', 'MSFT', 'AMZN', 'PLTR', 'GOOG', 'HOOD'];
type Ctx = {
  symbol: string;
  setSymbol: (s: string) => void;
  watchlist: string[];
  ready: boolean;
  isSaved: (s: string) => boolean;
  toggle: (s: string) => void;
  remove: (s: string) => void;
};
const AppContext = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [symbol, setSymbolState] = useState<string>('PLTR');
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [ready, setReady] = useState<boolean>(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then(async (v) => {
        if (v === null) {
          // Seed only once. An intentionally emptied list stays empty on restart.
          await AsyncStorage.setItem(KEY, JSON.stringify(STARTER_TICKERS));
          setWatchlist([...STARTER_TICKERS]);
          return;
        }
        const saved: unknown = JSON.parse(v);
        if (!Array.isArray(saved) || saved.some((ticker) => typeof ticker !== 'string')) {
          throw new Error('Invalid saved watchlist');
        }
        setWatchlist([...new Set((saved as string[]).map((ticker) => ticker.trim().toUpperCase()).filter(Boolean))]);
      })
      .catch(() => Alert.alert('Watchlist unavailable', 'Your saved watchlist could not be read from this device.'))
      .finally(() => setReady(true));
  }, []);

  const persist = useCallback((next: string[]) => {
    setWatchlist(next);
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => Alert.alert('Watchlist not saved', 'This change could not be saved to this device. Please try again.'));
  }, []);

  const setSymbol = useCallback((s: string) => setSymbolState(s.trim().toUpperCase()), []);
  const isSaved = useCallback((s: string) => watchlist.includes(s.toUpperCase()), [watchlist]);
  const toggle = useCallback((s: string) => {
    if (!ready) return;
    const u = s.trim().toUpperCase();
    if (!u) return;
    persist(watchlist.includes(u) ? watchlist.filter((x) => x !== u) : [u, ...watchlist]);
  }, [watchlist, persist, ready]);
  const remove = useCallback((s: string) => {
    if (!ready) return;
    persist(watchlist.filter((x) => x !== s.trim().toUpperCase()));
  }, [watchlist, persist, ready]);

  const value = useMemo(() => ({ symbol, setSymbol, watchlist, ready, isSaved, toggle, remove }), [symbol, setSymbol, watchlist, ready, isSaved, toggle, remove]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const c = useContext(AppContext);
  if (!c) throw new Error('useApp must be inside AppProvider');
  return c;
}
