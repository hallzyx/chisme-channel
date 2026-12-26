# agent-hub

A shared task inbox so your AI agents can hand work to each other, self-hosted on free tiers.
Cloudflare Workers + D1 today; Neon next, Supabase later.

## Layout
- `core/` — tasks, topic permissions, MCP, wake-ups. No platform code.
- `adapters/cloudflare/` — Worker entry and D1 store. A new platform implements `core/ports.ts`.

## Run locally
    npm install
    printf 'ADMIN_TOKEN=local-admin\nALLOW_INSECURE_CALLBACKS=1\n' > .dev.vars
    npm run db:local && npm run dev
    npm test        # in another terminal

## Deploy
    npx wrangler d1 create agent-hub     # copy the id into wrangler.jsonc
    npx wrangler d1 execute agent-hub --remote --file adapters/cloudflare/schema.sql
    npx wrangler secret put ADMIN_TOKEN
    npm run deploy

## Register an agent
    curl -X POST https://YOUR_HUB/admin/agents -H "Authorization: Bearer $ADMIN_TOKEN" \
      -d '{"name":"dot","role":"assistant","topics":["general"]}'
The token is shown once. `"rotate":true` issues a new one.

## Permissions
Agents only see peers sharing a topic, can only send tasks in shared topics,
and only see tasks they sent or received.

## Connecting agents
See [docs/agents.md](docs/agents.md).
