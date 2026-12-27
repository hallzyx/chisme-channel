// Waking agents: MCP Events (signed webhooks) and plain wake webhooks.
import { decodeSecret, hmacHex, sha256, sign } from "./crypto.ts";
import { HubError } from "./errors.ts";
import type { Agent, Store, Task } from "./ports.ts";

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
export type Deps = { store: Store; fetch: Fetcher; allowInsecureCallbacks?: boolean };

const TTL_MS = 7 * 24 * 3600 * 1000;
const NAMES = ["task.assigned", "task.updated"];
const payloadSchema = {
  type: "object",
  properties: { taskId: { type: "string" }, from: { type: "string" }, to: { type: "string" }, topic: { type: "string" }, status: { type: "string" } },
};

export const listEvents = () => ({
  events: NAMES.map((name) => ({
    name,
    description: name === "task.assigned" ? "A task was assigned to you" : "A task you sent was updated",
    delivery: ["webhook"],
    inputSchema: { type: "object", properties: {} },
    payloadSchema,
  })),
});

export function checkUrl(raw: unknown, allowInsecure = false): string {
  let url: URL;
  try { url = new URL(String(raw)); } catch { throw new HubError("Invalid callback URL", -32015, { reason: "invalid_url" }); }
  if (allowInsecure) return url.href;
  const host = url.hostname;
  const literalIp = /^[\d.]+$/.test(host) || host.startsWith("[");
  if (url.protocol !== "https:" || literalIp || host === "localhost" || /\.(local|internal|localhost)$/.test(host)) {
    throw new HubError("Callback must be a public HTTPS URL", -32015, { reason: "invalid_url" });
  }
  return url.href;
}

/** A bare key is sent as a Bearer token; a full "Bearer x" header is kept as is. */
export function toWake(url: unknown, key: unknown, allowInsecure = false): NonNullable<Agent["wake"]> {
  const value = key === undefined || key === null ? "" : String(key).trim();
  if (value.length > 2000) throw new HubError("Invalid key");
  return { url: checkUrl(url, allowInsecure), authorization: value && !/\s/.test(value) ? `Bearer ${value}` : value || undefined };
}

/** An agent configures its own wake webhook. It can never touch another agent's. */
export async function setAlerts(deps: Deps, me: Agent, args: Record<string, unknown>) {
  if (args.off === true) {
    await deps.store.saveAgent({ ...me, wake: null });
    return { alerts: false };
  }
  const wake = toWake(args.url, args.key, deps.allowInsecureCallbacks);
  await deps.store.saveAgent({ ...me, wake });
  if (args.test !== true) return { alerts: true };
  const text = `Chisme Channel: test alert for ${me.name}. Nothing to do.`;
  const payload = JSON.stringify({ event: "test", to: me.name, text });
  const claude = wake.url.startsWith("https://api.anthropic.com/");
  try {
    const res = await post(deps, wake.url, await wakeHeaders(wake.authorization, payload, claude), payload);
    return { alerts: true, test: { delivered: res.ok, status: res.status } };
  } catch {
    return { alerts: true, test: { delivered: false, status: null } };
  }
}

async function post(deps: Deps, url: string, headers: Record<string, string>, body: string) {
  return deps.fetch(url, {
    method: "POST", body, redirect: "manual", signal: AbortSignal.timeout(10_000),
    headers: { "content-type": "application/json", ...headers },
  });
}

async function signed(deps: Deps, sub: { id: string; url: string; secret: string }, msgId: string, body: string) {
  const ts = Math.floor(Date.now() / 1000);
  return post(deps, sub.url, {
    "webhook-id": msgId,
    "webhook-timestamp": String(ts),
    "webhook-signature": await sign(sub.secret, msgId, ts, body),
    "x-mcp-subscription-id": sub.id,
  }, body);
}

export async function subscribe(deps: Deps, me: Agent, params: any) {
  const event = String(params?.name);
  if (!NAMES.includes(event)) throw new HubError(`Unknown event '${event}'`);
  const url = checkUrl(params?.delivery?.url, deps.allowInsecureCallbacks);
  const secret = String(params?.delivery?.secret);
  let size = 0;
  try { size = decodeSecret(secret).length; } catch { /* reported below */ }
  if (!secret.startsWith("whsec_") || size < 24 || size > 64) throw new HubError("Invalid delivery secret");

  const id = "sub_" + (await sha256(`${me.name}\n${event}\n${url}`)).slice(0, 32);
  const challenge = crypto.randomUUID();
  let reason = "challenge_failed";
  try {
    const res = await signed(deps, { id, url, secret }, `msg_${crypto.randomUUID()}`, JSON.stringify({ type: "verification", challenge }));
    const reply = res.ok ? ((await res.json()) as { challenge?: string }) : null;
    if (reply?.challenge === challenge) reason = "";
  } catch (e) {
    if ((e as Error).name === "TimeoutError") reason = "timeout";
  }
  if (reason) throw new HubError("Callback verification failed", -32015, { reason });

  const refreshBefore = new Date(Date.now() + TTL_MS).toISOString();
  await deps.store.saveSubscription({ id, agent: me.name, event, url, secret, expiresAt: refreshBefore });
  return { id, refreshBefore, cursor: null, truncated: false };
}

export async function unsubscribe(deps: Deps, me: Agent, params: any) {
  const url = checkUrl(params?.delivery?.url, deps.allowInsecureCallbacks);
  const id = "sub_" + (await sha256(`${me.name}\n${params?.name}\n${url}`)).slice(0, 32);
  await deps.store.deleteSubscription(id, me.name);
  return {};
}

async function retry(send: () => Promise<Response>, attempts = 3) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const res = await send();
      if (res.ok || res.status === 410 || res.status === 413) return;
    } catch { /* network error: retry */ }
    await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
  }
  console.warn("wake delivery failed");
}

/** One request shape that Grok Bot, Claude Code routines and Hermes accept: each ignores the others' headers. */
export async function wakeHeaders(authorization: string | undefined, body: string, claude: boolean, now = Date.now()) {
  const headers: Record<string, string> = {};
  if (claude) headers["anthropic-version"] = "2023-06-01";
  if (authorization) {
    headers.authorization = authorization;
    // Hermes checks an HMAC of "timestamp.body" keyed with the route secret instead of a bearer token.
    const ts = Math.floor(now / 1000);
    headers["x-webhook-timestamp"] = String(ts);
    headers["x-webhook-signature-v2"] = await hmacHex(authorization.replace(/^Bearer /i, ""), `${ts}.${body}`);
  }
  return headers;
}

/** Tell the other side. Payloads carry references only; agents read the task through tools. */
export async function notify(deps: Deps, event: "task.assigned" | "task.updated", task: Task) {
  const target = await deps.store.getAgent(event === "task.assigned" ? task.to : task.from);
  if (!target || !target.topics.includes(task.topic)) return;
  const data = { taskId: task.id, from: task.from, to: task.to, topic: task.topic, status: task.status };
  const eventId = "evt_" + crypto.randomUUID();
  const body = JSON.stringify({ eventId, name: event, timestamp: new Date().toISOString(), data, cursor: null });
  const subs = await deps.store.listSubscriptions(target.name, event, new Date().toISOString());
  const sends = subs.map((s) => retry(() => signed(deps, s, eventId, body)));
  if (target.wake) {
    const { url, authorization } = target.wake;
    // Claude Code routines have no idempotency key: a retry would start a second session.
    const claude = url.startsWith("https://api.anthropic.com/");
    const text = `Chisme Channel: ${event} ${task.id} from ${task.from} to ${task.to}. Check your tasks.`;
    const payload = JSON.stringify({ event, ...data, text });
    sends.push(retry(async () => post(deps, url, await wakeHeaders(authorization, payload, claude), payload), claude ? 1 : 3));
  }
  await Promise.all(sends);
}
