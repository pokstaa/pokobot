# POKOBOT Resilience Engineering Plan

Status: Phase 1 implementation in progress. This document describes intended behaviour; it does not imply every provider or recovery path is deployed.

## Operating contract

Critical capabilities degrade safely rather than pretending to be live. Every returned market or wallet datum should carry its source and observation time where the upstream exposes them. Cached fallback responses must be explicitly marked `stale: true` and include their age. If no acceptable data exists, return an unavailable state rather than inventing a value.

## Provider independence

Multiple APIs are not independent merely because they have different names. Maintain a provider dependency register with:
- upstream data origin and indexing dependencies;
- supported chains, methods and history depth;
- freshness and known delay;
- authentication and quota model;
- region/network restrictions;
- failure modes and tested fallback.

Do not count GeckoTerminal and CoinGecko Onchain as independent without validating their data lineage for the specific dataset. Likewise, do not treat a public shared RPC as equivalent to a dedicated RPC.

## Failover policy

1. Prefer a fresh primary response.
2. On primary failure, use a verified independent secondary.
3. Validate mint, pool, decimals, timestamp/slot and relevant liquidity before accepting fallback data.
4. Use bounded stale cache only when no fresh source is available; label it stale and expose its age.
5. If data is absent, conflicted or too old, report unavailable/unknown.
6. Do not retry quota errors aggressively. Respect Retry-After and provider budgets.
7. Reconcile event-stream gaps using event cursors or transaction signatures before declaring a feed complete.

## Provider protection

- Request timeouts and bounded response sizes.
- Per-client rate limiting plus a separate shared-egress budget.
- Request coalescing for identical concurrent cache misses.
- Short cache TTLs for fast-changing data and longer TTLs for stable metadata.
- Circuit breakers to avoid repeatedly hitting an unhealthy upstream.
- Exponential backoff with jitter for reconnect/retry paths.
- Provider health probes must be cheap and must not consume expensive endpoint quotas.
- Cloudflare Rate Limiting bindings are approximate per-location controls; they are not a strict global shared-key quota. Use a globally coordinated limiter (for example, a Durable Object) only when the traffic and provider contract justify its additional cost.

## Data integrity

Represent freshness explicitly: LIVE, FRESH, DELAYED, STALE, CONFLICTED, UNAVAILABLE or UNVERIFIED. Freshness thresholds must be dataset-specific. A live price and a historical wallet funding event cannot share the same TTL.

Never:
- silently replace a token's actual pool with a different pool;
- label stale cache as live;
- treat missing values as zero;
- infer common wallet ownership from shared funding alone;
- turn an AI inference into an observed fact.

## Database recovery

Cloudflare D1 is the current application database target. The checked-in Wrangler configuration intentionally leaves the D1 binding commented because deployment workflow injects the real database UUID from the GitHub Actions variable `HISTORY_DATABASE_ID`. Production state must be verified through Worker `/health` (`historyConfigured`) and a read-only database probe before relying on D1.

Required backup controls:
- scheduled encrypted SQL exports outside the production D1 account;
- GitHub Actions artifact retention for 30 days, with manual download to a separate long-term location for retention beyond that window;
- encryption using an age public recipient stored as the repository variable `D1_BACKUP_AGE_RECIPIENT`; keep the matching private identity offline and never add it to GitHub;
- encryption at rest and in transit;
- export timestamp, schema version and checksum;
- multiple retained known-good snapshots;
- independent storage credentials;
- restore drills against a separate test database;
- no API secrets or wallet signing material in backups.

A backup is not verified until a restore has succeeded. The scheduled workflow is `.github/workflows/backup-d1.yml`; it requires `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `HISTORY_DATABASE_ID` and `D1_BACKUP_AGE_RECIPIENT`. It exports the remote D1 database, encrypts the SQL dump, removes the plaintext file and uploads only the encrypted artifact. Artifacts expire after 30 days, so download important snapshots to independent long-term storage. The workflow does not yet perform an automated restore drill; that remains a separate acceptance requirement. To configure encryption, generate an age identity on a trusted computer with `age-keygen -o pokobot-backup-identity.txt`, copy only the printed public recipient into GitHub repository Settings → Secrets and variables → Actions → Variables as `D1_BACKUP_AGE_RECIPIENT`, and keep the private identity file offline in a separate secure location. Never upload the private identity to GitHub. Cloudflare documents that a running D1 export blocks other database requests, so the scheduled export is intentionally placed in a low-traffic overnight window; monitor export duration and adjust the schedule if it affects the application.

## Deployment recovery

- Build and validate one immutable release artifact.
- Keep the last known-good frontend and Worker release identifiers.
- Run tests before production deployment.
- Verify health and critical routes after deployment.
- Roll back application and schema changes together where compatible.
- Never automatically roll back a destructive database migration without a tested recovery plan.

## Trading safety

Real-money execution remains disabled until wallet signing, simulation, quote validation, position limits, duplicate-order prevention and transaction reconciliation have been independently tested. After a submission timeout, query the original transaction signature before any retry. Unknown execution state must never trigger a blind second submission.

## Implementation sequence

### Phase 1 — Protect the foundation
- Provider request coalescing.
- Bounded stale-if-error cache with explicit stale metadata.
- Circuit breaker and provider recovery probe.
- Health-state accuracy and stale-data tests.
- Audit D1 production binding and backups.

### Phase 2 — Independent provider paths
- Validate secondary RPC.
- Validate wallet-history alternatives.
- Reconcile independent market-data sources.
- Add WebSocket reconnect and missed-event recovery.

### Phase 3 — Guardian
- Provider status dashboard.
- Quota and latency monitoring.
- Degradation alerts.
- Recovery event log.

### Phase 4 — Disaster recovery
- Independent encrypted database exports.
- Automated restore verification.
- Standby backend deployment.
- Frontend and Worker rollback drills.

### Phase 5 — Execution resilience
- Paper-trading validation.
- Transaction signature reconciliation.
- Fail-safe execution controls.
- Explicit user approval for signing.

## Acceptance criteria

- An upstream outage does not make cached information appear live.
- Identical concurrent requests produce one upstream request.
- Repeated upstream failures open a circuit breaker.
- Recovery probes are bounded.
- Quota errors respect Retry-After and do not count as provider health failures.
- No provider fallback accepts mismatched mint or pool identity.
- Database backup restoration is demonstrated.
- Production health checks reflect actual D1 and provider readiness.
- Critical outage tests pass on CI and production smoke tests.
