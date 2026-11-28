export interface QuoteMeta {
  regularMarketPrice?: number;
  regularMarketTime?: number;
  exchangeTimezoneName?: string;
}

/** Pair a regular-market quote with its actual preceding trading session.
 * Long-range Yahoo chartPreviousClose is the close before the chart range,
 * not necessarily yesterday's close, so derive this from dated daily bars. */
export function marketQuote(meta: QuoteMeta, bars: { timestamp: number; close: number }[]) {
  const price = meta.regularMarketPrice, time = meta.regularMarketTime;
  if (!Number.isFinite(price) || price! <= 0 || !Number.isFinite(time) || time! <= 0 ||
      time! < (bars.at(-1)?.timestamp ?? 0)) return {};
  const date = new Date(time! * 1000);
  if (!Number.isFinite(date.getTime())) return {};
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: meta.exchangeTimezoneName || "UTC", year: "numeric", month: "2-digit", day: "2-digit",
    });
  } catch {
    // A malformed quote must not prevent the explicitly labeled daily fallback.
    return {};
  }
  const sessionDate = (timestamp: number) => {
    const parts = formatter.formatToParts(new Date(timestamp * 1000));
    return ["year", "month", "day"].map(type => parts.find(p => p.type === type)!.value).join("-");
  };
  const day = sessionDate(time!);
  const previous = [...bars].reverse().find(bar => sessionDate(bar.timestamp) < day);
  return {
    marketPrice: price!,
    marketPriceAsOf: date.toISOString(),
    ...(previous ? { marketPreviousClose: previous.close } : {}),
  };
}
