# POKOBOT

POKOBOT is being rebuilt as a Pump.fun-style Solana launchpad and on-chain intelligence workspace, with its own identity and evidence-first research tools.

## Clean restart

The active application is the new lightweight entry point in `index.html`, `restart.css`, and `restart.js`. The previous interface is retained temporarily as `legacy-index.html` for regression reference while the new experience is rebuilt. Existing worker and data infrastructure is preserved; it is not loaded into the new UI until each integration is revalidated.

## Current restart foundation

- Live PumpPortal new-token and migration WebSocket subscriptions.
- New, Final Stretch, Migrated, Trending, Oldest and Watchlist feed views.
- Selected-token trade subscription and session-only observed trade tape.
- Read-only Solana RPC largest-account and mint-supply sampling.
- Coin workspace with chart surface, Holders-first tabs, Coin Info, Poko Intel and Comments.
- Local paper-only buy/sell simulation. No wallet signing, transaction construction or live order execution.
- Responsive mobile/desktop layouts, reduced-motion handling and explicit empty/unknown states.
- No fabricated tokens, prices, candles, holder identities or social evidence.

## Data and safety

- PumpPortal provides launch, migration and selected-token trade events over its public WebSocket.
- Solana RPC provides on-chain mint supply and largest token-account samples.
- Prices are shown only after an observed trade; reserve-derived estimates are not presented as confirmed prices.
- Holder percentages are token-account shares of mint supply, not verified beneficial ownership.
- Public endpoints are shared and may be delayed, incomplete or rate-limited.
- Real-money trading remains disabled. Paper positions are stored locally in this browser.

## Development

```sh
npm run test:restart
npm run test:browser
npm run test:all
```

The restart is in progress on a feature branch. It has not been merged or deployed. The previous application modules and worker services remain in the repository as migration references until their functionality is reimplemented and independently verified in the new application.
