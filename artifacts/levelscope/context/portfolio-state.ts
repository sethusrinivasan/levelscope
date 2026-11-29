export interface PurchaseLot {
  id?: string;
  date: string; // YYYY-MM-DD (bought date)
  shares: number;
  price: number; // cost basis
  soldDate?: string; // YYYY-MM-DD or "" if not sold
  soldPrice?: number; // selling price per share if sold
}

export interface Holding {
  shares: number;
  averageCost: number;
  currency: string;
  purchaseDate?: string;
  lots?: PurchaseLot[];
}

export interface PortfolioState {
  version: 1;
  watchlist: string[];
  holdings: Record<string, Holding>;
}

export const PORTFOLIO_KEY = 'levelscope.portfolio.v1';
export const LEGACY_WATCHLIST_KEY = 'levelscope.watchlist.v1';
export const FALLBACK_PORTFOLIO_KEY = 'levelwise.portfolio.v1';
export const FALLBACK_LEGACY_WATCHLIST_KEY = 'levelwise.watchlist.v1';
const STARTERS = ['NVDA', 'MSFT', 'AMZN', 'PLTR', 'GOOG', 'HOOD', 'ANT', 'META', 'TSLA', 'SPCX'];
export const emptyPortfolio = (): PortfolioState => ({ version: 1, watchlist: [], holdings: {} });

export function normalizeTicker(value: string): string {
  const ticker = value.trim().toUpperCase();
  if (!/^[A-Z0-9^][A-Z0-9.^=-]{0,19}$/.test(ticker)) throw new Error('Enter a valid Yahoo Finance ticker.');
  return ticker;
}

export function validateHolding(value: Holding): Holding {
  if (!value || !Number.isFinite(value.shares) || value.shares <= 0 || value.shares > Number.MAX_SAFE_INTEGER) {
    throw new Error('Shares must be a positive number. Fractional shares are supported.');
  }
  if (!Number.isFinite(value.averageCost) || value.averageCost < 0 ||
      value.averageCost > Number.MAX_SAFE_INTEGER ||
      !Number.isFinite(value.shares * value.averageCost) ||
      value.shares * value.averageCost > Number.MAX_SAFE_INTEGER) {
    throw new Error('Enter a valid non-negative average purchase price.');
  }
  if (typeof value.currency !== 'string' || !/^[A-Za-z]{3,8}$/.test(value.currency)) {
    throw new Error('The stock currency is required before saving a holding.');
  }
  const result: Holding = { shares: value.shares, averageCost: value.averageCost, currency: value.currency };
  if (typeof value.purchaseDate === 'string' && value.purchaseDate.trim()) {
    result.purchaseDate = value.purchaseDate.trim();
  }
  if (Array.isArray(value.lots) && value.lots.length > 0) {
    result.lots = value.lots
      .filter((l) => Number.isFinite(l.shares) && l.shares > 0 && Number.isFinite(l.price) && l.price >= 0)
      .map((l) => {
        const soldDate = typeof l.soldDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(l.soldDate.trim())
          ? l.soldDate.trim()
          : '';
        const lot: PurchaseLot = {
          id: l.id || String(Math.random()),
          date: typeof l.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(l.date.trim())
            ? l.date.trim()
            : new Date().toISOString().slice(0, 10),
          shares: Number(l.shares),
          price: Number(l.price),
          soldDate,
        };
        if (Number.isFinite(l.soldPrice) && Number(l.soldPrice) >= 0) {
          lot.soldPrice = Number(l.soldPrice);
        }
        return lot;
      });
  }
  return result;
}

function tickers(value: unknown): string[] {
  if (!Array.isArray(value) || value.some(v => typeof v !== 'string')) throw new Error('Invalid saved watchlist.');
  return [...new Set(value.map(normalizeTicker))];
}

// The old ticker list is preserved in order; an intentionally empty list stays empty.
export function restorePortfolio(raw: string | null, legacy: string | null): PortfolioState {
  if (raw === null) return { version: 1, watchlist: legacy === null ? [...STARTERS] : tickers(JSON.parse(legacy)), holdings: {} };
  const parsed = JSON.parse(raw) as PortfolioState;
  if (!parsed || parsed.version !== 1 || !parsed.holdings ||
      typeof parsed.holdings !== 'object' || Array.isArray(parsed.holdings)) throw new Error('Invalid saved portfolio.');
  const watchlist = tickers(parsed.watchlist);
  const holdings: Record<string, Holding> = {};
  for (const [symbol, holding] of Object.entries(parsed.holdings)) {
    if (!watchlist.includes(symbol)) throw new Error('Saved holding is missing its watchlist ticker.');
    holdings[symbol] = validateHolding(holding);
  }
  return { version: 1, watchlist, holdings };
}

export function addTicker(state: PortfolioState, input: string): PortfolioState {
  const symbol = normalizeTicker(input);
  return state.watchlist.includes(symbol) ? state : { ...state, watchlist: [...state.watchlist, symbol] };
}

export function removeTicker(state: PortfolioState, input: string): PortfolioState {
  const symbol = normalizeTicker(input);
  const holdings = { ...state.holdings };
  delete holdings[symbol];
  return { ...state, watchlist: state.watchlist.filter(s => s !== symbol), holdings };
}

export function moveTicker(state: PortfolioState, input: string, direction: -1 | 1): PortfolioState {
  const symbol = normalizeTicker(input);
  const index = state.watchlist.indexOf(symbol);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= state.watchlist.length) return state;
  const watchlist = [...state.watchlist];
  [watchlist[index], watchlist[next]] = [watchlist[next]!, watchlist[index]!];
  return { ...state, watchlist };
}

export function setHolding(state: PortfolioState, input: string, holding: Holding): PortfolioState {
  const symbol = normalizeTicker(input);
  const valid = validateHolding(holding);
  const added = addTicker(state, symbol);
  return { ...added, holdings: { ...added.holdings, [symbol]: valid } };
}

export function clearPosition(state: PortfolioState, input: string): PortfolioState {
  const symbol = normalizeTicker(input);
  const holdings = { ...state.holdings };
  delete holdings[symbol];
  return { ...state, holdings };
}

/** Replace only explicitly imported tickers. Re-importing a file never adds twice. */
export function importPositions(state: PortfolioState, input: Record<string, Holding>): PortfolioState {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid imported holdings.');
  const entries = Object.entries(input);
  if (!entries.length || entries.length > 100) throw new Error('Import between 1 and 100 unique tickers.');
  const validated: Record<string, Holding> = {};
  for (const [raw, holding] of entries) {
    const symbol = normalizeTicker(raw);
    if (validated[symbol]) throw new Error(`Duplicate imported ticker: ${symbol}.`);
    const next = validateHolding(holding);
    if (state.holdings[symbol] && state.holdings[symbol]!.currency !== next.currency) {
      throw new Error(`${symbol}: imported currency differs from the saved holding. Nothing was changed.`);
    }
    validated[symbol] = next;
  }
  return {
    ...state,
    watchlist: [...state.watchlist, ...Object.keys(validated).filter(s => !state.watchlist.includes(s))],
    holdings: { ...state.holdings, ...validated },
  };
}
