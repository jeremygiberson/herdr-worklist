import test from "node:test";
import assert from "node:assert/strict";
import { trimBranch, spaceTitle, projectName, projectColor, duration, PALETTE } from "../mods/worklist/naming.js";

test("trimBranch drops the name segment and the story prefix", () => {
  assert.equal(trimBranch("jeremygiberson/sc-36522/aci-short-circuit-sc-31381-copies-the-carrier-fr"), "36522/aci-short-circuit-sc-31381-copies-the-carrier-fr");
  assert.equal(trimBranch("jeremy-giberson/2026-11-04-095021"), "2026-11-04-095021");
  assert.equal(trimBranch("pointed-slice-f015bc2d"), "pointed-slice-f015bc2d");
  assert.equal(trimBranch("sc-123/foo"), "123/foo");            // steps apply independently
  assert.equal(trimBranch("jeremygiberson/SC-9/x"), "9/x");
  assert.equal(trimBranch("feature/sc-77/x"), "feature/sc-77/x"); // only the first remaining segment
  assert.equal(trimBranch("alice/sc-5/x", ["alice"]), "5/x");
});
test("odd branches", () => {
  assert.equal(trimBranch("jeremygiberson"), "jeremygiberson");   // nothing left after the prefix: keep it
  assert.equal(trimBranch("jeremygiberson/"), "jeremygiberson/");
  assert.equal(trimBranch("sc-12"), "12");
  assert.equal(trimBranch("sc-abc/x"), "sc-abc/x");               // not a story id
  const t = spaceTitle({ name: "vizion-api", named: false, branch: null }, "vizion");
  assert.deepEqual(t, { text: "vizion-api", dim: null, tooltip: "vizion-api" });
  assert.notEqual(spaceTitle({ name: "", named: false, branch: "" }, "p").text, "");
});
test("spaceTitle", () => {
  const b = "jeremygiberson/sc-36522/aci-short";
  assert.deepEqual(spaceTitle({ name: "vizion · x", named: false, branch: b }, "vizion"), { text: "36522/aci-short", dim: null, tooltip: b });
  assert.deepEqual(spaceTitle({ name: "herdr projects mod", named: true, branch: b }, "vizion"), { text: "herdr projects mod", dim: null, tooltip: b });
  assert.deepEqual(spaceTitle({ name: "herdr projects mod", named: true, branch: null }, "~"), { text: "herdr projects mod", dim: null, tooltip: "herdr projects mod" });
  assert.deepEqual(spaceTitle({ name: "vizion", named: false, branch: "main" }, "vizion"), { text: "vizion", dim: "main", tooltip: "main" });
  assert.deepEqual(spaceTitle({ name: "x", named: false, branch: "master" }, "api"), { text: "api", dim: "master", tooltip: "master" });
});
test("projectName", () => {
  assert.equal(projectName("/Users/j/gitprojects/vizion/.git", "/Users/j/.herdr/worktrees/vizion/a/b/vizion-api", "/Users/j"), "vizion");
  assert.equal(projectName("/srv/repos/thing.git", "/srv/work", "/Users/j"), "thing");
  assert.equal(projectName(null, "/Users/j", "/Users/j"), "~");
  assert.equal(projectName(null, "", "/Users/j"), "~");
  assert.equal(projectName(null, "/Users/j/notes/", "/Users/j"), "notes");
});
test("projectColor is stable and from the palette", () => {
  assert.equal(PALETTE.length, 8);
  assert.equal(projectColor("vizion"), projectColor("vizion"));
  assert.ok(PALETTE.includes(projectColor("vizion")));
  assert.ok(PALETTE.includes(projectColor("")));
});
test("duration", () => {
  assert.equal(duration(0), "now");
  assert.equal(duration(59_000), "now");
  assert.equal(duration(60_000), "1m");
  assert.equal(duration(59 * 60_000), "59m");
  assert.equal(duration(3 * 3_600_000), "3h");
  assert.equal(duration(49 * 3_600_000), "2d");
  assert.equal(duration(-5), "now");
});

test("spaceTitle: a name made from the branch counts as not named", () => {
  const b = "jeremygiberson/sc-36522/aci-short";
  assert.deepEqual(spaceTitle({ name: "vizion \u00b7 jeremygiberson/sc-36522/aci-short", named: true, branch: b }, "vizion"), { text: "36522/aci-short", dim: null, tooltip: b });
  assert.equal(spaceTitle({ name: b, named: true, branch: b }, "vizion").text, "36522/aci-short");
  const d = spaceTitle({ name: "2026-11-03-155303", named: true, branch: "jeremy-giberson/2026-11-03-155303" }, "vizion");
  assert.equal(d.text, "2026-11-03-155303");
  assert.equal(d.tooltip, "jeremy-giberson/2026-11-03-155303");
  assert.equal(spaceTitle({ name: "36522/aci-short", named: true, branch: b }, "vizion").text, "36522/aci-short");
  assert.deepEqual(spaceTitle({ name: "vizion \u00b7 main", named: true, branch: "main" }, "vizion"), { text: "vizion", dim: "main", tooltip: "main" });
  assert.equal(spaceTitle({ name: "herdr projects mod", named: true, branch: "jeremygiberson/sc-1/x" }, "vizion").text, "herdr projects mod");
});
