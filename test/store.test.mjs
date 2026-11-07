import test from "node:test";
import assert from "node:assert/strict";
import { FILE, normalize, serialize, load } from "../mods/worklist/store.js";
import { initial } from "../mods/worklist/state.js";

test("junk loads as initial state", async () => {
  for (const raw of [null, 7, "x", [], { v: 2 }, { sort: 3, created: "no", done: [1] }]) assert.deepEqual(normalize(raw), initial());
  assert.deepEqual(await load(async () => "{not json"), initial());
  assert.deepEqual(await load(async () => null), initial());
  assert.deepEqual(await load(async () => { throw new Error("gone"); }), initial());
});
test("normalize keeps well-formed entries and drops the rest", () => {
  const s = normalize({ v: 1, sort: "created", bogus: 1, created: { a: 5, b: "x" }, touched: { a: 9 }, shown: "a",
    seen: { t1: { status: "idle", turn: 2, at: 3 }, t2: { status: 4 } }, done: { t1: { at: 3, turn: 2 }, t2: {} },
    idleOpen: { a: true, b: "yes" }, subsShut: { t1: true }, removed: { x: 9000, y: "bad" } });
  assert.deepEqual(s, { v: 1, sort: "created", created: { a: 5 }, touched: { a: 9 }, shown: "a",
    seen: { t1: { status: "idle", turn: 2, at: 3 } }, done: { t1: { at: 3, turn: 2 } }, idleOpen: { a: true }, subsShut: { t1: true }, gone: {}, removed: { x: 9000 } });
});
test("gone keeps only finite numbers", () => {
  assert.deepEqual(normalize({ v: 1, gone: { x: 5, y: "no" } }).gone, { x: 5 });
});
test("round trip", async () => {
  const s = { ...initial(), sort: "created", created: { a: 1 }, removed: { a: 7 } };
  assert.equal(FILE, "data/worklist.json");
  assert.deepEqual(await load(async (p) => (p === FILE ? serialize(s) : null)), s);
  assert.ok(serialize(s).endsWith("\n"));
});
