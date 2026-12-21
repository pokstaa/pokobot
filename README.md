# Poko | SOL SCOUT

A mobile-first, browser-based Solana launch intelligence dashboard.

## Run it
Open the GitHub Pages URL after Pages is enabled with **GitHub Actions** as the source. The repository includes a deployment workflow; the first-time Pages switch may need to be enabled in repository Settings → Pages. This is a static web app and does not need a build step. Local `file://` opening is not a supported deployment because browser security can block APIs and service workers.

## Included
- Live PumpPortal `subscribeNewToken` and `subscribeMigration` streams for Pump.fun launches/migrations.
- GeckoTerminal Solana `new_pools` polling (about every 12 seconds, with a manual refresh) to discover indexed pools across supported Solana DEXs, with base-token metadata, pool address, liquidity, FDV/market cap and volume where provided.
- On-demand RugCheck summary report for a token mint; third-party risk signals can be incomplete.
- DexScreener token-pair enrichment for observed mints: market cap/FDV, liquidity, volume, transactions and pool link.

- Launch-image recovery: metadata fetch failures retry up to three times; token images accept common metadata image fields and GeckoTerminal/DexScreener image fallbacks. Broken remote image URLs fall back to a ticker initial instead of leaving a broken-image icon. New launches and selected tokens receive priority enrichment; only the first six visible token avatars load eagerly to reduce mobile network contention.
- Session launch radar, migration view, watchlist, CSV export and local browser persistence.
- Volume & fee lens: tracked 1h volume plus modelled Pump.fun pool-fee estimates split into creator, protocol and LP shares where the venue and fee tier can be identified.
- Flow heuristics for high turnover against liquidity, repeat-trade patterns, buy/sell imbalance and low reported buyer/seller counts where provider data includes them.
- Basic narrative tagging with 5-minute acceleration/cooling compared with the prior 5-minute window, plus session-based launch heat.
- Source-provided launch-wallet display and one-tap tracking from token details; the launch wallet is a lead for investigation, not automatically verified beneficial-owner identity.
- Optional PumpPortal API-key support for metered token/account trade subscriptions; tracked wallet subscriptions are opt-in.
- **Poko Bot Wallet Desk:** direct Phantom connection, SOL balance, explicit SOL transfers, and Jupiter Swap API v2 quick-buy quote/sign/execute flow. Transactions are prepared by the app but signed by Phantom; no seed phrase/private key is collected or stored. Tracked addresses and holding-alert preferences are browser-local. iPhone connection requires opening the site inside Phantom's in-app browser.
- **Holding alert profiles:** Diamond Hands (thesis-led), Swing (thesis protection), and Momentum (fast invalidation). These change the user's monitoring focus only; they never auto-buy or auto-sell.
- Opt-in trade parsing and same-token co-buy clustering from subscribed PumpPortal wallet/token trade streams; this is a coordination hint, not proof of common ownership.
- Funding Link Lab: on-demand comparison of up to 10 recent successful transactions per tracked wallet, looking for repeated direct SOL transfer sources. It does not trace intermediary hops, exchange withdrawals, token transfers or complete histories.
- Browser-local wallet activity profiles persist observed buy/sell counts and token diversity between sessions; session panels also flag wallets trading across multiple tagged narratives and launch wallets associated with multiple launches. These are activity/relationship clues, not PnL, win-rate or proof of common ownership.
- Largest token-account concentration check through Solana public RPC; highlights accounts at 4%+ of supply and summarises the largest returned owner groups. This sample is not a complete holder census.
- Per-token narrative preview: desktop hover/focus and mobile tap reveal a compact theme brief, evidence grade and direct X search link. The theme grade is metadata keyword heuristics, not AI fact-checking or a safety signal.
- X Creator Investigator: secure Worker-backed post search, linked creator post separation, original-announcement candidate, narrative/attention grade and independent risk overlay; public search/archive links for indexed or deleted-post references.
- **Source health & diagnostics:** manually checks GeckoTerminal, DexScreener and Solana RPC reachability, reports latency and distinguishes an open PumpPortal socket from actual launch/trade events received. Provider reachability does not prove complete data coverage.
- **Truthful feed states:** PumpPortal is labelled as connected/waiting until an actual event is received; a socket opening alone is no longer shown as a confirmed live event.

## Volume and fee methodology
- `Volume 1h` is provider-reported pool volume, not independently verified organic volume. Wash trading, bots and self-trading can inflate reported volume.
- `Estimated pool fees 1h` = provider-reported 1h volume × the published Pump.fun pool fee rate, only where the venue and tier are identifiable. Bonding-curve estimate uses the published 1.25% total rate. PumpSwap canonical SOL/USDC pools use the published market-cap tiers. The dashboard splits the estimate into creator, protocol and LP portions.
- Estimates are not observed fee receipts. They exclude Pump.fun's app-only platform fee, Block0 fee, network/priority fees, custom-pair and unknown DEX fee schedules, routing variations, and any waivers. The Pump.fun schedule can change; verify it at https://pump.fun/docs/fees.
- Low estimated fees are not a rug signal. They may simply reflect low reported volume, a lower published tier, or a pool whose fee schedule is unknown. Flow flags are screening prompts, never proof of manipulation or safety.

## Important limitations
- PumpPortal covers Pump.fun launches/migrations. GeckoTerminal adds indexed Solana DEX pools, but no public indexer guarantees every pool or instant discovery; its public API is cached and rate-limited.
- PumpPortal says new-token and migration streams are free. Token/account trade streams require an API key and are metered; read https://pumpportal.fun/fees/ before enabling them.
- DexScreener data may be missing for brand-new tokens until a pool is indexed. Market cap/FDV and liquidity are provider-derived and can be null.
- The holder check lists up to 20 largest token accounts, not beneficial owners. LP, escrow and program accounts may be included. The default public Solana RPC currently documents this method as disabled; configure a compatible custom RPC endpoint in the app for holder scans.
- This is a self-custody trading interface and research tool, not a guarantee against losses. Every transfer and swap requires explicit Phantom approval. The app never requests a seed phrase or private key. Jupiter quotes and third-party risk data can be stale or incomplete.

## Security
Never paste a wallet seed phrase or private key. The repository and GitHub Pages website are currently public; wallet activity, tracked addresses and holding profiles remain in browser-local storage and are not synced to a server. The public code and site are not behind a private login. A true private deployment requires an authenticated host/access layer and a private repository. The optional PumpPortal API key is held only in the page's in-memory input and is not written to local storage or sent to this repository. Use a dedicated low-balance wallet if you choose to use metered PumpPortal streams.

## Remaining production work
1. Add a hosted backend for reliable always-on monitoring, persistent wallet reputation and cross-device sync.
2. Add transaction-history indexing for shared-funding and coordinated-exit analysis; live account-trade subscriptions alone cannot prove wallet clusters.
3. Add X account/profile history only through an authorized X data provider or user-supplied feed.
4. Perform real-device testing and operational monitoring before calling the app production-grade. GitHub Pages deployment is configured and the latest workflow has deployed successfully. Automated browser smoke tests use simulated provider responses and do not prove live provider reliability.

## Data sources
- PumpPortal real-time API: https://pumpportal.fun/data-api/real-time/
- PumpPortal fees: https://pumpportal.fun/fees/
- DexScreener API: https://docs.dexscreener.com/api/reference
- Solana JSON-RPC: https://solana.com/docs/rpc/http\n- GeckoTerminal API: https://api.geckoterminal.com/docs/index.html\n- RugCheck: https://rugcheck.xyz/


## Solana RPC provider configuration

The default Solana public mainnet RPC may respond to `getTokenLargestAccounts` with HTTP 429 rather than returning holder accounts. Solana's current RPC documentation explicitly notes that this method is disabled on the public mainnet, devnet and testnet endpoints. General RPC health therefore does not mean holder scanning is supported.

In **Source health & diagnostics**, users can optionally save a custom HTTPS Solana RPC endpoint. The app tests general RPC health and `getTokenLargestAccounts` support separately, because holder concentration, holder shift and related pre-buy checks need that specific method. A provider URL is stored only in the current browser's local storage; the selected RPC provider receives requests and may see the API key embedded in the URL. Never share the URL publicly. Clearing the field restores the default endpoint. Use a provider that explicitly supports the required method and review its rate limits and terms.

Reference: [Solana `getTokenLargestAccounts` documentation](https://solana.com/developers/docs/rpc/http/gettokenlargestaccounts).

## Independent Jupiter token intelligence

Token detail includes an on-demand exact-mint lookup through Jupiter's Tokens API v2. It displays Jupiter verification status, Organic Score, mint/freeze authority audit fields, reported top-holder concentration, holder count and indexed liquidity/market cap. The request is made only when the user taps the button, cached in memory for 90 seconds, and throttled to respect keyless API limits. No Jupiter API key is stored or required for this basic lookup.

Verification is a canonical identity signal, not an endorsement or a safety guarantee. Organic Score is Jupiter's model, not proof of organic trading. A missing token record or missing audit field remains unknown; it is not treated as a pass. API data can be delayed, rate-limited or unavailable.

Reference: [Jupiter Tokens API v2](https://github.com/jup-ag/docs/blob/main/tokens/index.mdx).

## Pre-buy risk gate
The browser-side pre-buy screen queries Solana RPC for mint/freeze authority flags, supply, largest token accounts and Token-2022 mint extension TLV entries, plus DexScreener for the largest indexed pool's liquidity, 1h volume and pool age. If the selected RPC blocks largest-account queries, holder fields remain unknown while the other checks continue. It flags active authorities, potentially restrictive extensions, concentrated token accounts, thin liquidity and extreme turnover. Token-2022 extension decoding is best-effort; malformed/unknown layouts remain unknown and need independent verification. These are risk prompts, not a probability-of-success score or guarantee. Largest token accounts are not verified beneficial owners. LP lock/burn, complete creator funding history, insider ownership and executable sell simulation are not verified. RPC and market data can be incomplete or stale.


## Read-only Jupiter sell-route quote\n\nThe Exit Reality Check now adds an on-demand Jupiter Swap API v2 `/order` quote after its pool-depth stress test. It estimates token units from the user-entered USD position, the largest indexed pool's token USD price, and Solana RPC mint decimals, then requests a token-to-wrapped-SOL route without a `taker` wallet address. The response can show estimated SOL output, USD output value when supplied, price impact and route labels. No transaction is requested, built, signed or sent. A route found is only a point-in-time quote, not a sellability guarantee; a missing route or API failure is not proof of a honeypot. The check depends on DexScreener price data, a compatible RPC `getTokenSupply` response and Jupiter API availability/rate limits.\n\nReference: [Jupiter Swap API v2](https://developers.jup.ag/docs/swap).\n\n## Red-team Scenario Lab
The dashboard includes a deterministic scenario bench that feeds synthetic balanced flow, thin-pool/high-turnover repeat trading, concentrated-holder/fragile-exit, sell-pressure/liquidity-fade, and missing-data cases through the app's flow heuristics. It is intended for training and regression checks, not for scoring real tokens. Scenarios are deliberately synthetic; passing them does not establish detection accuracy on live markets.

## Exit Reality Check
The dashboard includes a hypothetical position-size stress test against the largest indexed pool. It models approximate price impact under current reported liquidity and scenarios where available liquidity falls by 30%, 60%, or 80%. It uses a simplified constant-product assumption based on half the reported total liquidity as one-sided depth. This is not a live quote, sellability test, execution simulation, or guarantee; concentrated-liquidity pools, routing, transfer taxes, fees, other traders and stale data can make actual exits materially different.


## Wallet funding and activity signals
The Funding Link Lab compares a bounded recent transaction window for the wallets explicitly added to the tracker. It searches parsed successful Solana transactions for direct inbound System Program SOL transfers and highlights a source that funded multiple tracked wallets. It does not prove common ownership or coordination: wallets may share an exchange, custodian, treasury or payment service, and indirect funding/token transfers are not traced. Activity profiles persist observed buy/sell counts and token diversity locally; there is no verified PnL, win rate or profitability score.

## Additional risk tools
- **Liquidity Fade Watchtower:** periodically samples the largest indexed pool for each watched token and compares reported liquidity, price, and 1h buy/sell counts against the prior browser-local sample. It flags configured changes, not every market event. Data is provider-reported and only runs while the page is open.
- **Holder Shift Tracker:** snapshots the largest token accounts through Solana RPC and compares percentage-point changes for matching addresses on later runs. It cannot identify beneficial owners or infer intent; top-20 membership changes can affect comparisons.
- **Round-trip Break-even Calculator:** estimates the gross price move needed to offset user-entered buy/sell fees and slippage. Network/priority fees and route-specific mechanics are not included.
- **Position Risk Budget:** calculates an illustrative position ceiling from a bankroll, planned loss budget and assumed adverse move. It cannot protect against gaps, failed sells or total loss.
All monitoring is browser-local and depends on public provider availability. It is not an investment recommendation, sellability guarantee or win-rate claim.


## Local data and mobile workflow
- Token details include one-tap actions to run the pre-buy risk gate, check 4%+ holder accounts, and open X searches for the token/mint.
- Browser-local JSON is loaded defensively: malformed or unexpected saved values fall back to empty defaults instead of preventing the dashboard from starting.
- **Reset local data** clears all Poko / SOL SCOUT `ss_` browser storage, including tracked wallets, activity profiles, watchlists, holder snapshots and funding scan results. This reset affects only the current browser/device; it does not delete on-chain data or any repository content.
- The service worker cache is versioned so new releases replace older cached app files when deployment is available.


## Install on iPhone
Once GitHub Pages is enabled and the site is published, open the website in Safari, tap **Share**, choose **Add to Home Screen**, then tap **Add**. SOL SCOUT ELITE runs as a browser-based progressive web app; it does not install from the App Store. Keep the page open for browser-local watchtower monitoring and live session signals. iOS may suspend background tabs, so this is not an always-on alert service.
\n\n## Quality checks\nThe GitHub Actions quality workflow parses the application and service-worker JavaScript, checks for core risk/discovery safeguards, and runs a Playwright Chromium smoke test. The browser test simulates the PumpPortal stream and provider responses to verify UI behaviour, key calculators and source diagnostics; it is not a live-market integration test.\n

## Opportunity Black Box (v28)

The browser now records newly observed launch mints in a local research journal. Each record stores the observed name/symbol, discovery source, narrative heuristic grade, flow-check label/flags and observation time. When usable DexScreener data becomes available, the first market-cap/FDV value (or token price if market cap is unavailable) becomes the baseline. The Update outcomes action samples up to 20 recent records and stores 5-minute, 30-minute and 1-hour changes against that same metric, plus liquidity changes when both values exist. It does not fill missing samples, infer unobserved price history, or call the results a strategy win rate. The dataset is device-local (ss_blackbox), capped at 300 mints, reset with local data, and exportable as CSV. Coverage is limited to tokens observed by this browser; timestamps start at the first usable market-data baseline, which can be later than launch time.


## Fast launch and pair lane (v29)

New PumpPortal launch events are immediately placed into a prioritized DexScreener enrichment queue. The queue deduplicates mint lookups, caches recent results, starts up to four requests concurrently and spaces request starts by at least 220ms to reduce rate-limit bursts. Manual refresh prioritizes the newest 40 tracked tokens and refreshes GeckoTerminal discovery. The launch table now shows ticker, selected DEX/quote pair and a direct pool link, plus a one-tap X search for the token name, ticker and mint. Narrative briefs remain local name/metadata heuristics; they do not read or summarize actual X posts. Actual post ingestion requires an authorized X data source and is not falsely presented as live AI analysis.


## Token imagery and real X intelligence (v30)

The launch list now prioritises the actual token artwork. PumpPortal metadata URIs are fetched through a small concurrency-limited queue; GeckoTerminal indexed token image URLs are used when available. IPFS and Arweave metadata/image URLs are normalised to HTTPS gateways. Missing or unavailable artwork falls back to a letter tile; images are never fabricated.

### Deploy the private X Intelligence Worker

GitHub Pages and Vercel are static frontends and must not hold X or OpenAI secrets. From the repository root, deploy the Cloudflare Worker and add server-side secrets:

```sh
npx wrangler login
npx wrangler deploy --config workers/x-intel/wrangler.toml
npx wrangler secret put X_BEARER_TOKEN --config workers/x-intel/wrangler.toml
npx wrangler secret put OPENAI_API_KEY --config workers/x-intel/wrangler.toml
```

The Worker attempts X API v2 full-archive search first (up to 100 matching posts), including the linked creator's public posts and token/name/ticker mentions. If the X account does not have full-archive access, it falls back to Recent Search and labels the result as a last-seven-days sample. Full archive access depends on the X developer plan and may incur charges. The model identifies an original announcement only when it can match one of the retrieved linked-account posts; otherwise the panel says it could not verify one.

The report separates two signals:
- **Attention:** COLD, HOT, SUPER HOT or DIAMOND HANDS. DIAMOND HANDS is blue; HOT is yellow; SUPER HOT is orange. DIAMOND is deliberately rare and requires sustained, independent corroboration and substantive project evidence.
- **Risk:** LOW FLAGS, ELEVATED RISK, RISKY or RISK UNKNOWN. RISKY is red and remains separate from attention, so a token can be SUPER HOT and RISKY simultaneously.

The investigation also links to public X searches, indexed history, deleted-post references and Wayback snapshots. These are research routes, not automatic recovery: deleted posts can only be inspected if a search index or archive retained a copy. No missing post is treated as proof of deletion, and no label is a buy/sell recommendation.

After deployment, copy the Worker HTTPS URL (ending in `.workers.dev`) into **Source health & diagnostics → Optional secure Intel Worker URL** and save it on the device. The same Worker URL serves X research and Pump.fun callout requests. Its browser CORS allowlist includes the SOL SCOUT ELITE Vercel and GitHub Pages origins. X and OpenAI keys remain in Cloudflare Worker secrets and are never stored in browser local storage or this repository. The app can still show public research links and a linked X timeline without the Worker, but automated posts and AI analysis require the Worker and secrets to be configured.

## Secure Pump.fun callout intelligence

The token command centre can query Pump.fun's official read-only callout API through the Cloudflare Worker. The API key is accepted only as the Worker secret `PUMP_API_KEY`; it is never entered into the browser, committed to Git, or returned to the frontend. The Worker exposes `GET /api/pump-callouts?mint=<SOLANA_MINT>` and proxies `GET https://api.pump.fun/v1/callout/coin/{coin}`. It allows the Vercel production origin and GitHub Pages origin configured in `wrangler.toml`.

### One-time setup

1. Apply for a Pump.fun Developer API key at https://developers.pump.fun/ (Pump.fun currently documents a USD $10/month organisation subscription). Request the `content.read` scope. The API is read-only.
2. Install Wrangler and authenticate to the Cloudflare account that will host the Worker.
3. From the repository root, deploy the Worker:
   ```sh
   npx wrangler deploy --config workers/x-intel/wrangler.toml
   ```
4. Add the key as a Cloudflare secret (the command prompts securely; do not paste it into source code):
   ```sh
   npx wrangler secret put PUMP_API_KEY --config workers/x-intel/wrangler.toml
   ```
5. Open the Worker URL ending in `.workers.dev`, then in SOL SCOUT ELITE → Source health & diagnostics save that HTTPS Worker URL under **Pump.fun backend URL**.
6. Open a token and use **Scan Pump.fun callouts**. If no callouts are returned, that means the API returned no rows for that mint; it does not prove no one has promoted the token.

The Worker health endpoint reports whether the key is configured without revealing it. The browser callout panel labels unknown/null tail and reward data as unknown, and displays reported peak multiple and reward attribution as historical snapshots—not as caller win-rate guarantees. The Worker API key must never be configured as a public frontend variable.

### Worker checks

`npm run test:worker` verifies origin restrictions, mint validation, missing-secret behaviour and server-side bearer authentication using mocked upstream responses. It does not verify a real Pump.fun subscription or a live Cloudflare deployment.


## X Creator Investigator

The token detail screen includes an **X Creator Investigator** desk. It reads the X/Twitter handle from token metadata and prepares direct public-source research links for: the creator's token announcement, the account's public posts, externally indexed account history, searches for public references to deleted/removed posts, and Wayback Machine snapshots. It also attempts to embed the public X timeline. If no linked account is present, it provides token-wide X searches rather than guessing a creator.

This is a no-key research launcher, not an automated full-history crawler. X controls timeline availability; search engines and archive services return incomplete results. A missing archived result does not prove a post was deleted, and a search result is not proof of a claim. The separately deployed X Intelligence Worker attempts X API full-archive search first; if the account lacks full-archive access it falls back to Recent Search and labels the result as a last-seven-days sample. Even full-archive search is limited to what X makes available to the configured developer plan; it is not a complete account-history or deleted-post recovery service. The UI therefore does not assign an AI creator grade from unverified search links. A true automated historical report requires an authorised X data source and archive/index providers, server-side credentials, and successful live tests.

## Patch 2 — honest live-source state and responsive polish

The hero now reports PumpPortal, GeckoTerminal and DexScreener states from the actual runtime callbacks. A PumpPortal socket opening is labelled **OPEN · WAITING** and does not illuminate the live event dot; the dot only turns on after an actual launch, migration or trade message is received. Provider failures change the corresponding hero source to **UNAVAILABLE**. GeckoTerminal and DexScreener labels say the index is reachable, not that every Solana pair is covered or that data is uncached. The hero's aggregate status is derived from these source states.

The responsive pass improves desktop content width, mobile safe-area spacing, compact KPI hierarchy, horizontally scrollable filter chips, keyboard focus on token rows and touch target sizing. No sample tokens or fabricated market values are inserted to make the screen look populated. Empty states remain explicit and describe the next action or missing source evidence.

## Real-provider live verification

The separate **SOL SCOUT ELITE live provider verification** workflow runs after a successful GitHub Pages deployment and on a daily schedule. It checks the published Pages HTML and makes real, read-only requests to DexScreener (Solana token profiles and pair enrichment), GeckoTerminal (new pools and OHLCV candles), and Solana mainnet RPC (health and recent blockhash). RugCheck is reported as a non-blocking availability check because public risk endpoints can rate-limit or change availability.

Run it manually from **Actions → SOL SCOUT ELITE live provider verification → Run workflow**. These checks use real public responses; unlike the Playwright browser smoke test, they do not replace a real-device interaction test or prove private integrations are configured. The workflow cannot verify PumpPortal authenticated trade streams, Pump.fun callouts, X/OpenAI analysis, Jupiter authenticated execution, Phantom signing, or custom holder RPC support without those production services and credentials. A green live-provider workflow is evidence for the endpoints it actually tests, not a blanket completion certificate.

