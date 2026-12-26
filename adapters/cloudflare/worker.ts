import { handle } from "../../core/http.ts";
import { D1Store } from "./d1-store.ts";

type Env = { DB: D1Database; ADMIN_TOKEN?: string; ALLOW_INSECURE_CALLBACKS?: string };

export default {
  fetch(req: Request, env: Env, exec: ExecutionContext) {
    return handle(req, {
      store: new D1Store(env.DB),
      fetch: (url, init) => fetch(url, init),
      defer: (p) => exec.waitUntil(p.catch((e) => console.error(e))),
      allowInsecureCallbacks: env.ALLOW_INSECURE_CALLBACKS === "1", // local tests only
    }, env.ADMIN_TOKEN);
  },
};
