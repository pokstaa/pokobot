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

From this directory, run:

```sh
npx wrangler d1 create pokobot-history
```

Copy the returned database ID into `wrangler.toml` and enable this binding:

```toml
[[d1_databases]]
binding = "DB"
database_name = "pokobot-history"
database_id = "PASTE_REAL_DATABASE_ID_HERE"
migrations_dir = "migrations"
```

Apply the checked-in schema and deploy:

```sh
npx wrangler d1 migrations apply pokobot-history --remote
npx wrangler secret put HISTORY_IMPORT_TOKEN
npx wrangler deploy
```

Check `/health`; the required result is `historyConfigured: true`. If using the Cloudflare dashboard, create a D1 database named `pokobot-history`, apply both `migrations/0001_historical_intelligence.sql` and `migrations/0002_research_examples.sql` in order in the D1 console, then bind it to the Worker with variable name `DB`.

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

## Optional paid sources

- X API retrieval requires an authorised X bearer token and may be usage-priced.
- Official Pump.fun callouts require an authorised Pump.fun Developer API key and appropriate scope.
- The free Workers AI route does not fetch tweets and does not bypass provider limits.
