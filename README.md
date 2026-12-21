# POKOBOT — Solana Intelligence Terminal

POKOBOT is a mobile-first Solana market-intelligence terminal. The token dossier is the command centre; global tools support wallet monitoring, narrative analysis and risk research.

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
