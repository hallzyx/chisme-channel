// Unit test for the cleanup policy. No server needed.
import assert from "node:assert/strict";
import { cleanUp, retentionDays } from "../core/retention.ts";

assert.equal(retentionDays(undefined), 30);
assert.equal(retentionDays("7"), 7);
for (const off of ["0", "", "-1", "1.5", "thirty", "99999999999"]) assert.equal(retentionDays(off), 0, off);

const calls = [];
const removed = [];
const store = {
  purge: async (...args) => calls.push(args),
  listExpiredAttachments: async () => ["old"],
  deleteAttachments: async (ids) => removed.push(...ids),
};
const now = new Date("2026-03-31T00:00:00.000Z");
await cleanUp(store, "30", now);
await cleanUp(store, "0", now);
assert.deepEqual(calls, [["2026-03-01T00:00:00.000Z", now.toISOString()], [null, now.toISOString()]]);

// Images go from storage first, then their records.
await cleanUp(store, "30", now);
assert.deepEqual(removed, []);
await cleanUp(store, "30", now, { delete: async (keys) => removed.push("r2:" + keys) });
assert.deepEqual(removed, ["r2:old", "old"]);

console.log("OK: retention checks passed");
