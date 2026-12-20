# SOL SCOUT ELITE

A mobile-first, browser-based Solana launch intelligence dashboard.

## Run it
Open the GitHub Pages URL after enabling Pages (Settings → Pages → Deploy from branch → main → /root). You can also open `index.html` locally in a modern browser. The app is a static site and does not need a build step.

## Included
- Live PumpPortal `subscribeNewToken` and `subscribeMigration` streams (free streams).
- DexScreener token-pair enrichment for observed mints: market cap/FDV, liquidity, volume, transactions and pool link.
- Session launch radar, migration view, watchlist, CSV export and local browser persistence.
- Basic narrative tagging and session-based launch heat.
- Optional PumpPortal API-key support for metered token/account trade subscriptions; tracked wallet subscriptions are opt-in.
- Opt-in trade parsing and same-token co-buy clustering from subscribed PumpPortal wallet/token trade streams; this is a coordination hint, not proof of common ownership or shared funding.
- Largest token-account concentration check through Solana public RPC; highlights accounts at 4%+ of supply.
- One-tap X search links; no unsupported scraping or claim of full X account-history coverage.

## Important limitations
- The free PumpPortal launch feed covers Pump.fun token creations and migrations, **not every new pair across all Solana DEXs**.
- PumpPortal says new-token and migration streams are free. Token/account trade streams require an API key and are metered; read https://pumpportal.fun/fees/ before enabling them.
- DexScreener data may be missing for brand-new tokens until a pool is indexed. Market cap/FDV and liquidity are provider-derived and can be null.
- The holder check lists largest token accounts, not beneficial owners. LP, escrow and program accounts may be included. Public RPC may rate-limit.
- This is research software, not a trading bot or investment advice. No wallet connection, private key, signing, or trade execution is included.

## Security
Never paste a wallet seed phrase or private key. The optional PumpPortal API key is held only in the page's in-memory input and is not written to local storage or sent to this repository. Use a dedicated low-balance wallet if you choose to use metered PumpPortal streams.

## Roadmap
1. Broaden Solana discovery beyond Pump.fun using a reliable indexed new-pair source.
2. Add robust trade event aggregation and repeated co-buy cluster evidence with explicit data provenance.
3. Add creator/wallet reputation history with durable, source-backed evidence.
4. Add X monitoring through an authorized provider or user-supplied feeds, respecting API limits.
5. Add automated tests and a backend for persistent, cross-device monitoring.

## Data sources
- PumpPortal real-time API: https://pumpportal.fun/data-api/real-time/
- PumpPortal fees: https://pumpportal.fun/fees/
- DexScreener API: https://docs.dexscreener.com/api/reference
- Solana JSON-RPC: https://solana.com/docs/rpc/http
