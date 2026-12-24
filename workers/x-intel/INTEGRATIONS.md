# POKOBOT provider integrations

These adapters are server-side in the Cloudflare Worker. Never put provider keys in browser JavaScript, HTML, CSS, GitHub commits, or localStorage.

## Providers

- **RugCheck**: public cached token-report summary endpoint. Optional `RUGCHECK_API_KEY` enables authenticated plan access. Free reports can be cached and are not guaranteed to be real-time.
- **Helius**: `HELIUS_API_KEY` enables DAS `getAsset` metadata and `getTransactionsForAddress` metadata-wallet history. The history method is user-triggered only; Helius documents 10 credits per 100 full transactions returned, rounded up, with a 10-credit minimum. The detail-page scan requests up to 100 transactions and supports pagination. Only verified metadata creators are used for the activity lookup; this is not proof of the launch developer. Configure this key only if that cost is acceptable.
- **Birdeye**: `BIRDEYE_API_KEY` enables independent token overview metrics. Requests are on-demand for token detail and hourly in local-only Watchtower mode; persistent D1 scans run on the hourly Worker cron.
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

- Watchlist and alert history are stored locally as a fallback. When the Cloudflare D1 binding is enabled, the same device key syncs to persistent `watchtower_items` and `watchtower_alerts` tables.
- The Worker cron runs hourly, scans up to 10 due unique tokens per run, and continues monitoring after the browser closes. Each device watchlist is capped at five tokens.
- Periodic checks call RugCheck and, when configured, Birdeye. They deliberately skip Helius and Solscan to control request volume.
- Alerts are rule-based observations (risk-score increase, liquidity drawdown, price drawdown, volume expansion). They are not proof of a rug or manipulation.
- Cloudflare Workers AI is called once per token scan only when at least one critical signal is detected; that evidence-based summary is attached to the scan's alerts.
- If D1 is not bound, POKOBOT clearly falls back to local-only hourly monitoring while the page is open.

## Enable persistent background monitoring

The `wrangler.toml` contains the D1 binding template. The Worker deployment workflow injects the repository variable `HISTORY_DATABASE_ID`, applies all pending migrations, then deploys. Do not trigger that deployment until the feature has passed release tests and is approved:

```sh
# Deployment workflow performs these steps after release approval:
# 1. Inject HISTORY_DATABASE_ID as the DB binding.
# 2. Apply migrations with `wrangler d1 migrations apply pokobot-history --remote`.
# 3. Deploy the Worker and verify /health.
```

Migration `0003_watchtower.sql` creates the device-scoped watchlist and alert tables. Check the Worker `/health` response for `watchtowerConfigured: true` after deployment. Without the D1 binding and migration, the UI stays in local-only mode and scheduled scans safely no-op. The D1 binding is not enabled by this feature branch.

## Data and cost safeguards

- Token-intelligence full responses are cached for 90 seconds in Worker memory; watch snapshots are cached separately. Manual refresh and Helius history pages bypass or key the cache explicitly.
- Provider failures are isolated and do not break market feed or wallet trading.
- No paid service is enabled automatically. Configure only the keys and plans you explicitly choose.
- Do not treat metadata creators as verified launch developers, or cached risk scores as live guarantees.