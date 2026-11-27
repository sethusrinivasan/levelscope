# Levelwise thumbnail collection

Six coordinated promotional images for the existing iPhone and Android app.
These are **illustrations, not screenshots**. They do not alter the app, its icon,
its calculations or its launch disclaimer.

![All six Levelwise thumbnails](contact-sheet.png)

## Downloads and editable artwork

| Concept | Landscape · 1600 × 900 | Square · 1080 × 1080 | Editable SVGs |
| --- | --- | --- | --- |
| **Know your price levels** — daily charts, support/resistance, explainable calculations | [PNG](exports/01-overview-landscape.png) | [PNG](exports/01-overview-square.png) | [Landscape](sources/01-overview-landscape.svg) · [Square](sources/01-overview-square.svg) |
| **Price levels. With evidence.** — supporting method families and level weights | [PNG](exports/02-level-weights-landscape.png) | [PNG](exports/02-level-weights-square.png) | [Landscape](sources/02-level-weights-landscape.svg) · [Square](sources/02-level-weights-square.svg) |
| **Your watchlist. Your positions.** — holdings, unrealized P/L, CSV import/export | [PNG](exports/03-portfolio-landscape.png) | [PNG](exports/03-portfolio-square.png) | [Landscape](sources/03-portfolio-landscape.svg) · [Square](sources/03-portfolio-square.svg) |

Open [the self-contained gallery](gallery.html) after downloading it to view
the collection offline and save individual PNGs. GitHub may display HTML source;
download the file before opening it in a browser.

### Use and editing

- Use landscape exports for wide link previews or video thumbnails, and square
  exports for square cards or social posts. These are not official App Store or
  Google Play listing screenshots.
- PNGs are final, flattened, optimized sRGB images. Each is below 250 KB.
- SVGs keep typography, shapes, chart candles and labels editable. The existing
  icon is embedded, so no linked image files are needed.
- Install **Inter** before editing SVG typography for the intended appearance.
  The app already depends on `@expo-google-fonts/inter`; its font files are in
  that installed package. Fonts are not embedded or redistributed in this folder.
  Machines without Inter will use a system fallback.
- Change the generator when updating a headline or figure, then rebuild both
  aspect ratios. Each is composed separately, not cropped from the other.
- The colors come from the app: warm paper `#F3EEE3`, teal `#1F4E5A`,
  ink `#1B2230`, support green `#2E7D6B`, resistance red `#B04A36` and
  ochre `#C8912E`.

## Honest data labeling

Every export carries **“Data from Yahoo Finance”** and
**“Illustrative data · Not financial advice.”** The Yahoo attribution describes
the app's source; the depicted figures are **synthetic**, not Yahoo quotes,
current market values, actual recommendations or someone's private portfolio.
There is no claim of streaming data, predictive certainty, guaranteed returns
or Yahoo endorsement.

The weight illustration uses three different method families: a swing extreme
at 121.90, a floor pivot at 122.00 and a moving average at 122.10. Their example
level is the arithmetic mean, 122.00, and its **Weight is 3/4**. Each method
family contributes at most one; Weight is not a probability or confidence score.
The fourth supported family is Fibonacci; it has no candidate in this example.

The portfolio illustration deliberately includes a losing position as well as
gaining positions. All figures are in USD:

| Ticker | Shares | Average cost | Example quote | Invested | Value | Unrealized P/L |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| NVDA | 10 | 120.00 | 128.00 | 1,200.00 | 1,280.00 | +80.00 |
| MSFT | 5 | 400.00 | 392.00 | 2,000.00 | 1,960.00 | −40.00 |
| AMZN | 20 | 180.00 | 196.00 | 3,600.00 | 3,920.00 | +320.00 |
| **Total** | | | | **6,800.00** | **7,160.00** | **+360.00 (+5.29%)** |

P/L = shares × (quote − average cost); return = P/L ÷ invested × 100.
Figures exclude fees, taxes, dividends and realized gains/losses. They are not
performance claims. These marketing footnotes do not replace the app's consent
and risk notice.

## Rebuild and verify

From the repository root, with dependencies installed using its pinned pnpm
version:

```sh
node docs/marketing/thumbnails/build-thumbnails.mjs
node docs/marketing/thumbnails/verify-thumbnails.mjs
```

Rendering also requires ImageMagick 7 with SVG support and fontconfig. The
generator selects the installed Inter fonts through a temporary fontconfig file.
It reads only the existing app icon and font dependency; it does not read saved
holdings or request market data. It writes editable SVGs, six PNGs, the gallery,
the contact sheet and a [manifest](manifest.json) containing exact sizes and
SHA-256 hashes. Temporary renderer files stay in the Git-ignored
`generated-artifacts/thumbnails` directory.

The verification command checks the six expected dimensions, file counts,
hashes, size budgets, embedded artwork, attribution, safety labels, example
arithmetic and self-contained gallery. Visual review is still required after
changing a headline or composition. Font and renderer versions can affect raster
output; regenerate the manifest with the exports.
