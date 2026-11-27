---
name: Analysis transparency
description: Product intent and interpretation boundaries for Levelwise stock analysis
---

The user is specifically interested in support/resistance, level weights, and price points, and explicitly wants the math explained. Use "Weight" instead of the technical term "confluence" in the app.

**Why:** The user requested the plainer label "Weight" and corresponding explanations. The app should make its independent calculation method auditable rather than imply reproduction of proprietary formulas.

**How to apply:** Keep explanations aligned with actual calculations. Weight counts distinct contributing method families, each contributing one point (1–4); it is not a probability or investment recommendation and does not weight the zone's arithmetic-mean price. Clearly distinguish completed daily close data from real-time quotes.

Credit Yahoo Finance in the app for the data. Do not mention reference or inspiration sites anywhere in the app.

**Why:** The user explicitly requested Yahoo Finance attribution and removal of references to the inspiration site.

**How to apply:** Apply this to screen copy, disclaimers, and server-supplied explanations shown in the app.

The user wants a manual quote/daily-data refresh and recalculation button. The price ladder should show the nearest 10 points above and 10 below the displayed price.

**Why:** The user requested control over refreshing the underlying daily data, then specified a balanced 10-per-side ladder.

**How to apply:** Keep all real levels in cached analysis, but limit the displayed ladder to 10 per side. Use the latest available regular-market quote as the reference, with an explicitly labeled completed-close fallback. When there is insufficient real evidence, explain the shortfall rather than inventing price points to satisfy a count.

Use the latest available regular-market quote consistently for the main price, watchlist price, price marker, portfolio valuation, support/resistance sides and distances. Keep historical indicators based on completed daily candles and label their session date separately.

**Why:** The user reported that the current day's price was not factored into the current view and asked to correct it. A cached or delayed Yahoo quote must not be presented as a guaranteed real-time price.

**How to apply:** Show the original quote timestamp, preserve explicit-refresh caching, and measure quote change against the preceding trading session's close. Do not silently change historical candles or cached refresh timestamps to make the view look current.

Calculated stock details must be cached and reused; only an explicit Refresh should force updated calculations. Clearly state how long ago cached data was last refreshed.

**Why:** The user explicitly requested refresh-only updates instead of automatic recalculation.

**How to apply:** Preserve cached results across app restarts, navigation, focus and reconnects. The initial calculation for an uncached ticker is allowed. Show the original calculation timestamp, never a cache-read timestamp. Staleness is currently labeled after 24 hours because the feed uses daily bars; the label must not itself trigger fetching. Terminology changes must also update visible older cached explanations without requiring a market-data refresh.
