# Worklist Phase 1 (List and Hot List) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Spaces and Agents blocks in Jeremy's Herdr sidebar with one `worklist` mod: a "Needs you" hot list on top, then every space newest first with its agents folded underneath.

**Architecture:** All decisions live in four pure modules with no Herdr imports (`naming.js`, `state.js`, `agents.js`, `store.js`), tested with `node --test`. `main.js` is a thin Herdr `View`: on each render it turns Herdr's live data into a snapshot, feeds it to one reducer (`observe`), and draws the result with helpers in `ui.js`. State is one JSON file under `~/.config/herdr-app/data/`.

**Tech Stack:** Herdr app mod (JavaScript describing native GPUI elements via `gpui-kit` / `gpui-base` / `herdr`), Node's built-in test runner, git.

**Spec:** `docs/superpowers/specs/2026-11-06-worklist-design.md` (look: `docs/superpowers/specs/2026-11-06-worklist-mockup.html`, open it in a browser). This plan covers step 1 of the spec's "Suggested order of work". Soft remove, Claude Code details (model, effort, context, "Asks", status text) and worktree cleanup get their own plans after this lands.

## Global Constraints

- Platform reference: `~/.config/herdr-app/AGENTS.md`, `~/.config/herdr-app/herdr.d.ts`, `~/.config/herdr-app/gpui-kit.d.ts`. Worked examples: `~/.config/herdr-app/mods/spaces/main.js`, `~/.config/herdr-app/mods/agents/main.js`. Read them; never edit anything Herdr ships.
- Repo: `~/gitprojects/herdr-worklist`. Mod folder: `mods/worklist`. Installed as a **copy** at `~/.config/herdr-app/mods/worklist` (a symlink leaves SVG icons blank).
- In the installed folder `mod.json` must exist before any other file (Herdr docks a stray 320px block for a folder it first sees without one).
- Mods cannot import from outside their own folder. Pure modules import nothing from `herdr`, `gpui-kit` or `gpui-base`.
- Tests: `node --test test/*.test.mjs` (a bare `node --test test/` fails on this Node).
- Check: `cd ~/.config/herdr-app && herdr-app check mods/worklist` must pass, and `herdr-app status` must show `"errors": []`.
- Never poll Herdr's live data (`spaces()`, `agents()`, `panes()`, `terminals()`, `focused()`); render re-runs when they change. Animate natively (`.spin(900)`), never with a timer.
- Every colour comes from `theme()` except the project palette. Done uses `t.ansi2` (green, as in the approved mockup), Blocked `t.blocked`, working `t.working`.
- No rounded corners on hot cards, their status blocks, or the selected title row. Project bar is 1px.
- Constants in one obvious place: `NAME_PREFIXES = ["jeremygiberson", "jeremy-giberson"]`, `IDLE_SHOWN = 2`.
- Every change under `~/.config/herdr-app` is recorded in `~/.config/herdr-app/CUSTOMIZATIONS.md` in the same task.
- Work on branch `phase-1-list`; commit after each task.

## Review Focus

Conditions the spec implies that are most likely to bite, each pinned by a test in the task named:

1. **Herdr's lists are empty for a moment after start.** `spaces()` and `agents()` come back empty right after launch; that must not wipe touched/created times or Done cards. (Task 2: "an empty snapshot keeps everything".)
2. **A Done card dismissed while Herdr still says `done`** must not come back on the next render or after a restart. (Task 2: "dismissed stays dismissed while status is still done".)
3. **A corrupt or hand-edited state file** must load as defaults, not crash the sidebar. (Task 4: "junk loads as initial state".)
4. **Odd branches:** no branch (detached HEAD), a branch that is only the name prefix, `SC-` in capitals, a trailing slash. The title is never empty. (Task 1: "odd branches".)
5. **State loaded late.** The file is read asynchronously; rendering before it arrives must not save a blank state over the real one. (Task 5, step 2: the `loaded` guard, verified by the restart check in Task 7.)

---

## File Structure

```
mods/worklist/
  mod.json     where it appears: nowhere by itself; overlay size for previews
  naming.js    pure: branch -> title, project name, project colour, durations
  state.js     pure: the reducer (created/touched times, Done cards, status stamps), sorting, hot cards
  agents.js    pure: agent labels, which agents a space lists, sub-agents
  store.js     pure: state file path, normalize, serialize, load (reader injected)
  ui.js        drawing helpers: marks, title row, agent row, sub row, hot card, header, rail
  main.js      the View: snapshot -> observe -> draw; project lookup; saving
  icons/       spinner.svg, plus.svg, fork.svg (own copies; never reference another mod's files)
bin/install.sh copies mods/worklist into ~/.config/herdr-app/mods/worklist, mod.json first
test/          naming.test.mjs, state.test.mjs, agents.test.mjs, store.test.mjs
```

---

### Task 1: Repo and naming rules

**Files:**
- Create: `.gitignore`, `README.md`, `mods/worklist/mod.json`, `mods/worklist/naming.js`
- Test: `test/naming.test.mjs`

**Interfaces:**
- Produces (`mods/worklist/naming.js`):
  - `NAME_PREFIXES: string[]`, `DEFAULT_BRANCHES = ["main", "master"]`, `PALETTE: string[]` (8 `#rrggbb`)
  - `trimBranch(branch: string, prefixes?: string[]): string`
  - `spaceTitle(space: { name: string, named: boolean, branch: string | null }, project: string): { text: string, dim: string | null, tooltip: string }`
  - `projectName(commonDir: string | null, folder: string, home: string): string`
  - `projectColor(name: string): string`
  - `duration(ms: number): string`

- [ ] **Step 1: Start the repo**

```bash
cd ~/gitprojects/herdr-worklist
git init -b main
printf 'node_modules\n.superpowers/\nmods/*/gpui-kit.d.ts\nmods/*/herdr.d.ts\nmods/*/jsconfig.json\n' > .gitignore
git add .gitignore docs && git commit -m "docs: worklist design, mockup and phase 1 plan"
git switch -c phase-1-list
mkdir -p mods/worklist/icons test bin
```

Then create `mods/worklist/mod.json` **before anything else in that folder**:

```json
{ "place": "none", "title": "Worklist", "overlay": { "kind": "popup", "width": 276, "height": 0.9 } }
```

`README.md`: three short paragraphs: what it is (first paragraph of the spec), `node --test test/*.test.mjs`, `bin/install.sh`.

- [ ] **Step 2: Write the failing tests** in `test/naming.test.mjs`

```js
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
```

- [ ] **Step 3: Run to see them fail**

Run: `node --test test/*.test.mjs` — Expected: FAIL, cannot find module `naming.js`.

- [ ] **Step 4: Implement `naming.js`**

- `trimBranch`: split on `/`; drop the first segment when it is in `prefixes` **and** something non-empty follows; then if the first remaining segment matches `/^sc-(\d+)$/i`, replace it with the digits.
- `spaceTitle`: `named` → `text = name`. Else no branch → `text = name`. Else branch in `DEFAULT_BRANCHES` → `text = project`, `dim = branch`. Else `text = trimBranch(branch)`. `tooltip = branch || name`. If `text` ends up empty, use `project`.
- `projectName`: `commonDir` ending `/.git` → last segment of its parent; other `commonDir` → last segment without a trailing `.git`; `null` → `"~"` when `folder` is empty or equals `home`, else the folder's last segment (ignore trailing slashes).
- `PALETTE`: `["#5b8def", "#8b7cf6", "#22a99a", "#e3814f", "#3fae6a", "#d9649a", "#c9a227", "#4fb3d9"]`. `projectColor`: a simple string hash (sum of `charCode * 31^i`, unsigned) modulo 8.
- `duration`: under one minute (or negative) `"now"`, then `Nm`, `Nh`, `Nd`, floored.

- [ ] **Step 5: Run to see them pass**

Run: `node --test test/*.test.mjs` — Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: repo scaffold and naming rules"
```

---

### Task 2: The state reducer

**Files:**
- Create: `mods/worklist/state.js`
- Test: `test/state.test.mjs`

**Interfaces:**
- Produces (`mods/worklist/state.js`):
  - `State = { v: 1, sort: "touched" | "created", created: Record<spaceId, ms>, touched: Record<spaceId, ms>, shown: spaceId | null, seen: Record<address, { status: string, turn: number, at: ms }>, done: Record<address, { at: ms, turn: number }>, idleOpen: Record<spaceId, true>, subsShut: Record<address, true> }`
  - `Snap = { spaces: { id: string }[], agents: { address: string, space: string, status: "working" | "blocked" | "done" | "idle" }[], turns: Record<address, number>, shown: string | null, born?: Record<spaceId, ms> }`
  - `initial(): State`
  - `observe(state: State, snap: Snap, now: ms): State` — returns the **same object** when nothing changed
  - `dismiss(state, address): State`, `setSort(state, sort): State`, `toggle(state, key: "idleOpen" | "subsShut", id): State`
  - `orderSpaces<T extends { id: string }>(spaces: T[], state: State): T[]`
  - `ageOf(state: State, spaceId: string, now: ms): number`
  - `hotCards(state: State, agents: Snap["agents"]): { address: string, kind: "blocked" | "done", at: ms }[]`
  - `STALE = 30 * 86_400_000`

- [ ] **Step 1: Write the failing tests** in `test/state.test.mjs`

```js
import test from "node:test";
import assert from "node:assert/strict";
import { initial, observe, dismiss, setSort, toggle, orderSpaces, ageOf, hotCards, STALE } from "../mods/worklist/state.js";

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
  s = observe(s, snap({ spaces: [{ id: "a" }], agents: [] }), 1000 + STALE + 1);
  assert.equal(s.done.t1, undefined);
  assert.equal(s.seen.t1, undefined);
  assert.equal(s.created.b, undefined);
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
```

- [ ] **Step 2: Run to see them fail**

Run: `node --test test/*.test.mjs` — Expected: FAIL, cannot find module `state.js`.

- [ ] **Step 3: Implement `state.js`**

`observe` rules, in order; build changes copy-on-write and return the input object if no field changed:

1. If `snap.spaces` is empty, return `state` unchanged (Herdr's lists are empty right after start).
2. Spaces: any id without `created` gets `snap.born?.[id] ?? now`.
3. Shown: when `snap.shown` is set and differs from `state.shown`, set `shown` and `touched[snap.shown] = now`.
4. Each agent, with `prev = seen[address]` and `turn = snap.turns[address] ?? prev?.turn ?? 0`:
   - `prev` exists and `turn > prev.turn` → `touched[agent.space] = now`, delete `done[address]`.
   - status is `done` and `prev?.status !== "done"` → `done[address] = { at: now, turn }`.
   - status is `working` → delete `done[address]`.
   - `seen[address] = { status, turn, at }` where `at` is `now` only if the status changed with `done` and `idle` treated as the same status (else keep `prev.at`).
5. Pruning: for `created`, `touched`, `idleOpen` (by space id) and `seen`, `done`, `subsShut` (by address), drop an entry only when its id is absent from the snapshot **and** its newest timestamp (`touched ?? created` for spaces; `seen.at`, else `done.at`, for agents; flags follow their id) is older than `now - STALE`.

`hotCards`: only agents in the list given. An agent whose status is `blocked` gets a `blocked` card with `at = seen[address]?.at ?? 0` and no Done card. Others with a `done` entry get a `done` card. Blocked first, then done, each newest first.

`orderSpaces`: sort key `touched[id] ?? created[id] ?? 0` under `touched`, `created[id] ?? 0` under `created`; descending; ties keep input order. `ageOf` is `now` minus that key. `setSort` ignores unknown values.

- [ ] **Step 4: Run to see them pass**

Run: `node --test test/*.test.mjs` — Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: state reducer for recency, Done cards and hot list"
```

---

### Task 3: Which agents a space lists

**Files:**
- Create: `mods/worklist/agents.js`
- Test: `test/agents.test.mjs`

**Interfaces:**
- Consumes: `State["seen"]`, `State["done"]` from Task 2.
- Produces (`mods/worklist/agents.js`):
  - `IDLE_SHOWN = 2`
  - `agentLabel(agent: { title: string, program: { name: string, key: string } }, tab: { name: string, named: boolean } | undefined): string`
  - `listAgents<A extends { address: string, status: string }>(agents: A[], ctx: { focused: string | null, done: Record<string, unknown>, seen: Record<string, { at: number }>, open: boolean }): { shown: A[], hidden: number }`
  - `subAgents(terminals: { address: string, parent?: string | null, state?: string }[], address: string): typeof terminals` (live descendants, depth first)

- [ ] **Step 1: Write the failing tests** in `test/agents.test.mjs`

```js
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
```

- [ ] **Step 2: Run to see them fail**

Run: `node --test test/*.test.mjs` — Expected: FAIL, cannot find module `agents.js`.

- [ ] **Step 3: Implement `agents.js`**

- `agentLabel`: a hand-named tab wins. Otherwise the terminal title with leading non-letter/non-digit characters stripped, provided it is "telling" the way the shipped `agents` mod's `title()` judges it (not empty, not the program's name or key, not a path starting `~` or `/` or a drive letter, no `@`). Otherwise the program's name.
- `listAgents`: always shown: status `working` or `blocked`, an address in `ctx.done`, or `ctx.focused`. Of the remaining (idle) agents, the `IDLE_SHOWN` with the highest `seen[address].at` are shown; when `ctx.open`, all are. Output keeps the input order. `hidden` is the count left out.

- [ ] **Step 4: Run to see them pass**

Run: `node --test test/*.test.mjs` — Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: agent labels, idle folding and sub-agents"
```

---

### Task 4: The state file

**Files:**
- Create: `mods/worklist/store.js`
- Test: `test/store.test.mjs`

**Interfaces:**
- Consumes: `initial()` from `state.js`.
- Produces (`mods/worklist/store.js`):
  - `FILE = "data/worklist.json"` (relative to the app home)
  - `normalize(raw: unknown): State`
  - `serialize(state: State): string` (pretty JSON, trailing newline)
  - `load(read: (relativePath: string) => Promise<string | null>): Promise<State>`

- [ ] **Step 1: Write the failing tests** in `test/store.test.mjs`

```js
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
    idleOpen: { a: true, b: "yes" }, subsShut: { t1: true } });
  assert.deepEqual(s, { v: 1, sort: "created", created: { a: 5 }, touched: { a: 9 }, shown: "a",
    seen: { t1: { status: "idle", turn: 2, at: 3 } }, done: { t1: { at: 3, turn: 2 } }, idleOpen: { a: true }, subsShut: { t1: true } });
});
test("round trip", async () => {
  const s = { ...initial(), sort: "created", created: { a: 1 } };
  assert.equal(FILE, "data/worklist.json");
  assert.deepEqual(await load(async (p) => (p === FILE ? serialize(s) : null)), s);
  assert.ok(serialize(s).endsWith("\n"));
});
```

- [ ] **Step 2: Run to see them fail**

Run: `node --test test/*.test.mjs` — Expected: FAIL, cannot find module `store.js`.

- [ ] **Step 3: Implement `store.js`**

`normalize` returns `initial()` unless `raw` is a plain object with `v === 1`; then it copies each known field only where every value has the right type (numbers finite), dropping anything else. `load` never throws.

- [ ] **Step 4: Run to see them pass**

Run: `node --test test/*.test.mjs` — Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: state file load and save"
```

---

### Task 5: The space list on screen

**Files:**
- Create: `mods/worklist/main.js`, `mods/worklist/ui.js`, `mods/worklist/icons/spinner.svg`, `mods/worklist/icons/plus.svg`, `mods/worklist/icons/fork.svg`, `bin/install.sh`

**Interfaces:**
- Consumes: everything Tasks 1–4 produce, by the names in their Interfaces blocks.
- Produces (`mods/worklist/ui.js`), each returning a GPUI element and taking `t = theme()` first:
  - `mark(t, status)`, `header(t, { sort, onSort })`, `titleRow(t, row)`, `agentRow(t, row)`, `subRow(t, row)`, `moreIdle(t, { count, open, onToggle, color })`, `rail(t, rows, hotCount)`
- Produces (`mods/worklist/main.js`): `export default class Worklist extends View` with fields `state`, `loaded`, `dirty`, `over`, `size`, `proj`; and method `rows()` returning the ordered spaces with `{ space, title, project, color, age, agents: { shown, hidden }, subs }` (Task 6 reuses it).

- [ ] **Step 1: Icons and the installer**

Copy `~/.config/herdr-app/mods/workspace-chrome/spinner.svg` and `plus.svg` into `mods/worklist/icons/`. Draw `fork.svg` (a 16×16 two-branch fork glyph, `stroke="currentColor"`, no fill). `bin/install.sh`:

```sh
#!/bin/sh
# Copies the mod into Herdr's folder. mod.json goes first: Herdr docks a stray
# block for a mod folder it first sees without one.
set -e
src="$(cd "$(dirname "$0")/.." && pwd)/mods/worklist"
dest="$HOME/.config/herdr-app/mods/worklist"
mkdir -p "$dest"
cp "$src/mod.json" "$dest/mod.json"
rsync -a --delete --exclude jsconfig.json --exclude '*.d.ts' "$src/" "$dest/"
```

`chmod +x bin/install.sh`.

- [ ] **Step 2: `main.js`: data in, state out**

`init(_props, cx)`:
- `this.state = initial(); this.loaded = false; this.dirty = false; this.over = false; this.size = null; this.proj = {}; this.lastText = null;`
- `cx.spawn`: read `` `${appHome()}/${FILE}` `` with `readTextFile`, `this.state = await load(...)`, keep the raw text in `this.lastText`, set `this.loaded = true`, `cx.notify()`.
- `cx.timer.every(2000, (cx) => this.tick(cx))`: (a) when `this.dirty && this.loaded`, write `serialize(this.state)` with `writeTextFile(path, text, this.lastText)` and update `this.lastText` (read the comment above `writeTextFile` in `herdr.d.ts` for what `expected` means; `~/gitprojects/herdr-shortcut/mods/shortcut/config.js` is a working example of a mod saving a file under `data/`); (b) look up projects for any place not yet in `this.proj`.
- `cx.timer.every(30000, (cx) => cx.notify())` so ages advance.
- Optional `async close()`: one last save when dirty.

`render()` first builds the snapshot and runs the reducer, **only when `this.loaded`** (rendering before the file arrives must never mark the blank state dirty):

```js
const sp = spaces(), ag = agents(), ts = terminals(), f = focused();
const turns = Object.fromEntries(ts.filter((x) => typeof x.turn === "number").map((x) => [x.address, x.turn]));
const next = observe(this.state, { spaces: sp, agents: ag, turns, shown: f?.space ?? null, born: this.born }, Date.now());
if (next !== this.state) { this.state = next; this.dirty = true; }
```

`this.born`: for spaces with no `created` entry yet, the oldest `created_ms` of their terminals. `terminals()` does not carry it; get it once per unseen space in `tick` with `hc(["get", address, "--json"])` (the JSON has `created_ms`) and store it in `this.born[spaceId]`. Until it arrives the reducer uses `now`, which is correct for a space just made; so on the very first run only, wait for the lookups before the first `observe` (a `this.backfilled` flag).

Project lookup (`tick`): a space's place is its first terminal's live folder, else `space.folder` (the shipped `spaces` mod's `place()`); key it by machine and place. For an unknown key run `exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on: space.machine })`; exit code 0 gives the common dir, anything else `null`; store `projectName(commonDir, place, home())`. Wrap in `try`: a machine that can't be reached leaves the key unset so it is asked again later, and the row falls back to `projectName(null, place, home())`. `cx.notify()` when anything arrived.

`rows()`: `orderSpaces(sp, state)` mapped to the row shape in Interfaces, using `spaceTitle`, `projectColor`, `ageOf`, `listAgents` (agents of that space in `agents()` order; `focused: f?.agent`, `open: !!state.idleOpen[id]`), `agentLabel` (tab from `space.tabs`), and `subAgents(ts, address)` unless `state.subsShut[address]`.

Also call `setAgentOrder` with the shown agents' addresses in displayed order.

- [ ] **Step 3: `ui.js` and the list, matching the mockup**

Open `docs/superpowers/specs/2026-11-06-worklist-mockup.html` in a browser and match it. Fixed points:

- Root: `v_flex().id("worklist").size_full().min_h(0).bg(t.chrome).text_size(13)` with `.on_hover((on, cx) => { this.over = on; cx.notify(); })` and `.on_size_change(...)` storing `this.size`.
- Narrower than 160px (the shipped mods' `narrow()`: the layout node `sidebar`'s `size.px`): draw `rail(...)` instead: one 26px row per space, its status mark in the space's most urgent status colour, click selects the space.
- Header: `SPACES` (11px, semibold, `t.dim`), then at the right a chip reading `↓ touched` or `↓ created` (click: `setSort` to the other; mark dirty), then a 26px `+` button running `space.new` like the shipped Spaces header.
- One group per row from `rows()`, 5px apart, in a scroll region (`flex_1().min_h(0).overflow_y_scrollbar()`):
  - Title row, 28px, `.relative()`: 1px left border in the project colour; title in the terminal font (`settings().font_family`), semibold, `.truncate()`, `.tooltip(title.tooltip)`; `title.dim` after it in `t.dim`; a machine tag (`space.machine`, 10px, `t.dim`) when not local; the age (`duration(age)`, 11px, `t.dim`) at the right. The shown space has `bg(t.selected)`; others `hover` to `t.hover`. No rounding.
  - Project chip: only when `this.over`. Absolutely positioned over the right end of the title, left of the age: project name, 11px semibold, in the project colour on that colour at 20% (`color + "33"`), with the row's own background behind it so the title text doesn't show through.
  - Left click: `run("space.select", { id })`. Right click: the shipped space menu, exactly as the shipped `spaces` mod opens it: `openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260, props: { tab: "space", target: { id } } })`.
  - Under it, a container with a 1px left border in the project colour at 30% (`color + "4d"`), holding the agent rows.
- Agent row: line 1 is `mark(t, status)`, the label (`t.muted` when idle), the age since `state.seen[address].at`; line 2 (11px, `t.dim`) is the program's icon (the shipped `agents` mod's `icon()` helper shows how to draw `program.icon`) and `program.name`, and at the right a count chip `⑂ n` when it has sub-agents (click toggles `subsShut`; stop the click from reaching the row). Click: `run("pane.focus", { pane: agent.pane })`.
- `mark`: working is `svg("mods/worklist/icons/spinner.svg").size(12).text_color(t.working).spin(900)`; blocked a 7px dot in `t.blocked`; an agent with a Done card, or status `done`, a 7px dot in `t.ansi2`; idle a 7px ring in `t.dim`.
- Sub row, 22px, on a 1.5px rail in `t.border`: mark, fork icon, the terminal's `name || template || program.name || address` in `t.muted`. Click: `run("terminal.peek", { terminal: address })`.
- `N more idle ▾` line (11px, `t.dim`) when `hidden > 0`, and `Show fewer ▴` when open with more than `IDLE_SHOWN` idle; click toggles `idleOpen`.

Give every clickable element a unique `.id(...)` (`sp-<id>`, `ag-<address>`, `sub-<address>`, …).

- [ ] **Step 4: Check and look**

```bash
cd ~/gitprojects/herdr-worklist && node --test test/*.test.mjs && bin/install.sh
cd ~/.config/herdr-app && herdr-app check mods/worklist && herdr-app status
herdr-app do mod.open '{"name":"worklist"}' && herdr-app shot /tmp/worklist-list.png && herdr-app do mod.open '{"name":"worklist"}'
```

Expected: tests pass; check exits 0; `"errors": []`; the screenshot (read it; if it is a stale frame without the popup, take it again) shows the spaces newest first, titled by trimmed branch, with a 1px coloured bar and agents underneath. The live sidebar is untouched.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: the space list with agents folded in"
```

---

### Task 6: The hot list on screen

**Files:**
- Modify: `mods/worklist/main.js`, `mods/worklist/ui.js`

**Interfaces:**
- Consumes: `hotCards`, `dismiss` (Task 2); `rows()` and `this.size` (Task 5).
- Produces (`ui.js`): `hotSection(t, cards, { over, maxHeight })`, `hotCard(t, card)` where `card = { address, kind, at, title, project, color, label, pane, onOpen, onDismiss }`.

- [ ] **Step 1: Build the cards**

In `render`, `hotCards(this.state, ag)` joined with each agent's row data (its space's title, project and colour; its label and pane). Draw the section above the Spaces header, and not at all when there are no cards.

- Heading: `NEEDS YOU · n`, 11px semibold in `t.blocked`, followed by a 1px rule in `t.blocked` at 35%.
- Card: square, 1px border in the severity colour at 35% (`+ "59"`), brighter on hover (`+ "99"`), background `t.surface`, 7px gap between cards. Severity colour: `t.blocked` for `blocked`, `t.ansi2` for `done`.
  - Line 1, `.relative()`: the space's title (terminal font, bold, truncated, tooltip as in the list) and the card's age (`duration(now - at)`) at the right; the project chip over the title's end when `over`, exactly as in the list.
  - Line 2: program icon, the agent's label.
  - Status block: square, background the severity colour at 15% (`+ "26"`), a small mark and the bold word `Blocked` or `Done` in the severity colour. A Done block has a `Dismiss` button at its right (11px, 1px border).
- Click anywhere on the card: `run("pane.focus", { pane })`. The card stays.
- `Dismiss`: `this.state = dismiss(this.state, address); this.dirty = true; cx.notify();` and `cx.stop_propagation()` so the card's click doesn't fire.
- Height: when `this.size` is known, the section is at most `0.45 * this.size.height` and scrolls inside that (`h(N).min_h(0).flex_shrink(1).overflow_y_scrollbar()`; `flex_1().min_h(0)` alone collapses to nothing).
- In the rail (narrow sidebar), show the card count in `t.blocked` at the top when there are cards.

- [ ] **Step 2: Check and look**

```bash
cd ~/gitprojects/herdr-worklist && node --test test/*.test.mjs && bin/install.sh
cd ~/.config/herdr-app && herdr-app check mods/worklist && herdr-app status
herdr-app do mod.open '{"name":"worklist"}' && herdr-app shot /tmp/worklist-hot.png && herdr-app do mod.open '{"name":"worklist"}'
```

Expected: check exits 0; `"errors": []`. If any agent is `blocked` or finished unwatched, the screenshot shows its card above `SPACES`; with none, no heading at all.

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "feat: the Needs you hot list"
```

---

### Task 7: Into the sidebar

**Files:**
- Modify: `~/.config/herdr-app/layouts/main-launcher.json`, `~/.config/herdr-app/CUSTOMIZATIONS.md`, `README.md`

- [ ] **Step 1: Swap the blocks**

In `~/.config/herdr-app/layouts/main-launcher.json`, inside the node `id: "sidebar-lists"`:
- the block `id: "spaces"`: `"content": { "mod": "spaces" }` becomes `"content": { "mod": "worklist" }` (keep its id and size);
- delete the whole block `id: "agents"` (`"content": { "mod": "agents" }`).

Leave `projects-launch-sidebar` and everything else as they are.

- [ ] **Step 2: Verify in the app**

```bash
cd ~/.config/herdr-app && ls layout.error 2>/dev/null; herdr-app status && herdr-app shot /tmp/worklist-live.png
```

Expected: no `layout.error`; `"errors": []`; the screenshot shows the worklist filling the sidebar between the brand header and the projects launcher button.

Then, with Jeremy (a shell cannot click or hover):
- hovering the sidebar shows the project chips; hovering a title shows the full branch;
- clicking a space, an agent and a hot card each go where they should; right-click opens the space menu;
- the sort chip switches order;
- quit and reopen Herdr: order, sort choice and Done cards are as they were (this is the check for the `loaded` guard), and `~/.config/herdr-app/data/worklist.json` is not reset.

- [ ] **Step 3: Record it**

In `~/.config/herdr-app/CUSTOMIZATIONS.md`:
- under **Mine**, an entry for `mods/worklist`: a copy of `~/gitprojects/herdr-worklist/mods/worklist` (re-copy with `bin/install.sh`; a symlink blanks its icons); what it replaces; its state file `data/worklist.json`; no keys; how to remove it (put `"mod": "spaces"` back, re-add the `agents` block with `"size": { "weight": 1 }, "min": 90` after `spaces-section`, delete `mods/worklist` and `data/worklist.json`);
- in the `layouts/main-launcher.json` entry, add the two differences from Step 1;
- add `herdr-app check mods/worklist` to the post-update checklist's mods.

Add the install and remove steps to the repo's `README.md`.

- [ ] **Step 4: Commit**

```bash
cd ~/gitprojects/herdr-worklist && git add -A && git commit -m "docs: install into the main-launcher sidebar"
```
