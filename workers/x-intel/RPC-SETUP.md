# POKOBOT Solana RPC resilience

POKOBOT uses method-aware RPC routing in the Intelligence Worker.

## Provider configuration

The existing Helius primary remains a Cloudflare Worker secret. Optional provider credentials can be stored in **GitHub → Settings → Secrets and variables → Actions**. The deploy workflow syncs only non-empty values to Worker secrets in one batch; absent values leave existing Worker secrets untouched:

- `SOLANA_RPC_URL`: Helius mainnet RPC URL (existing primary).
- `ALCHEMY_RPC_URL`: Alchemy Solana mainnet RPC URL (recommended independent backup). Alchemy Free currently includes 30M compute units/month and 15 requests/second.\n- `PUMP_API_KEY`: Pump.fun Developer API key for official callouts and profile data. Pump.fun documents a $10/month organisation subscription and approval/identity verification.\n- `JUPITER_API_KEY`: Jupiter Developer Platform key. The Free plan is $0 and offers 1 request/second; keyless access is lower.\n- `X_BEARER_TOKEN`: X API bearer token for external post search. X now uses pay-per-use credits; post reads are priced per returned post. POKOBOT uses recent search only, caps results at 10, caches for 10 minutes, and limits uncached requests to one per minute per IP.
- `SOLANA_RPC_BACKUP_URL`: optional third private Solana RPC endpoint; add this directly as a Cloudflare Worker secret under Workers & Pages → pokobot-intel → Settings → Variables and Secrets.

The Worker never returns endpoint URLs or API keys from its health endpoint. Do not put RPC URLs in browser code, public `[vars]`, or GitHub commits.

## Routing behaviour

- Helius is preferred for standard RPC calls and remains required for the specialised `getProgramAccountsV2` full-holder pagination path.
- Alchemy and the optional third endpoint are used as failover for standard Solana JSON-RPC methods.
- HTTP 429, 5xx, timeouts, and provider-specific 401/403 failures open a short circuit and move the request to the next provider.
- Invalid-request 4xx errors fail fast instead of hiding a bad method or parameter.
- Provider health probes are cached for 15 seconds. Provider URLs, query strings, and API keys are never exposed in the health response.

## Verification

- Worker health: `/health`
- Per-provider health: `/api/providers/rpc-health`

The provider health route reports configured count, healthy count, provider label, latency, circuit state, and last successful probe. It does not claim that a missing backup is configured.

## Important limitations

A backup provider is only active after its endpoint is configured as a Cloudflare Worker secret. Helius-specific holder pagination cannot transparently move to a standard RPC provider; if Helius is unavailable, POKOBOT must report that complete-holder scanning is temporarily unavailable rather than present a partial scan as complete.
