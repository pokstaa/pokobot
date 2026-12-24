# POKOBOT Shrine 1-second chart relay

This is a route helper for the **existing** `pokobot-intel` Cloudflare Worker. Do not create another Worker or replace the existing Worker.

## What it does
- Proxies Socket.IO WebSocket traffic to `https://sol.shrine.trade`.
- Injects the Shrine API key into the Socket.IO auth handshake server-side.
- Keeps the key out of POKOBOT's public JavaScript.
- Restricts origins to Vercel deployments by default; optionally set `ALLOWED_ORIGIN` to the exact preview origin.

## Integrate with the existing Worker
1. Import `handleShrineStream` from this helper in the existing `pokobot-intel` Worker entrypoint.
2. Before the existing route handling, route `/api/shrine-stream/socket.io` and `/api/shrine-stream/socket.io/` to `handleShrineStream(request, env)`.
3. Add a Worker secret named `SHRINE_API_KEY` containing your free Shrine dashboard key. Do not put it in GitHub or frontend code.
4. Deploy the existing Worker using its established GitHub Actions deployment workflow.
5. The frontend defaults to `wss://pokobot-intel.calebpoko12.workers.dev/api/shrine-stream`.

## Free-tier limits
- One live candle token at a time.
- 1-second live OHLCV stream requires a free Shrine dashboard key.
- One-shot 1-second history is keyless but limited to once per minute per IP.
- On reconnect, subscriptions are restored. Historical reseeding is throttled to respect the free history limit.
