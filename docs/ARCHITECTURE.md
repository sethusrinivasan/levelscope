# LevelScope Architecture

LevelScope is a privacy-first technical analysis application available on modern web browsers and Android devices. When a user requests a stock ticker, the lightweight edge backend queries public daily market bars from Yahoo Finance. A deterministic calculation engine computes mathematical support and resistance price ladders, Fibonacci retracements, moving averages, and candlestick patterns.

All user-specific data—such as personal watchlists, portfolios, transaction lots, and cost bases—remains in local device storage by default. Accounts are optional (Google Sign-In can sync watchlists and preferences when Cloudflare D1 is configured), and diagnostic logs stay local unless a user explicitly consents to share them. Public market ticker calculations are cached at the network edge so multiple users exploring the same stock immediately reuse the computed results.
