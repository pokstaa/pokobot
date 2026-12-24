# POKOBOT provider integrations

These adapters are server-side in the Cloudflare Worker. Never put provider keys in browser JavaScript, HTML, CSS, GitHub commits, or localStorage.

## Providers

- **RugCheck**: public cached token-report summary endpoint. Optional `RUGCHECK_API_KEY` enables authenticated plan access. Free reports can be cached and are not guaranteed to be real-time.
- **Helius**: `HELIUS_API_KEY` enables DAS `getAsset` metadata and `getTransactionsForAddress` metadata-wallet history. The history method is a paid-plan feature and Helius documents 10 credits per 100 full transactions returned, rounded up, with a 10-credit minimum; the current detail-page scan requests up to 100 transactions. Only verified metadata creators are used for the activity lookup; this is not proof of the launch developer. Configure this key only if that cost is acceptable.
- **Birdeye**: `BIRDEYE_API_KEY` enables independent token overview metrics. Requests are on-demand for token detail and every three minutes for watched tokens.
- **Solscan**: `SOLSCAN_API_KEY` enables token metadata and a 20-row top-holder sample. This is a Pro API credential.
- **Wallet Standard**: browser-side discovery through the official `@wallet-standard/app` registry. Signing remains inside the user's wallet; POKOBOT never handles private keys.

## Configure Worker secrets

Run these only when you have chosen the provider plans and created keys:

```sh
npx wrangler secret put HELIUS_API_KEY
npx wrangler secret put BIRDEYE_API_KEY
npx wrangler secret put SOLSCAN_API_KEY
npx wrangler secret put RUGCHECK_API_KEY
```

Secrets are stored in the Cloudflare Worker environment, not in this repository. The endpoints return explicit `not_configured` states when credentials are absent.

## Watchtower behaviour

- Watchlist and alert history are stored locally on the user's device; the list is capped at five tokens.
- Automatic checks run hourly while the page is open and visible. A user can request an immediate manual scan.
- Periodic checks call RugCheck and, when configured, Birdeye. They deliberately skip Helius and Solscan to control request volume.
- Alerts are rule-based observations (risk-score increase, liquidity drawdown, price drawdown, volume expansion). They are not proof of a rug or manipulation.
- Cloudflare Workers AI is called only for a critical alert, with a per-token 30-minute cooldown, and its summary is shown as an interpretation of supplied evidence.
- No persistent background processing occurs after the browser closes. A true always-on monitor would require a durable watchlist and scheduled worker/storage configuration.

## Data and cost safeguards

- Token-intelligence full responses are cached for 90 seconds in Worker memory; watch snapshots are cached separately. Manual refresh and Helius history pages bypass or key the cache explicitly.
- Provider failures are isolated and do not break market feed or wallet trading.
- No paid service is enabled automatically. Configure only the keys and plans you explicitly choose.
- Do not treat metadata creators as verified launch developers, or cached risk scores as live guarantees.