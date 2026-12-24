# JARVIS OMEGA setup

JARVIS is a private AI agent for POKOBOT. It includes a browser chat at `/jarvis/`, a Cloudflare Worker API, a Streamable HTTP MCP endpoint for ChatGPT integrations, and guarded GitHub website-editing tools.

## Required Worker secrets

Configure these in Cloudflare for the `pokobot-jarvis-omega` Worker:

- `OPENAI_API_KEY`: an OpenAI API key. API billing is separate from a ChatGPT subscription.
- `JARVIS_ACCESS_TOKEN`: generate a long random secret; this protects the web chat and MCP endpoint.
- `GITHUB_TOKEN`: fine-grained GitHub token limited to `pokstaa/pokobot`, with Contents read/write and Pull requests read/write. Do not grant administration, Actions, secrets, or workflow permissions.

The model is configured as `OPENAI_MODEL` in `wrangler.toml`. The default is a flagship model and is not free.

## Deploy

From `workers/jarvis-omega`:

1. Install Wrangler 4 and authenticate to the intended Cloudflare account.
2. Set secrets with `wrangler secret put OPENAI_API_KEY`, `wrangler secret put JARVIS_ACCESS_TOKEN`, and `wrangler secret put GITHUB_TOKEN`.
3. Review `wrangler.toml`, especially `GITHUB_BASE_BRANCH` and `ALLOWED_ORIGINS`.
4. Run `wrangler deploy`.
5. Check `https://YOUR-WORKER.workers.dev/health`; it should report `configured: true` and `githubConfigured: true`.

## Web chat

Open the deployed GitHub Pages path `/jarvis/`. Enter the Worker URL and access token in Settings. The token is stored in sessionStorage for the current browser tab only.

## ChatGPT connection

The Worker exposes a Streamable HTTP MCP endpoint at `https://YOUR-WORKER.workers.dev/mcp`. Configure it as a custom MCP app/plugin in a ChatGPT workspace that supports custom MCP connections. OpenAI's current Help Center documents custom MCP connections for Business and Enterprise/Edu workspaces; the connection flow is web-only. Personal Free accounts cannot currently add this private custom MCP server directly. See:

- https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
- https://help.openai.com/en/articles/12515353-building-with-the-apps-sdk

The OpenAPI schema at `/openapi.json` is a compatibility reference; the ChatGPT MCP endpoint is `/mcp`.

## Safety boundaries

- Site inspection and source reads are read-only.
- Code changes create a new branch and a draft pull request against `GITHUB_BASE_BRANCH`.
- JARVIS cannot merge, deploy, change Worker secrets, access wallet keys, sign transactions, or move funds.
- Review every generated diff and test it before merging.
- Never paste provider secrets into chat or commit them to the repository.

## Endpoints

- `GET /health` — service configuration status (no secret values).
- `POST /v1/chat` — independent web chat, bearer auth.
- `POST /mcp` — Streamable HTTP MCP JSON-RPC endpoint, bearer auth.
- `GET /openapi.json` — API schema reference.
