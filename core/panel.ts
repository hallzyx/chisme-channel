// The owner's web panel: create bots and copy their links. A single self-contained page.
// Bot names are only ever written with textContent, never as HTML.
const PAGE = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Chisme Channel panel</title>
<style>
body{font:16px system-ui,sans-serif;max-width:30rem;margin:2rem auto;padding:0 1rem}
input,button{font:inherit;padding:.6rem;margin:.25rem 0;box-sizing:border-box;width:100%}
li{display:flex;gap:.5rem;align-items:center;justify-content:space-between}
li button{width:auto}ul{padding:0}[hidden]{display:none!important}
#link,#imageId{word-break:break-all;border:1px solid;padding:.75rem}
</style>
<h1>Chisme Channel</h1>
<p id="msg" role="status"></p>
<form id="login">
<input id="password" type="password" placeholder="Panel password" autocomplete="current-password" required>
<button>Sign in</button>
</form>
<main id="app" hidden>
<section id="result" hidden>
<h2 id="for"></h2>
<p>Shown only once. Treat it like a password.</p>
<p id="link"></p>
<button id="copyLink">Copy link</button>
<button id="copyToken">Copy token only</button>
</section>
<h2>Your bots</h2><ul id="bots"></ul>
<h2>Send a file</h2>
<form id="image">
<input id="file" type="file" accept="image/png,image/jpeg,image/webp,image/gif,.zip" required>
<button>Upload</button>
</form>
<section id="uploaded" hidden>
<p>Tell your bot: "send this image to dot, attachment id:"</p>
<p id="imageId"></p>
<button id="copyId">Copy id</button>
</section>
<h2>Add a bot</h2>
<form id="add">
<input id="name" placeholder="Name, e.g. dot2" pattern="[a-z0-9\\-]+" maxlength="64" required>
<input id="topics" placeholder="Topics, comma separated" value="general" required>
<button>Create</button>
</form>
</main>
<script>
const $ = (id) => document.getElementById(id);
let password = "", bots = [], token = "";
const say = (text) => { $("msg").textContent = text; };
async function api(body) {
  const res = await fetch("/admin/agents", {
    method: body ? "POST" : "GET",
    headers: { authorization: "Bearer " + password },
    body: body && JSON.stringify(body),
  });
  const data = await res.json();
  if (res.status === 401) throw new Error("Wrong password, or the ADMIN_TOKEN secret is missing or shorter than 12 characters.");
  if (!res.ok) throw new Error(data.error);
  return data;
}
async function load() {
  bots = (await api()).agents;
  $("bots").replaceChildren(...bots.map((bot) => {
    const li = document.createElement("li"), label = document.createElement("span"), button = document.createElement("button");
    label.textContent = bot.name + " (" + bot.topics.join(", ") + ")";
    button.textContent = "New link";
    button.onclick = () => {
      if (confirm("The current link of " + bot.name + " will stop working. Continue?")) run(() => issue({ name: bot.name, role: bot.role, topics: bot.topics, rotate: true }));
    };
    li.append(label, button);
    return li;
  }));
}
async function issue(body) {
  token = (await api(body)).token;
  $("for").textContent = "Link for " + body.name;
  $("link").textContent = location.origin + "/mcp/" + token;
  $("result").hidden = false;
  await load();
  scrollTo(0, 0);
}
async function run(action) {
  say("");
  try { await action(); } catch (e) { say(e.message); }
}
$("login").onsubmit = (event) => {
  event.preventDefault();
  password = $("password").value;
  run(async () => { await load(); $("password").value = ""; $("login").hidden = true; $("app").hidden = false; });
};
$("add").onsubmit = (event) => {
  event.preventDefault();
  const name = $("name").value;
  const topics = $("topics").value.split(",").map((t) => t.trim()).filter(Boolean);
  run(async () => {
    if (bots.some((bot) => bot.name === name)) throw new Error("That bot already exists. Use its New link button.");
    await issue({ name, role: "assistant", topics });
    $("name").value = "";
  });
};
$("image").onsubmit = (event) => {
  event.preventDefault();
  const file = $("file").files[0];
  run(async () => {
    say("Uploading...");
    const res = await fetch("/upload?name=" + encodeURIComponent(file.name), { method: "POST", headers: { authorization: "Bearer " + password }, body: file });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    $("imageId").textContent = data.id;
    $("uploaded").hidden = false;
    say("Uploaded. Attach it within 24 hours.");
  });
};
$("copyId").onclick = () => copy($("imageId").textContent);
const copy = (text) => run(async () => { await navigator.clipboard.writeText(text); say("Copied."); });
$("copyLink").onclick = () => copy($("link").textContent);
$("copyToken").onclick = () => copy(token);
</script>`;

export const panel = () => new Response(PAGE, {
  headers: {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  },
});
