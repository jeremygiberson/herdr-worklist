import test from "node:test";
import assert from "node:assert/strict";
import { initial, observe, dismiss, setSort, toggle, orderSpaces, ageOf, hotCards, STALE, EXPIRY, softRemove, restore, expiredRemovals, splitSpaces } from "../mods/worklist/state.js";

const snap = (o = {}) => ({ spaces: [{ id: "a" }, { id: "b" }], agents: [], turns: {}, shown: "a", ...o });
const ag = (address, space, status) => ({ address, space, status });

test("first sight records created times and the shown space", () => {
  const s = observe(initial(), snap({ born: { a: 500 } }), 1000);
  assert.equal(s.created.a, 500);   // backfilled from its oldest terminal
  assert.equal(s.created.b, 1000);
  assert.equal(s.shown, "a");
  assert.equal(s.touched.a, 1000);
});
test("nothing changed returns the same object", () => {
  const s = observe(initial(), snap(), 1000);
  assert.equal(observe(s, snap(), 2000), s);
});
test("showing a space touches it; an agent finishing does not", () => {
  let s = observe(initial(), snap({ agents: [ag("t1", "b", "working")], turns: { t1: 3 } }), 1000);
  s = observe(s, snap({ agents: [ag("t1", "b", "idle")], turns: { t1: 3 } }), 2000);
  assert.equal(s.touched.b, undefined);
  s = observe(s, snap({ shown: "b", agents: [ag("t1", "b", "idle")], turns: { t1: 3 } }), 3000);
  assert.equal(s.touched.b, 3000);
});
test("a new turn touches the agent's space", () => {
  let s = observe(initial(), snap({ agents: [ag("t1", "b", "idle")], turns: { t1: 3 } }), 1000);
  s = observe(s, snap({ agents: [ag("t1", "b", "working")], turns: { t1: 4 } }), 2000);
  assert.equal(s.touched.b, 2000);
});
test("done makes a card that survives being looked at", () => {
  let s = observe(initial(), snap({ agents: [ag("t1", "b", "working")], turns: { t1: 1 } }), 1000);
  s = observe(s, snap({ agents: [ag("t1", "b", "done")], turns: { t1: 1 } }), 2000);
  assert.deepEqual(s.done.t1, { at: 2000, turn: 1 });
  s = observe(s, snap({ shown: "b", agents: [ag("t1", "b", "idle")], turns: { t1: 1 } }), 3000);
  assert.deepEqual(s.done.t1, { at: 2000, turn: 1 });
});
test("finishing while watched (working -> idle) makes no card", () => {
  let s = observe(initial(), snap({ agents: [ag("t1", "a", "working")], turns: { t1: 1 } }), 1000);
  s = observe(s, snap({ agents: [ag("t1", "a", "idle")], turns: { t1: 1 } }), 2000);
  assert.equal(s.done.t1, undefined);
});
test("the next turn, or working again, clears a Done card", () => {
  const base = observe(observe(initial(), snap({ agents: [ag("t1", "b", "working")], turns: { t1: 1 } }), 1000),
    snap({ agents: [ag("t1", "b", "done")], turns: { t1: 1 } }), 2000);
  assert.equal(observe(base, snap({ agents: [ag("t1", "b", "idle")], turns: { t1: 2 } }), 3000).done.t1, undefined);
  assert.equal(observe(base, snap({ agents: [ag("t1", "b", "working")], turns: { t1: 1 } }), 3000).done.t1, undefined);
});
test("dismissed stays dismissed while status is still done", () => {
  let s = observe(initial(), snap({ agents: [ag("t1", "b", "done")], turns: { t1: 1 } }), 1000);
  assert.ok(s.done.t1);                       // already done at first sight: a card
  s = dismiss(s, "t1");
  assert.equal(s.done.t1, undefined);
  s = observe(s, snap({ agents: [ag("t1", "b", "done")], turns: { t1: 1 } }), 2000);
  assert.equal(s.done.t1, undefined);
  const reloaded = JSON.parse(JSON.stringify(s));   // a restart
  assert.equal(observe(reloaded, snap({ agents: [ag("t1", "b", "done")], turns: { t1: 1 } }), 3000).done.t1, undefined);
});
test("an empty snapshot keeps everything", () => {
  let s = observe(initial(), snap({ agents: [ag("t1", "b", "done")], turns: { t1: 1 } }), 1000);
  const after = observe(s, { spaces: [], agents: [], turns: {}, shown: null }, 2000);
  assert.equal(after, s);
});
test("entries gone for 30 days are dropped; a gone agent has no card", () => {
  let s = observe(initial(), snap({ agents: [ag("t1", "b", "done")], turns: { t1: 1 } }), 1000);
  assert.deepEqual(hotCards(s, []), []);
  const gone = snap({ spaces: [{ id: "a" }], agents: [ag("t2", "a", "idle")] });
  s = observe(s, gone, 2000);
  assert.ok(s.done.t1); assert.ok(s.seen.t1); assert.ok(s.created.b);
  assert.equal(s.gone.t1, 2000);
  assert.equal(s.gone.b, 2000);
  s = observe(s, gone, 2000 + STALE + 1);
  assert.equal(s.done.t1, undefined);
  assert.equal(s.seen.t1, undefined);
  assert.equal(s.created.b, undefined);
  assert.equal(s.gone.t1, undefined);
  assert.equal(s.gone.b, undefined);
});
test("an empty agents list with spaces present marks nothing gone and drops nothing", () => {
  const s = observe(initial(), snap({ agents: [ag("t1", "b", "done")], turns: { t1: 1 } }), 1000);
  assert.equal(observe(s, snap({ agents: [] }), 1000 + STALE + 1), s);
});
test("coming back clears gone", () => {
  let s = observe(initial(), snap(), 1000);
  s = observe(s, snap({ spaces: [{ id: "a" }] }), 2000);
  assert.equal(s.gone.b, 2000);
  s = observe(s, snap(), 3000);
  assert.equal(s.gone.b, undefined);
  assert.equal(s.created.b, 1000);
});
test("status age: done and idle count as one", () => {
  let s = observe(initial(), snap({ agents: [ag("t1", "b", "done")], turns: { t1: 1 } }), 1000);
  s = observe(s, snap({ agents: [ag("t1", "b", "idle")], turns: { t1: 1 } }), 5000);
  assert.equal(s.seen.t1.at, 1000);
  assert.equal(s.seen.t1.status, "idle");
});
test("orderSpaces and ageOf follow the sort", () => {
  let s = { ...initial(), created: { a: 100, b: 200, c: 300 }, touched: { a: 900 } };
  const sp = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(orderSpaces(sp, s).map((x) => x.id), ["a", "c", "b"]); // touched, else created
  assert.equal(ageOf(s, "a", 1000), 100);
  assert.equal(ageOf(s, "b", 1000), 800);
  s = setSort(s, "created");
  assert.deepEqual(orderSpaces(sp, s).map((x) => x.id), ["c", "b", "a"]);
  assert.equal(ageOf(s, "a", 1000), 900);
  assert.equal(setSort(s, "bogus").sort, "created");
});
test("hotCards: blocked above done, newest first, one card per agent", () => {
  const s = { ...initial(), seen: { t1: { status: "blocked", turn: 1, at: 50 }, t2: { status: "blocked", turn: 1, at: 70 } },
    done: { t3: { at: 90, turn: 1 }, t4: { at: 95, turn: 1 }, t1: { at: 10, turn: 0 } } };
  const list = [ag("t1", "a", "blocked"), ag("t2", "a", "blocked"), ag("t3", "b", "idle"), ag("t4", "b", "done")];
  assert.deepEqual(hotCards(s, list), [
    { address: "t2", kind: "blocked", at: 70 }, { address: "t1", kind: "blocked", at: 50 },
    { address: "t4", kind: "done", at: 95 }, { address: "t3", kind: "done", at: 90 }]);
});
test("toggle flips a flag", () => {
  let s = toggle(initial(), "idleOpen", "a");
  assert.equal(s.idleOpen.a, true);
  assert.equal(toggle(s, "idleOpen", "a").idleOpen.a, undefined);
});

test("softRemove adds to removed; restore removes", () => {
  let s = softRemove(initial(), "a", 5000);
  assert.equal(s.removed.a, 5000);
  s = restore(s, "a");
  assert.equal(s.removed.a, undefined);
  assert.equal(restore(s, "z"), s);
});
test("softRemove of the shown space clears shown", () => {
  const s = softRemove({ ...initial(), shown: "a" }, "a", 5000);
  assert.equal(s.shown, null);
  assert.equal(s.removed.a, 5000);
});
test("observe auto-restores a removed space when it becomes shown", () => {
  let s = observe(initial(), snap(), 1000);
  s = softRemove(s, "a", 2000);
  assert.ok(s.removed.a);
  s = observe(s, snap({ shown: "a" }), 3000);
  assert.equal(s.removed.a, undefined);
});
test("observe auto-restores a removed space when an agent's turn rises", () => {
  let s = observe(initial(), snap({ agents: [ag("t1", "a", "idle")], turns: { t1: 1 } }), 1000);
  s = softRemove(s, "a", 2000);
  s = observe(s, snap({ agents: [ag("t1", "a", "working")], turns: { t1: 2 } }), 3000);
  assert.equal(s.removed.a, undefined);
});
test("observe auto-restores a removed space when an agent's status changes", () => {
  let s = observe(initial(), snap({ agents: [ag("t1", "a", "idle")], turns: { t1: 1 } }), 1000);
  s = softRemove(s, "a", 2000);
  s = observe(s, snap({ agents: [ag("t1", "a", "working")], turns: { t1: 1 } }), 3000);
  assert.equal(s.removed.a, undefined);
});
test("observe cleans removed entries for spaces gone past STALE", () => {
  let s = observe(initial(), snap(), 1000);
  s = softRemove(s, "b", 2000);
  s = observe(s, snap({ spaces: [{ id: "a" }] }), 3000);
  assert.equal(s.removed.b, 2000); // still present — grace period
  s = observe(s, snap({ spaces: [{ id: "a" }] }), 3000 + STALE + 1);
  assert.equal(s.removed.b, undefined); // gone past STALE
});
test("expiredRemovals returns IDs past 7 days", () => {
  const s = { ...initial(), removed: { a: 1000, b: 5000 } };
  assert.deepEqual(expiredRemovals(s, 1000 + EXPIRY - 1), []);
  assert.deepEqual(expiredRemovals(s, 1000 + EXPIRY + 1), ["a"]);
  assert.deepEqual(expiredRemovals(s, 5000 + EXPIRY + 1).sort(), ["a", "b"]);
});
test("splitSpaces separates active from removed", () => {
  const sp = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const s = { ...initial(), created: { a: 100, b: 200, c: 300 }, removed: { b: 9000 } };
  const { active, removed } = splitSpaces(sp, s);
  assert.deepEqual(active.map((x) => x.id), ["c", "a"]);
  assert.deepEqual(removed.map((x) => x.id), ["b"]);
});
test("orderSpaces excludes removed spaces", () => {
  const sp = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const s = { ...initial(), created: { a: 100, b: 200, c: 300 }, removed: { b: 9000 } };
  assert.deepEqual(orderSpaces(sp, s).map((x) => x.id), ["c", "a"]);
});
