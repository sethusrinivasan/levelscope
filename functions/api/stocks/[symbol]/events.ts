const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Trace-Id",
  "Access-Control-Expose-Headers": "X-Cache-Status, cf-ray",
};

export const onRequestOptions = async () => {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
};

interface KnownEventConfig {
  earningsWindow: string;
  earningsPeriod: string;
  dividendDetail: string;
  nextCatalyst?: string;
}

const KNOWN_EVENTS: Record<string, KnownEventConfig> = {
  NVDA: {
    earningsWindow: "2027-02-24 (Estimated)",
    earningsPeriod: "Q4 FY27 Earnings Release",
    dividendDetail: "Quarterly $0.01/sh · Est. next Ex-Date: mid Dec 2026",
    nextCatalyst: "CES 2027 Keynote & Blackwell Ultra AI Datacenter ramp updates",
  },
  PLTR: {
    earningsWindow: "2027-02-09 (Estimated)",
    earningsPeriod: "Q4 FY26 Earnings Release",
    dividendDetail: "No regular dividend scheduled (capital reinvested into AIP/R&D)",
    nextCatalyst: "AIPCon developer conference & US Government defense contract expansions",
  },
  MSFT: {
    earningsWindow: "2027-01-27 (Estimated)",
    earningsPeriod: "Q2 FY27 Earnings Release",
    dividendDetail: "Quarterly $0.83/sh · Est. next Ex-Date: Feb 18, 2027",
    nextCatalyst: "Azure AI infrastructure capacity expansion & Copilot enterprise seat report",
  },
  AMZN: {
    earningsWindow: "2027-02-04 (Estimated)",
    earningsPeriod: "Q4 FY26 Holiday Earnings",
    dividendDetail: "No regular dividend scheduled (reinvested into AWS & logistics)",
    nextCatalyst: "AWS re:Invent customer adoption & holiday e-commerce delivery volume recap",
  },
  GOOG: {
    earningsWindow: "2027-02-02 (Estimated)",
    earningsPeriod: "Q4 FY26 Earnings Release",
    dividendDetail: "Quarterly $0.20/sh · Est. next Ex-Date: early Dec 2026",
    nextCatalyst: "Gemini 2.0 enterprise API deployment & Google Cloud revenue margin report",
  },
  HOOD: {
    earningsWindow: "2027-02-11 (Estimated)",
    earningsPeriod: "Q4 FY26 Earnings Release",
    dividendDetail: "No regular dividend scheduled (growth reinvestment)",
    nextCatalyst: "International retail crypto & margin lending volume metrics",
  },
  TSLA: {
    earningsWindow: "2027-01-28 (Estimated)",
    earningsPeriod: "Q4 FY26 Vehicle Deliveries & Earnings",
    dividendDetail: "No regular dividend scheduled (reinvested in Gigafactories & Robotaxi)",
    nextCatalyst: "Q4 delivery report (first week of Jan 2027) & Cybercab production timeline",
  },
  META: {
    earningsWindow: "2027-02-03 (Estimated)",
    earningsPeriod: "Q4 FY26 Earnings Release",
    dividendDetail: "Quarterly $0.50/sh · Est. next Ex-Date: Dec 24, 2026",
    nextCatalyst: "Llama 4 open-source release & Ray-Ban Meta AI smart glasses sales numbers",
  },
  ANT: {
    earningsWindow: "2027-02-18 (Estimated)",
    earningsPeriod: "Quarterly Financial Results",
    dividendDetail: "Dividend announcement pending board review",
    nextCatalyst: "Semi-annual operating revenue disclosure & enterprise client announcements",
  },
  SPCX: {
    earningsWindow: "Quarterly NAV Rebalancing",
    earningsPeriod: "Portfolio Holdings & NAV Update",
    dividendDetail: "Annual capital gains distribution (if realized by fund)",
    nextCatalyst: "Quarterly commercial spaceflight index reweighting & filing",
  },
};

export const onRequestGet = async (context: {
  params: { symbol: string | string[] };
  request: Request;
}) => {
  const rawSymbol = Array.isArray(context.params.symbol)
    ? context.params.symbol[0]
    : context.params.symbol;

  if (!rawSymbol) {
    return new Response(JSON.stringify({ error: "Stock symbol required" }), {
      status: 400,
      headers: { "Content-Type": "application/json", ...CORS_HEADERS },
    });
  }

  const symbol = rawSymbol.trim().toUpperCase();
  const known = Object.prototype.hasOwnProperty.call(KNOWN_EVENTS, symbol)
    ? KNOWN_EVENTS[symbol]
    : undefined;

  const isSafeHttpUrl = (value: unknown): value is string => {
    if (typeof value !== "string") return false;
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  };

  // Fetch recent news and big events from Yahoo Finance Search API
  let newsItems: Array<{ title: string; publisher: string; link: string; date: string }> = [];
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(symbol)}&quotesCount=0&newsCount=4`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(6000),
      }
    );
    if (res.ok) {
      const json = (await res.json()) as { news?: Array<{ title: string; publisher: string; link: string; providerPublishTime: number }> };
      if (Array.isArray(json?.news)) {
        newsItems = json.news
          .filter((n) => isSafeHttpUrl(n.link))
          .slice(0, 3)
          .map((n) => ({
            title: n.title,
            publisher: n.publisher || "Financial News",
            link: n.link,
            date: n.providerPublishTime
              ? new Date(n.providerPublishTime * 1000).toISOString().slice(0, 10)
              : new Date().toISOString().slice(0, 10),
          }));
      }
    }
  } catch {}

  const events = [
    {
      type: "earnings",
      title: known?.earningsPeriod ?? `Estimated Next Earnings Release`,
      date: known?.earningsWindow ?? "Expected next quarter (~45 days post quarter end)",
      detail: `Consensus quarterly financial filing window and investor conference call.`,
    },
    {
      type: "dividend",
      title: "Dividend Schedule",
      date: "Quarterly Cycle",
      detail: known?.dividendDetail ?? "Check latest corporate action filings for dividend declaration status.",
    },
  ];

  if (known?.nextCatalyst) {
    events.push({
      type: "event",
      title: "Significant Corporate Catalyst",
      date: "Upcoming Period",
      detail: known.nextCatalyst,
    });
  }

  return new Response(
    JSON.stringify({
      symbol,
      asOf: new Date().toISOString().slice(0, 10),
      events,
      news: newsItems,
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
        ...CORS_HEADERS,
      },
    }
  );
};

export const onRequestHead = async (context: {
  params: { symbol: string | string[] };
  request: Request;
}) => {
  const res = await onRequestGet(context);
  return new Response(null, { status: res.status, headers: res.headers });
};
