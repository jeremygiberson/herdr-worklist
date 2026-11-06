import test from "node:test";
import assert from "node:assert/strict";
import { agentLabel, listAgents, subAgents, IDLE_SHOWN } from "../mods/worklist/agents.js";

const prog = { name: "Claude Code", key: "claude" };
test("agentLabel", () => {
  assert.equal(agentLabel({ title: "✳ Sidebar redesign", program: prog }, { name: "fix login", named: true }), "fix login");
  assert.equal(agentLabel({ title: "✳ Sidebar redesign", program: prog }, { name: "2", named: false }), "Sidebar redesign");
  assert.equal(agentLabel({ title: "~/gitprojects/x", program: prog }, { name: "2", named: false }), "Claude Code");
  assert.equal(agentLabel({ title: "j@host: ~", program: prog }, undefined), "Claude Code");
  assert.equal(agentLabel({ title: "claude", program: prog }, undefined), "Claude Code");
  assert.equal(agentLabel({ title: "", program: prog }, undefined), "Claude Code");
  assert.equal(agentLabel({ title: "✳ Sidebar redesign", program: prog }, { name: "Claude Code", named: true }), "Sidebar redesign");
  assert.equal(agentLabel({ title: "~/x", program: prog }, { name: "Claude Code", named: true }), "Claude Code");
  assert.equal(agentLabel({ title: "✳ Sidebar redesign", program: prog }, { name: "terminal", named: true }), "Sidebar redesign");
  assert.equal(agentLabel({ title: "✳ Sidebar redesign", program: prog }, { name: "Terminal ", named: true }), "Sidebar redesign");
  assert.equal(agentLabel({ title: "", program: prog }, { name: "shell", named: true }), "Claude Code");
});
test("listAgents keeps live ones and two idle, in the given order", () => {
  const a = (address, status) => ({ address, status });
  const all = [a("t1", "idle"), a("t2", "working"), a("t3", "idle"), a("t4", "idle"), a("t5", "blocked"), a("t6", "idle"), a("t7", "idle")];
  const seen = { t1: { at: 10 }, t3: { at: 50 }, t4: { at: 40 }, t6: { at: 5 }, t7: { at: 1 } };
  const r = listAgents(all, { focused: "t7", done: { t6: {} }, seen, open: false });
  assert.equal(IDLE_SHOWN, 2);
  assert.deepEqual(r.shown.map((x) => x.address), ["t2", "t3", "t4", "t5", "t6", "t7"]);
  assert.equal(r.hidden, 1);
  const open = listAgents(all, { focused: null, done: {}, seen, open: true });
  assert.equal(open.shown.length, 7);
  assert.equal(open.hidden, 0);
  assert.deepEqual(listAgents([], { focused: null, done: {}, seen: {}, open: false }), { shown: [], hidden: 0 });
});
test("subAgents: live descendants, depth first", () => {
  const ts = [{ address: "t1" }, { address: "t2", parent: "t1", state: "live" }, { address: "t3", parent: "t2", state: "live" },
    { address: "t4", parent: "t1", state: "exited" }, { address: "t5", parent: "t1", state: "live" }];
  assert.deepEqual(subAgents(ts, "t1").map((t) => t.address), ["t2", "t3", "t5"]);
  assert.deepEqual(subAgents(ts, "t9"), []);
});
