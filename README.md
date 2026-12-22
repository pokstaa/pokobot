# POKOBOT — Solana Intelligence Terminal

**Live website:** https://pokstaa.github.io/pokobot/


POKOBOT is a mobile-first Solana market-intelligence terminal. The token dossier is the command centre; global tools support wallet monitoring, narrative analysis and risk research.

## Autonomous engineering agent

POKOBOT includes a local-model coding agent scheduled every six hours, with manual task runs available from GitHub Actions. Each run uses a fresh standard GitHub-hosted runner, downloads Ollama and the Qwen3 4B model, and performs inference locally. Because this repository is public, standard GitHub-hosted runners are free. No Gemini API key, Oracle account, self-hosted runner, or paid inference service is required. Hosted runs are temporary rather than a persistent always-on machine. The agent has no GitHub write token while editing, runs the complete regression suite, and can publish tested changes only as a pull request for human review; it never merges or deploys.

To start a manual run, open [GitHub Actions](https://github.com/pokstaa/pokobot/actions), choose **POKOBOT local background development agent**, select **Run workflow**, and optionally provide one specific task.

## Release 1.4.0 — consolidated wallet intelligence overhaul

### Transaction evidence ledger
- Expanded connected-wallet history from 100 to up to 150 recent confirmed signatures, paginated in bounded pages.
- Added small JSON-RPC batches for transaction retrieval where public RPC supports batch requests. The scanner falls back to individual requests when batching is unavailable and rotates between configured public endpoints on transport failures.
- The ledger now retains every successfully parsed transaction in the returned sample, including transactions with no token-balance delta. This avoids silently dropping SOL-only activity and instruction-only evidence.
- Added instruction-level evidence extraction for parsed transfer, mint, burn, liquidity/deposit/withdraw and DEX swap/buy/sell activity.
- Added explicit unresolved classes for SOL transfers, fees, rent and token movements when the transaction does not support a reliable interpretation.
- Added an earliest-returned-sample direct SOL sender lead, with a Solscan link. It is not described as the wallet's definitive creator or original funder.
- Added local before/after snapshot comparison for SOL and token balance changes. This is a balance delta, not cost basis or realised PnL.

### Persistent wallet profiles and cohort intelligence
- Added a separate first-party wallet intelligence engine that stores observed trade events locally for up to 14 days, capped at 3,500 events.
- Added deduplicated wallet profiles with observed buys/sells, distinct token participation, SOL flow totals, last-seen time and sample-size confidence.
- Added cross-launch overlap: wallets observed buying this token and other tokens during the current 10-minute observation window.
- Added repeated co-buy evidence for wallet pairs observed buying two or more launches within two-minute windows.
- Added observed buy-flow share and narrative crossover signals where token narrative metadata is available.
- Added these tools directly inside the existing token buyer tab. The Pump.fun-style coin page, black compact visual language, chart position and tab structure remain intact.
- Profile labels describe observed behaviour only. They are not profitability ratings, identity assertions, insider labels or proof of common control.

### Chart and token-page polish
- Corrected the chart unit label to SOL per token, matching the native on-chain candle engine's actual price basis.
- Added compact zoom-in, zoom-out, fit and reset controls to the existing chart toolbar.
- Kept the first-party canvas renderer, confirmed swap-derived candles, volume bars, timeframe aggregation, pointer pan, crosshair and browser-local candle history.
- No synthetic candles, guessed USD conversion, paid OHLC endpoint or external chart-renderer dependency was added.

### Reliability, privacy and limitations
- All wallet scanning remains read-only and uses public Solana RPC. No signing permission, private key or seed phrase is requested or stored.
- Wallet profile and scan snapshots are browser-local. They do not sync across devices and are not a server-side global reputation graph.
- Public RPC endpoints are shared and rate-limited. Batching is best-effort; the scanner reports partial samples rather than concealing failures.
- Recent signatures are not archival transaction history. Direct-funder evidence is limited to the earliest transaction returned in this sample.
- A transaction classification is an evidence label, not perfect semantic decoding. Routed swaps, Token-2022 behaviour, account rent, transfers, and liquidity instructions can still require manual inspection.
- No realised/unrealised PnL or wallet win rate is claimed because a defensible calculation requires complete swap decoding, historical price/cost-basis reconstruction and treatment of transfers, fees, LP activity and token migrations.
- X post ingestion and official Pump.fun callout counts still require authorised provider credentials; no access controls or provider limits are bypassed.

### Verification
- Added deterministic tests for transaction ownership deltas, failed transactions, transfer/funder evidence, swap candidates, unresolved SOL movements and snapshot comparisons.
- Added deterministic tests for persistent wallet event deduplication, profile sampling, cross-launch overlap and repeated co-buy evidence.
- Added static and browser checks for the new token-tab panel, updated chart unit and cached assets.

## Live sources
- PumpPortal WebSocket: free Pump.fun new-token and migration events.
- Cross-launchpad discovery: a second free shared-public-RPC WebSocket watches Raydium LaunchLab, Meteora DBC, Boop.fun and Moonit. It only accepts allowlisted launch/graduation instructions (LaunchLab `initialize_v2` / `initialize_with_token_2022`, Meteora DBC pool initialisation and migration methods, Boop `graduate`, Moonit `migrateFunds`). LetsBonk is identified through its LaunchLab platform-config account. Candidate mints are inferred from confirmed per-token-account balance deltas and checked with `getTokenSupply`; they are not decoded from a complete provider IDL, so the feed remains best-effort and may miss or misidentify edge cases. Migration events are placed in the migrated lane. GeckoTerminal supplies indexed pool and token market data where available.
- Free selected-token trade tape: direct Solana `logsSubscribe` over PublicNode's shared public WebSocket, with confirmed transaction retrieval, buy/sell/swap-instruction filtering and signer-only token/SOL balance-delta parsing across Pump.fun, PumpSwap, Raydium LaunchLab/AMM/CPMM/CLMM, Meteora DBC/DAMM v2/DLMM, Boop.fun, Moonit, Orca Wavebreak, Heaven and Virtuals. No API key, paid plan or Worker required. Public RPC is shared/rate-limited and may delay/drop events; this is not an archival or guaranteed feed.
- Optional PumpPortal token/account trade streams: require an API key and funded linked wallet; metered at the provider's published rate. Disabled by default.
- GeckoTerminal: batch token/pool lookup for up to 30 mints per request, indexed Solana pool discovery and OHLCV candles. Market refreshes are coalesced and paced against its public API limits.
- Solana JSON-RPC: mint authority, freeze authority, supply and up to 20 largest token accounts. 4%+ token-account concentration is highlighted. These are token accounts, not beneficial-owner identities.\n- Personal wallet forensics: after Phantom connects, a read-only scanner uses public Solana RPC to retrieve SOL balance, SPL Token + Token-2022 holdings, and up to 24 recent confirmed signatures/transactions. It shows token balance deltas and wallet SOL deltas with Solscan links. It never requests a seed phrase, private key or signature. Current market value is shown only when a matching indexed token price is already available; incomplete transaction history is not presented as realised PnL.
- RugCheck: optional on-demand report; browser CORS or provider rate limits may prevent a response.
- Manual trading: PumpPortal Local Transaction API builds unsigned transactions for Pump.fun bonding-curve buys/sells and supported pools (PumpSwap, Raydium and auto routing). Phantom signs; the browser submits through Solana RPC. PumpPortal does not return an exact output quote in this flow, so the UI labels expected output unknown. Jupiter Swap API v2 is an optional aggregated route and requires the user's own API key.
- Optional Cloudflare Worker with **free Workers AI coin briefs**: the `/api/coin-brief` endpoint uses the Cloudflare Workers AI binding (`@cf/zai-org/glm-4.7-flash`) to interpret each opened token's supplied market, narrative and risk evidence. Cloudflare publishes a 10,000-Neuron/day free allocation; the Worker caches each mint for three minutes and rate-limits requests. No OpenAI key is needed for this route. The user must deploy the Worker and add the `AI` binding. See `workers/x-intel/SETUP.md`.
- X post retrieval and official Pump.fun callouts remain optional and separate. Automated X search requires an authorised X API bearer token; X post reads are usage-priced. The free site exposes an X search link for every coin and does not invent tweet summaries. `OPENAI_API_KEY` is only needed for the legacy X-post AI summary; `PUMP_API_KEY` is only needed for official callouts. All secrets remain Worker-side.

## Intelligence methodology
- Every opened coin gets a live evidence brief combining indexed liquidity, price/volume changes, buy/sell flow, narrative tags, data freshness and current risk flags. Adaptive coin badges (diamond, fire, caution, thin-liquidity, unknown) are rule-based and recalculate as provider data refreshes; they are not predictions or buy recommendations.
- Narrative tags use keywords in token name, symbol and observed metadata. Session acceleration counts launches observed in this browser over rolling five-minute windows; it is not a market-wide social-attention measure.
- X posts are not scraped or invented in free mode. The public X search link is available per coin; automatic post retrieval and model-written summaries require an authorised X API source. The optional archived Worker uses X and OpenAI credentials and may incur charges; the site does not silently call paid endpoints.
- Buyer tracker aggregates captured PumpPortal trade events. Token amount bought divided by supply is a stream purchase share, not current holdings.
- Co-buy clusters flag repeated observed buys in a short window; they do not prove common ownership or coordination.
- Funding Link Lab samples up to ten recent signatures per tracked wallet and looks for direct parsed SOL transfers. It does not trace intermediaries or prove control.\n- Personal wallet history is a bounded recent sample (24 signatures per scan), not a complete accounting ledger. Token balance changes may be transfers, airdrops, LP operations or swaps; the scanner does not claim to infer exact cost basis or realised PnL. Public RPC endpoints are shared and rate-limited, so the scanner backs off and can return partial results.
- Holder concentration checks up to 20 largest token accounts. LP vaults, burn accounts, program accounts and Token-2022 extensions can affect interpretation.
- Exit Reality Check is a simplified liquidity-depth stress model, not an AMM execution quote or guarantee of sellability.
- Unknown or unavailable data is never treated as a pass. Volume can include bots, wash trading or self-trading.


## POKOBOT Launch Forensics (first-party, deterministic)
The token dossier includes an automated Launch Forensics panel. It analyses the browser's observed ten-minute trade sample and indexed market snapshots without requiring a hosted AI service:
- Cross-launch buyer cohort overlap: identifies wallets buying this mint and other newly observed mints in the same rolling window.
- Repeat multi-launch wallets: highlights repeat appearances across multiple launches.
- Liquidity contraction: compares time-stamped indexed liquidity snapshots and flags a measured decline when at least 30 seconds of history exists.
- Turnover dislocation: compares indexed one-hour volume with indexed pool liquidity; high turnover is a review signal, not proof of wash trading.
- Sell-side dominance and sharp price deterioration: uses provider-reported one-hour fields with minimum activity thresholds.
- Evidence coverage and explicit UNKNOWN states: shows which of six signal families were measurable. Missing data never becomes a clean bill of health.
- Shared-core automation: the forensics module runs on the core scheduler, stores per-token assessments in the shared core database and emits deduplicated alerts.

This is a differentiated POKOBOT feature, not a claim that no other product or research has ever used wallet overlap or liquidity alerts. Cohort overlap is behavioural correlation, not proof of shared ownership or coordination. The browser's free trade tape is best-effort, so the sample is not a complete chain-wide cohort graph. The module does not fetch private X data, bypass provider limits, or use an AI model to invent evidence.

## Research and engineering references
- Solana RPC and subscriptions: https://solana.com/developers/docs/rpc
- Solana transaction simulation: https://solana.com/developers/docs/rpc/http/simulatetransaction
- Solana Token-2022 extensions and authority controls: https://solana.com/developers/docs/tokens/extensions
- Solana permanent delegate risk: https://solana.com/developers/docs/tokens/extensions/permanent-delegate
- Helius streaming and webhooks: https://www.helius.dev/solana-webhooks-websockets
- Pump.fun approved read-only developer API: https://docs.pump.fun/
- X API usage pricing: https://docs.x.com/x-api/getting-started/pricing
- Cloudflare Durable Objects for shared persistent state: https://developers.cloudflare.com/durable-objects/
- MemeTrans Solana launch-risk dataset/research: https://arxiv.org/abs/2602.13480
- Catching the Rug: early Solana memecoin risk research: https://arxiv.org/abs/2608.20271

Provider access remains subject to each provider's own licensing, quotas, keys and terms. POKOBOT owns its analysis and orchestration; it does not claim to own upstream chain, social or market data.

## First-party on-chain chart engine

The coin chart no longer loads an external charting library or requests GeckoTerminal OHLC candles. A native canvas renderer aggregates confirmed Pump.fun, PumpSwap and supported Solana DEX trade events into 1s, 1m, 5m, 15m, 1h, 4h and 1d OHLC candles. Trade prices are derived from observed SOL/token balance deltas and displayed as SOL per token. The renderer includes volume bars, price scale, crosshair, pointer pan, wheel zoom, fit/reset controls, signature deduplication and browser-local persistence.

When a token opens, the free RPC trade monitor requests up to 30 recent signatures for each of the selected mint and pool addresses, subject to overlap, provider history and rate limits, then continues with WebSocket log subscriptions. This is a bounded recent sample, not an archival chart service or guaranteed full trade history. Candles only appear when an actual qualifying swap is decoded; no synthetic prices are generated. USD candles are intentionally omitted until a trustworthy SOL/USD quote source is available. GeckoTerminal remains in the broader app for token discovery and market enrichment, not chart candles.

## Personal wallet transaction intelligence

The connected-wallet panel is read-only and uses public Solana RPC endpoints. It paginates up to the latest 100 wallet signatures, parses confirmed transaction metadata, and records wallet-owned SPL and Token-2022 balance changes with Solana balance deltas. The local transaction ledger groups each signature into a single evidence row and labels it as a token-to-token swap candidate, SOL/token swap candidate, unresolved transfer/airdrop/liquidity flow, or no token balance change. Candidate labels include explicit confidence and limitations; they are not definitive swap decoding.

The scanner stores its latest sample in browser-local storage and refreshes while the page is open. It is not an archival indexer, cross-device reputation service, or full accounting engine. SOL deltas include transaction fees, rent and other instructions. It does not calculate realised/unrealised PnL or infer cost basis from incomplete history. Public RPC providers can prune history, rate-limit requests or return incomplete transaction metadata. No private key, seed phrase, wallet signature or transaction approval is requested by the scanner.

## Privacy and safety
Tracked wallet addresses and manual labels are stored in this browser's local storage. The optional PumpPortal key is held in session storage and sent only to PumpPortal's WebSocket endpoint. Never enter a seed phrase or private key. Manual swaps are available through PumpPortal's Local Transaction API for Pump.fun bonding-curve/pool routes, or Jupiter Swap API v2 for aggregation. Each trade builds a fresh transaction/order, requires explicit in-app confirmation and Phantom signing. The site never receives a seed phrase or private key. The Jupiter API key is held in session storage. Do not trade unless you understand the transaction, price impact, fees and slippage.

## Run and test
Serve this directory over HTTP(S), not file://. Run `node .github/scripts/check.mjs`, `npm run test:worker`, and `npm run test:browser`.


## Consolidated chart and image behaviour

- Token logos use IPFS/Arweave HTTPS gateways, asynchronous decoding, high fetch priority for the first eight visible feed cards, and lazy loading for later cards. External gateway response time is not guaranteed.
- Token detail charts use TradingView Lightweight Charts. GeckoTerminal provides indexed one-minute USD history; when the explicitly enabled PumpPortal metered token-trade subscription is active, actual trade events update one-second OHLC candles in SOL per token. The chart does not fabricate ticks or poll a static endpoint every second. The free selected-token stream subscribes to confirmed transactions across Pump.fun, PumpSwap, Raydium, Meteora, Orca Wavebreak, Heaven and Virtuals via shared public RPC, and backfills the latest six token-address signatures when a token is opened so the trade tape can populate with recent swaps; it derives swaps from signer-owned token/SOL balance deltas and is best-effort, not a provider-decoded execution feed. A separate free discovery stream watches launch/migration instructions from Raydium LaunchLab, Meteora DBC, Boop, Moonshot, Wavebreak, Heaven and Virtuals, and reconciles the latest three confirmed transactions per program on startup so launches during short disconnects are less likely to be missed. Meteora DBC partner identity is refined from on-chain Bags/Believe/Juppad accounts and the documented Jupiter Studio `jups` mint suffix; known instruction account layouts provide direct mint extraction, while other events use validated token-balance deltas. Shared public RPCs have no production SLA and can rate-limit or disconnect.
- The metered PumpPortal trade stream is opt-in and requires the user's PumpPortal API key and funded linked wallet. It is not enabled by default. Without it, the chart remains on historical indexed candles.
- The chart smoke test injects a simulated trade event to verify the UI wiring; live-provider checks verify public REST data, not a real authenticated trade stream or a signed wallet transaction.


## Data-provider licensing

GeckoTerminal is a CoinGecko product. The application displays the required “Powered by CoinGecko” attribution. Its public API is cached for one minute and limited to approximately 10 requests/minute; the app therefore batches up to 30 token addresses and spaces market refreshes. The DexScreener adapter remains present for compatibility, but DexScreener's API terms restrict building or enhancing a directly competing product without permission. Obtain written permission before relying on that adapter for a public/commercial POKOBOT release, or switch the market adapter fully to GeckoTerminal-only.


## Persistent historical intelligence archive

The optional Cloudflare Worker D1 archive stores timestamped five-minute market observations and confirmed wallet trade observations captured by the browser. It exposes `/api/history/observe`, `/api/history/trade` and `/api/history/compare`. The token dossier shows archive sample count, first observation, peak observed FDV, same-narrative peer launches and observed early-buyer recurrence. The Workers AI coin brief receives same-narrative historical peers when D1 is connected and includes an explicit historical-comparison field.

The browser archives a bounded rotating set of up to 24 prioritised tokens every five minutes and a limited number of trade observations each minute. This is persistent forward collection, not a chain-wide backfill. Existing indexed GeckoTerminal candles remain separate. No historical win rate, rug label or token outcome is invented; outcomes default to UNKNOWN. Peer cohorts require multiple archived samples and AI only treats three or more peer launches as a usable comparison. Wallet observations are incomplete samples, not lifetime records or verified profitability.

**Activation required:** create a Cloudflare D1 database, apply `workers/x-intel/migrations/0001_historical_intelligence.sql`, bind it to the Worker as `DB`, and redeploy. Follow [Worker setup](workers/x-intel/SETUP.md). The site will show the archive as unavailable until `/health` reports `historyConfigured: true`.


### Historical research seed dataset

An optional importer seeds the archive from the MIT-licensed [Solana Memecoin Dataset](https://github.com/ian05012/solana-memecoin-dataset): 44,460 early-stage token detection snapshots collected over 2026-06-10 to 2026-06-30, with forward outcome labels and separate pre-detection feature columns. POKOBOT matches current market cap/liquidity/age against those research examples and sends matched retrospective cohort statistics to the AI. It does not ingest the 9.5M raw wallet trades into D1. The source is a short, selected post-graduation/trending sample with explicit survivorship and single-regime limitations; it is not representative of all launches and its outcomes are not predictions. Run the `Import POKOBOT historical research dataset` GitHub Actions workflow after configuring the `HISTORY_IMPORT_TOKEN` secret, `POKOBOT_WORKER_URL` variable and migration `0002_research_examples.sql`. Split the 44,460-row import into two quota-safe runs (`start_row=0`, then `start_row=25000` after the daily D1 reset); a local Python CLI is also available.

## Release 1.5.0 — POKOBOT Personal Intelligence Desk

### Personal encrypted research vault
- Added a dedicated personal workspace inside the terminal for private token theses, risk investigations, wallet observations, narrative research and general notes.
- Notes are encrypted in the browser with PBKDF2-HMAC-SHA-256 key derivation (310,000 iterations) and AES-256-GCM authenticated encryption.
- The passphrase and derived key are held only in memory while the vault is unlocked; the key is discarded when the vault is locked or the page is closed.
- Saved research is stored as ciphertext in this browser's local storage. It is not uploaded to the Cloudflare Worker, shared across visitors or synchronised across devices.
- Added selected-token snapshot capture, encrypted JSON backup export and per-note deletion.
- The vault is device-local, not account authentication or website access control. Anyone with access to an unlocked browser session can view it; use a strong unique passphrase and lock the vault when finished. Losing the passphrase means the encrypted notes cannot be recovered.

### Usage and privacy
- The personal vault performs no network requests and uses no AI tokens, provider API calls, RPC requests or paid services.
- It does not change existing market-data polling or optional metered provider streams.
- The Worker remains a shared service endpoint; personal notes are never sent to it by this feature.

### Verification
- Added static checks for the personal workspace entry point, encryption primitives, cache registration and script syntax.
- The browser smoke test now covers vault creation, encrypted save, lock, wrong-passphrase rejection, successful unlock and encrypted-at-rest checks. The current quality workflow must pass before this release is described as fully verified.

## Release 1.5.1 — Performance and efficiency

- Coalesced repeated live-event rendering into a bounded 80 ms UI update window, reducing duplicate full-board rebuilds during event bursts.
- Metadata fallback now races at most two gateways at a time and aborts losing requests; additional gateways are tried only when both first-choice requests fail.
- Reduced background token-index and risk-analysis cadence to 30 seconds to avoid repeatedly reprocessing unchanged records.
- Reduced idle trade-status UI polling from 1 second to 5 seconds.
- Updated asset versions and service-worker cache to v70.
- Added in-app patch notes under My POKOBOT Desk.

### Usage impact
These changes reduce browser CPU/DOM work and unnecessary concurrent metadata requests. They do not increase provider quotas, bypass rate limits, or guarantee a specific speed multiplier. Market discovery and chain subscriptions remain dependent on public provider latency and availability.

## Release 1.6.0 — POKOBOT autonomous intelligence and $10 paper trader

### Multi-signal strategy engine
- Adds a local, explainable candidate score using observed USD price freshness, indexed liquidity, 1h volume, buy/sell pressure, 1h price change, pool age, narrative classification and liquidity deterioration.
- Entry requires a complete evidence set, a fresh price, minimum $15,000 indexed liquidity, $1,000 1h volume, at least ten observed 1h transactions and a score of 70/100 or higher.
- Unknown or stale inputs block entry; they are not converted into zero-risk values.
- The strategy is deterministic and explainable, not a claim of predictive certainty or a guarantee of profit. It does not call an LLM on every token.

### Autonomous $10 paper portfolio
- Starts with $10 virtual capital and runs independent simulated entries/exits while the browser tab is open.
- Maximum $1.50 per position, three simultaneous positions, and $4.50 maximum gross exposure.
- 12% hard stop, 22% take-profit, 10% trailing giveback after a 15% gain, 60-minute maximum hold, 30-minute per-mint cooldown and 15% daily drawdown halt.
- Simulated cost model assumes 0.5% per side, based on PumpPortal Local's published fee; priority fees, price impact and live execution failure are excluded.
- Shows live paper equity, available cash, realised/unrealised P&L, win rate, positions, decisions and a timestamped trade tape.
- Pausing stops new entries while open simulated positions continue to be monitored. Reloading starts paused; no background service continues to run after the tab closes.

### Free-tier and performance controls
- Paper decisions reuse the existing in-memory market feed; the paper engine makes no extra RPC, WebSocket, AI inference, swap quote or paid-provider requests.
- Wallet cohort graph now examines a bounded recent sample (up to 1,200 events), top 20 active mints and top 30 wallets per mint, with fingerprinted writes. This caps pair generation at 8,700 candidate pairs per cycle instead of unbounded growth with the full observed trade tape.
- Added browser smoke coverage for evidence-gated entry, independent simulated take-profit, P&L accounting and pause behaviour.

### Real-money execution status
- Live autonomous execution is intentionally disabled in this release. No wallet signing key, seed phrase or transaction submission path is added to the paper engine.
- Enabling live trading requires a separate dedicated wallet, server-side signing isolation, explicit user opt-in, spend/fee caps, slippage and liquidity guards, transaction simulation, kill switch and independent end-to-end tests. A $10 limit must include fees and rent, not just token notional.
- Paper results are hypothetical and do not establish live profitability.

### Source references
- PumpPortal Local trade fee: https://www.pumpportal.fun/fees/
- PumpPortal local transaction API: https://www.pumpportal.fun/local-trading-api/trading-api/
- Jupiter Swap API V2: https://developers.jup.ag/docs/swap/index
- Cloudflare Workers AI free allocation and overage: https://developers.cloudflare.com/workers-ai/platform/pricing/

## Release 1.6.1 — Bounded intelligence workloads

- Wallet graph analysis now reads only the latest 1,200 observed events, processes the 20 most active mints and caps each mint at its 30 most active wallets.
- This limits pair generation to at most 8,700 candidate pairs per cycle, avoiding quadratic growth across the full trade tape.
- Wallet profiles and repeated co-buy edges are fingerprinted so unchanged intelligence is not rewritten to IndexedDB.
- App runtime asset version advanced to app.js v55 and service-worker cache v73.

- Follow-up runtime hardening caps wallet profile fingerprints at 1,500 and pair-edge fingerprints at 5,000, preventing unbounded browser-memory growth during long sessions.
- Added direct sidebar navigation to the autonomous paper bot.

## Release 1.6.2 — Lower CPU load and pause safety

- Candidate scoring is now limited to a five-second cadence and the first 200 current token records; position marks and exit-risk checks continue every two seconds.
- Pausing blocks new entries while still monitoring existing paper positions. Persisted open paper positions are monitored after reload while the page remains open.
- Paper bot module version advanced to v2 and service-worker cache to v75.

## Release 1.7.0 — Cloudflare adaptive paper learning (Patch 2)

- Each closed paper trade posts one bounded learning event to the Cloudflare Worker. A per-installation UUID keeps local paper-learning histories separate in D1; it is an identifier, not an authentication credential.
- D1 retains the paper outcome records and model state. The model is retrained from only the most recent seven days (maximum 250 completed trades) using entry-time features and net simulated return labels.
- Model status progresses through WARMING_UP (<15 outcomes), CALIBRATING (15–29) and ADAPTIVE (30+). The current strategy applies only a bounded score adjustment after 15 closed trades; existing evidence blockers, stop rules and exposure limits remain in force.
- Cloudflare model status, seven-day count, observed win rate and mean return are shown in the dashboard.
- One model fetch occurs on load; one learning write occurs per completed paper trade. No per-token Worker calls, per-token AI inference, or AI training loop is added.
- D1 events are scoped to a rolling seven-day training query. A daily scheduled cleanup is configured for old retained events.
- This is adaptive paper research, not proof of profitability or a live trading system. Real-money execution remains disabled.

### Privacy and identity boundary
- The browser creates a random per-installation UUID to partition its paper-learning records. This is not authentication, cannot prevent deliberate model poisoning by a caller who can reach the public API, and does not make the public website private.
- Do not place wallet signing keys, seed phrases, or real account credentials in this feature. Proper personal-only access requires a Cloudflare Access protected custom domain or equivalent authenticated gateway before any real-money execution.

## Release 1.8.0 — Six specialist intelligence workers

- Added six independent analysis passes: market radar, wallet radar, narrative radar, risk sentinel, market-radar replica and risk-audit replica.
- The six passes share one bounded D1 snapshot covering the rolling seven-day observation window. The replicas independently cross-check the primary market and risk results; they do not make duplicate upstream market-data requests.
- `GET /api/intel/overview` reads at most 500 recent token rows and 3,000 wallet-event rows, caches the assembled result in the Worker isolate for four minutes, and returns coverage and consensus metadata.
- The browser specialist dashboard runs independent local agents every 15 seconds while visible, skipping unchanged snapshots for up to 60 seconds. It makes no Cloudflare or provider requests; no Workers AI inference is used.
- The $10 paper-trading lab is now collapsed by default under Optional Tools. It remains separate from the main Pump.fun-style workspace and can be ignored entirely.
- Data coverage is limited to observations POKOBOT has actually stored. It is not a claim of complete Solana-chain coverage, and wallet identities are not inferred from addresses.

## Release 1.7.1 — Autonomous Cloudflare server trader

- Background paper scans run only after explicit user opt-in to the optional paper lab. The core intelligence agents remain local browser workers.
- The Worker only scans while at least one server paper portfolio is active. Each scan fetches the latest DexScreener Solana token profiles, merges in POKOBOT tokens observed in the last seven days, and requests details for at most 20 token addresses in one batch.
- Optional paper trading uses a $10 virtual portfolio on the Cloudflare Worker, with a $1.50 position size, three-position cap, hard stop, take-profit, trailing protection and daily drawdown guard. It does not execute or submit real trades.
- The optional paper lab is separate from the core workspace. It uses Cloudflare only when the user opens and explicitly starts it; it uses virtual capital only and cannot submit real trades. The core ten specialist browser workers make no server requests.
- The online model is retrained only from completed server paper trades in the latest seven-day window, with a low-frequency refresh when the sample window changes. It begins influencing ranking after 15 recent closed trades and never overrides hard risk gates.
- The paper lab is collapsed by default. When explicitly opened and started, its status is polled at a bounded interval and the five-minute Worker cron scans only while a paper portfolio is active. The ten core specialist browser workers make no server requests.
- Market source limitation: DexScreener latest profiles plus the local rolling seven-day archive are a partial discovery universe, not a complete feed of all Solana launches. Existing browser PumpPortal discovery remains separate.
- Live trading remains disabled. The per-installation ID is a partition key, not authentication; the site and API still require a protected domain/gateway before personal-only access or real-money execution.

## Release 1.9.0 — Ten specialist browser agents

- Dedicated crypto intelligence evaluates live observed liquidity, volume, momentum, trade flow, turnover/liquidity and FDV/liquidity divergence, with missing fields preserved as unknown.
- Chart intelligence evaluates timestamped D1 price snapshots for trend, return dispersion and drawdown. It does not fabricate candles or imply complete intraday coverage.
- New-pair intelligence ranks recent first-observed tokens using first-seen age, launchpad, liquidity, volume and trade flow. First-seen time is not represented as verified chain creation time.
- The coordinator now runs nine independent roles: market, wallet, narrative, risk, two independent scoring replicas, crypto, chart and new-pair intelligence.
- The Cloudflare overview endpoint remains available for backend analysis, but the main specialist dashboard now uses local browser workers and does not call that endpoint.
- No per-agent external provider polling or AI inference is added. The agents are isolated analysis modules, not nine duplicated Cloudflare deployments.
- Coverage remains limited to D1 observations POKOBOT has stored.

- Added a tenth data-quality sentinel to audit freshness, invalid values and metric completeness across the shared snapshot.
- Market and risk replica outputs are separately visible in the workspace; all ten specialist roles are shown in the dashboard.

## Browser worker architecture and live chart intelligence

- The main specialist dashboard runs ten dedicated browser Web Workers: market, wallet, narrative, risk, crypto, chart, new-pair, market replica, risk replica and data-quality sentinel.
- The ten agents receive one compact in-memory snapshot from the existing app state and analyse it in parallel every 15 seconds while the tab is visible. They pause while the tab is hidden. Token metrics come from the current observed session; wallet events are a recent browser-session sample; chart analysis uses locally retained confirmed-swap candles.
- The dashboard workers make no HTTP requests, no Cloudflare calls, no AI calls and no additional market-feed subscriptions. Their inputs are the existing PumpPortal discovery state, the existing selected-token confirmed public-RPC trade stream, and local chart history.
- Each token chart now publishes confirmed-swap OHLCV and buy/sell counts to a local chart analyst. It derives trend, momentum, return volatility, drawdown, observed buy flow and relative volume. It displays waiting/unknown when there is not enough observed data; it never fabricates prices or candles.
- Browser Web Workers use the user's device CPU and memory. This reduces server/API usage but does not guarantee a 100× speedup; actual latency depends on device, browser and available live data.
- The optional server paper trader uses a five-minute Cloudflare Cron. Each tick first checks D1 for an active portfolio and returns immediately when none exists; market-provider calls and portfolio writes occur only while the user has explicitly started the paper bot.

## Release 1.9.1 — Faster local intelligence passes

- Dedicated browser workers receive only the data needed for their role: token metrics, wallet events or selected-token candles.
- Unchanged market snapshots skip repeated analysis for up to 60 seconds; a watchdog and worker restart prevent one failed agent from stalling future passes.
- The selected-token chart analyst reports trend, momentum, return dispersion, peak drawdown, observed buy flow and volume expansion from confirmed swaps, without extra provider subscriptions or server calls.
- Cloudflare remains available for D1 rolling-week history and on-demand research. The optional paper lab uses the Cloudflare five-minute schedule only when explicitly activated. Local specialist passes consume no D1 reads, Workers AI inference or server requests.

## Release 1.9.3 — Optional server paper lab

- The optional $10 paper strategy runs on the Cloudflare Worker after the user explicitly starts it. It checks the recent seven-day D1 archive and latest Solana token profiles on a five-minute schedule while the server portfolio is active.
- Completed simulated-trade outcomes update the rolling-seven-day model. When no paper portfolio is active, the scheduled Worker returns before external market requests or portfolio processing.
- No live wallet, signing key, real swap, or order execution is connected.
