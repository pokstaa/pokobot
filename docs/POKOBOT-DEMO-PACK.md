# POKOBOT — QA audit & demo pack

Audit date: 2026-12-26  
Repository: https://github.com/pokstaa/pokobot  
Reviewed source revision: `pokobot-reference.js` blob `25fd216baf2de579b71e7fe0a29357c5f0ecd914`; `index.html` blob `0e91a39238ddba6e5b1a7bc7294a543aac720e3b`.

## Verification standard

- **Code-reviewed** means the current repository source contains the described handler/rendering path.
- **Not live-verified** means the deployed page, browser console, network calls and real provider responses have not been observed in a browser during this audit.
- **Provider-dependent** means the UI is wired, but success depends on an external API, Worker route, credentials, rate limits and response shape.
- Never present a tab as passed merely because its navigation button exists.

## Executive result

The current source implements the main navigation, discovery feeds, token detail tabs, chart range controls, holder scan, metadata, pair lookup, callout integration and a read-only Jupiter Perps overview. This is a source-level implementation review only. No deployed-browser pass is claimed.

There is no root `package.json`, Playwright configuration, tab-verification script, demo documentation or GitHub Actions run associated with the reviewed commit. Automated browser coverage is therefore not evidenced by this repository snapshot.

## Navigation and tab inventory

| Surface | Source-level behaviour | Current QA status | Live acceptance check |
|---|---|---|---|
| Coins | Main screen; New/Trending/Movers/Most holders/Recently launched feed modes; live/cached discovery | Code-reviewed; provider-dependent | Open screen; verify rows, timestamps, images, no duplicate mints; change each feed and verify list changes correctly |
| Discover | Separate screen; Trending/New/Movers/Most holders local sort controls | Code-reviewed; provider-dependent | Open each sort; verify active state and resulting order; verify empty/error states |
| Standings | Separate screen; Top movers/Top volume/Most holders/New pair sort controls | Code-reviewed; provider-dependent | Verify each ranking is correctly sorted and label matches its actual metric |
| Callouts (global) | Checks Worker health; reports Pump.fun/X configuration; token-specific posts load after token selection | Code-reviewed; provider-dependent | Open with no token; verify truthful provider status; select token and check source attribution, counts and source links |
| Perps | Read-only Jupiter Perps overview via Worker; 60-second refresh/cache | Code-reviewed; provider-dependent | Verify live timestamp, market cards, errors and JLP summary; confirm no order controls or simulated prices |
| Token detail — Overview | Token header, market cap, chart, creator/rewards/audit placeholders, buy/sell stats | Code-reviewed; partly placeholder | Open a token; verify correct mint/name; chart and stats must match selected pool; explicitly flag unavailable fields |
| Token detail — Callouts | Token-specific Pump.fun and X callout requests via Worker | Code-reviewed; provider-dependent | Confirm posts belong to selected mint and are not stale from prior selection |
| Token detail — Holders | Quick preview; full paginated public-RPC scan; local cache; top-holder aggregation | Code-reviewed; provider-dependent | Verify completion marker, supply, scanned account count, unique wallet aggregation, top-10 percentage and pagination completion |
| Token detail — About | Source-provided token metadata, mint, source, pool, creator and safe external links | Code-reviewed | Verify fields against the selected token; missing data must remain “not supplied/not verified” |
| Token detail — Pairs | DexScreener token-pairs lookup; primary-pool fallback | Code-reviewed; provider-dependent | Verify every pair is Solana, sorted by reported liquidity, correct mint, links and fallback explanation |

## Current deployed-browser evidence (2026-12-26)

- Playwright smoke coverage is implemented in `.github/scripts/runtime-browser-smoke.mjs` and runs through GitHub Actions. It exercises the main navigation, five detail tabs, feed filters, chart ranges, holders, Perps and responsive layouts.
- Live deployed-site browser verification passed on commits `a1839c5` and `e57aa45` (GitHub Actions runs `51895059045` and `51895213768`). The live demo artifact `17891096999` contains ten mobile screenshots covering Coins, Discover, Standings, Callouts, Perps and all five token-detail tabs.
- The 30-minute chart interval has been added to the UI, chart aggregation and smoke test on commit `ff8f20d`; final deployed verification is pending.
- The browser test records an explicit Shrine Free-plan `limit_exceeded` response as provider-capacity evidence. This is **not** proof that the 1-second chart stream delivered candles; the live 1s stream remains capacity-blocked when all three sockets are occupied.
- Token artwork is not yet live-verified. The UI now falls back to a local initials SVG so broken images do not break the feed, but the cached Cloudflare image proxy cannot be deployed until the GitHub Actions Cloudflare token has Workers Scripts edit access.
- Pump.fun callouts and X mentions correctly show “not configured”; the Worker health response indicates `PUMP_API_KEY` and `X_BEARER_TOKEN` are absent. No callout counts are fabricated.
- The Cloudflare Worker deploy workflow successfully applies D1 migrations but the deploy step currently fails with `No access to the specified service` for `pokobot-intel`. Required permission: Cloudflare account-level Workers Scripts:Edit for the token stored in GitHub Actions.

## Known gaps found in source

1. **Chart interval mismatch:** available controls are 1s, 1m, 5m, 15m, 1h and 1d. A 30m interval is not present.
2. **Overview audit is incomplete:** creator identity, bonding-curve progress, creator rewards, fees, snipers, developer holdings and bundlers are explicitly “Not verified” or blank placeholders. They are not a completed risk audit.
3. **Wallet/bubblemap action:** the “View holders bubblemap” element is rendered as a static bubble, with no demonstrated action handler in the reviewed source.
4. **Top-level header actions:** Deposit is intentionally disabled; notification and wallet-profile controls have no demonstrated workflow in the reviewed source.
5. **Most holders ranking:** the sort uses the `holders` field. That value is only populated after a complete holder scan for a selected token; a broad feed-wide holder ranking is not evidenced.
6. **Callouts need credentials:** official Pump.fun and X results are conditional on Worker health flags and server-side keys. The UI must show “not configured” rather than imply zero callouts.
7. **Live stream is not equivalent to live market completeness:** the client subscribes to launch/migration events, while prices, liquidity and volume are refreshed from market APIs. A new launch event can initially have zero/unknown market fields.
8. **Wallet/bubblemap and header actions remain incomplete:** the holders bubblemap element is static; Deposit is intentionally disabled; notification and wallet-profile controls do not yet have connected workflows.

## Demo runbook

Use a real token returned by the live feed. Do not use fabricated sample prices or claim a provider is live when it is not.

1. **Launch:** load the site; capture the initial Coins screen, connection status and first token rows.
2. **Feed controls:** click Trending, Movers, New, Most holders and Recently launched. Capture the selected state and verify the list ordering.
3. **Discover:** open Discover; exercise all four sort controls and capture one populated and one empty/error state if available.
4. **Standings:** open Standings; exercise Top movers, Top volume, Most holders and New pairs. Check that each label maps to the correct sort metric.
5. **Token page:** select a token; capture header, mint identity, market cap, chart and overview.
6. **Chart:** test 1s, 1m, 5m, 15m, 1h and 1d. Verify stale/error messaging and no fabricated candles. Record 30m as missing.
7. **Callouts:** test global Callouts without a selected token, then token Callouts with a selected token. Capture provider readiness and any returned posts.
8. **Holders:** capture the quick preview, then open Holders and wait for the complete scan. Only mark pass if the API explicitly reports a complete scan and the client finishes all pages.
9. **About:** check mint, source, pool, creator and metadata links against the token selected.
10. **Pairs:** check the pair list and the primary-pool fallback when the provider returns no additional pairs.
11. **Perps:** open Perps; capture market cards, last-updated time, provider errors and JLP summary.
12. **Responsive:** repeat primary navigation and token detail on narrow portrait, wide landscape and desktop widths. Check sticky headers, tab overflow, bottom navigation and chart sizing.
13. **Console/network:** record uncaught exceptions, failed requests, CORS errors, 4xx/5xx responses, WebSocket reconnect loops and slow requests. Redact API keys, bearer tokens, wallet secrets and private data from evidence.

## Evidence checklist

For each test record:
- deployed URL and UTC/local test time;
- device/browser and viewport;
- token name plus mint (shortened in public evidence);
- tab/control tested;
- expected result and observed result;
- source/provider and HTTP status;
- screenshot filename;
- console/network errors;
- status: PASS / FAIL / BLOCKED / NOT RUN.

## Release gate

Do not call the deployment fully verified until all visible navigation and token tabs have been exercised against the deployed URL, at least one real token has been followed through Overview/Callouts/Holders/About/Pairs, provider failures are checked, and screenshots plus console/network evidence are attached. Keep source-level checks separate from deployed-browser checks.

## Links

- Repository: https://github.com/pokstaa/pokobot
- GitHub Pages URL must be confirmed from repository Pages settings before publishing a live-verification claim.


## Verification update — 2026-12-26

- **Automated source QA: PASS.** GitHub Actions run [#1](https://github.com/pokstaa/pokobot/actions/runs/51895367935) completed successfully. It checks all five primary screens, all five token-detail tabs, the seven chart interval controls (including 30m), expected data-loader declarations, and the navigation/detail event hooks.
- **30-minute chart source path: PRESENT.** Current `index.html` exposes the 30m control and current `pokobot-reference.js` maps it to GeckoTerminal minute candles with aggregate 30.
- **Live browser/API verification: NOT VERIFIED.** The live Pages verification workflow runs associated with the latest QA commits were cancelled; no successful browser session, screenshot evidence, or provider-response validation is available from this run.
- **Release status: SOURCE QA PASS / LIVE VERIFICATION BLOCKED.** The automated source test does not prove that external APIs, Worker credentials, live chart responses, or deployed Pages content work in a real browser.
