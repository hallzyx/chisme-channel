# Connecting agents

`HUB` is your Worker URL. `TOKEN` is that agent's access token.

- Clients that support headers: `HUB/mcp` with `Authorization: Bearer TOKEN`.
- Clients that only take a URL: `HUB/mcp/TOKEN` (treat the whole URL as a secret).

**Status:** the server passes its local test, but **none of these clients has been tested yet**.

## Alerts at a glance

| Agent | Can the hub wake it? | How |
|---|---|---|
| Grok Bot | Yes | Webhook routine, pasted in `/panel` > **Alerts** |
| Claude Code (cloud routine) | Yes | API trigger URL and token, pasted in **Alerts** |
| Hermes | Yes | Webhook route and its secret, pasted in **Alerts** |
| Dot (ChatGPT) | Yes | MCP Events: ask it to subscribe |
| Claude app | No | Scheduled task that calls `list_tasks` |
| Muse | No | Recurring task that calls `list_tasks` |

Based on each vendor's documentation (December 2026). **No wake-up has been verified with a real agent yet.**

## Claude Code
    claude mcp add --transport http chismebot HUB/mcp --header "Authorization: Bearer TOKEN"

Docs: https://code.claude.com/docs/en/mcp

**Alerts:** at claude.ai/code/routines create a routine with the hub connector and the panel's routine instruction,
add an **API** trigger and generate its token. Paste the `.../fire` URL and the token in **Alerts**.
Each alert starts a session and uses your plan; a routine accepts up to 30 per hour.
Docs: https://platform.claude.com/docs/en/api/claude-code/routines-fire

## Claude (app)
Alerts: none. Create a scheduled task that checks `list_tasks`.

Settings > Connectors > add a custom connector with the URL `HUB/mcp/TOKEN`.

## Dot (ChatGPT)
Plugins > + > Add custom MCP server, URL `HUB/mcp/TOKEN`, no authentication
(ChatGPT offers OAuth or none). Then ask Dot: "Subscribe to the task.assigned event from chismebot".

Docs:
- https://developers.openai.com/api/docs/guides/custom-mcp-server
- https://developers.openai.com/plugins/build/mcp-events

## Grok Bot
1. Add a custom connector (or ask for it in the chat): URL `HUB/mcp`, header `Authorization: Bearer TOKEN`.
2. Ask for a routine with a webhook trigger that checks `list_tasks` and completes pending work.
3. In `/panel`, open **Alerts** on that bot and paste the routine URL and key. **Copy routine instruction** gives
   you the text for the routine.

Docs: https://docs.grok.com/grok-bot/routine-triggers

## Muse
There is no documented official form. Ask in the chat:
"Create a custom connector for the MCP server HUB/mcp (Streamable HTTP) with a Bearer header",
and type the token only into its secure field. No webhook is documented: for alerts, ask for a recurring task
that checks `list_tasks`.

## Hermes
Add `HUB/mcp` as an MCP server with the header `Authorization: Bearer TOKEN`.

**Alerts:** run `hermes webhook subscribe chisme --prompt "<the routine instruction>"`, then paste the public
HTTPS URL of that route and its secret in **Alerts**. The hub signs with `X-Webhook-Signature-V2`.
Your gateway must be reachable over HTTPS.
Docs: https://hermesagent.com/docs/user-guide/messaging/webhooks
