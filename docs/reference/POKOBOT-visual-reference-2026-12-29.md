# POKOBOT permanent visual and interaction reference

**Reference source:** `ScreenRecording_12-29-2026 01-46-50_1.mp4`  
**Captured duration:** approximately 3 minutes 46 seconds  
**Recorded viewport:** portrait mobile, 512 × 1108  
**Purpose:** preserve the supplied Pump.fun-style product reference when engineering POKOBOT. This document records the visible interaction and visual patterns in the supplied recording. It supplements the original reference recording; it does not authorize an unsolicited redesign.

## Non-negotiable implementation rule

Preserve the current POKOBOT design unless the user explicitly asks for a change. Use this recording as the reference for information hierarchy, density, navigation, chart and coin-detail behaviour, and trading/settings interactions. Do not copy Pump.fun branding or logo; POKOBOT remains its own product.

## Reference screens and behaviours observed

1. **Social activity / callouts feed**
   - Top-level navigation includes Callouts, Following, Takes, and Best.
   - Feed entries are compact and information-dense, with circular profile imagery, usernames, token identity, market-cap context, timestamps, and engagement counts.
   - New-callout activity can appear inline in the feed.
   - A persistent bottom navigation provides the main app destinations.

2. **Coin detail / chart**
   - Coin identity is presented at the top with token image, name, ticker and market-cap context.
   - The chart is the dominant central element and uses a dark chart surface, candlesticks, price scale, and time axis.
   - Timeframe controls are directly below the chart.
   - Detail navigation includes Callouts, Holders, About, and Pairs.
   - Coin actions such as pinning, sharing, and alerts are accessible near the header.

3. **Price alert flow**
   - Alert creation shows a prominent target price, a compact price chart, percentage shortcut controls, and a numeric entry keypad.
   - The primary save action is visually prominent at the bottom.
   - Deposit/trading actions remain accessible without obscuring the alert flow.

4. **Token discovery / market lists**
   - A compact top-level Coins / Perps switch is visible.
   - Discovery filters include Trending, Movers, Mayhem, and Most holders.
   - Token rows are dense and scannable, showing token artwork, name/ticker, market-cap or valuation context, movement, and compact activity/holder metrics.
   - List rows use real token artwork rather than generic placeholder illustrations.

5. **Account and trading preferences**
   - Account/settings is a distinct destination.
   - Transaction settings expose Auto and Custom modes.
   - Auto mode has explanatory copy describing automated transaction handling.
   - Settings and account screens retain the same dark visual language and compact layout.

6. **Search and token results**
   - Search can be used to locate tokens and displays a compact list of matching token rows with artwork and valuation context.

## POKOBOT adaptation requirements

- Keep the existing POKOBOT green-and-black styling and POKOBOT identity; do not reproduce Pump.fun logos or brand marks.
- Preserve the mobile-first density, clear coin identity, prominent chart, compact timeframe controls, and tabbed coin-detail structure.
- Keep holders as a readable list, not an unrelated dashboard or generic analytics grid.
- Keep discovery lists visually dense and artwork-led, with distinct filters for new pairs, movers, migrated coins, and other supported categories.
- Make every displayed market metric traceable to real provider data. Missing data must be explicitly unavailable; never invent values or use placeholders that look live.
- Preserve the existing interface while replacing or correcting data plumbing. A data-provider change is not permission to redesign.
- Do not claim a chart interval is supported unless genuine candles at that interval are available or correctly aggregated from finer genuine candles.
- Keep trading mode and transaction settings explicit; never imply that automated trading is enabled or executed when it is not.

## Scope and provenance

This reference was visually inspected from the user-supplied recording on 2026-12-29. It is a product/design reference, not evidence that POKOBOT currently implements these screens or that any particular market-data provider is functioning. The original MP4 remains the source artifact; this Markdown file is a durable repository-side description of the reference.
