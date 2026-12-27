# POKOBOT — GitHub Copilot repository instructions

## Mission
Maintain and improve the existing POKOBOT Solana launchpad/trading workspace in this repository. Work incrementally on the existing application; do not restart, replace, or redesign it.

## Non-negotiable product constraints
- Preserve the current deployed visual design and established Pump.fun-inspired layout. Do not change colors, spacing, typography, navigation, responsive behavior, chart styling, or component structure unless the task explicitly asks for a visual change.
- Keep the POKOBOT branding. Do not add Pump.fun branding or logos.
- Do not perform broad cleanups, rewrites, dependency migrations, or unrelated refactors. Make the smallest safe change that solves the requested problem.
- Prioritize correctness of the live Solana token feed: real new-pair/new-pool and migrated/mover data, accurate token metadata, images, prices, market cap, liquidity, volume, holders, and chart data. Never present fabricated, hard-coded, stale, or demo values as live data.
- Clearly distinguish unavailable, stale, partial, and verified live data. Show honest empty/error states; do not leave endless loading placeholders.
- Preserve existing wallet/trading behavior and deposit functionality unless the task explicitly changes them. Do not initiate trades or move funds.

## Engineering workflow
1. Inspect the relevant files, current architecture, existing tests, and recent history before editing.
2. State a short plan and identify the exact files expected to change.
3. Trace data from provider/API through normalization, caching, backend/worker, and UI before changing feed behavior.
4. Prefer free/public data sources and resilient fallbacks already compatible with the project. Respect provider terms, rate limits, caching, batching, deduplication, and Cloudflare usage limits. Never add secrets or API tokens to source control.
5. Add or update focused tests for every behavior changed. Run the relevant test suite, lint/type checks, build, and browser/smoke checks available in the repository.
6. Inspect diffs for unintended visual or behavioral changes. Do not claim a test passed unless it was actually run and its result is known.
7. Work on a feature branch and open a pull request where possible. Do not push unreviewed risky changes directly to main.
8. Do not deploy or change production configuration unless explicitly requested.

## Completion report
For each task, report:
- IMPLEMENTED: exact code changes.
- TESTED: commands/checks actually run and their results.
- BLOCKED: remaining blockers, missing credentials, provider limits, or unavailable test environments.
- LIVE-VERIFIED: only if the production site was actually checked after deployment.

## Safety
- Never expose, log, commit, or request secrets in code, issues, logs, or pull requests.
- Do not weaken authentication, wallet safety, validation, rate limits, or security controls to make a demo pass.
- Avoid destructive database/schema changes unless explicitly required and backed by a migration and rollback plan.
