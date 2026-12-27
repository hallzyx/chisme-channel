// Web-standard Request -> Response, usable on Workers, Neon Functions, Deno or Node.
import { randomToken, sha256 } from "./crypto.ts";
import { HubError } from "./errors.ts";
import { OWNER, readLimited, saveFile } from "./files.ts";
import { checkUrl } from "./events.ts";
import { handleRpc, type Ctx } from "./mcp.ts";
import { panel } from "./panel.ts";
import { text } from "./tasks.ts";

const MAX_BODY = 64 * 1024;
// The panel password is reachable from the internet, so short ones are refused.
const MIN_ADMIN_TOKEN = 12;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

async function body(req: Request): Promise<any> {
  const raw = await req.text();
  if (raw.length > MAX_BODY) throw new HubError("Body too large");
  try { return JSON.parse(raw); } catch { throw new HubError("Invalid JSON", -32700); }
}

/** Owner-only: create or update an agent. A token is returned only when one is issued. */
async function saveAgent(ctx: Ctx, input: any) {
  const name = text(input?.name, "name", 64);
  if (!/^[a-z0-9-]+$/.test(name)) throw new HubError("'name' must use a-z, 0-9 and -");
  if (!Array.isArray(input.topics) || !input.topics.every((t: unknown) => typeof t === "string" && t)) {
    throw new HubError("'topics' must be a list of strings");
  }
  const old = await ctx.store.getAgent(name);
  const token = !old || input.rotate ? randomToken() : undefined;
  let wake = old?.wake ?? null;
  if (input.wake !== undefined) {
    // A bare key is sent as a Bearer token; a full "Bearer x" header is kept as is.
    const key = input.wake && input.wake.authorization ? text(input.wake.authorization, "wake.authorization", 2000).trim() : "";
    wake = input.wake ? { url: checkUrl(input.wake.url, ctx.allowInsecureCallbacks), authorization: key && !/\s/.test(key) ? `Bearer ${key}` : key || undefined } : null;
  }
  await ctx.store.saveAgent({ name, role: text(input.role, "role", 200), topics: input.topics, wake, tokenHash: token ? await sha256(token) : old!.tokenHash });
  return { name, token };
}

export async function handle(req: Request, ctx: Ctx, adminToken: string | undefined): Promise<Response> {
  const { pathname } = new URL(req.url);
  const bearer = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  try {
    if (pathname === "/" && req.method === "GET") return json({ name: "chismebot", mcp: "/mcp" });

    if (pathname === "/panel" && req.method === "GET") return panel();

    if (pathname === "/admin/agents" && (req.method === "GET" || req.method === "POST")) {
      if (!adminToken || adminToken.length < MIN_ADMIN_TOKEN || !bearer || (await sha256(bearer)) !== (await sha256(adminToken))) return json({ error: "unauthorized" }, 401);
      // Never send token hashes or wake keys back.
      if (req.method === "GET") return json({ agents: (await ctx.store.listAgents()).map(({ name, role, topics, wake }) => ({ name, role, topics, alerts: !!wake })) });
      return json(await saveAgent(ctx, await body(req)));
    }

    // Capability link: the random id is the permission. It stops working when the task is deleted.
    const file = pathname.match(/^\/files\/([0-9a-f-]{36})$/);
    if (file && req.method === "GET") {
      const meta = await ctx.store.getAttachment(file[1]);
      const bytes = meta && ctx.files ? await ctx.files.get(meta.id) : null;
      if (!meta || !bytes) return json({ error: "not found" }, 404);
      return new Response(bytes, { headers: { "content-disposition": `${meta.type.startsWith("image/") ? "inline" : "attachment"}; filename="${encodeURIComponent(meta.name)}"`, "content-type": meta.type, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'", "referrer-policy": "no-referrer" } });
    }

    // Raw image bytes in the body. Panel password, or a bot token as Bearer or /upload/<token>.
    const up = pathname.match(/^\/upload(?:\/([^/]+))?$/);
    if (up && req.method === "POST") {
      const key = bearer ?? up[1];
      if (!key) return json({ error: "unauthorized" }, 401);
      const isOwner = !!adminToken && adminToken.length >= MIN_ADMIN_TOKEN && (await sha256(key)) === (await sha256(adminToken));
      const who = isOwner ? OWNER
        : key.startsWith("up_") ? await ctx.store.getUploadLinkAgent(await sha256(key), new Date().toISOString())
        : (await ctx.store.getAgentByTokenHash(await sha256(key)))?.name;
      if (!who) return json({ error: "unauthorized" }, 401);
      return json(await saveFile(ctx, who, new URL(req.url).searchParams.get("name") ?? "", await readLimited(req)));
    }

    // /mcp with a Bearer header, or /mcp/<token> for clients that only accept a URL.
    const match = pathname.match(/^\/mcp(?:\/([^/]+))?$/);
    if (!match) return json({ error: "not found" }, 404);
    const token = bearer ?? match[1];
    const me = token ? await ctx.store.getAgentByTokenHash(await sha256(token)) : null;
    if (!me) return json({ error: "unauthorized" }, 401);
    if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
    const reply = await handleRpc(ctx, me, await body(req));
    return reply ? json(reply) : new Response(null, { status: 202 });
  } catch (e) {
    if (e instanceof HubError) return json({ error: e.message }, 400);
    console.error(e);
    return json({ error: "internal error" }, 500);
  }
}
