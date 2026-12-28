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
export const WATCHLISTS_KEY = 'levelscope.watchlists.v1';

export interface SavedWatchlist {
  name: string;
  tickers: string[];
  updatedAt: string;
  description?: string;
  builtIn?: boolean;
}

// Static snapshot of the top 10 S&P 500 stocks by market cap (Dec 2026).
export const SP500_TOP_10_TICKERS: readonly string[] = [
  'AAPL', 'GOOGL', 'MSFT', 'NVDA', 'AMZN', 'AVGO', 'META', 'TSLA', 'LLY', 'BRK-B',
];

const STARTERS = [...SP500_TOP_10_TICKERS];

export const PRESET_WATCHLISTS: readonly SavedWatchlist[] = [
  {
    name: 'S&P 500 Top 10',
    tickers: [...SP500_TOP_10_TICKERS],
    updatedAt: '2026-12-27',
    description: 'Static snapshot of top 10 S&P 500 companies by market cap (Dec 2026).',
    builtIn: true,
  },
  {
    name: 'Buried',
    tickers: ['MOH', 'LULU', 'SLM', 'BRKR', 'PFE', 'HAL'],
    updatedAt: '2025-11-03',
    description: 'Final Scion Asset Management SEC 13F (Q3 2025, filed Nov 3, 2025 before deregistering): 4 longs (MOH, LULU, SLM, BRKR proxy for preferred) + 2 call-option positions (PFE, HAL). Also held put options on PLTR & NVDA (not listed).',
    builtIn: true,
  },
  {
    name: 'Potus',
    tickers: ['DJT', 'GOOGL', 'AAPL', 'NVDA', 'AVGO', 'AMZN', 'MSFT', 'META'],
    updatedAt: '2026-12-27',
    description: 'Notable publicly traded equities from Donald Trump OGE Form 278/278-T disclosures (held via trust/third-party managers; value brackets fluctuate).',
    builtIn: true,
  },
  {
    name: 'Buffet',
    tickers: [
      'AAPL', 'AXP', 'KO', 'GOOGL', 'BAC', 'CVX', 'OXY', 'MCO', 'CB', 'GOOG',
      'KHC', 'DAL', 'DVA', 'SIRI', 'LEN', 'KR', 'VRSN', 'LLYVK', 'ALLY', 'NYT',
    ],
    updatedAt: '2026-11-16',
    description: 'Top 20 equity holdings from Berkshire Hathaway Q3 2026 SEC Form 13F (filed Nov 16, 2026).',
    builtIn: true,
  },
  {
    name: 'Framer',
    tickers: ['AAPL', 'MSFT', 'AMZN', 'GOOGL', 'META', 'NVDA', 'AVGO', 'LLY', 'CRWD', 'COST', 'ETN', 'BLK'],
    updatedAt: '2026-12-27',
    description: 'Notable Jim Cramer / CNBC Investing Club Charitable Trust holdings and recurring 2026 Mad Money endorsements (static Dec 2026 snapshot).',
    builtIn: true,
  },
  {
    name: 'BigBrain',
    tickers: ['NVDA', 'SPCX', 'INTC', 'CRWV', 'COHR', 'SNPS', 'NOK', 'NBIS'],
    updatedAt: '2026-11-16',
    description: 'Jensen Huang personal insider holding (NVDA, 2026 proxy/Form 4) plus NVIDIA Corp. Q3 2026 SEC Form 13F equity stakes (filed Nov 16, 2026; private holdings omitted).',
    builtIn: true,
  },
  {
    name: 'ZeroGravity',
    tickers: ['TSLA', 'SPCX'],
    updatedAt: '2026-12-27',
    description: 'Elon Musk SEC-disclosed public holdings: TSLA (~19.9% per 13G/A) and SPCX (SpaceX, ~48.4% Class A; xAI/X merged into SpaceX). Private firms (Neuralink, Boring Co.) have no ticker.',
    builtIn: true,
  },
  {
    name: 'Bill',
    tickers: ['BRK-B', 'CNI', 'CAT', 'WM', 'DE', 'ECL', 'WMT', 'FDX', 'KOF', 'WCN', 'DLTR'],
    updatedAt: '2026-11-16',
    description: 'Bill & Melinda Gates Foundation Trust top 10 Q3 2026 SEC Form 13F holdings (~94% of portfolio) plus new Q3 position DLTR.',
    builtIn: true,
  },
  {
    name: 'Pelosi',
    tickers: ['GOOGL', 'AMZN', 'AAPL', 'BE', 'INTC', 'AB'],
    updatedAt: '2026-12-27',
    description: 'Notable publicly traded stocks & call-option underlyings from Nancy Pelosi House Clerk PTR filings through 2026 (spouse Paul Pelosi transactions, reported in statutory ranges; prior WBD sale excluded).',
    builtIn: true,
  },
  {
    name: 'Cathy',
    tickers: ['TSLA', 'SPCX', 'TEM', 'ANT', 'CRCL', 'TWST', 'COIN', 'SHOP', 'CBRS', 'PLTR', 'TXG', 'CRWV', 'HOOD', 'AMD'],
    updatedAt: '2026-12-27',
    description: 'Top 14 public equity holdings in Cathie Wood’s ARK Innovation ETF (ARKK) as of Dec 2026 (private OpenAI stake omitted).',
    builtIn: true,
  },
];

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

export function normalizeWatchlistName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 40) {
    throw new Error('Watchlist name must be between 1 and 40 characters.');
  }
  return name;
}

function isBuiltInName(name: string): boolean {
  const lower = name.toLowerCase();
  return PRESET_WATCHLISTS.some((p) => p.name.toLowerCase() === lower);
}

export function restoreNamedWatchlists(raw: string | null): SavedWatchlist[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: SavedWatchlist[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const candidate = item as Partial<SavedWatchlist>;
      if (typeof candidate.name !== 'string') continue;
      let name: string;
      let cleanTickers: string[];
      try {
        name = normalizeWatchlistName(candidate.name);
        cleanTickers = tickers(candidate.tickers);
      } catch {
        continue;
      }
      const key = name.toLowerCase();
      if (isBuiltInName(name) || seen.has(key)) continue;
      seen.add(key);
      out.push({
        name,
        tickers: cleanTickers,
        updatedAt: typeof candidate.updatedAt === 'string' && candidate.updatedAt ? candidate.updatedAt : 'saved',
      });
    }
    return out.slice(0, 50);
  } catch {
    return [];
  }
}

export function upsertNamedWatchlist(
  lists: SavedWatchlist[],
  rawName: string,
  rawTickers: string[],
): SavedWatchlist[] {
  const name = normalizeWatchlistName(rawName);
  if (isBuiltInName(name)) {
    throw new Error(`"${name}" is a built-in watchlist. Choose another name to save your copy.`);
  }
  const cleanTickers = tickers(rawTickers);
  if (cleanTickers.length === 0) {
    throw new Error('Add at least one ticker before saving a named watchlist.');
  }
  const entry: SavedWatchlist = {
    name,
    tickers: cleanTickers,
    updatedAt: new Date().toISOString().slice(0, 10),
  };
  const idx = lists.findIndex((w) => w.name.toLowerCase() === name.toLowerCase());
  if (idx >= 0) {
    const next = [...lists];
    next[idx] = entry;
    return next;
  }
  if (lists.length >= 50) {
    throw new Error('You can save up to 50 custom watchlists. Delete an old one first.');
  }
  return [...lists, entry];
}

export function deleteNamedWatchlist(lists: SavedWatchlist[], rawName: string): SavedWatchlist[] {
  const name = normalizeWatchlistName(rawName);
  if (isBuiltInName(name)) {
    throw new Error(`"${name}" is a built-in watchlist and cannot be deleted.`);
  }
  return lists.filter((w) => w.name.toLowerCase() !== name.toLowerCase());
}

/**
 * Replaces the active watchlist with nextTickers while automatically preserving
 * any tickers that have saved holdings so loading a preset never loses positions.
 */
export function applyWatchlist(
  state: PortfolioState,
  nextTickers: string[],
): { state: PortfolioState; keptHeld: string[] } {
  const clean = tickers(nextTickers);
  const keptHeld = Object.keys(state.holdings).filter((sym) => !clean.includes(sym));
  return {
    state: {
      ...state,
      watchlist: [...clean, ...keptHeld],
    },
    keptHeld,
  };
}
