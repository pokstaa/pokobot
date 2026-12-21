# Paid X / AI intelligence — paused

> **PAUSED — do not follow this setup for the current release.** SOL SCOUT ELITE is being kept free and does not need a Cloudflare Worker, X API access, or OpenAI API key. The app no longer calls this Worker. Deploying it and using paid provider APIs is optional future work only; leave it undeployed unless you explicitly choose to revisit it.

## Archived setup notes (not needed)

This Worker is separate from GitHub Pages because the public app must never contain provider secrets.

## 1. Create the Worker

1. Open the [Cloudflare dashboard](https://dash.cloudflare.com/).
2. Go to **Workers & Pages** → **Create** → **Worker**.
3. Give it a name such as `sol-scout-elite-x-intel`, deploy the starter Worker, then choose **Edit code**.
4. Replace the starter code with the complete contents of [src/index.js](https://github.com/pokstaa/sol-scout-elite/blob/main/workers/x-intel/src/index.js).
5. Save and deploy.

## 2. Add private secrets

Open the Worker → **Settings** → **Variables and Secrets**. Add these as **Secrets**, not plain text variables:

- `X_BEARER_TOKEN`: the bearer token from your X Developer app. It must have access to X API v2 recent post search.
- `OPENAI_API_KEY`: your OpenAI API key. This enables model-written narrative analysis; without it the Worker can still return real X posts.

Add these as ordinary variables:

- `ALLOWED_ORIGIN` = `https://pokstaa.github.io`
- `AI_MODEL` = `gpt-6-luna`

Save changes and redeploy if prompted. Do not paste either secret into SOL SCOUT ELITE, GitHub source files, or a public message.

## 3. Check the Worker

Open `https://YOUR-WORKER.workers.dev/health`. It should return JSON with `ok: true`, `xConfigured: true` and `aiConfigured: true`.

If `xConfigured` is false, the X bearer token secret is missing or misspelled. If `aiConfigured` is false, the OpenAI secret is missing or misspelled.

## 4. Connect SOL SCOUT ELITE

1. Open [SOL SCOUT ELITE](https://pokstaa.github.io/sol-scout-elite/).
2. Open any token.
3. In **Live X Intelligence**, paste the Worker base URL (for example `https://sol-scout-elite-x-intel.YOUR-SUBDOMAIN.workers.dev`) and tap **Save**.
4. Tap **Scan real X posts**.

The first scan can fail if the X developer project has not been approved for recent search, if its plan limit is reached, or if either secret is invalid. X Recent Search covers the last seven days, not the full archive. OpenAI API usage and X API access may incur charges.

## Security and data handling

The Worker allows browser requests only from `https://pokstaa.github.io` by default. It sends token name, ticker and mint to X search, and sends the retrieved public posts to OpenAI for summarization. It does not request wallet keys, sign transactions or execute trades. The browser caches each token's response for 60 seconds. No X or OpenAI secret is returned to the browser.


## 5. Protect the public endpoint

CORS only controls which browsers can read responses; it is not authentication. In Cloudflare, add a WAF rate-limiting rule for the Worker hostname and path `/api/x-intel`, keyed by source IP. Start conservatively (for example, 10 requests per minute per IP) and return a block or managed challenge when exceeded. This protects your X and OpenAI quotas from direct non-browser calls. Check Cloudflare plan availability and rule pricing before enabling it.
