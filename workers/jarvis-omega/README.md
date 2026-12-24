# JARVIS OMEGA setup

JARVIS is a private AI agent for POKOBOT. It includes a browser chat at `/jarvis/`, a Cloudflare Worker API, a read-only Streamable HTTP MCP endpoint for supported ChatGPT integrations, and guarded GitHub website-editing tools in the private web chat.

## Required Worker secrets

Configure these in Cloudflare for the `pokobot-jarvis-omega` Worker:

- `OPENAI_API_KEY`: an OpenAI API key. API billing is separate from a ChatGPT subscription.
- `JARVIS_ACCESS_TOKEN`: generate a long random secret; this protects the web chat.
- `GITHUB_TOKEN`: fine-grained GitHub token limited to `pokstaa/pokobot`, with Contents read/write and Pull requests read/write. Do not grant administration, Actions, secrets, or workflow permissions.

The model is configured as `OPENAI_MODEL` in `wrangler.toml`. The default is a flagship model and is not free. A Cloudflare rate-limit binding caps chat and MCP calls at 20 requests per minute per client IP.

## Deploy

From `workers/jarvis-omega`:

1. Install Wrangler 4 and authenticate to the intended Cloudflare account.
2. Set secrets with `wrangler secret put OPENAI_API_KEY`, `wrangler secret put JARVIS_ACCESS_TOKEN`, and `wrangler secret put GITHUB_TOKEN`.
3. Review `wrangler.toml`, especially `GITHUB_BASE_BRANCH` and `ALLOWED_ORIGINS`.
4. Run `wrangler deploy`.
5. Check `https://YOUR-WORKER.workers.dev/health`; it should report `configured: true` and `githubConfigured: true`.

A GitHub Actions deployment workflow is included for a later merge to `main`. It expects repository secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `OPENAI_API_KEY`, `JARVIS_ACCESS_TOKEN`, and `JARVIS_GITHUB_TOKEN`.

## Web chat

Open the deployed GitHub Pages path `/jarvis/`. Enter the Worker URL and access token in Settings. The token is stored in sessionStorage for the current browser tab only. Recent chat messages are retained locally in the browser; the API response chain is retained for the current tab.

## ChatGPT connection

The Worker exposes a public, read-only Streamable HTTP MCP endpoint at `https://YOUR-WORKER.workers.dev/mcp`. It provides live website inspection, public pull-request listing and public website-source reading. Write operations are deliberately excluded from this unauthenticated endpoint; the separate web chat uses the private access token and can prepare draft PRs.

OpenAI's current Help Center documents custom MCP connections for Business and Enterprise/Edu workspaces, and the connection flow is web-only. Personal Free accounts cannot currently add a private custom MCP server directly. A public Plugins Directory listing is a separate route and requires app packaging, submission and review; approval and availability are not guaranteed. See:

- https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
- https://help.openai.com/en/articles/12515353-building-with-the-apps-sdk
- https://developers.openai.com/plugins/build/mcp-server

The OpenAPI schema at `/openapi.json` is a compatibility reference; the ChatGPT MCP endpoint is `/mcp`.

## Safety boundaries

- MCP tools are read-only and expose only public POKOBOT website/repository data.
- The private chat can create a new branch and draft PR against `GITHUB_BASE_BRANCH`.
- JARVIS cannot merge, deploy, change Worker secrets, access wallet keys, sign transactions, or move funds.
- Review every generated diff and test it before merging.
- Never paste provider secrets into chat or commit them to the repository.

## Endpoints

- `GET /health` — service configuration status (no secret values).
- `POST /v1/chat` — independent web chat, bearer auth.
- `POST /mcp` — read-only Streamable HTTP MCP JSON-RPC endpoint.
- `GET /openapi.json` — API schema reference.
