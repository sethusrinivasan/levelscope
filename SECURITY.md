# Security Policy

LevelScope prioritizes user privacy, data integrity, and reproducible calculations.

## Reporting a Vulnerability

If you discover a security vulnerability in LevelScope, please report it privately:

1. **GitHub Security Advisory**: Open a private advisory under the **Security** tab of the [repository](https://github.com/sethusrinivasan/levelscope/security/advisories).
2. **Email**: Contact `sethusrinivasan@gmail.com` with the subject `[SECURITY] LevelScope Vulnerability Report`.

Please include:
- Description of the vulnerability and its potential impact.
- Steps to reproduce or proof-of-concept.
- Suggested mitigations if known.

We will acknowledge receipt within 48 hours and coordinate a coordinated disclosure timeline.

## Privacy & Data Design

- **Local Storage**: All watchlists, tickers, holding quantities, and average costs are stored exclusively on the user's device (`AsyncStorage` on Android, `localStorage` on web).
- **Zero Telemetry**: No third-party trackers, analytics, or behavioral cookies are embedded.
- **Yahoo Finance Endpoint**: Unadjusted OHLC data is requested server-side via public chart endpoints and never includes user-identifiable data.
