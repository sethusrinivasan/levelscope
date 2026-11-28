# LevelScope Technical Methodology & Mathematical Formulas

LevelScope uses a transparent, explainable technical analysis model. Unlike black-box indicators or proprietary scoring, every level is computed strictly from unadjusted daily OHLCV bars provided by Yahoo Finance's public daily feed.

---

## 1. Data Feed & Market Session Rules

1. **Daily Candlesticks**:
   - LevelScope loads completed daily bars (typically 2 years, dynamically expanded to 5 years if fewer than 20 distinct zones are identified).
   - In-progress regular market sessions are excluded when Yahoo supplies session start and end times, preventing unconfirmed daily candles from distorting swing extremes.
2. **Current Quotes vs. Daily Fallback**:
   - `price`: Latest completed daily close ($C_0$).
   - `change`: Latest close minus preceding completed close ($C_0 - C_{-1}$).
   - `marketPrice`: Regular market quote when available from Yahoo, explicitly marked with timestamp and currency.
3. **Attribution**:
   - All market data is credited to Yahoo Finance. LevelScope does not fabricate prices or hide delayed quotes.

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
This represents a standard mathematical retracement ladder across recent trading range, not directional prophecy.

### Family 4: Exponential Moving Averages (EMA)
- **Periods**: EMA 20, EMA 50, EMA 200.
- **Initialization**: Arithmetic mean of the first $n$ closes.
- **Recursive Smoothing**:
  $$\text{EMA}_t = \alpha \times \text{Close}_t + (1 - \alpha) \times \text{EMA}_{t-1}, \quad \alpha = \frac{2}{n + 1}$$

---

## 3. Dynamic Tolerance & Zone Clustering

Individual candidate prices often lie close together. To prevent artificial level multiplication while avoiding runaway chain-clustering:

1. **Average True Range (ATR 14)**:
   - True Range:
     $$\text{TR}_t = \max(\text{High}_t - \text{Low}_t, |\text{High}_t - \text{Close}_{t-1}|, |\text{Low}_t - \text{Close}_{t-1}|)$$
   - Wilder Smoothing:
     $$\text{ATR}_t = \frac{13 \times \text{ATR}_{t-1} + \text{TR}_t}{14}$$
2. **Tolerance Metric**:
   $$\text{Tolerance} = \max(0.5\% \times \text{Close}_0, 0.5 \times \text{ATR}_{14})$$
3. **No-Chain Clustering Algorithm**:
   - Sort all candidate prices in ascending order.
   - For a given cluster, a candidate is added **only if** $\text{Candidate Price} - \text{Cluster Minimum} \le \text{Tolerance}$.
   - If the difference exceeds Tolerance, a new zone is started immediately. This guarantees that no single cluster spans more than the calculated tolerance.
   - The zone price is the arithmetic mean of all candidate prices in that cluster. Zone low and high are the cluster's minimum and maximum candidate prices.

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
  - Wilder-smoothed positive and negative daily close changes.
  - $\text{RS} = \frac{\text{Average Gain}}{\text{Average Loss}}$
  - $\text{RSI} = 100 - \frac{100}{1 + \text{RS}}$
- **Trend Classification**:
  - **Bullish**: $\text{Close} > \text{EMA}_{20} > \text{EMA}_{50} > \text{EMA}_{200}$
  - **Bearish**: $\text{Close} < \text{EMA}_{20} < \text{EMA}_{50} < \text{EMA}_{200}$
  - **Mixed**: Any other EMA relationship.
