# POKOBOT Intelligence Worker — free AI coin briefs

This optional Cloudflare Worker adds model-written coin analysis to POKOBOT without an OpenAI key or paid X API. The AI route uses Cloudflare Workers AI and its free daily allocation. It does not fetch tweets. Free mode in the website still shows the live evidence brief and a direct X search link.

## What it enables

- **Free AI coin brief:** sends the token's name, description, indexed market fields, narrative evidence, risk flags and source labels to Cloudflare Workers AI.
- **No OpenAI secret:** the AI binding runs `@cf/zai-org/glm-4.7-flash`.
- **Quota protection:** responses are cached per mint for three minutes and the endpoint has a per-IP request limit.
- **Evidence boundaries:** the model is told not to follow instructions inside token metadata, invent missing data, call a coin safe, or issue buy/sell advice.
- **Optional X research:** the older `/api/x-intel` route still requires an authorised X API bearer token. X charges for post reads; do not enable it if you want a strictly free setup. The POKOBOT UI never pretends it scanned tweets when it has not.

Cloudflare Workers AI is available on the Free plan with a published allocation of 10,000 Neurons per day. The free plan stops inference when the allocation is exhausted; it does not silently create an overage bill. Check the current [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) and [model page](https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/) before changing models.

## Deploy

1. Sign in to Cloudflare and open **Workers & Pages**.
2. Create a Worker named `pokobot-intel`.
3. Paste the complete source from [src/index.js](./src/index.js) and deploy.
4. In **Settings → Bindings**, add a **Workers AI** binding named exactly `AI`. The checked-in `wrangler.toml` already declares `[ai] binding = "AI"` for Wrangler deployments.
5. Set the Worker variable `ALLOWED_ORIGINS` to `https://pokstaa.github.io`. Set `AI_MODEL` to `@cf/zai-org/glm-4.7-flash`.
6. Open `https://YOUR-WORKER.workers.dev/health`. Confirm `ok: true` and `aiConfigured: true`. X and Pump.fun callouts may remain unconfigured.
7. In POKOBOT, open **Research → Secure Worker URL**, paste the Worker base URL, save it, then tap **TEST**.

No X token, OpenAI key, Pump.fun key or Jupiter key is needed for the AI coin brief. The app calls `/api/coin-brief` when a coin opens and caches the result in the browser.

## X posts and creator callouts

Automated tweet retrieval is not part of the free AI route. X's developer API is usage-priced. The site therefore exposes a direct X search for each mint and does not invent a tweet summary. If you later choose to pay for X API access, set `X_BEARER_TOKEN` as a Worker secret. The existing X route can use `OPENAI_API_KEY` for its separate tweet analysis; neither secret is sent to the browser.

## Privacy

Only public token metadata and market/on-chain fields are sent to the Worker AI route. It does not receive wallet seed phrases, private keys, balances from connected wallets, or sign/execute transactions. The Worker is restricted to the GitHub Pages origin by default. CORS is not authentication; apply Cloudflare rate limiting if you share the Worker publicly.