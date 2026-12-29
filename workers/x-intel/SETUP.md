# POKOBOT Intelligence Worker

This Worker provides free Workers AI coin briefs, optional X research, trade proxies and the persistent historical intelligence archive.

## Existing free AI setup

1. Create a Worker named `pokobot-intel`.
2. Deploy `src/index.js`.
3. Add a Workers AI binding named exactly `AI`.
4. Set `ALLOWED_ORIGINS` to the deployed site origins, comma-separated: `https://pokstaa.github.io,https://sol-scout-elite.vercel.app`. The checked-in `wrangler.toml` already includes both origins.
5. Set `AI_MODEL` to `@cf/zai-org/glm-4.7-flash`.
6. Confirm `/health` reports `aiConfigured: true`.

No OpenAI key, X API key or Pump.fun key is required for free AI coin briefs.

## Enable persistent historical intelligence

The historical archive uses a separate Cloudflare D1 database. The browser sends bounded, timestamped token snapshots and confirmed trade observations to D1 so they can be compared across sessions and devices.

### Create and bind the database

### Phone-friendly activation through GitHub Actions

1. In the Cloudflare dashboard, open **Workers & Pages → D1 SQL Database → Create database**. Name it exactly `pokobot-history`.
2. Copy the database UUID. In GitHub, open **Settings → Secrets and variables → Actions**.
3. Add repository **variables**:
   - `HISTORY_DATABASE_ID`: the D1 database UUID.
   - `POKOBOT_WORKER_URL`: the deployed Worker base URL, added after the first deployment (for example, `https://pokobot-intel.YOUR-SUBDOMAIN.workers.dev`).
4. Add repository **secrets**:
   - `CLOUDFLARE_API_TOKEN`: a scoped Cloudflare API token with Workers Scripts Edit and D1 Edit access for this account.
   - `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare account ID.
   - `HISTORY_IMPORT_TOKEN`: a long random secret used only by the protected dataset importer.
5. Open **Actions → Deploy POKOBOT Intelligence Worker → Run workflow**. The workflow enables the D1 binding in its temporary deployment config, applies both migrations, deploys the Worker and installs the private import secret. No terminal is needed.
6. Copy the Worker URL shown in Cloudflare's Worker overview into the `POKOBOT_WORKER_URL` repository variable.
7. Check the Worker's `/health` endpoint. It must report both `aiConfigured: true` and `historyConfigured: true`.

Create the Cloudflare API token from **My Profile → API Tokens → Create Token → Custom**. Scope it to the one account used by this Worker; do not use the Global API Key. Cloudflare's CI guidance uses an API token and account ID stored as GitHub secrets. See [Cloudflare's GitHub Actions deployment guide](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) and [Workers permissions](https://developers.cloudflare.com/workers/authorization/).

### Manual Wrangler alternative

If you prefer a terminal, create the D1 database with `npx wrangler d1 create pokobot-history`, add the returned UUID to the `[[d1_databases]]` binding in `wrangler.toml`, then run `npx wrangler d1 migrations apply pokobot-history --remote`, set `HISTORY_IMPORT_TOKEN` with `npx wrangler secret put HISTORY_IMPORT_TOKEN`, and deploy with `npx wrangler deploy`.

The D1 schema includes both `migrations/0001_historical_intelligence.sql` and `migrations/0002_research_examples.sql`; the deployment workflow applies them in order.

### What is archived

- Token identity, launchpad label and first-party narrative label.
- Five-minute deduplicated market snapshots: price, FDV, liquidity, volume, buy/sell counts and source labels.
- Confirmed trade observations when the connected feed supplies a transaction signature and wallet address.
- Peak *observed* FDV/liquidity and sample counts.
- Comparable tokens in the same narrative cohort and observed wallet recurrence across launches.

The browser archives up to 24 prioritised tokens every five minutes and batches a bounded number of wallet events. This is deliberately rate-limited. The archive starts collecting when the new Worker and D1 binding are live; it does not recover years of missing records. PumpData is the sole Pump.fun market-data source and chart-history provider.


### Seed the AI with a public historical research dataset

POKOBOT includes an importer for the MIT-licensed [Solana Memecoin Dataset](https://github.com/ian05012/solana-memecoin-dataset). It contains 44,460 token detection snapshots from 2026-06-10 through 2026-06-30, approximately 9.5 million wallet-level trades, 272,426 15-minute OHLCV candles and 11,817 wallet profiles. The importer intentionally seeds the compact token feature/label table rather than copying millions of raw trades into D1.

The dataset separates roughly 80 detection-time features (holder concentration, liquidity, wallet/cluster behaviour, flow and momentum) from forward-looking outcome labels (1h/6h/24h/3d max return, reach-2x, drawdown). POKOBOT stores these in separate JSON columns and uses only pre-detection features to find comparable examples; forward-return labels are surfaced as retrospective cohort outcomes, never as current-token risk inputs.

For a phone-friendly import without running Python locally, use **Actions → Import POKOBOT research cohort → Run workflow**. The workflow uses the authenticated Worker endpoint, not direct Wrangler access. It requires the repository secret `HISTORY_IMPORT_TOKEN` to match the Worker secret and the repository variable `POKOBOT_WORKER_URL` to contain the deployed Worker base URL:

1. In the GitHub repository, open **Settings → Secrets and variables → Actions**.
2. Add the repository secret `HISTORY_IMPORT_TOKEN` using the exact same value configured as the Cloudflare Worker secret.
3. Add the repository variable `POKOBOT_WORKER_URL` containing the Worker base URL (for example, `https://YOUR-WORKER.workers.dev`).
4. Open **Actions → Import POKOBOT research cohort → Run workflow**.
5. First run: use `start_row=0` and `max_records=25000`. This keeps the indexed import below Cloudflare D1 Free's 100,000 rows-written/day allowance (one table write and two index writes per sample).
6. After the daily D1 quota resets at 00:00 UTC, run it again with `start_row=25000` and `max_records=25000` to import the remaining rows. The source has 44,460 rows. If a run stops early, retry the same row window; sample IDs make inserts idempotent.
7. Watch the run log; it reports processed and newly inserted row counts.

After setting the Worker secret above, use the same secret locally:

```sh
python -m pip install pandas pyarrow
export POKOBOT_WORKER_URL="https://YOUR-WORKER.workers.dev"
export HISTORY_IMPORT_TOKEN="the-same-secret-entered-in-wrangler"
python workers/x-intel/scripts/import_research_dataset.py --start-row 0 --max-records 25000
# After the daily D1 quota resets at 00:00 UTC:
python workers/x-intel/scripts/import_research_dataset.py --start-row 25000 --max-records 25000
```

The checked-in importer downloads the pinned `tokens.parquet` snapshot, sends authenticated idempotent batches of 25 records, and can be safely rerun after an interruption. It requires the D1 migrations (including `0002_research_examples.sql`) and the `HISTORY_IMPORT_TOKEN` Worker secret. Do not publish that token or put it in browser code.

**Research limitations:** the source describes a ~20-day June 2026 collection, centered on newly graduated/trending tokens rather than every launch. Its authors explicitly warn about survivorship/selection bias and one-market-regime coverage; some wallet tags and safety indicators are provider-derived. This is a useful retrospective baseline, not ground truth, not an unbiased sample of all Pump.fun launches, and not a model trained by OpenAI/Workers AI. A matching cohort is descriptive, not a probability of future returns.

### How AI uses the archive

When D1 is connected, `/api/coin-brief` adds archived same-narrative launch examples to the model's evidence. The model must disclose small samples, avoid turning cohort outcomes into probabilities, and leave unknown outcomes unknown. Comparable cohorts require at least three archived peer launches before the AI can describe them as a usable cohort.

Wallet records are only trades captured by POKOBOT while the feed was running. They are not complete wallet histories, verified identities or reliable PnL.

### Limits and security

- D1 Free includes 5 million rows read/day, 100,000 rows written/day and 5 GB total account storage; each Free database is limited to 500 MB. Daily read/write limits are enforced and reset at 00:00 UTC. The research import is split across two days to stay within the write quota. See [Cloudflare D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) and [D1 limits](https://developers.cloudflare.com/d1/platform/limits/). Exceeding daily limits can pause queries until reset; monitor Cloudflare usage.
- Browser-origin CORS is not authentication. The Worker now uses Cloudflare's approximate per-location `HISTORY_RATE_LIMITER` binding (120 requests/minute per IP and route) as abuse resistance; it is not a strict global quota or user authentication. Keep Cloudflare WAF/rate-limit rules enabled before broad public promotion.
- Do not put private keys, seed phrases or wallet signing material in the archive.
- Missing or stale fields remain unknown. No outcome is inferred from a single price drop or market-cap snapshot.
- Historical comparison is observational, not a prediction or trading instruction.

## Optional paid sources

- X API retrieval requires an authorised X bearer token and may be usage-priced.
- Official Pump.fun callouts require an authorised Pump.fun Developer API key and appropriate scope.
- The free Workers AI route does not fetch tweets and does not bypass provider limits.


## Holder RPC provider (recommended for production)

The shared public Solana RPC endpoints may return HTTP 403 when called from Cloudflare Workers. For reliable holder snapshots, add a dedicated HTTPS Solana RPC endpoint as a Worker secret:

1. In Cloudflare, open **Workers & Pages → pokobot-intel → Settings → Variables and Secrets**.
2. Add a secret named `SOLANA_RPC_URL`.
3. Set its value to your provider's full HTTPS JSON-RPC URL (including its API key, if the provider uses one).
4. Redeploy the Worker.

The Worker tries `SOLANA_RPC_URL` first, then independent public fallbacks. Keep the URL private; do not put it in frontend JavaScript or commit it to the repository. Holder results remain read-only and are returned only when the RPC calls succeed.


### Automatic deployment of the RPC secret

For automatic deployment, add a GitHub repository Actions secret named `SOLANA_RPC_URL` under **Settings → Secrets and variables → Actions**. The Worker deployment workflow uploads it as a Cloudflare Worker secret; it is never embedded in the website. Helius mainnet URLs use this format:

`https://mainnet.helius-rpc.com/?api-key=YOUR_API_KEY`

Helius lists a Free plan with 1 million monthly credits and 10 RPC requests per second. The holder feature is read-only; monitor usage in the Helius dashboard. If no `SOLANA_RPC_URL` secret is present, the Worker continues trying its public fallback endpoints.


## Pump.fun market data — single-provider architecture

POKOBOT uses PumpData as its **only Pump.fun market-data provider**. GeckoTerminal, DexScreener, PumpPortal and Shrine are not used as discovery, price, trade, migration or chart fallbacks. The frontend uses HTTP polling; it does not open a market-data WebSocket.

The Worker proxies these read-only PumpData endpoints and keeps provider keys out of browser code:

- `GET /api/free/pumpdata/launches?t=<cursor>` — launches after the saved timestamp, including deployer and launch metadata.
- `GET /api/free/pumpdata/trending?window=1h|6h|12h` — new/hot trending lanes.
- `GET /api/free/pumpdata/events?since=<cursor>` — launches, completions, migrations and deployer sells.
- `GET /api/free/pumpdata/check?mint=<mint>` — pre-buy token checks.
- `GET /api/free/pumpdata/wallet?address=<wallet>` — wallet record.
- `GET /api/free/pumpdata/funding?address=<wallet>` — wallet funding trail.
- `GET /api/free/pumpdata/price?mints=<mint,...>` — batched prices for up to 50 mints.
- `GET /api/free/pumpdata/candles?mint=<mint>&res=1s|1m|5m|1h` — native OHLCV candles.

Launches and events are polled with persistent cursors so the client can resume after a refresh or outage. Duplicate mints are merged. Fifteen- and thirty-minute candles are aggregated from real one-minute candles; daily candles are aggregated from real hourly candles. No interval is relabelled and no synthetic candle history is generated.

### Free-tier usage

PumpData documents 30 calls per five minutes and 300 calls per day per IP without a key. The free API key has no daily cap and costs nothing. **A free key is required for POKOBOT's continuous HTTP polling**: without it, the keyless daily allowance can be exhausted in about an hour at the configured feed/chart refresh rate. Create a key at https://pumpdata.fun/keys, then add it as the GitHub Actions repository secret `PUMPDATA_API_KEY`. The Worker deployment workflow uploads it to Cloudflare and refuses a continuous-feed deployment if it is missing. Never put it in browser JavaScript or commit it to the repository.

The Worker response envelope includes provider identity, fetch time, cache state and upstream data timestamps where available. It preserves provider errors and rate limits; it does not switch to another market-data provider or fabricate values.

### Non-market services

Solana RPC remains separate for wallet, holder and token-authority checks only. It does not supply the Pump.fun launch feed, market prices or charts. Optional X research and official Pump.fun callouts are separate intelligence features, not market-data fallbacks.

`GET /api/providers/free-health` reports PumpData status and a separate Solana RPC health check. These are point-in-time checks, not uptime guarantees.
