# POKOBOT Solana RPC resilience

POKOBOT uses method-aware RPC routing in the Intelligence Worker.

## Provider configuration

The existing Helius primary remains a Cloudflare Worker secret. To add the independent backup, set the following in **GitHub → Settings → Secrets and variables → Actions**:

- `SOLANA_RPC_URL`: existing primary RPC URL. If `HELIUS_RPC_URL` or `HELIUS_API_KEY` is configured, Helius takes priority for the primary route.
- `HELIUS_RPC_URL` or `HELIUS_API_KEY`: optional explicit Helius primary configuration (the existing `SOLANA_RPC_URL` is still supported).
- `ALCHEMY_RPC_URL`: Alchemy Solana mainnet RPC URL (recommended independent backup). Add this GitHub Actions secret to activate the independent backup; it is automatically synced to the Worker.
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
