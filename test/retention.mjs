// Unit test for the cleanup policy. No server needed.
import assert from "node:assert/strict";
import { cleanUp, retentionDays } from "../core/retention.ts";

assert.equal(retentionDays(undefined), 30);
assert.equal(retentionDays("7"), 7);
for (const off of ["0", "", "-1", "1.5", "thirty", "99999999999"]) assert.equal(retentionDays(off), 0, off);

const calls = [];
const store = { purge: async (...args) => calls.push(args) };
const now = new Date("2026-03-31T00:00:00.000Z");
await cleanUp(store, "30", now);
await cleanUp(store, "0", now);
assert.deepEqual(calls, [["2026-03-01T00:00:00.000Z", now.toISOString()], [null, now.toISOString()]]);

console.log("OK: retention checks passed");
