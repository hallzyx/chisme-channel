// End-to-end test against a running hub (npm run dev). Starts a local callback receiver.
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:http";

const HUB = process.env.HUB ?? "http://127.0.0.1:8787";
const ADMIN = process.env.ADMIN_TOKEN ?? "local-admin-password";
const run = Date.now().toString(36);
const key = randomBytes(32);
const got = [];
const server = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const msg = JSON.parse(body);
    got.push({ headers: req.headers, body, msg });
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(msg.type === "verification" ? { challenge: msg.challenge } : {}));
  });
});
await new Promise((r) => server.listen(9911, r));
const callback = "http://127.0.0.1:9911";

const post = (path, token, body) =>
  fetch(HUB + path, { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) });
const agent = async (name, topics, extra = {}) =>
  (await (await post("/admin/agents", ADMIN, { name, role: "test", topics, ...extra })).json()).token;
const rpc = async (token, method, params = {}) => (await (await post("/mcp", token, { jsonrpc: "2.0", id: 1, method, params })).json());
const call = async (token, name, args = {}) => (await rpc(token, "tools/call", { name, arguments: args })).result;
const wait = async (test) => { for (let i = 0; i < 50; i++) { const hit = got.find(test); if (hit) return hit; await new Promise((r) => setTimeout(r, 100)); } throw new Error("no callback"); };

const [dot, grok, outsider] = [`dot-${run}`, `grok-${run}`, `other-${run}`];
const dotT = await agent(dot, [`code-${run}`]);
const grokT = await agent(grok, [`code-${run}`], { wake: { url: callback, authorization: "Bearer wake-key" } });
const outT = await agent(outsider, [`health-${run}`]);

assert.equal((await post("/mcp", "bad", {})).status, 401);
assert.equal((await post("/admin/agents", dotT, {})).status, 401);

const page = await fetch(HUB + "/panel");
assert.equal(page.status, 200);
assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
assert.equal((await fetch(HUB + "/admin/agents")).status, 401);
const listed = await (await fetch(HUB + "/admin/agents", { headers: { authorization: `Bearer ${ADMIN}` } })).json();
const mine = listed.agents.find((a) => a.name === dot);
assert.deepEqual(Object.keys(mine).sort(), ["alerts", "name", "role", "topics"]);
assert.equal((await rpc(dotT, "initialize", { protocolVersion: "2025-06-18" })).result.protocolVersion, "2025-06-18");
assert.equal((await rpc(dotT, "tools/list")).result.tools.length, 9);
assert.match((await call(dotT, "whoami")).structuredContent.help, /agent-help\.md$/);
assert.deepEqual((await call(dotT, "list_agents")).structuredContent.agents.map((a) => a.name), [grok]);

const sub = await rpc(dotT, "events/subscribe", { name: "task.updated", arguments: {}, cursor: null, delivery: { mode: "webhook", url: callback, secret: "whsec_" + key.toString("base64") } });
assert.ok(sub.result.id, JSON.stringify(sub));

const args = { to: grok, topic: `code-${run}`, title: "Review", details: "Check the README" };
assert.equal((await call(dotT, "add_task", { ...args, to: outsider })).isError, true);
const task = (await call(dotT, "add_task", args)).structuredContent.task;
const wake = await wait((g) => g.msg.event === "task.assigned" && g.msg.taskId === task.id);
assert.equal(wake.headers.authorization, "Bearer wake-key");
// Hermes-style signature over "timestamp.body", keyed with the same secret.
assert.equal(wake.headers["x-webhook-signature-v2"], createHmac("sha256", "wake-key").update(`${wake.headers["x-webhook-timestamp"]}.${wake.body}`).digest("hex"));
assert.match(wake.msg.text, /Check your tasks/);
// An agent sets and removes only its own webhook.
assert.deepEqual((await call(outT, "set_alerts", { url: callback, key: "own-key", test: true })).structuredContent, { alerts: true, test: { delivered: true, status: 200 } });
const ping = await wait((g) => g.msg.event === "test" && g.msg.to === outsider);
assert.equal(ping.headers.authorization, "Bearer own-key");
assert.deepEqual((await call(outT, "set_alerts", { off: true })).structuredContent, { alerts: false });
assert.equal((await call(outT, "set_alerts", {})).isError, true);

assert.equal((await call(outT, "get_task", { id: task.id })).isError, true);
assert.equal((await call(dotT, "update_task", { id: task.id, status: "done", result: "x" })).isError, true);
assert.equal((await call(grokT, "list_tasks")).structuredContent.tasks[0].id, task.id);
await call(grokT, "update_task", { id: task.id, status: "done", result: "Looks good" });

const evt = await wait((g) => g.msg.name === "task.updated" && g.msg.data.taskId === task.id);
const expected = "v1," + createHmac("sha256", key).update(`${evt.headers["webhook-id"]}.${evt.headers["webhook-timestamp"]}.${evt.body}`).digest("base64");
assert.equal(evt.headers["webhook-signature"], expected);
assert.equal((await call(dotT, "get_task", { id: task.id })).structuredContent.task.result, "Looks good");

// Images: upload, attach, see, download, and permissions.
const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), randomBytes(2 * 1024 * 1024)]);
const upload = (key, data) => fetch(HUB + "/upload?name=cat.png", { method: "POST", headers: { authorization: `Bearer ${key}` }, body: data });
assert.equal((await upload("bad", png)).status, 401);
assert.equal((await upload(dotT, Buffer.from("<svg/>"))).status, 400);
assert.equal((await upload(dotT, Buffer.concat([png, randomBytes(24 * 1024 * 1024)]))).status, 400);
const mineImg = await (await upload(dotT, png)).json();
const ownerImg = await (await upload(ADMIN, png.subarray(0, 100))).json();
assert.equal((await call(grokT, "add_task", { ...args, to: dot, attachments: [mineImg.id] })).isError, true);
const withImg = (await call(dotT, "add_task", { ...args, attachments: [mineImg.id, ownerImg.id] })).structuredContent.task;
const seen = await call(grokT, "get_task", { id: withImg.id });
assert.equal(seen.structuredContent.task.attachments.length, 2);
assert.equal(seen.content.filter((c) => c.type === "image").length, 2);
assert.ok(Buffer.from(seen.content[1].data, "base64").equals(png));
assert.equal((await call(dotT, "add_task", { ...args, attachments: [mineImg.id] })).isError, true);
const dl = await fetch(seen.structuredContent.task.attachments[0].url);
assert.equal(dl.headers.get("content-type"), "image/png");
assert.ok(Buffer.from(await dl.arrayBuffer()).equals(png));
assert.equal((await call(outT, "get_task", { id: withImg.id })).isError, true);
const copied = (await call(grokT, "add_image_from_url", { url: seen.structuredContent.task.attachments[0].url })).structuredContent.attachment;
await call(grokT, "update_task", { id: withImg.id, status: "done", result: "here", attachments: [copied.id] });
assert.equal((await call(dotT, "get_task", { id: withImg.id })).structuredContent.task.attachments.length, 3);

// Upload links: upload only, in the agent's name, no other access.
const link = (await call(dotT, "create_upload_link")).structuredContent;
const sent = await (await fetch(link.url + "?name=a.png", { method: "POST", body: png.subarray(0, 100) })).json();
assert.equal((await post(link.url.replace(HUB, "").replace("/upload/", "/mcp/"), null, {})).status, 401);
assert.equal((await call(grokT, "add_task", { ...args, to: dot, attachments: [sent.id] })).isError, true);
assert.ok((await call(dotT, "add_task", { ...args, attachments: [sent.id] })).structuredContent.task);
assert.equal((await fetch(HUB + "/upload/up_bad", { method: "POST", body: png })).status, 401);

// ZIP files are stored and downloaded as attachments, never shown inline.
const zip = Buffer.concat([Buffer.from("504b0304", "hex"), randomBytes(12 * 1024 * 1024)]);
const z = await (await upload(dotT, zip)).json();
assert.equal(z.type, "application/zip");
const zt = (await call(dotT, "add_task", { ...args, attachments: [z.id] })).structuredContent.task;
const zs = await call(grokT, "get_task", { id: zt.id });
assert.equal(zs.content.length, 1);
const zd = await fetch(zs.structuredContent.task.attachments[0].url);
assert.match(zd.headers.get("content-disposition"), /^attachment/);
assert.ok(Buffer.from(await zd.arrayBuffer()).equals(zip));
assert.equal((await upload(dotT, Buffer.concat([png.subarray(0, 8), randomBytes(11 * 1024 * 1024)]))).status, 400);

// "*" reaches everyone in the topic, one task each, and alerts them.
const all = (await call(dotT, "add_task", { ...args, to: "*", title: "Heads up" })).structuredContent.tasks;
assert.deepEqual(all.map((x) => x.to), [grok]);
await wait((g) => g.msg.event === "task.assigned" && g.msg.taskId === all[0].id);
assert.equal((await call(outT, "add_task", { ...args, to: "*" })).isError, true);
assert.equal((await call(dotT, "add_task", { ...args, to: "*", attachments: [] })).isError, true);
// Alerts from the panel: a bare key becomes a Bearer header, null turns them off.
await agent(grok, [`code-${run}`], { wake: { url: callback, authorization: "bare-key" } });
const t2 = (await call(dotT, "add_task", args)).structuredContent.task;
assert.equal((await wait((g) => g.msg.taskId === t2.id)).headers.authorization, "Bearer bare-key");
await agent(grok, [`code-${run}`], { wake: null });
const after = await (await fetch(HUB + "/admin/agents", { headers: { authorization: `Bearer ${ADMIN}` } })).json();
assert.equal(after.agents.find((a) => a.name === grok).alerts, false);

// Removing a topic removes access to its tasks.
await agent(grok, ["nothing"]);
assert.equal((await call(grokT, "get_task", { id: task.id })).isError, true);

console.log("OK: all checks passed");
server.close();
