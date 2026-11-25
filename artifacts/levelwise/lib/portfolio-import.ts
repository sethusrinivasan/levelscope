import { normalizeTicker, validateHolding } from '../context/portfolio-state';

export const IMPORT_MAX_BYTES = 1024 * 1024;
export const IMPORT_MAX_ROWS = 5000;
export const IMPORT_MAX_SYMBOLS = 100;
export const SAMPLE_PORTFOLIO_CSV = `Date,StockTicker,Quantity,PurchasePrice
2026-01-05,PLTR,2.5,100
2026-02-10,PLTR,1.5,200
2026-01-20,MSFT,1,400`;

export type ImportedPosition = {
  symbol: string;
  shares: number;
  averageCost: number;
  invested: number;
  rowCount: number;
  firstDate: string;
  lastDate: string;
};
export type ImportPreview = { rowCount: number; positions: ImportedPosition[] };
type CsvRow = { cells: string[]; line: number };

function readCsv(text: string): CsvRow[] {
  const rows: CsvRow[] = [];
  let cells: string[] = [], field = '', quoted = false, closed = false;
  let line = 1, start = 1;
  const endField = () => { cells.push(field.trim()); field = ''; closed = false; };
  const endRow = () => {
    endField();
    if (cells.some(c => c !== '')) rows.push({ cells, line: start });
    cells = [];
    if (rows.length > IMPORT_MAX_ROWS + 1) throw new Error(`Import at most ${IMPORT_MAX_ROWS} purchase rows at a time.`);
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else {
        field += ch;
        if (ch === '\n' || (ch === '\r' && text[i + 1] !== '\n')) line++;
      }
    } else if (ch === ',') endField();
    else if (ch === '\n' || ch === '\r') {
      endRow();
      if (ch === '\r' && text[i + 1] === '\n') i++;
      line++; start = line;
    } else if (ch === '"') {
      if (closed || field.trim()) throw new Error(`Line ${line}: unexpected quote in CSV field.`);
      field = ''; quoted = true;
    } else {
      if (closed && ch.trim()) throw new Error(`Line ${line}: unexpected text after a quoted field.`);
      field += ch;
    }
  }
  if (quoted) throw new Error(`Line ${start}: quoted CSV field was not closed.`);
  if (field || cells.length || closed) endRow();
  return rows;
}

function purchaseDate(raw: string, line: number): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  const [y, m, d] = iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : us ? [Number(us[3]), Number(us[1]), Number(us[2])] : [0, 0, 0];
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (y < 1 || m < 1 || m > 12 || d < 1 || d > days[m - 1]!) {
    throw new Error(`Line ${line}: invalid Date. Use YYYY-MM-DD or M/D/YYYY, for example 2026-01-05.`);
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function decimal(raw: string, name: string, line: number): number {
  // Thousands separators must be quoted in the CSV, e.g. "1,000.50".
  if (!/^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)$/.test(raw)) {
    throw new Error(`Line ${line}: ${name} must be a plain non-negative decimal number.`);
  }
  const n = Number(raw.replace(/,/g, ''));
  if (!Number.isFinite(n) || n > Number.MAX_SAFE_INTEGER) {
    throw new Error(`Line ${line}: ${name} is too large.`);
  }
  return n;
}

/** Parse the entire purchase file before changing any holdings. No rows are skipped. */
export function parsePortfolioCsv(input: string): ImportPreview {
  let bytes = 0;
  for (const char of input) {
    const code = char.codePointAt(0)!;
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
    if (bytes > IMPORT_MAX_BYTES) throw new Error('Choose a UTF-8 CSV file no larger than 1 MB.');
  }
  const rows = readCsv(input.replace(/^\uFEFF/, ''));
  const header = rows.shift();
  const expected = ['date', 'stockticker', 'quantity', 'purchaseprice'];
  const names = header?.cells.map(c => c.replace(/\s/g, '').toLowerCase()) ?? [];
  if (names.length !== 4 || new Set(names).size !== 4 || expected.some(n => !names.includes(n))) {
    throw new Error('CSV header must contain exactly Date,StockTicker,Quantity,PurchasePrice.');
  }
  if (!rows.length) throw new Error('The CSV contains no purchases. Add at least one purchase row.');
  const column = Object.fromEntries(expected.map(n => [n, names.indexOf(n)]));
  const positions = new Map<string, ImportedPosition>();
  for (const row of rows) {
    if (row.cells.length !== 4) throw new Error(`Line ${row.line}: expected 4 columns. Quote any number containing a comma.`);
    const date = purchaseDate(row.cells[column.date!]!, row.line);
    let symbol: string;
    try { symbol = normalizeTicker(row.cells[column.stockticker!]!); }
    catch { throw new Error(`Line ${row.line}: StockTicker is not a valid Yahoo Finance symbol.`); }
    const quantity = decimal(row.cells[column.quantity!]!, 'Quantity', row.line);
    if (quantity <= 0) throw new Error(`Line ${row.line}: Quantity must be greater than zero. This import supports purchases, not sales.`);
    const price = decimal(row.cells[column.purchaseprice!]!, 'PurchasePrice', row.line);
    const prior = positions.get(symbol);
    const shares = (prior?.shares ?? 0) + quantity;
    const invested = (prior?.invested ?? 0) + quantity * price;
    if (!Number.isFinite(invested) || invested > Number.MAX_SAFE_INTEGER ||
        (quantity * price === 0 && price > 0) || (prior && shares === prior.shares)) {
      throw new Error(`Line ${row.line}: purchase totals exceed supported numeric precision.`);
    }
    // One exported holdings row already contains its average cost. Preserve it
    // exactly rather than introducing a multiply/divide floating-point drift.
    const averageCost = prior ? invested / shares : price;
    try { validateHolding({ shares, averageCost, currency: 'USD' }); }
    catch { throw new Error(`Line ${row.line}: purchase totals exceed supported numeric limits.`); }
    positions.set(symbol, {
      symbol, shares, averageCost, invested, rowCount: (prior?.rowCount ?? 0) + 1,
      firstDate: prior && prior.firstDate < date ? prior.firstDate : date,
      lastDate: prior && prior.lastDate > date ? prior.lastDate : date,
    });
    if (positions.size > IMPORT_MAX_SYMBOLS) throw new Error(`Import at most ${IMPORT_MAX_SYMBOLS} unique tickers at a time.`);
  }
  return { rowCount: rows.length, positions: [...positions.values()] };
}
