# Phase 3: Agent Details — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show Claude Code agent details (model, effort, context %, subagents, background commands) on agent rows, and fill hot-card status blocks with real reason text.

**Architecture:** A new `details.js` module reads Claude Code session files (`~/.claude/sessions/*.json`) and conversation JSONLs (`~/.claude/projects/.../*.jsonl`) to extract per-agent metadata. It maps Herdr terminal addresses to Claude Code PIDs via `hc get <address> --json` (which has `foreground.pid`), then PIDs to session files, then session IDs to conversation files. The details are cached and refreshed when an agent's status or turn changes, plus a 30-second fallback timer while any agent is working. The UI's `agentRow` line 2 gains model/effort/context, and `subRow` gains background-command rows. Hot-card status blocks gain the blocked reason or done summary.

**Tech Stack:** JavaScript (gpui-kit mod), Claude Code session/conversation JSONL files, `hc` CLI.

**Spec:** `docs/superpowers/specs/2026-11-06-worklist-design.md` — sections "Agent details", "Agent rows", "The hot list" (status block text).

## Global Constraints

- No cross-folder imports between mods.
- `herdr-app check mods/worklist` must pass.
- Tests: `node --test test/*.test.mjs`.
- Pure logic (no Herdr imports) in modules; tested with node.
- Refresh on agent status/turn change + 30s fallback while any agent is working. Never per frame.
- Non-Claude-Code agents get status, name and age only — no model/context attempted.
- Context windows: all current Claude models use 200,000 tokens.
- Model display names: strip `claude-` prefix and version suffix, capitalize family name (e.g. `claude-opus-4-6` → `Opus 4.6`).
- Context % color: green below 50, amber from 50, red from 80.
- Without `python3`/`jq` or when files aren't found, details are simply absent — never a guess, never an error.

## Review Focus

1. A conversation JSONL with zero `assistant` entries (brand new session) must not crash the parser — the detail fields should all be null.
2. A PID that no longer exists in `~/.claude/sessions/` (session ended between refreshes) must return null, not throw.
3. The 30-second working timer must stop when no agent is working — it must not keep running and waste battery when all agents are idle.
4. A conversation file that is very large (100MB+) must not be read entirely into memory — read from the end to find the last `assistant` and last `tool_use`.
5. A `foreground.pid` of null (terminal has no foreground process) must be handled gracefully.

---

### Task 1: Details reader module (`details.js`)

**Files:**
- Create: `mods/worklist/details.js`
- Test: `test/details.test.mjs`

**Interfaces:**
- Produces: `parseConversation(text)` → `{ model, effort, context, pendingTool, lastMessage }` where `model` is the display string (e.g. `"Opus 4.6"`), `effort` is the raw string (e.g. `"high"`), `context` is a number 0–100 (percent of window used), `pendingTool` is `{ name, input }` or null (the last `tool_use` block in the last `assistant` entry when the session is blocked), `lastMessage` is the first sentence/line of the last assistant message's text content (for Done cards). All fields null when unparsable.
- Produces: `modelName(id)` → short display name. `"claude-opus-4-6"` → `"Opus 4.6"`, unknown → the raw id.
- Produces: `contextPercent(usage, model)` → number 0–100. `usage` is the `message.usage` object from an `assistant` JSONL entry. `model` is the model id string for window lookup.
- Produces: `contextColor(pct)` → `"green"` | `"amber"` | `"red"`. <50 green, 50–79 amber, ≥80 red.
- Produces: `firstSentence(text)` → the first sentence or line, max 120 chars, ellipsized.

- [ ] **Step 1: Write the failing tests**

```js
// test/details.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { modelName, contextPercent, contextColor, parseConversation, firstSentence } from "../mods/worklist/details.js";

test("modelName maps known models", () => {
  assert.equal(modelName("claude-opus-4-6"), "Opus 4.6");
  assert.equal(modelName("claude-sonnet-5-5"), "Sonnet 5.5");
  assert.equal(modelName("claude-haiku-5-5"), "Haiku 5.5");
  assert.equal(modelName("claude-fable-5-1"), "Fable 5.1");
  assert.equal(modelName("claude-sonnet-4-5-20250514"), "Sonnet 4.5");
  assert.equal(modelName("unknown-model"), "unknown-model");
});

test("contextPercent calculates from usage", () => {
  const usage = { input_tokens: 50, cache_creation_input_tokens: 500, cache_read_input_tokens: 99450 };
  assert.equal(contextPercent(usage, "claude-opus-4-6"), 50);
  assert.equal(contextPercent(null, "claude-opus-4-6"), null);
  assert.equal(contextPercent({}, "claude-opus-4-6"), 0);
});

test("contextColor thresholds", () => {
  assert.equal(contextColor(0), "green");
  assert.equal(contextColor(49), "green");
  assert.equal(contextColor(50), "amber");
  assert.equal(contextColor(79), "amber");
  assert.equal(contextColor(80), "red");
  assert.equal(contextColor(100), "red");
});

test("parseConversation extracts last assistant info", () => {
  const lines = [
    JSON.stringify({ type: "assistant", message: { model: "claude-opus-4-6", content: [{ type: "text", text: "Hello world. More text." }], usage: { input_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } }, effort: "high" }),
    JSON.stringify({ type: "assistant", message: { model: "claude-sonnet-5-5", content: [{ type: "text", text: "Done now." }, { type: "tool_use", name: "Bash", input: { command: "ls" } }], usage: { input_tokens: 50000, cache_creation_input_tokens: 1000, cache_read_input_tokens: 99000 } }, effort: "medium" }),
  ].join("\n");
  const r = parseConversation(lines);
  assert.equal(r.model, "Sonnet 5.5");
  assert.equal(r.effort, "medium");
  assert.equal(r.context, 50);
  assert.equal(r.pendingTool.name, "Bash");
  assert.equal(r.pendingTool.input.command, "ls");
  assert.equal(r.lastMessage, "Done now.");
});

test("parseConversation with no assistant entries", () => {
  const lines = JSON.stringify({ type: "system", content: "hello" });
  const r = parseConversation(lines);
  assert.equal(r.model, null);
  assert.equal(r.effort, null);
  assert.equal(r.context, null);
  assert.equal(r.pendingTool, null);
  assert.equal(r.lastMessage, null);
});

test("parseConversation pending tool only when last content block is tool_use", () => {
  const lines = [
    JSON.stringify({ type: "assistant", message: { model: "claude-opus-4-6", content: [{ type: "tool_use", name: "Read", input: { file_path: "/a" } }, { type: "text", text: "All done." }], usage: { input_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } }, effort: "high" }),
  ].join("\n");
  const r = parseConversation(lines);
  assert.equal(r.pendingTool, null);
  assert.equal(r.lastMessage, "All done.");
});

test("firstSentence extracts first sentence", () => {
  assert.equal(firstSentence("Hello world. More stuff."), "Hello world.");
  assert.equal(firstSentence("Done!\nNext line"), "Done!");
  assert.equal(firstSentence("A".repeat(200)), "A".repeat(120) + "…");
  assert.equal(firstSentence(""), null);
  assert.equal(firstSentence(null), null);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test test/details.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `details.js`**

Create `mods/worklist/details.js` with the five pure functions. No Herdr imports.

`modelName(id)`: a lookup map of known model IDs to display names. The map:
- `claude-opus-4-6` → `Opus 4.6`
- `claude-sonnet-5-5` → `Sonnet 5.5`
- `claude-haiku-5-5` → `Haiku 5.5`
- `claude-fable-5-1` → `Fable 5.1`
- `claude-sonnet-4-5-20250514` → `Sonnet 4.5`

Unknown: return the raw id.

`contextPercent(usage, model)`: `usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens` (defaulting each to 0) divided by the model's context window (200,000 for all known models; default 200,000 for unknown), times 100, rounded. Return null if usage is null/undefined.

`contextColor(pct)`: `pct < 50 ? "green" : pct < 80 ? "amber" : "red"`.

`parseConversation(text)`: split on `\n`, JSON.parse each line, filter to `type === "assistant"`, take the last one. From it: `model` via `modelName(message.model)`, `effort` from the entry's `effort` field, `context` via `contextPercent(message.usage, message.model)`. `pendingTool`: the last block in `message.content` if its `type === "tool_use"`, else null. `lastMessage`: the text content of the last `text` block in `message.content`, passed through `firstSentence`. All null if no assistant entries.

`firstSentence(text)`: return null for falsy. Match the first `.` ` ` or `!` or `?` followed by whitespace or end, or the first `\n`. Truncate at 120 chars with `…`. Trim.

- [ ] **Step 4: Run tests**

Run: `node --test test/details.test.mjs`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add mods/worklist/details.js test/details.test.mjs
git commit -m "feat: pure details reader for Claude Code session parsing"
```

---

### Task 2: Details fetcher in main.js

**Files:**
- Modify: `mods/worklist/main.js`

**Interfaces:**
- Consumes: `parseConversation(text)` from `details.js` (Task 1).
- Produces: `this.details` — a `Map<terminalAddress, { model, effort, context, pendingTool, lastMessage, contextColor }>` available to `group()`, `removedGroup()`, and `hot()` during render. Null values for terminals where details couldn't be fetched.
- Produces: `this.refreshDetails(cx)` — async method that, for each agent terminal: calls `hc get <address> --json` to get `foreground.pid`, reads `~/.claude/sessions/<pid>.json` to get `sessionId` and `cwd`, maps `cwd` to the project folder key used in conversation paths, reads the last 50KB of the conversation JSONL, and calls `parseConversation`. Caches results keyed by `address + ":" + turn` so unchanged agents are not re-read.

**Implementation approach:**

The fetch pipeline for one agent terminal address:
1. `hc(["get", address, "--json"])` → parse JSON → `foreground.pid` (skip if null or not a number).
2. `readTextFile("~/.claude/sessions/<pid>.json")` → parse JSON → `sessionId`, `cwd`.
3. Map `cwd` to a project folder key: replace `/` with `-`, prepend `-` (the pattern Claude Code uses for `~/.claude/projects/`). The session file's `cwd` is the absolute path; the projects folder name is that path with `/` → `-`.
4. `readTextFile("~/.claude/projects/<folderKey>/<sessionId>.jsonl")` → but only the tail. Since `readTextFile` reads the whole file, and conversation files can be huge, read the **last 64KB** by reading the file as bytes with `readFile` and slicing, or by using `exec("tail", ["-c", "65536", path])`. Use `exec` with `tail` since it's simpler and `exec` is already imported.
5. `parseConversation(tailText)` → the result. The tail might have a partial first line; `parseConversation` already handles that (JSON.parse fails on partial lines and they're skipped).

**Refresh triggers:**
- In `tick()` (every 2 seconds): if any agent's `seen` entry changed since the last refresh (different turn or status), call `refreshDetails`.
- A 30-second timer: add `cx.timer.every(30000, ...)` that calls `refreshDetails` only when `agents().some(a => a.status === "working")`.
- The existing 30-second `cx.notify()` timer can be repurposed or kept.

**Cache key:** `address + ":" + (turn ?? 0)` — when the turn or status changes, the key changes and the detail is re-fetched. Also invalidate when the address disappears from `agents()`.

- [ ] **Step 1: Add details state and imports**

In `main.js`, import `parseConversation` and `contextColor` from `./details.js`. Add to `init`: `this.details = new Map()`, `this.detailsAsked = new Map()` (cache key → detail).

- [ ] **Step 2: Implement `refreshDetails(cx)` method**

The method iterates `agents()`, skips non-Claude-Code agents (check `a.program?.key === "claude"`), and for each:
- Compute cache key `a.address + ":" + (a.turn ?? 0) + ":" + a.status`.
- If `this.detailsAsked` has this key, reuse the cached result.
- Otherwise, run the fetch pipeline above.
- Store the result in `this.details` (keyed by `address`) and `this.detailsAsked` (keyed by the cache key).
- Clean `this.details` entries for addresses no longer in `agents()`.
- Call `cx.notify()` if any detail changed.

Use `cx.spawn(async (cx) => { ... })` for the async work.

- [ ] **Step 3: Wire refresh triggers**

In `tick()`, after the save/backfill/expire block, check if any agent's seen entry is newer than the last refresh. If so, call `refreshDetails(cx)`.

Simplify: in `tick()`, always call `refreshDetails(cx)` (it's a no-op when cache keys haven't changed). The cache key comparison makes it cheap.

For the working timer: the existing `cx.timer.every(30000, (cx) => cx.notify())` already triggers re-renders which call `tick()` which calls `refreshDetails`. This is sufficient — the 30-second timer already exists.

- [ ] **Step 4: Run existing tests and `herdr-app check`**

Run: `node --test test/*.test.mjs` — all should still pass (no test changes).
Run: `herdr-app check mods/worklist` — should pass.

- [ ] **Step 5: Commit**

```bash
git add mods/worklist/main.js
git commit -m "feat: fetch agent details from Claude Code session files"
```

---

### Task 3: Agent row UI with details + hot-card status text

**Files:**
- Modify: `mods/worklist/ui.js`
- Modify: `mods/worklist/main.js`

**Interfaces:**
- Consumes: `this.details` map from Task 2.
- Consumes: `contextColor(pct)` from `details.js` (Task 1).
- Modifies: `agentRow` in `ui.js` — line 2 changes from `program.name` to `model · effort · context%` with color-coded context, and the count chip gains background command count.
- Modifies: `hotCard` in `ui.js` — line 2 gains context %, and the status block shows the real reason text.
- Modifies: `group()` and `removedGroup()` in `main.js` — passes detail data to `agentRow`.
- Modifies: `hot()` in `main.js` — passes detail data to hot cards.

**Agent row line 2 spec (from design doc):**
- Program logo, then `model · effort · context %` in small dim type.
- Context % is green below 50, amber from 50, red from 80.
- Parts that aren't known are left out.
- At the right: a count chip `⑂ N` for subagents (already exists), plus `›_ N` for background commands when known. Combine into one chip: `⑂ 2  ›_ 1`.

**Hot card status block spec:**
- Blocked with `AskUserQuestion` pending: `Asks — <question text>`.
- Blocked with any other pending tool: `Blocked — wants to run <Tool>: <description or command>`.
- Done: first sentence/line of the last assistant message.
- When can't be read: plain `Blocked` or `Done` with nothing after it (current behavior — no change needed for fallback).

**Hot card line 2 spec:**
- Program logo, agent name, and context % (when known).

- [ ] **Step 1: Update `agentRow` in `ui.js`**

Change the `agentRow` function signature to accept additional fields on `row`:
- `row.model` — display name string or null
- `row.effort` — string or null
- `row.contextPct` — number or null
- `row.contextColor` — theme color token or null (mapped from contextColor result to `t.ansi2` for green, `t.warning` for amber, `t.blocked` for red)
- `row.bgCmds` — number, background command count

Update line 2: replace the static `program.name` with a detail string built from the non-null parts joined by ` · `. The detail parts: `row.model`, `row.effort`, and the context % as `"N%"` colored by `row.contextColor`. When all parts are null, fall back to `program.name`.

Update the count chip: when `row.subs > 0 || row.bgCmds > 0`, show a chip. Text: `⑂ N` when subs > 0, `›_ N` when bgCmds > 0, both when both > 0 (separated by two spaces).

- [ ] **Step 2: Update `hotCard` in `ui.js`**

Add `row.contextPct` and `row.contextColor` to the hot card's line 2, after the agent label: ` · N%` colored.

Add `row.statusText` to the status block. Change the block's text from the hardcoded `"Done"` / `"Blocked"` to: `row.statusText` when available, else the plain word.

The `statusText` for a blocked card: if `pendingTool.name === "AskUserQuestion"`, format as `"Asks — "` + firstSentence of the question text from `pendingTool.input.questions?.[0]?.question` or the input as a whole. Else `"Blocked — wants to run " + pendingTool.name + ": " + (pendingTool.input.description || pendingTool.input.command || "")`. Truncate at 120 chars.

The `statusText` for a done card: `"Done — "` + `lastMessage`.

When `pendingTool` and `lastMessage` are both null: the plain word, no dash.

Build `statusText` in `main.js` `hot()` method, not in `ui.js` — keep ui.js pure rendering.

- [ ] **Step 3: Wire details into `group()` and `removedGroup()` in `main.js`**

In the `agentRow` calls inside `group()` and `removedGroup()`, add the detail fields from `this.details.get(a.address)`:
- `model: detail?.model ?? null`
- `effort: detail?.effort ?? null`
- `contextPct: detail?.context ?? null`
- `contextColor: detail ? contextColorToTheme(t, detail.contextColor) : null` — a small helper that maps `"green"` → `t.ansi2`, `"amber"` → `t.warning`, `"red"` → `t.blocked`.
- `bgCmds: 0` (background commands from conversation files — count pending background commands from the detail if available; Task 2 can be extended, or leave as 0 and note as deferred).

Import `contextColor` from `./details.js` for use in the mapping.

- [ ] **Step 4: Wire details into `hot()` in `main.js`**

For each hot card, look up `this.details.get(c.address)`. Build `statusText`:
- If `c.kind === "blocked"` and `detail?.pendingTool`: format as described above.
- If `c.kind === "done"` and `detail?.lastMessage`: `"Done — " + detail.lastMessage`.
- Else: null (the card shows the plain word).

Pass `contextPct`, `contextColor`, and `statusText` to the hot card rendering.

- [ ] **Step 5: Run all tests and check**

Run: `node --test test/*.test.mjs` — all pass.
Run: `herdr-app check mods/worklist` — passes.

- [ ] **Step 6: Install and verify live**

Run: `bash bin/install.sh`
Verify: agent rows show model · effort · context % with correct colors. A blocked agent's hot card shows what it's waiting for. A done agent's card shows its last message.

- [ ] **Step 7: Commit**

```bash
git add mods/worklist/ui.js mods/worklist/main.js
git commit -m "feat: agent details on rows and status text on hot cards"
```
