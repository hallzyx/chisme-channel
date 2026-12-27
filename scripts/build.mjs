// Builds dist/chismebot.js, the single file that agents without a terminal upload to Cloudflare.
// `node scripts/build.mjs --check` fails if dist/ is out of date.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const out = await build({
  entryPoints: ["adapters/cloudflare/worker.ts"],
  bundle: true, format: "esm", minify: true, supported: { "template-literal": false }, write: false,
});
const code = out.outputFiles[0].text;
const hash = `${createHash("sha256").update(code).digest("hex")}  chismebot.js\n`;

if (process.argv.includes("--check")) {
  if (readFileSync("dist/chismebot.js", "utf8") !== code || readFileSync("dist/chismebot.js.sha256", "utf8") !== hash) {
    console.error("dist/ is out of date: run `npm run build`");
    process.exit(1);
  }
  console.log("OK: dist is up to date");
} else {
  writeFileSync("dist/chismebot.js", code);
  writeFileSync("dist/chismebot.js.sha256", hash);
}
