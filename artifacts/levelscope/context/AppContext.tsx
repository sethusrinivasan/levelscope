import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import {
  PORTFOLIO_KEY, LEGACY_WATCHLIST_KEY, FALLBACK_PORTFOLIO_KEY, FALLBACK_LEGACY_WATCHLIST_KEY,
  emptyPortfolio, restorePortfolio,
  addTicker, removeTicker, moveTicker, setHolding, clearPosition, importPositions,
  type Holding, type PortfolioState,
} from './portfolio-state';
export type { Holding } from './portfolio-state';

type Ctx = {
  symbol: string;
  setSymbol: (s: string) => void;
  watchlist: string[];
  holdings: Record<string, Holding>;
  ready: boolean;
  isSaved: (s: string) => boolean;
  add: (s: string) => Promise<boolean>;
  toggle: (s: string) => Promise<boolean>;
  remove: (s: string) => Promise<boolean>;
  move: (s: string, direction: -1 | 1) => Promise<boolean>;
  saveHolding: (s: string, holding: Holding) => Promise<boolean>;
  clearHolding: (s: string) => Promise<boolean>;
  importHoldings: (positions: Record<string, Holding>) => Promise<boolean>;
};
const AppContext = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [symbol, setSymbolState] = useState<string>('PLTR');
  const [portfolio, setPortfolio] = useState<PortfolioState>(emptyPortfolio);
  const [ready, setReady] = useState<boolean>(false);
  const current = useRef<PortfolioState>(portfolio);
  const writable = useRef(false);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(PORTFOLIO_KEY);
        const legacy = raw === null ? await AsyncStorage.getItem(LEGACY_WATCHLIST_KEY) : null;
        const saved = restorePortfolio(raw, legacy);
        if (raw === null) await AsyncStorage.setItem(PORTFOLIO_KEY, JSON.stringify(saved));
        if (!active) return;
        current.current = saved;
        writable.current = true;
        setPortfolio(saved);
      } catch {
        if (active) Alert.alert('Portfolio unavailable', 'Your saved watchlist or holdings could not be read. Nothing has been overwritten. Reopen the app to retry before making changes.');
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => { active = false; writable.current = false; };
  }, []);

  // One atomic snapshot and a write queue protect holdings and order from rapid edits.
  // State changes only after storage succeeds; failed saves never erase old holdings.
  const commit = useCallback((change: (state: PortfolioState) => PortfolioState): Promise<boolean> => {
    const work = queue.current.then(async () => {
      if (!writable.current) {
        Alert.alert('Portfolio not ready', 'Saved data is not available for editing yet. Reopen the app if loading failed.');
        return false;
      }
      try {
        const next = change(current.current);
        if (next === current.current) return true;
        await AsyncStorage.setItem(PORTFOLIO_KEY, JSON.stringify(next));
        current.current = next;
        setPortfolio(next);
        return true;
      } catch (error) {
        Alert.alert('Change not saved', error instanceof Error ? error.message : 'The change could not be saved. Your previous data is unchanged.');
        return false;
      }
    });
    queue.current = work.then(() => undefined);
    return work;
  }, []);

  const setSymbol = useCallback((s: string) => setSymbolState(s.trim().toUpperCase()), []);
  const { watchlist, holdings } = portfolio;
  const isSaved = useCallback((s: string) => watchlist.includes(s.trim().toUpperCase()), [watchlist]);
  const add = useCallback((s: string) => commit(state => addTicker(state, s)), [commit]);
  const remove = useCallback((s: string) => commit(state => removeTicker(state, s)), [commit]);
  const move = useCallback((s: string, direction: -1 | 1) => commit(state => moveTicker(state, s, direction)), [commit]);
  const saveHolding = useCallback((s: string, holding: Holding) => commit(state => setHolding(state, s, holding)), [commit]);
  const clearHolding = useCallback((s: string) => commit(state => clearPosition(state, s)), [commit]);
  const importHoldings = useCallback((positions: Record<string, Holding>) => commit(state => importPositions(state, positions)), [commit]);
  // Compatibility until every caller uses explicit add/remove controls.
  const toggle = useCallback((s: string) => commit(state => {
    if (state.holdings[s.trim().toUpperCase()]) {
      throw new Error('Remove held stocks from the watchlist controls so you can confirm deletion of the saved holding.');
    }
    return state.watchlist.includes(s.trim().toUpperCase()) ? removeTicker(state, s) : addTicker(state, s);
  }), [commit]);

  const value = useMemo(() => ({ symbol, setSymbol, watchlist, holdings, ready, isSaved, add, toggle, remove, move, saveHolding, clearHolding, importHoldings }),
    [symbol, setSymbol, watchlist, holdings, ready, isSaved, add, toggle, remove, move, saveHolding, clearHolding, importHoldings]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const c = useContext(AppContext);
  if (!c) throw new Error('useApp must be inside AppProvider');
  return c;
}
