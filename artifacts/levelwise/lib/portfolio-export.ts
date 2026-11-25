import { normalizeTicker, validateHolding, type Holding } from '../context/portfolio-state';

/** Expand exponent notation without rounding the stored quantity or average cost. */
function decimal(value: number): string {
  const text = String(value);
  if (!/e/i.test(text)) return text;
  const [coefficient, exponent] = text.toLowerCase().split('e');
  const [whole, fraction = ''] = coefficient!.split('.');
  const digits = whole! + fraction;
  const point = whole!.length + Number(exponent);
  return point <= 0 ? `0.${'0'.repeat(-point)}${digits}`
    : point >= digits.length ? digits + '0'.repeat(point - digits.length)
    : `${digits.slice(0, point)}.${digits.slice(point)}`;
}

/** Current holdings, not reconstructed purchase lots. Date is the snapshot date. */
export function buildPortfolioCsv(holdings: Record<string, Holding>, watchlist: string[], snapshotDate: string): string {
  const parsedDate = Date.parse(`${snapshotDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate) || !Number.isFinite(parsedDate) ||
      new Date(parsedDate).toISOString().slice(0, 10) !== snapshotDate) {
    throw new Error('A valid export date is required.');
  }
  const symbols = [...new Set([...watchlist, ...Object.keys(holdings)])].filter(s => Object.prototype.hasOwnProperty.call(holdings, s));
  if (!symbols.length) throw new Error('Record shares and an average purchase price before exporting.');
  const rows = symbols.map(raw => {
    const symbol = normalizeTicker(raw);
    const holding = validateHolding(holdings[raw]!);
    return [snapshotDate, symbol, decimal(holding.shares), decimal(holding.averageCost)].join(',');
  });
  // UTF-8 BOM assists spreadsheet applications; the importer accepts it.
  return `\uFEFFDate,StockTicker,Quantity,PurchasePrice\r\n${rows.join('\r\n')}\r\n`;
}

export function localSnapshotDate(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
