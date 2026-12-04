import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import { useApp } from '@/context/AppContext';
import {
  ORDER_BOOK_KEY,
  analyzeOrderBook,
  emptyOrderBook,
  importOrdersFromHoldings,
  removeOrder,
  restoreOrderBook,
  upsertOrder,
  validateOrderInput,
  type AnalyzedOrder,
  type OrderBookState,
  type OrderEntry,
  type OrderSide,
} from './order-book-state';

export type { AnalyzedOrder, OrderEntry, OrderSide, TaxRuleFlag } from './order-book-state';

export interface SaveOrderInput {
  id?: string;
  symbol: string;
  side: OrderSide;
  placedDate: string;
  executedDate: string | null;
  quantity: number | string;
  costBasis: number | string;
  currency?: string;
  notes?: string;
}

type OrderBookCtx = {
  orders: OrderEntry[];
  analyzedOrders: AnalyzedOrder[];
  ready: boolean;
  saveOrder: (input: SaveOrderInput) => Promise<boolean>;
  executeOrder: (orderId: string, executedDate?: string) => Promise<boolean>;
  deleteOrder: (orderId: string) => Promise<boolean>;
  syncFromPortfolio: () => Promise<number>;
};

const OrderBookContext = createContext<OrderBookCtx | null>(null);

export function OrderBookProvider({ children }: { children: React.ReactNode }) {
  const { holdings } = useApp();
  const [state, setState] = useState<OrderBookState>(emptyOrderBook);
  const [ready, setReady] = useState(false);
  const current = useRef<OrderBookState>(state);
  const writable = useRef(false);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(ORDER_BOOK_KEY);
        const restored = restoreOrderBook(raw);
        if (!active) return;
        current.current = restored;
        writable.current = true;
        setState(restored);
      } catch {
        if (active) {
          Alert.alert(
            'Order book unavailable',
            'Saved order book entries could not be read. Nothing was overwritten.',
          );
        }
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
      writable.current = false;
    };
  }, []);

  const commit = useCallback((change: (prev: OrderBookState) => OrderBookState): Promise<boolean> => {
    const work = queue.current.then(async () => {
      if (!writable.current) {
        Alert.alert('Order book not ready', 'Saved data is still loading.');
        return false;
      }
      try {
        const next = change(current.current);
        if (next === current.current) return true;
        await AsyncStorage.setItem(ORDER_BOOK_KEY, JSON.stringify(next));
        current.current = next;
        setState(next);
        return true;
      } catch (err) {
        Alert.alert(
          'Order not saved',
          err instanceof Error ? err.message : 'The order could not be saved.',
        );
        return false;
      }
    });
    queue.current = work.then(() => undefined);
    return work;
  }, []);

  const saveOrder = useCallback(
    (input: SaveOrderInput) =>
      commit((prev) => {
        const existing = input.id ? prev.orders.find((o) => o.id === input.id) : undefined;
        const validated = validateOrderInput({
          ...input,
          createdAt: existing?.createdAt,
        });
        return upsertOrder(prev, validated);
      }),
    [commit],
  );

  const executeOrder = useCallback(
    (orderId: string, executedDate?: string) =>
      commit((prev) => {
        const target = prev.orders.find((o) => o.id === orderId);
        if (!target) return prev;
        const dateStr = executedDate?.trim() || new Date().toISOString().slice(0, 10);
        const updated = validateOrderInput({
          ...target,
          executedDate: dateStr,
        });
        return upsertOrder(prev, updated);
      }),
    [commit],
  );

  const deleteOrder = useCallback(
    (orderId: string) => commit((prev) => removeOrder(prev, orderId)),
    [commit],
  );

  const syncFromPortfolio = useCallback(async () => {
    let addedCount = 0;
    await commit((prev) => {
      const next = importOrdersFromHoldings(prev, holdings);
      addedCount = Math.max(0, next.orders.length - prev.orders.length);
      return next;
    });
    return addedCount;
  }, [commit, holdings]);

  const analyzedOrders = useMemo(() => analyzeOrderBook(state.orders), [state.orders]);

  const value = useMemo(
    () => ({
      orders: state.orders,
      analyzedOrders,
      ready,
      saveOrder,
      executeOrder,
      deleteOrder,
      syncFromPortfolio,
    }),
    [state.orders, analyzedOrders, ready, saveOrder, executeOrder, deleteOrder, syncFromPortfolio],
  );

  return <OrderBookContext.Provider value={value}>{children}</OrderBookContext.Provider>;
}

export function useOrderBook() {
  const ctx = useContext(OrderBookContext);
  if (!ctx) throw new Error('useOrderBook must be inside OrderBookProvider');
  return ctx;
}
