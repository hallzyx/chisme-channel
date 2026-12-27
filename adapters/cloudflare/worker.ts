import { handle } from "../../core/http.ts";
import { cleanUp } from "../../core/retention.ts";
import { D1Store } from "./d1-store.ts";

import { R2Files } from "./r2-files.ts";

type Env = { DB: D1Database; FILES?: R2Bucket; ADMIN_TOKEN?: string; ALLOW_INSECURE_CALLBACKS?: string; RETENTION_DAYS?: string };

export default {
  fetch(req: Request, env: Env, exec: ExecutionContext) {
    return handle(req, {
      store: new D1Store(env.DB),
      files: env.FILES && new R2Files(env.FILES),
      origin: new URL(req.url).origin,
      fetch: (url, init) => fetch(url, init),
      defer: (p) => exec.waitUntil(p.catch((e) => console.error(e))),
      allowInsecureCallbacks: env.ALLOW_INSECURE_CALLBACKS === "1", // local tests only
    }, env.ADMIN_TOKEN);
  },
  // Daily cron, see wrangler.jsonc.
  scheduled(_event: ScheduledController, env: Env, exec: ExecutionContext) {
    exec.waitUntil(cleanUp(new D1Store(env.DB), env.RETENTION_DAYS, new Date(), env.FILES && new R2Files(env.FILES)));
  },
};
