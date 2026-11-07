# Worklist Phase 2: Soft Remove — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Right-click any space to hide it from the worklist for seven days, after which it is closed automatically. Any activity in a hidden space restores it instantly. A header chip toggles a "removed" group at the bottom.

**Architecture:** Pure state logic for removal records, auto-restore detection, and expiry lives in `state.js` alongside the existing reducer. A small `worklist-menu` overlay mod replaces the shipped `menu` mod on right-click, adding "Soft remove" to the standard space commands. The main view splits spaces into active and removed, renders the removed group when toggled, and runs a slow timer for hard-remove.

**Tech Stack:** Herdr app mods (JavaScript + GPUI-kit). Same as Phase 1.

**Spec:** `docs/superpowers/specs/2026-11-06-worklist-design.md` — sections "Soft remove", "Clicks" (right-click paragraph), and "Spaces" (header row / removed chip).

## Global Constraints

- A mod with SVGs is installed as a copy, not a symlink.
- A new mod folder needs `mod.json` before any other file.
- Mods cannot import across mod folders.
- `herdr-app check mods/<name>` takes the folder.
- Tests: `node --test test/*.test.mjs`.
- Every change under `~/.config/herdr-app` is recorded in `CUSTOMIZATIONS.md`.
- The `worklist-menu` mod has no SVGs and can be installed as a symlink.
- `run(command, args)` calls any Herdr command from any mod. `setShared(key, value)` triggers re-render on all mods.
- `closeOverlay()` closes the current overlay popup.

## Review Focus

1. A soft-removed space that gets a new agent turn or becomes shown must restore — missing this makes "any activity un-flags" false, and a user forgets the space exists.
2. Hard-remove must never fire before seven full days — an off-by-one or a comparison against seconds instead of milliseconds deletes work early.
3. Hard-remove must leave the worktree on disk — `space.close` does this (it ends terminals but does not touch the filesystem), but accidentally running `worktree.remove` would delete files.
4. A removed space's agents must still generate hot cards — filtering them out of the hot-card input would suppress "Needs you" for hidden spaces, defeating the purpose.
5. When the shown space is soft-removed and there are no other active spaces, the mod must not crash — `space.select` with no ID or a removed ID would loop.

---

### Task 1: State logic and persistence

**Files:**
- Modify: `mods/worklist/state.js`
- Modify: `mods/worklist/store.js`
- Test: `test/state.test.mjs`
- Test: `test/store.test.mjs`

**Interfaces:**
- Produces: `EXPIRY` (7 days in ms), `softRemove(state, id, now) → state`, `restore(state, id) → state`, `expiredRemovals(state, now) → string[]`, `splitSpaces(spaces, state) → { active: Space[], removed: Space[] }`
- Consumes: existing `initial()`, `observe()`, `orderSpaces()` from Phase 1

- [ ] **Step 1: Write failing tests for softRemove and restore**

```js
test("softRemove adds to removed; restore removes", () => {
  let s = softRemove(initial(), "a", 5000);
  assert.equal(s.removed.a, 5000);
  s = restore(s, "a");
  assert.equal(s.removed.a, undefined);
  assert.equal(restore(s, "z"), s); // no-op for unknown
});
test("softRemove of the shown space clears shown", () => {
  const s = softRemove({ ...initial(), shown: "a" }, "a", 5000);
  assert.equal(s.shown, null);
  assert.equal(s.removed.a, 5000);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test test/state.test.mjs -v`
Expected: FAIL — `softRemove` is not exported.

- [ ] **Step 3: Implement `softRemove` and `restore` in `state.js`**

Add `EXPIRY = 7 * 86_400_000` as a named export.

`softRemove(state, id, now)`: returns `{ ...state, removed: { ...state.removed, [id]: now }, shown: state.shown === id ? null : state.shown }`.

`restore(state, id)`: if `id` not in `state.removed`, return `state`. Otherwise, clone `removed` without `id`.

Add `removed: {}` to `initial()`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test test/state.test.mjs -v`

- [ ] **Step 5: Write failing tests for auto-restore in observe**

```js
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
test("observe cleans removed entries for spaces no longer in Herdr", () => {
  let s = observe(initial(), snap(), 1000);
  s = softRemove(s, "b", 2000);
  s = observe(s, snap({ spaces: [{ id: "a" }] }), 3000);
  assert.equal(s.removed.b, undefined);
});
```

- [ ] **Step 6: Run tests to verify they fail**

Run: `node --test test/state.test.mjs -v`

- [ ] **Step 7: Add auto-restore logic to `observe` in `state.js`**

In `observe`, after the existing shown/touched block:
1. If `snap.shown` is in `d.next.removed`, delete `removed[snap.shown]`.
2. In the agent loop: when an agent's turn rises or its status changes (compared to `d.next.seen[address]`), look up its space. If that space is in `d.next.removed`, delete it from `removed`.
3. After the `track` calls for gone spaces: if a space in `d.next.removed` is no longer in `spaceIds`, delete it from `removed`.

The agent space lookup: `snap.agents` has `.space` on each agent.

- [ ] **Step 8: Run tests to verify they pass**

Run: `node --test test/state.test.mjs -v`

- [ ] **Step 9: Write failing tests for expiredRemovals and splitSpaces**

```js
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
  assert.deepEqual(active.map((x) => x.id), ["c", "a"]); // ordered by sort key
  assert.deepEqual(removed.map((x) => x.id), ["b"]);
});
test("orderSpaces excludes removed spaces", () => {
  const sp = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const s = { ...initial(), created: { a: 100, b: 200, c: 300 }, removed: { b: 9000 } };
  assert.deepEqual(orderSpaces(sp, s).map((x) => x.id), ["c", "a"]);
});
```

- [ ] **Step 10: Run tests to verify they fail**

- [ ] **Step 11: Implement `expiredRemovals` and `splitSpaces`; update `orderSpaces` to exclude removed**

`expiredRemovals(state, now)`: return `Object.entries(state.removed).filter(([, at]) => now - at > EXPIRY).map(([id]) => id)`.

`splitSpaces(spaces, state)`: `const removed = new Set(Object.keys(state.removed)); return { active: orderSpaces(spaces.filter(s => !removed.has(s.id)), state), removed: spaces.filter(s => removed.has(s.id)) }`.

Update `orderSpaces`: filter out spaces whose `id` is in `state.removed` before sorting. (This means `splitSpaces` can just call `orderSpaces` for active and filter for removed.)

- [ ] **Step 12: Run all tests**

Run: `node --test test/*.test.mjs`
Expected: all pass. Fix any existing tests broken by the `orderSpaces` change (the existing test has no removed entries, so it should pass unchanged).

- [ ] **Step 13: Update store normalize for the `removed` field**

In `store.js`, add to `normalize`: `removed: entries(raw.removed, num)`.

- [ ] **Step 14: Write and run store test**

Add to `test/store.test.mjs` — update the "normalize keeps well-formed entries" test's input and expected output to include `removed: { x: 9000, y: "bad" }` → `removed: { x: 9000 }`. Update the round-trip test's state to include a `removed` entry.

Run: `node --test test/store.test.mjs -v`

- [ ] **Step 15: Run full test suite and herdr-app check**

Run: `node --test test/*.test.mjs && herdr-app check mods/worklist`

- [ ] **Step 16: Commit**

```bash
git add mods/worklist/state.js mods/worklist/store.js test/state.test.mjs test/store.test.mjs
git commit -m "feat: state logic for soft remove, auto-restore, expiry, and split"
```

---

### Task 2: Context menu mod

**Files:**
- Create: `mods/worklist-menu/mod.json`
- Create: `mods/worklist-menu/main.js`

**Interfaces:**
- Consumes: `run(command, args)`, `setShared(key, value)`, `closeOverlay()`, `theme()` from Herdr
- Produces: writes `shared("worklist.action")` with `{ type: "softRemove"|"restore"|"removeNow", id, at }` for the worklist to pick up

- [ ] **Step 1: Create `mods/worklist-menu/mod.json`**

```json
{ "place": "none", "title": "Worklist menu" }
```

- [ ] **Step 2: Create `mods/worklist-menu/main.js`**

A View that reads `this.props` in `init`:
- `props.mode`: `"space"` or `"removed"`
- `props.spaceId`: the space's ID
- `props.spaceName`: display name (for the "Remove now" confirmation)

`render()` draws a vertical list of menu items. Each item is a row with text, hover highlight, and a click handler.

**Mode "space" items:**
1. "Soft remove" → `setShared("worklist.action", { type: "softRemove", id: this.spaceId, at: Date.now() })`, then `closeOverlay()`
2. A 1px divider
3. "Rename" → `run("space.rename", { id: this.spaceId })`, then `closeOverlay()`
4. "Close" → `run("space.close", { id: this.spaceId })`, then `closeOverlay()`

**Mode "removed" items:**
1. "Restore" → `setShared("worklist.action", { type: "restore", id: this.spaceId, at: Date.now() })`, then `closeOverlay()`
2. "Remove now" → sets a local `this.confirming = true` and re-renders. The row changes to "Remove now? This closes the space." with a "Confirm" button. Clicking Confirm → `setShared("worklist.action", { type: "removeNow", id: this.spaceId, at: Date.now() })`, then `closeOverlay()`.

**Item drawing helper** (local function, not exported):
```
menuItem(t, id, text, onClick)
```
A `div` with `id`, full width, `h(32)`, `px(12)`, centered text, text colour `t.foreground`, hover `bg(t.hover)`, cursor pointer, `on_click`.

- [ ] **Step 3: Run herdr-app check**

Run: `herdr-app check mods/worklist-menu`

- [ ] **Step 4: Commit**

```bash
git add mods/worklist-menu/mod.json mods/worklist-menu/main.js
git commit -m "feat: context menu mod with soft-remove, restore, and remove-now"
```

---

### Task 3: Removed section UI, integration, and hard-remove

**Files:**
- Modify: `mods/worklist/ui.js`
- Modify: `mods/worklist/main.js`
- Modify: `bin/install.sh`

**Interfaces:**
- Consumes: `softRemove`, `restore`, `expiredRemovals`, `splitSpaces`, `EXPIRY` from `state.js` (Task 1); `shared("worklist.action")` written by `worklist-menu` (Task 2)
- Produces: the visible removed group, the header chip, the hard-remove timer

- [ ] **Step 1: Add `removedChip` and `removedRow` to `ui.js`**

`removedChip(t, { count, open, onToggle })`: a chip like the sort chip — `chip(t, "wl-removed", open ? "Hide removed ▴" : \`${count} removed\`)` with `.on_click(onToggle)`. Returns `null` when `count === 0`.

`removedRow(t, row)`: similar structure to `titleRow` but dimmed. `row` has `{ id, text, dim, tooltip, daysLeft, color, font, onRestore, onMenu }`. The title text is dimmed (`t.muted`). Instead of the age, show `${daysLeft}d left` in `t.dim`. A small "Restore" text at the right, clickable (`on_click → onRestore`). Right-click triggers `onMenu`.

- [ ] **Step 2: Update `header` to accept a removed-chip element**

Change the `header` signature: `header(t, { sort, onSort, removedEl })`. The `removedEl` parameter defaults to `null`/`undefined` so existing callers (narrow rail) are unaffected. Insert `removedEl` (when non-null) between the sort chip and the `+` button: `.when(Boolean(removedEl), (el) => el.child(removedEl))`.

- [ ] **Step 3: Wire up the right-click to open `worklist-menu` in `main.js`**

In `group()`, change the `onMenu` handler from:
```js
() => openOverlay({ mod: "menu", kind: "popup", ... })
```
to:
```js
() => openOverlay({ mod: "worklist-menu", kind: "popup", width: 180, height: 160, props: { mode: "space", spaceId: space.id, spaceName: title.text } })
```

Import `openOverlay` if not already imported (it is: line 8).

- [ ] **Step 4: Process `shared("worklist.action")` in `render()`**

At the top of `render()`, after the observe block, check for a pending action:

```js
const action = shared("worklist.action");
if (action && typeof action === "object" && action.id) {
  setShared("worklist.action", null); // consume it
  if (action.type === "softRemove") {
    const next = softRemove(this.state, action.id, action.at ?? Date.now());
    if (next !== this.state) { this.state = next; this.dirty = true; }
    // If the removed space was shown, select the top active space
    if (action.id === focused()?.space) {
      const { active } = splitSpaces(spaces(), this.state);
      if (active.length > 0) run("space.select", { id: active[0].id });
    }
  } else if (action.type === "restore") {
    const next = restore(this.state, action.id);
    if (next !== this.state) { this.state = next; this.dirty = true; }
  } else if (action.type === "removeNow") {
    const next = restore(this.state, action.id);
    if (next !== this.state) { this.state = next; this.dirty = true; }
    run("space.close", { id: action.id, confirmed: true });
  }
}
```

- [ ] **Step 5: Split spaces into active and removed in `render()`**

Replace the current `const rows = this.rows()` call. `rows()` already calls `orderSpaces` which now excludes removed. Add a `removedRows()` method that returns the removed spaces with their title/colour/daysLeft:

```js
removedRows() {
  const sp = spaces(), ps = panes(), now = Date.now();
  const { removed } = splitSpaces(sp, this.state);
  return removed.map((space) => {
    const where = place(space, ps);
    const project = this.proj[placeKey(space, ps)] ?? projectName(null, where, home());
    const daysLeft = Math.max(0, Math.ceil((EXPIRY - (now - (this.state.removed[space.id] ?? now))) / 86_400_000));
    return { space, title: spaceTitle(space, project), project, color: projectColor(project), daysLeft };
  });
}
```

- [ ] **Step 6: Render the removed group and chip**

Add a local `this.removedOpen = false` flag (set in `init`).

In `render()`, after building `rows`:
1. Build `removedRows` from `this.removedRows()`.
2. Build the removed chip element: `removedChip(t, { count: removedRows.length, open: this.removedOpen, onToggle: (cx) => { this.removedOpen = !this.removedOpen; cx.notify(); } })`.
3. Pass it to `header(t, { sort, onSort, removedEl })`.
4. After the `.children(rows.map(...))` list, append the removed group when `this.removedOpen && removedRows.length > 0`:

```js
.when(this.removedOpen && removedRows.length > 0, (el) => el.children(removedRows.map((r) =>
  removedRow(t, {
    id: r.space.id,
    text: r.title.text,
    dim: r.title.dim,
    tooltip: r.title.tooltip,
    daysLeft: r.daysLeft,
    color: r.color,
    font,
    onRestore: (cx) => this.mutate(restore(this.state, r.space.id), cx),
    onMenu: () => openOverlay({ mod: "worklist-menu", kind: "popup", width: 180, height: 120,
      props: { mode: "removed", spaceId: r.space.id, spaceName: r.title.text } }),
  })
)))
```

- [ ] **Step 7: Add the hard-remove timer**

In `init`, add a slow timer for hard-remove checks:

```js
cx.timer.every(3_600_000, (cx) => this.expireRemovals(cx));
```

And call it once after load:

```js
cx.spawn(async (cx) => {
  // ... existing load ...
  this.expireRemovals(cx);
});
```

The `expireRemovals` method:

```js
expireRemovals(cx) {
  const expired = expiredRemovals(this.state, Date.now());
  if (expired.length === 0) return;
  for (const id of expired) {
    const sp = spaces().find((s) => s.id === id);
    const name = sp ? spaceTitle(sp, this.proj[placeKey(sp, panes())] ?? "").text : id;
    run("space.close", { id, confirmed: true });
    run("toast.show", { text: `Removed "${name}" after 7 days` });
  }
  let next = this.state;
  for (const id of expired) next = restore(next, id);
  if (next !== this.state) { this.state = next; this.dirty = true; cx.notify(); }
}
```

- [ ] **Step 8: Update `bin/install.sh` to also install `worklist-menu`**

Add a block that symlinks or copies `mods/worklist-menu` into `~/.config/herdr-app/mods/worklist-menu`. Since the menu mod has no SVGs, a symlink works:

```bash
ln -sfn "$(cd mods/worklist-menu && pwd)" "$DEST/mods/worklist-menu"
```

Where `DEST` is `~/.config/herdr-app`.

- [ ] **Step 9: Run full test suite and herdr-app check**

Run: `node --test test/*.test.mjs && herdr-app check mods/worklist && herdr-app check mods/worklist-menu`

- [ ] **Step 10: Commit**

```bash
git add mods/worklist/ui.js mods/worklist/main.js mods/worklist-menu/mod.json mods/worklist-menu/main.js bin/install.sh
git commit -m "feat: removed section UI, context menu wiring, and hard-remove timer"
```

- [ ] **Step 11: Run install and update CUSTOMIZATIONS.md**

Run `bin/install.sh` to install both mods. Then update `~/.config/herdr-app/CUSTOMIZATIONS.md` with a line for the `worklist-menu` mod (symlink). CUSTOMIZATIONS.md is outside the repo — do not `git add` it; it is a post-install manual record.
