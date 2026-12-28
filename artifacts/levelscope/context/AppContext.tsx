import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import {
  PORTFOLIO_KEY, LEGACY_WATCHLIST_KEY, WATCHLISTS_KEY, PRESET_WATCHLISTS,
  emptyPortfolio, restorePortfolio,
  restoreNamedWatchlists, upsertNamedWatchlist, deleteNamedWatchlist, applyWatchlist,
  addTicker, removeTicker, moveTicker, setHolding, clearPosition, importPositions,
  type Holding, type PortfolioState, type SavedWatchlist,
} from './portfolio-state';
import { flightRecorder } from '@/lib/flight-recorder';
export type { Holding, SavedWatchlist } from './portfolio-state';

type LoadWatchlistResult = { ok: boolean; name?: string; count?: number; keptHeld?: string[]; error?: string };

type Ctx = {
  symbol: string;
  setSymbol: (s: string) => void;
  watchlist: string[];
  holdings: Record<string, Holding>;
  ready: boolean;
  presetWatchlists: readonly SavedWatchlist[];
  savedWatchlists: SavedWatchlist[];
  activeWatchlistName: string | null;
  isSaved: (s: string) => boolean;
  add: (s: string) => Promise<boolean>;
  toggle: (s: string) => Promise<boolean>;
  remove: (s: string) => Promise<boolean>;
  move: (s: string, direction: -1 | 1) => Promise<boolean>;
  saveHolding: (s: string, holding: Holding) => Promise<boolean>;
  clearHolding: (s: string) => Promise<boolean>;
  importHoldings: (positions: Record<string, Holding>) => Promise<boolean>;
  saveWatchlistAs: (name: string) => Promise<{ ok: boolean; error?: string; name?: string }>;
  loadWatchlist: (name: string) => Promise<LoadWatchlistResult>;
  deleteWatchlist: (name: string) => Promise<{ ok: boolean; error?: string }>;
};
const AppContext = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [symbol, setSymbolState] = useState<string>('AAPL');
  const [portfolio, setPortfolio] = useState<PortfolioState>(emptyPortfolio);
  const [savedWatchlists, setSavedWatchlists] = useState<SavedWatchlist[]>([]);
  const [activeWatchlistName, setActiveWatchlistName] = useState<string | null>(null);
  const [ready, setReady] = useState<boolean>(false);
  const current = useRef<PortfolioState>(portfolio);
  const watchlistsRef = useRef<SavedWatchlist[]>([]);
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
        const rawLists = await AsyncStorage.getItem(WATCHLISTS_KEY).catch(() => null);
        const named = restoreNamedWatchlists(rawLists);
        if (!active) return;
        current.current = saved;
        watchlistsRef.current = named;
        writable.current = true;
        setPortfolio(saved);
        setSavedWatchlists(named);
        // Highlight matching preset/custom list if the current tickers match exactly.
        const key = saved.watchlist.join(',');
        const match = [...PRESET_WATCHLISTS, ...named].find((w) => w.tickers.join(',') === key);
        setActiveWatchlistName(match?.name ?? null);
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

  const saveWatchlistAs = useCallback(async (rawName: string) => {
    try {
      const next = upsertNamedWatchlist(watchlistsRef.current, rawName, current.current.watchlist);
      await AsyncStorage.setItem(WATCHLISTS_KEY, JSON.stringify(next));
      const trimmed = rawName.trim().replace(/\s+/g, ' ');
      watchlistsRef.current = next;
      setSavedWatchlists(next);
      setActiveWatchlistName(trimmed);
      flightRecorder.record('interaction', 'watchlist_saved', { name: trimmed, count: current.current.watchlist.length });
      return { ok: true, name: trimmed };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not save watchlist.' };
    }
  }, []);

  const loadWatchlist = useCallback(async (name: string): Promise<LoadWatchlistResult> => {
    const target = [...PRESET_WATCHLISTS, ...watchlistsRef.current].find(
      (w) => w.name.toLowerCase() === name.trim().toLowerCase(),
    );
    if (!target) return { ok: false, error: `Watchlist "${name}" was not found.` };
    let keptHeld: string[] = [];
    const ok = await commit((state) => {
      const applied = applyWatchlist(state, target.tickers);
      keptHeld = applied.keptHeld;
      return applied.state;
    });
    if (!ok) return { ok: false, error: 'Could not load watchlist.' };
    setActiveWatchlistName(target.name);
    if (target.tickers.length > 0 && !target.tickers.includes(symbol)) {
      setSymbolState(target.tickers[0]!);
    }
    flightRecorder.record('interaction', 'watchlist_loaded', {
      name: target.name,
      count: target.tickers.length,
      keptHeld: keptHeld.length,
    });
    return { ok: true, name: target.name, count: target.tickers.length, keptHeld };
  }, [commit, symbol]);

  const deleteWatchlist = useCallback(async (name: string) => {
    try {
      const next = deleteNamedWatchlist(watchlistsRef.current, name);
      await AsyncStorage.setItem(WATCHLISTS_KEY, JSON.stringify(next));
      watchlistsRef.current = next;
      setSavedWatchlists(next);
      if (activeWatchlistName?.toLowerCase() === name.trim().toLowerCase()) {
        setActiveWatchlistName(null);
      }
      flightRecorder.record('interaction', 'watchlist_deleted', { name });
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not delete watchlist.' };
    }
  }, [activeWatchlistName]);

  const value = useMemo(() => ({
    symbol, setSymbol, watchlist, holdings, ready,
    presetWatchlists: PRESET_WATCHLISTS, savedWatchlists, activeWatchlistName,
    isSaved, add, toggle, remove, move, saveHolding, clearHolding, importHoldings,
    saveWatchlistAs, loadWatchlist, deleteWatchlist,
  }),
    [symbol, setSymbol, watchlist, holdings, ready, savedWatchlists, activeWatchlistName,
      isSaved, add, toggle, remove, move, saveHolding, clearHolding, importHoldings,
      saveWatchlistAs, loadWatchlist, deleteWatchlist]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const c = useContext(AppContext);
  if (!c) throw new Error('useApp must be inside AppProvider');
  return c;
}
