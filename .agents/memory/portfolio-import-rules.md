---
name: Portfolio CSV assumptions
description: Why imports replace holdings and exports are snapshots rather than original trades
---

Treat an imported purchase file as the complete purchase history for its included tickers, not as an incremental transaction ledger. Repeated imports must not double a position.

**Why:** The requested four-column format has no transaction identifiers, so separate purchases cannot reliably be distinguished from purchases already imported.

**How to apply:** Explain the replacement behavior in the preview and require confirmation. Preserve holdings not included in the file. Introduce incremental imports only with an explicit mode and a reliable duplicate-handling policy.

Purchase prices use each ticker's Yahoo quote currency, not an assumed portfolio-wide base currency.

**Why:** The requested format has no currency column or exchange-rate information. Assuming USD for international tickers would silently misstate investment and returns.

**How to apply:** State the currency assumption before importing; never silently convert currencies or replace a holding whose saved currency disagrees with the quote.

Portfolio CSV exports represent current recorded holdings, not original purchase transactions. In an export, `Date` is the snapshot date and `PurchasePrice` is the average purchase cost.

**Why:** The app consolidates purchase rows into holdings and does not retain the original trade history. Inventing original purchase dates would misrepresent the user's records.

**How to apply:** Explain snapshot semantics before export. Retain the four-column import-compatible format and numeric precision. Do not treat an exported snapshot date as a historical purchase date or promise that watchlist-only tickers are included.
