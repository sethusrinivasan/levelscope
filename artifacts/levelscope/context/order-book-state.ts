import { normalizeTicker, parseDecimal } from '@/lib/portfolio';
import type { Holding } from './portfolio-state';

export type OrderSide = 'buy' | 'sell';

export interface OrderEntry {
  id: string;
  symbol: string;
  side: OrderSide;
  placedDate: string; // YYYY-MM-DD
  executedDate: string | null; // null => open order
  quantity: number;
  costBasis: number; // price per share of purchase or sale
  currency: string;
  notes?: string;
  createdAt: string;
}

export interface OrderBookState {
  version: 1;
  orders: OrderEntry[];
}

export type TaxFlagSeverity = 'warning' | 'info' | 'positive';

export type TaxRuleCode =
  | 'OPEN_ORDER'
  | 'SHORT_TERM'
  | 'LONG_TERM'
  | 'APPROACHING_LONG_TERM'
  | 'EXACT_ANNIVERSARY_BOUNDARY'
  | 'WASH_SALE_RISK'
  | 'WASH_SALE_REPLACEMENT'
  | 'CROSS_YEAR_EXECUTION'
  | 'NIIT_SURTAX'
  | 'LOSS_CAP_CARRYFORWARD'
  | 'QUALIFIED_DIVIDEND_WINDOW';

export interface TaxRuleFlag {
  code: TaxRuleCode;
  label: string;
  severity: TaxFlagSeverity;
  detail: string;
}

export interface AnalyzedOrder extends OrderEntry {
  isOpen: boolean;
  totalAmount: number;
  holdingDays: number | null;
  longTermEligibleDate: string | null;
  daysUntilLongTerm: number | null;
  matchedCostBasisPerShare: number | null;
  realizedPL: number | null;
  isLongTerm: boolean | null;
  taxFlags: TaxRuleFlag[];
}

export const ORDER_BOOK_KEY = 'levelscope.orderbook.v1';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function emptyOrderBook(): OrderBookState {
  return { version: 1, orders: [] };
}

export function isValidIsoDate(value: string | null | undefined): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!DATE_RE.test(trimmed)) return false;
  const ms = Date.parse(`${trimmed}T00:00:00Z`);
  if (!Number.isFinite(ms)) return false;
  return new Date(ms).toISOString().slice(0, 10) === trimmed;
}

function addDaysUtc(dateStr: string, days: number): string {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  return new Date(ms + days * 86400000).toISOString().slice(0, 10);
}

function diffDaysUtc(fromDateStr: string, toDateStr: string): number {
  const fromMs = Date.parse(`${fromDateStr}T00:00:00Z`);
  const toMs = Date.parse(`${toDateStr}T00:00:00Z`);
  return Math.round((toMs - fromMs) / 86400000);
}

/**
 * Under IRC §1222, a position qualifies for long-term capital gains only when
 * held for MORE than 1 year (i.e. strictly after the 1-year anniversary date).
 */
export function longTermThresholdDate(acquiredDate: string): string {
  const [y, m, d] = acquiredDate.split('-').map(Number);
  const anniversary = new Date(Date.UTC(y! + 1, m! - 1, d!));
  anniversary.setUTCDate(anniversary.getUTCDate() + 1);
  return anniversary.toISOString().slice(0, 10);
}

export function isStrictlyLongTerm(acquiredDate: string, endDate: string): boolean {
  if (!isValidIsoDate(acquiredDate) || !isValidIsoDate(endDate)) return false;
  return endDate >= longTermThresholdDate(acquiredDate);
}

export function validateOrderInput(input: {
  id?: string;
  symbol: string;
  side: OrderSide;
  placedDate: string;
  executedDate: string | null | undefined;
  quantity: number | string;
  costBasis: number | string;
  currency?: string;
  notes?: string;
  createdAt?: string;
}): OrderEntry {
  const symbol = normalizeTicker(input.symbol);
  if (!symbol) {
    throw new Error('Enter a valid ticker symbol (e.g. NVDA, PLTR).');
  }
  if (input.side !== 'buy' && input.side !== 'sell') {
    throw new Error('Order side must be Buy or Sell.');
  }
  const placedDate = input.placedDate.trim();
  if (!isValidIsoDate(placedDate)) {
    throw new Error('Order placed date must use YYYY-MM-DD format.');
  }

  let executedDate: string | null = null;
  if (input.executedDate !== null && input.executedDate !== undefined && input.executedDate.trim() !== '') {
    const trimmedExec = input.executedDate.trim();
    if (!isValidIsoDate(trimmedExec)) {
      throw new Error('Order executed date must use YYYY-MM-DD format or remain empty for an open order.');
    }
    if (trimmedExec < placedDate) {
      throw new Error('Order executed date cannot be earlier than the order placed date.');
    }
    executedDate = trimmedExec;
  }

  const quantity =
    typeof input.quantity === 'number' ? input.quantity : parseDecimal(String(input.quantity));
  if (quantity === null || !Number.isFinite(quantity) || quantity <= 0 || quantity > Number.MAX_SAFE_INTEGER) {
    throw new Error('Quantity must be a positive number.');
  }

  const costBasis =
    typeof input.costBasis === 'number' ? input.costBasis : parseDecimal(String(input.costBasis));
  if (
    costBasis === null ||
    !Number.isFinite(costBasis) ||
    costBasis < 0 ||
    !Number.isFinite(quantity * costBasis)
  ) {
    throw new Error('Cost basis per share must be a non-negative number.');
  }

  const currency = (input.currency || 'USD').trim().toUpperCase();
  if (!/^[A-Z]{3,8}$/.test(currency)) {
    throw new Error('Currency must be a 3–8 letter code (e.g. USD).');
  }

  const notes = typeof input.notes === 'string' && input.notes.trim() ? input.notes.trim() : undefined;

  return {
    id: input.id || `ord-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    symbol,
    side: input.side,
    placedDate,
    executedDate,
    quantity,
    costBasis,
    currency,
    ...(notes ? { notes } : {}),
    createdAt: input.createdAt || new Date().toISOString(),
  };
}

export function restoreOrderBook(raw: string | null): OrderBookState {
  if (raw === null) return emptyOrderBook();
  const parsed = JSON.parse(raw) as Partial<OrderBookState>;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.orders)) {
    throw new Error('Invalid saved order book.');
  }
  const orders: OrderEntry[] = parsed.orders.map((item) =>
    validateOrderInput({
      id: item.id,
      symbol: item.symbol,
      side: item.side,
      placedDate: item.placedDate,
      executedDate: item.executedDate ?? null,
      quantity: item.quantity,
      costBasis: item.costBasis,
      currency: item.currency,
      notes: item.notes,
      createdAt: item.createdAt,
    }),
  );
  return { version: 1, orders };
}

export function upsertOrder(state: OrderBookState, order: OrderEntry): OrderBookState {
  const index = state.orders.findIndex((o) => o.id === order.id);
  if (index >= 0) {
    const next = [...state.orders];
    next[index] = order;
    return { ...state, orders: next };
  }
  return { ...state, orders: [order, ...state.orders] };
}

export function removeOrder(state: OrderBookState, orderId: string): OrderBookState {
  return { ...state, orders: state.orders.filter((o) => o.id !== orderId) };
}

export function importOrdersFromHoldings(
  state: OrderBookState,
  holdings: Record<string, Holding>,
  fallbackDate: string = new Date().toISOString().slice(0, 10),
): OrderBookState {
  const existingKeys = new Set(
    state.orders.map(
      (o) => `${o.symbol}|${o.side}|${o.placedDate}|${o.executedDate ?? ''}|${o.quantity}|${o.costBasis}`,
    ),
  );
  const additions: OrderEntry[] = [];

  for (const [symbol, holding] of Object.entries(holdings)) {
    const lots =
      holding.lots && holding.lots.length > 0
        ? holding.lots
        : [
            {
              date: holding.purchaseDate || fallbackDate,
              shares: holding.shares,
              price: holding.averageCost,
              soldDate: '',
            },
          ];

    for (const lot of lots) {
      const buyDate = isValidIsoDate(lot.date) ? lot.date : fallbackDate;
      const buyKey = `${symbol}|buy|${buyDate}|${buyDate}|${lot.shares}|${lot.price}`;
      if (!existingKeys.has(buyKey)) {
        existingKeys.add(buyKey);
        additions.push(
          validateOrderInput({
            symbol,
            side: 'buy',
            placedDate: buyDate,
            executedDate: buyDate,
            quantity: lot.shares,
            costBasis: lot.price,
            currency: holding.currency,
            notes: 'Imported from portfolio lot',
          }),
        );
      }

      if (lot.soldDate && isValidIsoDate(lot.soldDate)) {
        const sellPrice =
          typeof lot.soldPrice === 'number' && Number.isFinite(lot.soldPrice) ? lot.soldPrice : lot.price;
        const sellKey = `${symbol}|sell|${lot.soldDate}|${lot.soldDate}|${lot.shares}|${sellPrice}`;
        if (!existingKeys.has(sellKey)) {
          existingKeys.add(sellKey);
          additions.push(
            validateOrderInput({
              symbol,
              side: 'sell',
              placedDate: lot.soldDate,
              executedDate: lot.soldDate,
              quantity: lot.shares,
              costBasis: sellPrice,
              currency: holding.currency,
              notes: 'Imported sale from portfolio lot',
            }),
          );
        }
      }
    }
  }

  if (!additions.length) return state;
  return { ...state, orders: [...additions, ...state.orders] };
}

interface FifoLot {
  orderId: string;
  acquiredDate: string;
  remainingQty: number;
  costBasis: number;
}

/**
 * Evaluate all orders in chronological execution order using FIFO matching per ticker,
 * computing realized P/L, holding periods, and applicable taxation flags.
 */
export function analyzeOrderBook(
  orders: OrderEntry[],
  referenceDate: Date = new Date(),
): AnalyzedOrder[] {
  const refDateStr = referenceDate.toISOString().slice(0, 10);

  // Chronological order for executed trades (by executedDate, then placedDate, then createdAt)
  const executed = orders
    .filter((o) => o.executedDate !== null)
    .slice()
    .sort((a, b) => {
      const eCmp = a.executedDate!.localeCompare(b.executedDate!);
      if (eCmp !== 0) return eCmp;
      if (a.side !== b.side) return a.side === 'buy' ? -1 : 1; // buys settle before same-day sells
      const pCmp = a.placedDate.localeCompare(b.placedDate);
      if (pCmp !== 0) return pCmp;
      return a.createdAt.localeCompare(b.createdAt);
    });

  const openPools = new Map<string, FifoLot[]>();
  const analysisById = new Map<
    string,
    {
      holdingDays: number | null;
      longTermEligibleDate: string | null;
      daysUntilLongTerm: number | null;
      matchedCostBasisPerShare: number | null;
      realizedPL: number | null;
      isLongTerm: boolean | null;
      matchedBuyOrderIds: Set<string>;
      remainingBuyQty: number;
      taxFlags: TaxRuleFlag[];
    }
  >();

  // Pass 1: FIFO matching and holding-period computation
  for (const order of executed) {
    const execDate = order.executedDate!;
    const pool = openPools.get(order.symbol) ?? [];
    if (!openPools.has(order.symbol)) openPools.set(order.symbol, pool);

    if (order.side === 'buy') {
      const lot: FifoLot = {
        orderId: order.id,
        acquiredDate: execDate,
        remainingQty: order.quantity,
        costBasis: order.costBasis,
      };
      pool.push(lot);

      const holdingDays = Math.max(0, diffDaysUtc(execDate, refDateStr));
      const ltDate = longTermThresholdDate(execDate);
      const daysUntilLongTerm = Math.max(0, diffDaysUtc(refDateStr, ltDate));
      const isLong = isStrictlyLongTerm(execDate, refDateStr);

      analysisById.set(order.id, {
        holdingDays,
        longTermEligibleDate: ltDate,
        daysUntilLongTerm,
        matchedCostBasisPerShare: order.costBasis,
        realizedPL: null,
        isLongTerm: isLong,
        matchedBuyOrderIds: new Set(),
        remainingBuyQty: order.quantity,
        taxFlags: [],
      });
    } else {
      // Sell order matched FIFO against open buy lots
      let qtyToMatch = order.quantity;
      let matchedQty = 0;
      let totalMatchedCost = 0;
      let minHoldingDays: number | null = null;
      let hasShortLot = false;
      let hasLongLot = false;
      let hasExactAnniversaryBoundary = false;
      const matchedBuyIds = new Set<string>();

      while (qtyToMatch > 1e-9 && pool.length > 0) {
        const lot = pool[0]!;
        const take = Math.min(qtyToMatch, lot.remainingQty);
        qtyToMatch -= take;
        lot.remainingQty -= take;
        matchedQty += take;
        totalMatchedCost += take * lot.costBasis;
        matchedBuyIds.add(lot.orderId);

        const buyInfo = analysisById.get(lot.orderId);
        if (buyInfo) buyInfo.remainingBuyQty = Math.max(0, buyInfo.remainingBuyQty - take);

        const days = Math.max(0, diffDaysUtc(lot.acquiredDate, execDate));
        minHoldingDays = minHoldingDays === null ? days : Math.min(minHoldingDays, days);
        if (isStrictlyLongTerm(lot.acquiredDate, execDate)) {
          hasLongLot = true;
        } else {
          hasShortLot = true;
          const [y, m, d] = lot.acquiredDate.split('-').map(Number);
          const exactAnniversary = new Date(Date.UTC(y! + 1, m! - 1, d!)).toISOString().slice(0, 10);
          if (execDate === exactAnniversary) {
            hasExactAnniversaryBoundary = true;
          }
        }

        if (lot.remainingQty <= 1e-9) {
          pool.shift();
        }
      }

      const matchedCostBasisPerShare = matchedQty > 0 ? totalMatchedCost / matchedQty : null;
      const realizedPL =
        matchedQty > 0 ? matchedQty * order.costBasis - totalMatchedCost : null;

      const flags: TaxRuleFlag[] = [];
      if (hasExactAnniversaryBoundary) {
        flags.push({
          code: 'EXACT_ANNIVERSARY_BOUNDARY',
          label: '1-Year Boundary (Short-Term)',
          severity: 'warning',
          detail:
            'IRC §1222 requires holding MORE than 1 year (>1 year + 1 day). Selling on the exact 1-year anniversary is taxed as short-term.',
        });
      }

      analysisById.set(order.id, {
        holdingDays: minHoldingDays,
        longTermEligibleDate: null,
        daysUntilLongTerm: null,
        matchedCostBasisPerShare,
        realizedPL,
        isLongTerm: hasLongLot && !hasShortLot ? true : hasShortLot ? false : null,
        matchedBuyOrderIds: matchedBuyIds,
        remainingBuyQty: 0,
        taxFlags: flags,
      });
    }
  }

  // Pass 2: Wash sale detection (±30 calendar days around loss sales) & additional tax rules
  const lossSales = executed.filter((o) => {
    if (o.side !== 'sell') return false;
    const info = analysisById.get(o.id);
    return info && info.realizedPL !== null && info.realizedPL < -1e-6;
  });

  const washReplacementBuyIds = new Set<string>();

  for (const sale of lossSales) {
    const saleInfo = analysisById.get(sale.id)!;
    const saleDate = sale.executedDate!;
    const windowStart = addDaysUtc(saleDate, -30);
    const windowEnd = addDaysUtc(saleDate, 30);

    const replacements = executed.filter(
      (b) =>
        b.side === 'buy' &&
        b.symbol === sale.symbol &&
        b.executedDate! >= windowStart &&
        b.executedDate! <= windowEnd &&
        !saleInfo.matchedBuyOrderIds.has(b.id),
    );

    if (replacements.length > 0) {
      saleInfo.taxFlags.push({
        code: 'WASH_SALE_RISK',
        label: 'Wash Sale Risk (±30d)',
        severity: 'warning',
        detail: `Replacement purchase on ${replacements.map((r) => r.executedDate).join(', ')} falls within the 61-day IRS §1091 wash-sale window (${windowStart} to ${windowEnd}). Loss deduction may be disallowed and added to the new basis.`,
      });
      for (const rep of replacements) {
        washReplacementBuyIds.add(rep.id);
      }
    }
  }

  for (const buyId of washReplacementBuyIds) {
    const buyInfo = analysisById.get(buyId);
    if (buyInfo) {
      buyInfo.taxFlags.push({
        code: 'WASH_SALE_REPLACEMENT',
        label: 'Wash Sale Basis Adj.',
        severity: 'warning',
        detail:
          'Purchased within ±30 days of a loss sale in the same ticker. Disallowed loss adjusts this lot’s cost basis and tacks the prior holding period.',
      });
    }
  }

  // Pass 3: Assemble flags for every order (executed + open)
  return orders.map((order) => {
    const isOpen = order.executedDate === null;
    const totalAmount = order.quantity * order.costBasis;

    if (isOpen) {
      const flags: TaxRuleFlag[] = [
        {
          code: 'OPEN_ORDER',
          label: 'Open Order',
          severity: 'info',
          detail:
            'Unexecuted order (executed date is null). Tax holding period and cost-basis realization do not begin until trade execution.',
        },
      ];
      return {
        ...order,
        isOpen: true,
        totalAmount,
        holdingDays: null,
        longTermEligibleDate: null,
        daysUntilLongTerm: null,
        matchedCostBasisPerShare: null,
        realizedPL: null,
        isLongTerm: null,
        taxFlags: flags,
      };
    }

    const info = analysisById.get(order.id)!;
    const flags = [...info.taxFlags];
    const execDate = order.executedDate!;

    // Cross-year placement vs execution rule
    if (order.placedDate.slice(0, 4) !== execDate.slice(0, 4)) {
      flags.push({
        code: 'CROSS_YEAR_EXECUTION',
        label: `Tax Year ${execDate.slice(0, 4)}`,
        severity: 'info',
        detail: `Placed in ${order.placedDate.slice(0, 4)} but executed in ${execDate.slice(0, 4)}. Tax reporting follows the trade execution date (${execDate}).`,
      });
    }

    if (order.side === 'buy') {
      if (info.remainingBuyQty > 1e-9) {
        if (info.isLongTerm) {
          flags.push({
            code: 'LONG_TERM',
            label: `Long-Term (${info.holdingDays}d)`,
            severity: 'positive',
            detail: `Held >1 year (eligible since ${info.longTermEligibleDate}). Future gains qualify for 0%, 15%, or 20% LTCG rates.`,
          });
        } else {
          flags.push({
            code: 'SHORT_TERM',
            label: `Short-Term (${info.holdingDays}d)`,
            severity: 'info',
            detail: `Held ≤1 year. Gains are taxed at ordinary rates (10%–37%) until ${info.longTermEligibleDate}.`,
          });
          if (info.daysUntilLongTerm !== null && info.daysUntilLongTerm > 0 && info.daysUntilLongTerm <= 30) {
            flags.push({
              code: 'APPROACHING_LONG_TERM',
              label: `${info.daysUntilLongTerm}d to Long-Term`,
              severity: 'warning',
              detail: `Holding crosses >1 year on ${info.longTermEligibleDate} (${info.daysUntilLongTerm} day(s) remaining) for lower LTCG tax treatment.`,
            });
          }
          if ((info.holdingDays ?? 0) < 61) {
            flags.push({
              code: 'QUALIFIED_DIVIDEND_WINDOW',
              label: 'Dividend 61d Window',
              severity: 'info',
              detail:
                'Positions held <61 days around an ex-dividend date may receive non-qualified dividend tax treatment (ordinary rates).',
            });
          }
        }
      }
    } else {
      // Executed Sell
      if (info.isLongTerm === true) {
        flags.push({
          code: 'LONG_TERM',
          label: `Long-Term Gain/Loss (${info.holdingDays ?? 0}d)`,
          severity: 'positive',
          detail: 'Matched lot(s) held >1 year (0% / 15% / 20% LTCG rates).',
        });
      } else if (info.isLongTerm === false) {
        flags.push({
          code: 'SHORT_TERM',
          label: `Short-Term Gain/Loss (${info.holdingDays ?? 0}d)`,
          severity: 'warning',
          detail: 'Matched lot(s) held ≤1 year (taxed at ordinary income tax brackets 10%–37%).',
        });
      }

      if (info.holdingDays !== null && info.holdingDays < 61) {
        flags.push({
          code: 'QUALIFIED_DIVIDEND_WINDOW',
          label: 'Dividend 61d Rule',
          severity: 'info',
          detail: `Held ${info.holdingDays} day(s); dividends within 60 days of ex-date may not qualify for LTCG rates.`,
        });
      }

      if (info.realizedPL !== null && info.realizedPL > 0) {
        flags.push({
          code: 'NIIT_SURTAX',
          label: '3.8% NIIT Check',
          severity: 'info',
          detail:
            'Realized capital gains may incur an additional 3.8% Net Investment Income Tax (IRC §1411) if MAGI exceeds $200k (single) / $250k (MFJ).',
        });
      } else if (info.realizedPL !== null && info.realizedPL < 0) {
        flags.push({
          code: 'LOSS_CAP_CARRYFORWARD',
          label: '$3k Loss Cap / Carryover',
          severity: 'info',
          detail:
            'Realized losses offset capital gains first, then up to $3,000/yr ($1,500 MFS) of ordinary income with unlimited carryforward.',
        });
      }
    }

    return {
      ...order,
      isOpen: false,
      totalAmount,
      holdingDays: info.holdingDays,
      longTermEligibleDate: info.longTermEligibleDate,
      daysUntilLongTerm: info.daysUntilLongTerm,
      matchedCostBasisPerShare: info.matchedCostBasisPerShare,
      realizedPL: info.realizedPL,
      isLongTerm: info.isLongTerm,
      taxFlags: flags,
    };
  });
}
