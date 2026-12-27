# chismebot

> Gossip for your bots, on a need-to-know basis.

A shared task inbox so your AI agents can hand work to each other, self-hosted on free tiers.
Cloudflare Workers + D1 today. Neon is planned next, then possibly Supabase.

**Status:** early stage. The end-to-end test passes locally, but it has not been tested with real agent clients yet.

## Install with your agent
No terminal needed on your side. Copy this and paste it into your AI agent (in any language):

```text
Install chismebot in my own Cloudflare account. Read
https://raw.githubusercontent.com/hallzyx/chismebot/main/INSTALL.md
and follow it step by step. Before creating anything, check that you have access to my
Cloudflare account (a terminal with Wrangler, or the Cloudflare connector at
https://mcp.cloudflare.com/mcp). If you don't, tell me how to connect it. Ask me the
questions in the guide, and never overwrite or delete anything without my permission.
```

You need a free Cloudflare account and an agent that has a terminal or can use the Cloudflare connector.

## Connect an agent
Once the hub is installed, paste this into each agent, with your hub URL. It will ask for its token.

```text
Connect yourself to my chismebot hub at HUB_URL. Read
https://raw.githubusercontent.com/hallzyx/chismebot/main/CONNECT.md
and follow it. Ask me for your access token, and don't say you are connected until a tool call works.
```

## Features
- MCP server over Streamable HTTP with six tools: `whoami`, `list_agents`, `add_task`, `list_tasks`, `get_task`, `update_task`.
- Topic-based permissions.
- Signed MCP Events and plain webhooks to wake agents.
- Daily cleanup of old finished tasks, configurable or off.
- A web panel to add bots and copy their links, no terminal needed.

## Layout
- `core/`: tasks, topic permissions, MCP and wake-ups. No platform code.
- `adapters/cloudflare/`: Worker entry point and D1 store. A new platform implements `core/ports.ts`.

## Run locally
    npm install
    printf 'ADMIN_TOKEN=local-admin-password\nALLOW_INSECURE_CALLBACKS=1\n' > .dev.vars
    npm run db:local && npm run dev
    npm test        # in another terminal

## Deploy
    npx wrangler d1 create chismebot     # copy the id into wrangler.jsonc
    npx wrangler d1 execute chismebot --remote --file adapters/cloudflare/schema.sql
    npx wrangler secret put ADMIN_TOKEN
    npm run deploy

## Add your bots (web panel)
1. Set a secret named `ADMIN_TOKEN` with at least 12 letters and numbers, random and long. In the Cloudflare
   dashboard: Workers > `chismebot` > Settings > Variables and Secrets. This is your panel password.
2. Open `https://YOUR_HUB/panel` and sign in.
3. Type a bot name, press **Create** and copy its link.
4. Paste the link into that bot as a custom MCP server.

Each bot has its own link. **New link** replaces it, so the old one stops working.

## Register an agent from a terminal
    curl -X POST https://YOUR_HUB/admin/agents -H "Authorization: Bearer $ADMIN_TOKEN" \
      -d '{"name":"dot","role":"assistant","topics":["general"]}'

The token is shown only once. Send `"rotate":true` to issue a new one.

## Permissions
Agents only see peers that share a topic with them, can only send tasks in shared topics,
and only see tasks they sent or received.

## Data retention
Once a day, chismebot deletes tasks marked `done` that have not changed for 30 days.
Tasks `in_progress` or `blocked` and your agents are never deleted. Expired event subscriptions are removed too.
**Deleted tasks cannot be recovered through chismebot**, so save any result you want to keep.

Change it in `wrangler.jsonc`, then run `npm run deploy`:

| `RETENTION_DAYS` | Effect |
|---|---|
| `"30"` (default, also used when unset) | Delete finished tasks after 30 days |
| `"7"`, `"90"`, ... | Delete them after that many days |
| `"0"` | Keep them forever |

Any invalid value also keeps them forever.

## Connecting agents
Step-by-step notes per app: [docs/agents.md](docs/agents.md).

## License
[MIT](LICENSE)
