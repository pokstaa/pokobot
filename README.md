# SOL SCOUT ELITE — Launch Intelligence

A rebuilt, mobile-first Solana launch research terminal. The v2 frontend is a clean modular static app: `index.html`, `styles.css`, and `app.js`.

## Live public sources
- PumpPortal WebSocket: new-token and migration events. The UI distinguishes a connected socket from actual events received.
- GeckoTerminal Solana new pools: indexed Solana pool discovery, polled approximately every 15 seconds.
- DexScreener token-pairs endpoint: on-demand token enrichment for liquidity, FDV, price, volume, transaction counts and pool link.
- RugCheck: optional on-demand risk report integration is reserved for a later verified pass; no claim is made that this screen has queried RugCheck.
- Solana JSON-RPC: on-demand mint authority, freeze authority, supply and largest token-account checks. Public mainnet RPC may disable `getTokenLargestAccounts`; unavailable data remains UNKNOWN.

## Intelligence methodology
- Narrative classification is a keyword heuristic from observed token names, symbols and metadata descriptions. It is not AI research, creator verification, or a safety grade.
- Liquidity and volume are provider-reported. Reported volume may include bots, wash trading or self-trading.
- The 4% threshold refers to a returned token account's share of supply. Token accounts are not beneficial-owner identities; the largest-account method returns a limited sample, not a full holder census.
- Risk flags are screening prompts. No risk score, sellability guarantee, LP lock/burn verification, insider ownership determination or probability of success is claimed.
- Diamond, Swing and Momentum profiles change monitoring emphasis only. They never trigger automatic trades.
- Watchlist and profile preferences are stored locally in the current browser.

## Run locally
Serve this directory with any static HTTP server. Do not open via `file://`; browser APIs and service workers require HTTP(S).

## Test
`npm run test:worker` retains the legacy Worker smoke check. `npm run test:browser` tests the rebuilt v2 interface using mocked public-data feeds. `node .github/scripts/check.mjs` checks the v2 app and service worker syntax.

## Security and limitations
The frontend is public and has no account system. Never paste a seed phrase or private key. This rebuild is research-only: no transaction signing or automatic buying/selling is exposed. Public API rate limits, CORS policies, caching and indexing delays may affect availability. A connected feed does not imply complete coverage of all Solana launches or pools.
