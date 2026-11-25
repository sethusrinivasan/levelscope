---
name: Analysis transparency
description: Product intent and interpretation boundaries for Levelwise stock analysis
---

The user is specifically interested in support/resistance, confluence, and price points, and explicitly wants the math explained.

**Why:** The app should make its independent calculation method auditable rather than imply reproduction of proprietary formulas.

**How to apply:** Keep explanations aligned with actual calculations. Describe confluence as the number of distinct method families, not a probability or investment recommendation. Clearly distinguish completed daily close data from real-time quotes.

Credit Yahoo Finance in the app for the data. Do not mention reference or inspiration sites anywhere in the app.

**Why:** The user explicitly requested Yahoo Finance attribution and removal of references to the inspiration site.

**How to apply:** Apply this to screen copy, disclaimers, and server-supplied explanations shown in the app.

The user wants a manual daily-data refresh/recalculation button and at least 20 support/resistance points.

**Why:** The user explicitly requested a broader set of price levels and control over refreshing the underlying daily data.

**How to apply:** Do not restore the original short list of six levels per side. When there is insufficient real evidence, explain the shortfall rather than inventing price points to satisfy a count.

Calculated stock details must be cached and reused; only an explicit Refresh should force updated calculations. Clearly state how long ago cached data was last refreshed.

**Why:** The user explicitly requested refresh-only updates instead of automatic recalculation.

**How to apply:** Preserve cached results across app restarts, navigation, focus and reconnects. The initial calculation for an uncached ticker is allowed. Show the original calculation timestamp, never a cache-read timestamp. Staleness is currently labeled after 24 hours because the feed uses daily bars; the label must not itself trigger fetching.
