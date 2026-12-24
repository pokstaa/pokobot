# POKOBOT Shrine 1-second chart relay

This Worker keeps the Shrine free API key server-side. The browser connects to this Worker; it never receives the Shrine key.

## Deploy
1. In Cloudflare Dashboard, open Workers & Pages and create a Worker named `pokobot-shrine-stream`.
2. Paste the contents of `shrine-stream-worker.js` and deploy.
3. In Worker Settings → Variables and Secrets, add secret `SHRINE_API_KEY` with your free Shrine dashboard key.
4. Optional: add text variable `ALLOWED_ORIGIN` set to the exact POKOBOT Vercel preview origin.
5. Open `https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev/health`; expect `{"ok":true,"service":"pokobot-shrine-relay"}`.

## Connect the POKOBOT frontend
Set `window.POKOBOT_SHRINE_STREAM_URL` to the Worker WebSocket URL, e.g. `wss://pokobot-shrine-stream.YOUR-SUBDOMAIN.workers.dev`, before `pokobot-reference.js` loads. Do not put the Shrine API key in this file or in frontend environment variables.

Free Shrine candles allow one token at a time. The free history request is limited to once per minute per IP. The frontend uses the history request to seed the 1s chart, then streams live candle updates. It reconnects and resubscribes automatically.