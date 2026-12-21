# LevelScope Technical Methodology & Mathematical Formulas

LevelScope uses a transparent, explainable technical analysis model. Unlike black-box indicators or proprietary scoring, every level is computed strictly from unadjusted daily OHLCV bars provided by Yahoo Finance's public daily feed (`lib/stock-core/src/stock-analysis.ts`).

Sections 1–5 document every formula used by the engine. Section 6 walks through **every single formula step-by-step on real Yahoo Finance `AAPL` daily bars** ending `2026-06-30`, and Section 7 provides a **critical out-of-sample backtest** of what actually happened over the following 120 trading sessions (`2026-07-01` → `2026-12-18`).

---

## 1. Data Feed & Market Session Rules

1. **Daily Candlesticks**:
   - LevelScope loads completed daily bars (typically 2 years, dynamically expanded to 5 years if fewer than 20 distinct zones are identified).
   - In-progress regular market sessions are excluded when Yahoo supplies session start and end times, preventing unconfirmed daily candles from distorting swing extremes.
2. **Current Quotes vs. Daily Fallback**:
   - `price`: Latest completed daily close ($C_0$).
   - `change`: $C_0 - C_{-1}$ and `change %`: $100 \times \frac{C_0 - C_{-1}}{C_{-1}}$.
   - `marketPrice`: Regular market quote when available from Yahoo, explicitly marked with timestamp and currency.
3. **Attribution**:
   - All market data is credited to Yahoo Finance. LevelScope uses unadjusted daily OHLC bars; splits and dividends can drift historical comparisons against adjusted charts.

---

## 2. Supporting Method Families

Candidate price levels are generated from four distinct method families:

### Family 1: Swing Extremes
- **Identification**: Uses a 5-bar local pivot window across the full loaded history.
  - A bar is a **Swing High** if:
    $$\text{High}_i > \max(\text{High}_{i-2}, \text{High}_{i-1}, \text{High}_{i+1}, \text{High}_{i+2})$$
  - A bar is a **Swing Low** if:
    $$\text{Low}_i < \min(\text{Low}_{i-2}, \text{Low}_{i-1}, \text{Low}_{i+1}, \text{Low}_{i+2})$$
- The two most recent daily bars cannot yet be confirmed swings. Older swings are retained to identify multi-month and multi-year horizontal price memory.

### Family 2: Classic Floor Pivots
Calculated from the daily candle immediately preceding the latest completed bar:
$$\text{Pivot } P = \frac{\text{High} + \text{Low} + \text{Close}}{3}$$
- First Support ($S_1$): $2P - \text{High}$
- First Resistance ($R_1$): $2P - \text{Low}$
- Second Support ($S_2$): $P - (\text{High} - \text{Low})$
- Second Resistance ($R_2$): $P + (\text{High} - \text{Low})$

### Family 3: Range Fibonacci Retracements
Uses the 6-month (126 trading days) window extreme high ($H_{126}$) and extreme low ($L_{126}$):
$$\text{Level}(r) = H_{126} - r \times (H_{126} - L_{126})$$
Ratios calculated:
$$r \in \{0.000, 0.236, 0.382, 0.500, 0.618, 0.786, 1.000\}$$
This represents a standard mathematical retracement ladder across the recent trading range, not directional prophecy.

### Family 4: Exponential Moving Averages (EMA)
- **Periods**: EMA 20, EMA 50, EMA 200 (added as candidates only when the loaded history contains at least `n` bars; for fewer than 20 bars, the engine falls back to `EMA(available bars)`).
- **Initialization**: Arithmetic mean of the first $n$ closes.
- **Recursive Smoothing**:
  $$\text{EMA}_t = \alpha \times \text{Close}_t + (1 - \alpha) \times \text{EMA}_{t-1}, \quad \alpha = \frac{2}{n + 1}$$

---

## 3. Dynamic Tolerance & Zone Clustering

Individual candidate prices often lie close together. To prevent artificial level multiplication while avoiding runaway chain-clustering:

1. **Average True Range (ATR 14)**:
   - True Range:
     $$\text{TR}_t = \max(\text{High}_t - \text{Low}_t, |\text{High}_t - \text{Close}_{t-1}|, |\text{Low}_t - \text{Close}_{t-1}|)$$
   - Wilder Smoothing (seeded with the arithmetic mean of the first 14 TRs):
     $$\text{ATR}_t = \frac{13 \times \text{ATR}_{t-1} + \text{TR}_t}{14}$$
2. **Tolerance Metric**:
   $$\text{Tolerance} = \max(0.5\% \times \text{Close}_0, 0.5 \times \text{ATR}_{14})$$
3. **No-Chain Clustering Algorithm**:
   - Sort all candidate prices in ascending order.
   - For a given cluster, a candidate is added **only if** $\text{Candidate Price} - \text{Cluster Minimum} \le \text{Tolerance}$.
   - If the difference exceeds Tolerance, a new zone is started immediately. This guarantees that no single cluster spans more than the calculated tolerance.
   - The zone price is the arithmetic mean of all candidate prices in that cluster. Zone low and high are the cluster's minimum and maximum candidate prices.
4. **Support / Resistance Side & Distance**:
   - Zones with $\text{Zone Price} \le \text{Close}_0$ are classified as **support**; zones above $\text{Close}_0$ are **resistance**.
   - $$\text{Distance \%} = 100 \times \left(\frac{\text{Zone Price}}{\text{Close}_0} - 1\right)$$
   - All distinct zones are retained in cached analysis; the UI ladder displays up to the nearest 10 above and 10 below (showing the actual count if fewer exist).

---

## 4. Confluence Weight (1–4) & Touches

### Confluence Weight (1 to 4)
- Counts the number of **distinct method families** contributing at least one candidate price to the zone:
  $$\text{Weight} = |\text{Unique Families}|, \quad \text{Families} \in \{\text{Swing}, \text{Pivot}, \text{Fibonacci}, \text{EMA}\}$$
- Multiple candidates from the same family (e.g. EMA 20 and EMA 50) still contribute only **1 point** for the EMA family.
- **Crucial Note**: Weight is **not** a win probability, confidence percentage, or recommendation. It does not weight or alter the zone price.

### Touches (126 Sessions)
- Counts the number of daily bars in the last 126 sessions whose high-low range overlaps:
  $$[\text{Zone Low} - 0.5 \times \text{Tolerance}, \text{Zone High} + 0.5 \times \text{Tolerance}]$$
- Consecutive trading days are counted independently. Touches is an objective historical intersection counter, completely separate from Confluence Weight.

---

## 5. Secondary Indicators

- **Relative Strength Index (RSI 14)**:
  - Wilder-smoothed positive and negative daily close changes (seeded with the arithmetic mean of the first 14 gains/losses):
    $$\text{AvgGain}_t = \frac{13 \times \text{AvgGain}_{t-1} + \max(\Delta C_t, 0)}{14}, \quad \text{AvgLoss}_t = \frac{13 \times \text{AvgLoss}_{t-1} + \max(-\Delta C_t, 0)}{14}$$
  - $\text{RS} = \frac{\text{AvgGain}}{\text{AvgLoss}}$
  - $\text{RSI} = 100 - \frac{100}{1 + \text{RS}}$ (returns `100` if AvgLoss is `0` and AvgGain > `0`; `50` if both are `0`).
- **Trend Classification** (with ≥ 200 bars; adaptively scaled to fewer EMAs for newer listings):
  - **Bullish**: $\text{Close} > \text{EMA}_{20} > \text{EMA}_{50} > \text{EMA}_{200}$
  - **Bearish**: $\text{Close} < \text{EMA}_{20} < \text{EMA}_{50} < \text{EMA}_{200}$
  - **Mixed**: Any other EMA relationship.

---

## 6. Worked Example with Real Yahoo Finance Data (`AAPL`)

All figures below were generated directly by running `analyze()` in `lib/stock-core/src/stock-analysis.ts` against unadjusted daily bars fetched from Yahoo Finance (`v8/finance/chart/AAPL`).

- **Ticker**: `AAPL` (USD, unadjusted daily OHLCV)
- **Analysis history window (2 years)**: `2024-07-01` → `2026-06-30` (**501** completed daily bars)
- **126-session range window**: `2025-12-29` → `2026-06-30` (**126** bars)
- **Out-of-sample forward window (held out for Section 7)**: `2026-07-01` → `2026-12-18` (**120** bars)

### Cutoff Snapshot

| Date | Open | High | Low | Close | Volume |
|---|---:|---:|---:|---:|---:|
| `2026-06-29` (previous bar $C_{-1}$) | $286.73 | $288.37 | $279.85 | $281.74 | 66,427,000 |
| `2026-06-30` (latest bar $C_0$) | $281.17 | $289.94 | $280.70 | $289.36 | 65,100,200 |

$$\text{Change} = 289.36 - 281.74 = +\$7.62 \quad \left(\frac{7.62}{281.74} \times 100 = +2.70\%\right)$$

### 6.1 Swing Extremes (5-Bar Window)

- **Latest confirmed Swing High** (`2026-06-08`, $H = \$317.40$):
  - Neighbor highs: `2026-06-04` (`$313.54`), `2026-06-05` (`$315.17`), **`2026-06-08` (`$317.40`)**, `2026-06-09` (`$300.75`), `2026-06-10` (`$294.75`).
  - Strictly greater than all 4 neighbors → added as `Swing high · 2026-06-08 = $317.40`.
- **Latest confirmed Swing Low** (`2026-06-10`, $L = \$287.38$):
  - Neighbor lows: `2026-06-08` (`$301.17`), `2026-06-09` (`$287.78`), **`2026-06-10` (`$287.38`)**, `2026-06-11` (`$289.59`), `2026-06-12` (`$289.62`).
  - Strictly less than all 4 neighbors → added as `Swing low · 2026-06-10 = $287.38`.
- **Excluded tail**: `2026-06-29` and `2026-06-30` cannot yet be confirmed because they lack two future neighbor bars.

### 6.2 Classic Floor Pivots (from `2026-06-29`)

$$P = \frac{288.37 + 279.85 + 281.74}{3} = \frac{849.96}{3} = \$283.32$$

| Level | Formula | Calculation | Value |
|---|---|---|---:|
| Pivot $P$ | $(H + L + C)/3$ | $(288.37 + 279.85 + 281.74)/3$ | **$283.32** |
| $S_1$ | $2P - H$ | $2(283.32) - 288.37$ | **$278.27** |
| $R_1$ | $2P - L$ | $2(283.32) - 279.85$ | **$286.79** |
| $S_2$ | $P - (H - L)$ | $283.32 - (288.37 - 279.85)$ | **$274.80** |
| $R_2$ | $P + (H - L)$ | $283.32 + (288.37 - 279.85)$ | **$291.84** |

### 6.3 Range Fibonacci Retracements (126-Bar Window)

- $H_{126} = \$317.40$ (set on `2026-06-08`)
- $L_{126} = \$243.42$ (set on `2026-01-20`)
- Range span: $317.40 - 243.42 = \$73.98$

| Ratio $r$ | Formula $317.40 - r \times 73.98$ | Value |
|---:|---|---:|
| `0.0%` | $317.40 - 0.000 \times 73.98$ | **$317.40** |
| `23.6%` | $317.40 - 0.236 \times 73.98$ | **$299.94** |
| `38.2%` | $317.40 - 0.382 \times 73.98$ | **$289.14** |
| `50.0%` | $317.40 - 0.500 \times 73.98$ | **$280.41** |
| `61.8%` | $317.40 - 0.618 \times 73.98$ | **$271.68** |
| `78.6%` | $317.40 - 0.786 \times 73.98$ | **$259.25** |
| `100.0%` | $317.40 - 1.000 \times 73.98$ | **$243.42** |

### 6.4 Exponential Moving Averages (EMA 20 / 50 / 200)

| Period | $\alpha = \frac{2}{n+1}$ | Seed (first $n$ closes mean) | $\text{EMA}_{t-1}$ (`2026-06-29`) | Final step $\alpha(289.36) + (1-\alpha)\text{EMA}_{t-1}$ |
|---:|---:|---:|---:|---:|
| EMA 20 | `0.095238` | $225.0145 | $293.1289 | **$292.77** |
| EMA 50 | `0.039216` | $222.9010 | $289.6782 | **$289.67** |
| EMA 200 | `0.009950` | $228.2740 | $268.4286 | **$268.64** |

### 6.5 True Range, ATR 14 & Dynamic Tolerance

- **Seed mean** (first 14 TRs, starting from `2024-07-02`): `$5.1571`.
- **Final bar `2026-06-30` TR components**:
  - $H - L = 289.94 - 280.70 = 9.2400$
  - $|H - C_{-1}| = |289.94 - 281.74| = 8.2000$
  - $|L - C_{-1}| = |280.70 - 281.74| = 1.0400$
  - $\text{TR}_{\text{2026-06-30}} = \max(9.24, 8.20, 1.04) = \$9.2400$
- **Wilder update** ($\text{ATR}_{t-1} = 8.1839$):
  $$\text{ATR}_{14} = \frac{13 \times 8.1839 + 9.2400}{14} = \$8.2594 \approx \$8.26$$
- **Zone tolerance**:
  $$\text{Tolerance} = \max(0.005 \times 289.36, 0.5 \times 8.2594) = \max(1.4468, 4.1297) = \$4.13$$
  *(Here volatility governs tolerance: $0.5 \times \text{ATR}_{14}$ is nearly $3\times$ larger than the $0.5\%$ price floor.)*

### 6.6 No-Chain Clustering, Confluence Weight & Touches (Weight-4 Example)

Sorting all candidates ascending around `$289` produces this exact cluster sequence:

| Family | Candidate | Price | $\text{Price} - \text{Cluster Min } (\$288.62)$ | Result ($\le \$4.13$?) |
|---|---|---:|---:|---|
| Swing | Swing high · `2025-12-03` | `$288.62` | `$0.00` | Starts **Zone R1** |
| Fibonacci | Fibonacci `38.2%` | `$289.14` | `$0.52` | Joins **R1** |
| EMA | EMA 50 | `$289.67` | `$1.05` | Joins **R1** |
| Pivot | Classic R2 | `$291.84` | `$3.22` | Joins **R1** |
| EMA | EMA 20 | `$292.77` | **`$4.15`** | **Exceeds `$4.13` by `$0.02` → starts Zone R2!** |

Look how clearly this demonstrates **no-chain clustering**: `EMA 20` (`$292.77`) sits only **`$0.93`** above `Classic R2` (`$291.84`), so a naive single-link algorithm would chain it in—and then also pull in `Swing low · 2026-05-18` (`$294.91`)—creating an overly wide zone. Measuring against the cluster minimum (`$288.62`) stops chaining cold.

- **Zone R1 price** (arithmetic mean):
  $$\frac{288.6200 + 289.1396 + 289.6657 + 291.8400}{4} = \$289.82$$
- **Side**: `$289.82 > $289.36` → **resistance** (`distancePercent = (289.8163 / 289.36 - 1) × 100 = +0.16%`).
- **Confluence Weight**: `|{swing, fibonacci, ema, pivot}| = 4` (all four method families!).
- **Touches overlap band** (`2025-12-29` → `2026-06-30`):
  $$[288.62 - 2.065, 291.84 + 2.065] = [\$286.56, \$293.90]$$
  **16** of the 126 daily bars had a high–low range intersecting `[$286.56, $293.90]`.

### 6.7 RSI 14 & Trend Classification

- **RSI 14** (Wilder smoothing on `2026-06-30`, where $\Delta C = +\$7.62$, so gain = `7.62`, loss = `0`):
  - $\text{AvgGain}_{t-1} = 1.7696 \implies \text{AvgGain} = \frac{13(1.7696) + 7.6200}{14} = 2.1875$
  - $\text{AvgLoss}_{t-1} = 2.6660 \implies \text{AvgLoss} = \frac{13(2.6660) + 0}{14} = 2.4755$
  - $\text{RS} = \frac{2.1875}{2.4755} = 0.8836$
  - $\text{RSI}_{14} = 100 - \frac{100}{1 + 0.8836} = \mathbf{46.91}$ (neutral momentum)
- **Trend Classification** (501 bars $\ge 200$):
  - Close `$289.36`, EMA 20 `$292.77`, EMA 50 `$289.67`, EMA 200 `$268.64`.
  - Price is *below* EMA 20 and EMA 50, yet *above* EMA 200 → neither strictly bullish nor strictly bearish → **`Mixed`**.

### 6.8 Resulting Price Ladder at Cutoff (`2026-06-30`)

Total distinct zones found: **27** (**5** resistances above, **22** supports below—showing why the UI displays the actual 5 resistances rather than fabricating 10).

| Side | Price | Weight | Touches (126d) | Distance % | Evidence (summary) |
|---|---:|---:|---:|---:|---|
| R5 | `$317.25` | 2 | 5 | `+9.64%` | Swing high `2026-06-03`/`06-08`, Fib `0.0%` |
| R4 | `$305.02` | 1 | 6 | `+5.41%` | Swing low `2026-06-01` |
| R3 | `$301.85` | 2 | 16 | `+4.32%` | Fib `23.6%`, Swing high `2026-06-22`/`05-15` |
| R2 | `$293.84` | 2 | 20 | `+1.55%` | EMA 20, Swing low `2026-05-18` |
| **R1** | **`$289.82`** | **4** | **16** | **`+0.16%`** | **Swing `2025-12-03`, Fib `38.2%`, EMA 50, Classic R2** |
| — | *`$289.36`* | — | — | `0.00%` | *Cutoff daily close (`2026-06-30`)* |
| S1 | `$286.18` | 2 | 10 | `-1.10%` | Classic $P$, Classic $R_1$, Swing high `2026-05-01`, Swing low `2026-06-10` |
| S2 | `$280.05` | 3 | 14 | `-3.22%` | Classic $S_1$, Fib `50.0%`, 4 Swing highs |
| S3 | `$275.81` | 2 | 30 | `-4.68%` | Swing low `2026-06-25`, Swing high `2026-04-20`, Classic $S_2$ |
| S4 | `$270.98` | 2 | 29 | `-6.35%` | Swing low `2025-12-23`/`2026-02-09`, Fib `61.8%` |
| S5 | `$266.28` | 2 | 28 | `-7.98%` | Swing low `2026-04-27`/`2025-11-18`, Swing high `2025-10-21` |

---

## 7. Critical Backtest: What Actually Happened Next (`2026-07-01` → `2026-12-18`)

Over the next **120 trading sessions**, `AAPL` traded from a low of **`$289.20`** (`2026-07-01`) to a high of **`$360.83`** (`2026-11-13`), finishing at **`$337.76`** (`+16.73%`, peak `+24.70%`).

| Month | Low (date) | High (date) | Month-End Close |
|---|---|---|---:|
| `2026-07` | `$289.20` (`07-01`) | `$344.57` (`07-29`) | `$308.91` |
| `2026-08` | `$300.57` (`08-12`) | `$322.37` (`08-28`) | `$316.85` |
| `2026-09` | `$309.90` (`09-09`) | `$345.34` (`09-22`) | `$333.02` |
| `2026-10` | `$325.81` (`10-01`) | `$351.73` (`10-23`) | `$344.63` |
| `2026-11` | `$325.33` (`11-03`) | `$360.83` (`11-13`) | `$354.00` |
| `2026-12` (14 bars) | `$323.20` (`12-16`) | `$354.70` (`12-08`) | `$337.76` |

### Level-by-Level Forward Outcomes

| Zone (as of `2026-06-30`) | Weight / 126d Touches | Forward Touches (120d) | First Touch | First Close Above Zone | First Close Below Zone | What Actually Happened |
|---|---:|---:|---|---|---|---|
| R1 `$289.82` | `w=4` / `16` | 2 | `2026-07-01` | `2026-07-01` | *never* | **Broke on day 1.** Opened at `$293.44`, dipped to `$289.20`, closed at `$294.38`, and never closed below it again. |
| R2 `$293.84` | `w=2` / `20` | 2 | `2026-07-01` | `2026-07-02` | *never* | **Broke on day 2** (`$308.63` close on `75.35M` volume). |
| R3 `$301.85` | `w=2` / `16` | 10 | `2026-07-02` | `2026-07-02` | `2026-07-01` | **Role reversal.** Broken immediately, then caught the post-`2026-07-31` crash pullback (`2026-08-12` low `$300.57`). |
| R4 `$305.02` | `w=1` / `6` | 15 | `2026-07-02` | `2026-07-02` | `2026-07-01` | **Heavily retested** despite `w=1` — held as a choppy floor through August. |
| R5 `$317.25` | `w=2` / `5` | **19** | `2026-07-07` | `2026-07-15` | `2026-07-01` | **Strongest real pivot.** Delayed breakout for 8 sessions, retested heavily in August (`$316.85` close), then launched to `$360.83`. |
| S1 `$286.18` | `w=2` / `10` | 1 | `2026-07-01` | `2026-07-01` | *never* | Barely grazed by the `2026-07-01` overlap band (`$289.20` low vs `$289.44` band top). |
| S2–S5 (`$280.05`–`$266.28`) | `w=2–3` / `14–30` | **0** | *never* | `2026-07-01` | *never* | Completely untouched during the 120-session rally. |

### Critical Commentary & Honest Limitations

1. **Confluence Weight 4 ≠ an unbreakable ceiling.**
   - `R1` (`$289.82`) had the **maximum possible weight (`4/4`)**, yet it failed as resistance on the **very first trading day** (`2026-07-01`). It sat just `$0.46` (`+0.16%`) above the close on a day where price had already rallied `+2.70%` from the prior session—so normal intraday momentum gapped straight across it (`open = $293.44`). Treating Weight 4 as "high probability rejection" would have been dead wrong.
2. **Low historical touch count did *not* mean weak real-world importance.**
   - `R5` (`$317.25`, the 126-day high) had only **5** prior touches and `w=2`, yet it generated **19 forward touches**—more than any other zone—and actually halted price for over a week before yielding. Meanwhile `R4` (`w=1`, single swing low) saw **15 forward touches** as August support.
3. **Old resistance genuinely acted as new support—but static snapshots don't flip labels automatically.**
   - After `AAPL` gapped down **−7.35%** on `2026-07-31` (`$333.43 → $308.91` on `132.49M` volume, >2× normal), the entire pullback bottomed cleanly at **`$300.57`** (`2026-08-12`)—right inside the old `R3` (`$301.85`) / `R4` (`$305.02`) band. A trader looking only at the `2026-06-30` static labels would see those marked "resistance", whereas in real time they functioned as **support**.
4. **No price targets above the lookback high (price-discovery blind spot).**
   - Once `AAPL` cleared `R5` (`$317.25`) on `2026-07-15`, the engine had **zero** remaining resistance levels for the next **`+$43.58` (`+13.7%`)** rally to `$360.83`. Because LevelScope intentionally avoids projecting Fibonacci extensions or fabricated prices above historical highs, users in breakout/all-time-high regimes lose upside reference zones.
5. **Backward-looking indicators lagged the regime shift.**
   - At cutoff, `Trend = Mixed` and `RSI 14 = 46.91` gave a textbook "indecisive / slightly weak" read—right before a `+24.7%` rally. That isn't a bug; EMAs, RSI, and classic pivots are strictly lagging transformations of past closes.
6. **Catalyst gaps overwhelm daily technical zones.**
   - Both the **`2026-07-31` (`−7.35%`)** and **`2026-11-04` (`+5.31%`)** shocks jumped right across multiple dollars of prior levels overnight. Daily S/R math cannot anticipate earnings or macro news.
7. **Unadjusted price drift & single-day pivot staleness.**
   - Because LevelScope reads unadjusted `close`/`high`/`low` from Yahoo Finance, dividend payouts create small drift versus adjusted total-return charts: on `2024-07-01`, `AAPL` raw close was `$216.75` vs. adjusted `$214.54` (`~1.0%` difference over 2 years; on `2026-06-30`, `$289.36` vs. `$288.89`). Also, Classic Floor Pivots are derived from a single prior bar (`2026-06-29`), so they contribute fresh noise to the ladder each day—here `Classic R2` (`$291.84`) pulled `R1`'s mean up by `~$0.67`, even though the pivot itself is only meant for the *next* session rather than a 6-month horizon.

> **Takeaway**: LevelScope's math is deterministic, reproducible, and useful for **framing historical price memory and risk zones**—not for predicting direction. Read every zone alongside volume, upcoming earnings/events, and live market regime changes.
