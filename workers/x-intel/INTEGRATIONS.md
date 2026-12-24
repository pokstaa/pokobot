# POKOBOT provider integrations

These adapters are server-side in the Cloudflare Worker. Never put provider keys in browser JavaScript, HTML, CSS, GitHub commits, or localStorage.

## Providers

- **RugCheck**: public cached token-report summary endpoint. Optional `RUGCHECK_API_KEY` enables authenticated plan access. Free reports can be cached and are not guaranteed to be real-time.
- **Helius**: `HELIUS_API_KEY` enables DAS `getAsset` metadata and `getTransactionsForAddress` metadata-wallet history. The history method is user-triggered only; Helius documents 10 credits per 100 full transactions returned, rounded up, with a 10-credit minimum. The detail-page scan requests up to 100 transactions and supports pagination. Only verified metadata creators are used for the activity lookup; this is not proof of the launch developer. Configure this key only if that cost is acceptable.
- **Birdeye**: `BIRDEYE_API_KEY` enables independent token overview metrics. Requests are on-demand for token detail and hourly in local-only Watchtower mode; persistent D1 scans run on the hourly Worker cron.
- **Solscan**: `SOLSCAN_API_KEY` enables token metadata and a 20-row top-holder sample. This is a Pro API credential.
- **Wallet Standard**: browser-side discovery through the official `@wallet-standard/app` registry. Signing remains inside the user's wallet; POKOBOT never handles private keys.
- **Jupiter Swap API v2**: Worker-side `/order` and `/execute` proxy. Optional `JUPITER_API_KEY` stays in the Worker; without it, the keyless API's lower request rate applies.

## Configure Worker secrets

Run these only when you have chosen the provider plans and created keys:

```sh
npx wrangler secret put HELIUS_API_KEY
npx wrangler secret put BIRDEYE_API_KEY
npx wrangler secret put SOLSCAN_API_KEY
npx wrangler secret put RUGCHECK_API_KEY
npx wrangler secret put JUPITER_API_KEY
```

Secrets are stored in the Cloudflare Worker environment, not in this repository. The endpoints return explicit `not_configured` states when credentials are absent.

## Watchtower behaviour

- Watchlist and alert history are stored locally as a fallback. When the Cloudflare D1 binding is enabled, the same random device key syncs to persistent `watchtower_items` and `watchtower_alerts` tables. The key is sent in an Authorization header, not a URL. Alert records older than 90 days are pruned by the scheduled job.
- The Worker cron runs hourly, scans up to 10 due unique tokens per run, and continues monitoring after the browser closes. Each device watchlist is capped at five tokens.
- Periodic checks call RugCheck and, when configured, Birdeye. They deliberately skip Helius and Solscan to control request volume.
- Alerts are rule-based observations (risk-score increase, liquidity drawdown, price drawdown, volume expansion). They are not proof of a rug or manipulation.
- Cloudflare Workers AI is called once per token scan only when at least one critical signal is detected; that evidence-based summary is attached to the scan's alerts.
- If D1 is not bound, POKOBOT clearly falls back to local-only hourly monitoring while the page is open.

## Enable persistent background monitoring

The repository's `.github/workflows/deploy-intelligence-worker.yml` reads the real D1 UUID from the GitHub repository variable `HISTORY_DATABASE_ID`, enables the `DB` binding in the deployment copy of `wrangler.toml`, applies migrations remotely, then deploys the Worker. Keep the placeholder in the committed `wrangler.toml`; do not hardcode the database ID in source.

Migration `0003_watchtower.sql` creates the device-scoped watchlist and alert tables. The deployment workflow verifies `watchtowerConfigured: true` in Worker health before completing. No production migration or deployment should run until the complete feature test gate passes.

## Data and cost safeguards

- Token-intelligence full responses are cached for 90 seconds in Worker memory; watch snapshots are cached separately. Manual refresh and Helius history pages bypass or key the cache explicitly.
- Provider failures are isolated and do not break market feed or wallet trading.
- No paid service is enabled automatically. Configure only the keys and plans you explicitly choose.
- Do not treat metadata creators as verified launch developers, or cached risk scores as live guarantees.