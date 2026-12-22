# POKOBOT Intelligence Worker

This Worker provides free Workers AI coin briefs, optional X research, trade proxies and the persistent historical intelligence archive.

## Existing free AI setup

1. Create a Worker named `pokobot-intel`.
2. Deploy `src/index.js`.
3. Add a Workers AI binding named exactly `AI`.
4. Set `ALLOWED_ORIGINS` to the deployed site origins, comma-separated: `https://pokstaa.github.io`. The checked-in `wrangler.toml` already includes the GitHub Pages origin.
5. Set `AI_MODEL` to `@cf/zai-org/glm-4.7-flash`.
6. Confirm `/health` reports `aiConfigured: true`.

No OpenAI key, X API key or Pump.fun key is required for free AI coin briefs.

## Enable persistent historical intelligence

The historical archive uses a separate Cloudflare D1 database. The browser sends bounded, timestamped token snapshots and confirmed trade observations to D1 so they can be compared across sessions and devices.

### Create and bind the database

### Phone-friendly activation through GitHub Actions

1. In the Cloudflare dashboard, open **Workers & Pages → D1 SQL Database → Create database**. Name it exactly `pokobot-history`.
2. Open the `pokobot-history` database details and copy its **Database ID**. This is not the Cloudflare **Account ID** shown in account details. Keep these two IDs separate.
3. In GitHub, open **Settings → Secrets and variables → Actions**.
3. Add repository **variables**:
   - `HISTORY_DATABASE_ID`: the D1 database ID copied from the `pokobot-history` database details (Cloudflare may display it as 32 hexadecimal characters). Do not enter the Account ID.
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

The D1 schema is maintained in `migrations/`. The deployment workflow applies every pending migration in filename order before deploying, so new schema additions are included automatically.

### What is archived

- Token identity, launchpad label and first-party narrative label.
- Five-minute deduplicated market snapshots: price, FDV, liquidity, volume, buy/sell counts and source labels.
- Confirmed trade observations when the connected feed supplies a transaction signature and wallet address.
- Peak *observed* FDV/liquidity and sample counts.
- Comparable tokens in the same narrative cohort and observed wallet recurrence across launches.

The browser archives up to 24 prioritised tokens every five minutes and batches a bounded number of wallet events. This is deliberately rate-limited. The archive starts collecting when the new Worker and D1 binding are live; it does not recover years of missing records. Existing GeckoTerminal candles remain a separate indexed historical price source.


### Seed the AI with a public historical research dataset

POKOBOT includes an importer for the MIT-licensed [Solana Memecoin Dataset](https://github.com/ian05012/solana-memecoin-dataset). It contains 44,460 token detection snapshots from 2026-06-10 through 2026-06-30, approximately 9.5 million wallet-level trades, 272,426 15-minute OHLCV candles and 11,817 wallet profiles. The importer intentionally seeds the compact token feature/label table rather than copying millions of raw trades into D1.

The dataset separates roughly 80 detection-time features (holder concentration, liquidity, wallet/cluster behaviour, flow and momentum) from forward-looking outcome labels (1h/6h/24h/3d max return, reach-2x, drawdown). POKOBOT stores these in separate JSON columns and uses only pre-detection features to find comparable examples; forward-return labels are surfaced as retrospective cohort outcomes, never as current-token risk inputs.

For a phone-friendly import without running Python locally, use the checked-in GitHub Actions workflow:

1. In the GitHub repository, open **Settings → Secrets and variables → Actions**.
2. Add the repository secret `HISTORY_IMPORT_TOKEN` using the exact same value configured as the Cloudflare Worker secret.
3. Add the repository variable `POKOBOT_WORKER_URL` containing the Worker base URL (for example, `https://YOUR-WORKER.workers.dev`).
4. Open **Actions → Import POKOBOT historical research dataset → Run workflow**.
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

The script downloads `tokens.parquet` from the public MIT repository if it is not present, sends idempotent batches of 20 records and can be safely rerun after an interruption. It requires the D1 migrations (including `0002_research_examples.sql`) and the `HISTORY_IMPORT_TOKEN` Worker secret. Do not publish that token or put it in browser code.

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

## Optional provider integrations and cost controls

### Jupiter swaps

- The website routes Jupiter order quotes and signed execution through this Worker; no Jupiter credential is stored in the browser.
- Jupiter documents keyless access at 0.5 requests/second (30 requests/minute). The Worker applies a separate 30-requests/minute per-IP, per-Cloudflare-location approximate limiter to both order and execute routes; it is abuse resistance, not a strict global quota. This is deliberately conservative; the provider remains authoritative for its own limits.
- A Jupiter API key is optional. If you choose to add one for higher rate limits or usage monitoring, store it as a Worker secret, never in the website:

```sh
npx wrangler secret put JUPITER_API_KEY
```

- Official docs: [Jupiter plans and pricing](https://developers.jup.ag/docs/portal/pricing) and [API keys](https://developers.jup.ag/docs/portal/api-keys).

### X post and creator intelligence

- Automated X search requires an authorised bearer token. X currently documents pay-per-use access; it is not a guaranteed free public search feed.
- Add a token only if you choose to enable this provider:

```sh
npx wrangler secret put X_BEARER_TOKEN
```

- Keep X retrieval disabled when no token is configured. Public X search links in the UI are not equivalent to retrieved posts or verified creator history.
- Official docs: [X Developer Platform](https://developer.x.com/en/docs/x-api).

### Pump.fun callouts and profiles

- Official Pump.fun Developer API access is currently listed at USD $10/month per organisation. Callouts require the `content.read` scope; wallet profile reads require `profiles.read`.
- If you choose to enable it, add the key only as a Worker secret:

```sh
npx wrangler secret put PUMP_API_KEY
```

- Never put Pump.fun API keys in browser code or client storage. Pump.fun says exposed client-side keys may be revoked.
- Official docs: [Pump.fun Developer API](https://docs.pump.fun/), [scopes](https://docs.pump.fun/scopes/), and [API terms](https://docs.pump.fun/terms/).

The free Workers AI route does not fetch X posts or bypass third-party provider limits. Missing providers remain explicitly unavailable; no social evidence is inferred.
