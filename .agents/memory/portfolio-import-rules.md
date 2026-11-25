---
name: Portfolio import assumptions
description: Why purchase imports replace included holdings and use quote currencies
---

Treat an imported purchase file as the complete purchase history for its included tickers, not as an incremental transaction ledger. Repeated imports must not double a position.

**Why:** The requested four-column format has no transaction identifiers, so separate purchases cannot reliably be distinguished from purchases already imported.

**How to apply:** Explain the replacement behavior in the preview and require confirmation. Preserve holdings not included in the file. Introduce incremental imports only with an explicit mode and a reliable duplicate-handling policy.

Purchase prices use each ticker's Yahoo quote currency, not an assumed portfolio-wide base currency.

**Why:** The requested format has no currency column or exchange-rate information. Assuming USD for international tickers would silently misstate investment and returns.

**How to apply:** State the currency assumption before importing; never silently convert currencies or replace a holding whose saved currency disagrees with the quote.
