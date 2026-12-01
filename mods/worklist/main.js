// The worklist sidebar: every space by recency, each with its agents folded in.
// State and wiring live here; the pure rules are in naming/state/agents/store,
// the drawing in ui.js.

import { View } from "gpui-kit";
import { v_flex, ScrollHandle } from "gpui-base";
import {
  spaces, agents, terminals, panes, focused, layout, theme, settings, run, openOverlay, setAgentOrder,
  exec, hc, home, shared, setShared, appHome, readTextFile, writeTextFile,
} from "herdr";
import { spaceTitle, projectName, projectColor, duration } from "./naming.js";
import { initial, observe, setSort, toggle, orderSpaces, ageOf, hotCards, dismiss, softRemove, restore, expiredRemovals, splitSpaces, EXPIRY } from "./state.js";
import { agentLabel, listAgents, subAgents } from "./agents.js";
import { parseConversation, contextColor } from "./details.js";
import { FILE, load, serialize } from "./store.js";
import { header, titleRow, agentsBox, agentRow, subRow, moreIdle, rail, hotSection, removedChip, removedRow } from "./ui.js";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, as in the shipped mods.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// Where a space is now: its first terminal's live folder, else where it was made.
function place(space, ps) {
  const tabs = new Set((space.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || space.folder;
}
const placeKey = (space, ps) => JSON.stringify([space.machine ?? null, place(space, ps)]);

// A terminal's own status word, as an agent mark shows it.
const subStatus = (s) => (s === "error" ? "blocked" : s === "working" || s === "blocked" ? s : "idle");

// The list's height before it shrinks to fit: a popup is only as tall as its content,
// so a flex_1 region would collapse there; in the sidebar it shrinks to what is left.
const TALL = 4000;

const path = () => `${appHome()}/${FILE}`;

const ctxColor = (t, pct) => {
  if (pct == null) return null;
  const c = contextColor(pct);
  return c === "green" ? t.ansi2 : c === "amber" ? t.warning : t.blocked;
};

export default class Worklist extends View {
  init(_props, cx) {
    this.state = initial();
    this.loaded = false;
    this.dirty = false;
    this.over = false;
    this.size = null;
    this.proj = {}; // placeKey -> project name
    this.lastText = null; // the file's text as last read or written (writeTextFile's `expected`)
    this.born = {}; // space id -> oldest created_ms of its terminals
    this.bornAsked = new Set();
    this.backfilled = false;
    this.details = new Map(); // agent address -> Claude Code session details (or null)
    this.detailsCache = new Map(); // address:turn:status -> details
    this.ticking = false;
    this.removedOpen = false;
    this.pendingAway = null; // a space just soft-removed that Herdr may still report as shown
    this.pendingAwayAt = 0;
    this.scroll = ScrollHandle.new();
    this.lastShownSpace = null;
    cx.spawn(async (cx) => {
      this.state = await load(async (file) => {
        const text = await readTextFile(`${appHome()}/${file}`);
        this.lastText = text;
        return text;
      });
      this.loaded = true;
      this.expireRemovals(cx);
      this.tick(cx);
      cx.notify();
    });
    cx.timer.every(2000, (cx) => this.tick(cx));
    cx.timer.every(30000, (cx) => cx.notify());
    cx.timer.every(3_600_000, (cx) => this.expireRemovals(cx));
  }

  async close() {
    if (this.dirty && this.loaded) await this.save().catch(() => {});
  }

  // Saves, born-time lookups and project lookups: one pass at a time.
  tick(cx) {
    if (this.ticking) return;
    this.ticking = true;
    cx.spawn(async (cx) => {
      try {
        let changed = false;
        if (this.dirty && this.loaded) await this.save().catch(() => { this.dirty = true; });
        if (this.loaded) changed = (await this.backfill()) || changed;
        this.expireRemovals(cx);
        changed = (await this.lookProjects()) || changed;
        changed = (await this.refreshDetails()) || changed;
        if (changed) cx.notify();
      } finally {
        this.ticking = false;
      }
    });
  }

  // Per Claude Code agent: terminal -> pid -> session -> conversation tail -> details.
  // Re-fetched only when the agent's turn or status changes. Failures yield null.
  async refreshDetails() {
    let changed = false;
    const live = new Set();
    for (const a of agents()) {
      live.add(a.address);
      if (a.program?.key !== "claude") continue;
      const key = `${a.address}:${a.turn ?? 0}:${a.status}`;
      if (this.detailsCache.has(key)) {
        const hit = this.detailsCache.get(key);
        if (this.details.get(a.address) !== hit) { this.details.set(a.address, hit); changed = true; }
        continue;
      }
      let result = null;
      try {
        result = await this.fetchDetails(a.address);
      } catch {}
      for (const k of [...this.detailsCache.keys()]) if (k.startsWith(`${a.address}:`)) this.detailsCache.delete(k);
      // A null result is not cached: it retries on the next tick.
      if (result) this.detailsCache.set(key, result);
      if ((this.details.get(a.address) ?? null) !== result) changed = true;
      this.details.set(a.address, result);
    }
    for (const addr of [...this.details.keys()]) {
      if (live.has(addr)) continue;
      this.details.delete(addr);
      changed = true;
    }
    for (const k of [...this.detailsCache.keys()]) {
      if (![...live].some((addr) => k.startsWith(`${addr}:`))) this.detailsCache.delete(k);
    }
    return changed;
  }

  async fetchDetails(address) {
    const r = await hc(["get", address, "--json"]);
    if (r.code !== 0) return null;
    const pid = JSON.parse(r.stdout)?.foreground?.pid;
    if (typeof pid !== "number") return null;
    const session = JSON.parse(await readTextFile(`${home()}/.claude/sessions/${pid}.json`));
    if (!session?.sessionId || !session?.cwd) return null;
    const folder = session.cwd.replace(/[^a-zA-Z0-9]/g, "-");
    const filePath = `${home()}/.claude/projects/${folder}/${session.sessionId}.jsonl`;
    let text;
    try {
      text = await readTextFile(filePath);
    } catch {}
    if (!text) {
      const c = await exec("cat", [filePath], { timeout: 10000 });
      if (c.code !== 0) return null;
      text = c.stdout;
    }
    return parseConversation(text);
  }

  // Compare-and-write against the text last seen; if the file changed underneath, re-read once and retry.
  async save() {
    this.dirty = false;
    const text = serialize(this.state);
    try {
      await writeTextFile(path(), text, this.lastText);
    } catch {
      this.lastText = await readTextFile(path());
      await writeTextFile(path(), text, this.lastText);
    }
    this.lastText = text;
  }

  // Spaces with no `created` entry get their oldest terminal's start time, asked once each.
  async backfill() {
    const ps = panes();
    if (!spaces().length) return false;
    const todo = spaces().filter((s) => this.state.created[s.id] === undefined && !this.bornAsked.has(s.id));
    for (const s of todo) {
      this.bornAsked.add(s.id);
      const tabs = new Set((s.tabs ?? []).map((c) => c.id));
      const addresses = [...new Set(ps.filter((p) => tabs.has(p.tab) && p.terminal).map((p) => p.terminal))];
      for (const address of addresses) {
        try {
          const r = await hc(["get", address, "--json"]);
          const ms = r.code === 0 ? JSON.parse(r.stdout).created_ms : null;
          if (typeof ms === "number") this.born[s.id] = Math.min(this.born[s.id] ?? Infinity, ms);
        } catch {}
      }
    }
    if (this.backfilled) return false;
    this.backfilled = true;
    return true;
  }

  // Each place's project, from the main checkout's .git, asked once per place.
  async lookProjects() {
    const ps = panes();
    let changed = false;
    for (const s of spaces()) {
      const key = placeKey(s, ps);
      if (key in this.proj) continue;
      const [on, cwd] = JSON.parse(key);
      if (!cwd) continue;
      try {
        const r = await exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on });
        this.proj[key] = projectName(r.code === 0 ? r.stdout.trim() : null, cwd, home());
        changed = true;
      } catch {
        // A machine away: ask again later. Here it can only be a folder that is gone.
        if (!on) { this.proj[key] = projectName(null, cwd, home()); changed = true; }
      }
    }
    return changed;
  }

  // The ordered spaces, each with what its rows show.
  rows() {
    const sp = spaces(), ag = agents(), ts = terminals(), ps = panes(), f = focused();
    const now = Date.now();
    const st = this.state;
    return orderSpaces(sp, st).map((space) => {
      const where = place(space, ps);
      const project = this.proj[placeKey(space, ps)] ?? projectName(null, where, home());
      const mine = ag.filter((a) => a.space === space.id);
      const ctx = { focused: f?.agent, done: st.done, seen: st.seen };
      const open = !!st.idleOpen[space.id];
      const listed = listAgents(mine, { ...ctx, open });
      // How many fold away when closed: open, the "Show fewer" line needs it.
      const folds = open ? listAgents(mine, { ...ctx, open: false }).hidden : listed.hidden;
      const subs = {};
      for (const a of listed.shown) subs[a.address] = subAgents(ts, a.address);
      return {
        space,
        title: spaceTitle(space, project),
        project,
        color: projectColor(project),
        age: ageOf(st, space.id, now),
        agents: { ...listed, folds },
        subs,
      };
    });
  }

  removedRows() {
    const sp = spaces(), ag = agents(), ts = terminals(), ps = panes(), f = focused(), now = Date.now();
    const st = this.state;
    const { removed } = splitSpaces(sp, st);
    removed.sort((a, b) => (st.removed[b.id] ?? 0) - (st.removed[a.id] ?? 0));
    return removed.map((space) => {
      const where = place(space, ps);
      const project = this.proj[placeKey(space, ps)] ?? projectName(null, where, home());
      const daysLeft = Math.max(0, Math.ceil((EXPIRY - (now - (st.removed[space.id] ?? now))) / 86_400_000));
      const mine = ag.filter((a) => a.space === space.id);
      const ctx = { focused: f?.agent, done: st.done, seen: st.seen };
      const listed = listAgents(mine, { ...ctx, open: true });
      const subs = {};
      for (const a of listed.shown) subs[a.address] = subAgents(ts, a.address);
      return { space, title: spaceTitle(space, project), project, color: projectColor(project), daysLeft, agents: listed, subs };
    });
  }

  // Spaces removed for good: closed after their time, then forgotten.
  expireRemovals(cx) {
    if (!this.loaded || !this.backfilled) return;
    const here = new Set(spaces().map((s) => s.id));
    const expired = expiredRemovals(this.state, Date.now()).filter((id) => here.has(id));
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

  // An action the menu mod left in shared state.
  takeAction() {
    const action = shared("worklist.action");
    if (!action || typeof action !== "object" || !action.id) return;
    setShared("worklist.action", null);
    if (action.type === "softRemove") {
      const next = softRemove(this.state, action.id, action.at ?? Date.now());
      const wasShown = action.id === focused()?.space;
      const { active } = splitSpaces(spaces(), next);
      // Nowhere to switch to: leave it; the user closes the space instead.
      if (wasShown && active.length === 0) return;
      if (next !== this.state) { this.state = next; this.dirty = true; }
      if (wasShown) {
        this.pendingAway = action.id;
        this.pendingAwayAt = Date.now();
        run("space.select", { id: active[0].id });
      }
    } else if (action.type === "restore" || action.type === "removeNow") {
      const next = restore(this.state, action.id);
      if (next !== this.state) { this.state = next; this.dirty = true; }
      if (action.type === "removeNow") run("space.close", { id: action.id, confirmed: true });
    }
  }

  mutate(next, cx) {
    if (next === this.state) return;
    this.state = next;
    this.dirty = true;
    cx.notify();
  }

  // Detail fields for an agent row.
  detailProps(t, address) {
    const d = this.details.get(address);
    return { model: d?.model ?? null, effort: d?.effort ?? null, contextPct: d?.context ?? null,
      contextColor: ctxColor(t, d?.context), windowSize: d?.windowSize ?? null, bgCmds: 0,
      flow: d?.flow ?? null };
  }

  // Context and status text for a hot card.
  cardDetail(t, kind, address) {
    const d = this.details.get(address);
    const p = d?.pendingTool;
    let statusText = null;
    if (kind === "blocked" && p?.name === "AskUserQuestion") {
      statusText = "Asks — " + (p.input?.questions?.[0]?.question || "").slice(0, 120);
    } else if (kind === "blocked" && p) {
      const detail = (p.input?.description || p.input?.command || "").slice(0, 120);
      statusText = detail ? "Blocked — wants to run " + p.name + ": " + detail : "Blocked — wants to run " + p.name;
    } else if (kind === "done" && d?.lastMessage) {
      statusText = "Done — " + d.lastMessage;
    }
    return { contextPct: d?.context ?? null, contextColor: ctxColor(t, d?.context), windowSize: d?.windowSize ?? null, statusText };
  }

  // One space: its title row, then its agents on the faint bar.
  group(t, r, font, now) {
    const { space, title, color } = r;
    const st = this.state;
    const tabs = new Map((space.tabs ?? []).map((c) => [c.id, c]));
    const f = focused();
    const kids = [];
    for (const a of r.agents.shown) {
      const subs = r.subs[a.address];
      const seen = st.seen[a.address];
      const status = a.address in st.done || a.status === "done" ? "done" : a.status;
      const detail = this.detailProps(t, a.address);
      kids.push(agentRow(t, {
        address: a.address,
        status,
        label: detail.flow?.opening || agentLabel(a, tabs.get(a.tab)),
        idle: status === "idle",
        focused: a.address === f?.terminal,
        age: seen ? duration(now - seen.at) : null,
        program: a.program,
        subs: subs.length,
        ...detail,
        onClick: () => run("pane.focus", { pane: a.pane }),
        onSubs: (cx) => this.mutate(toggle(this.state, "subsShut", a.address), cx),
      }));
      if (st.subsShut[a.address]) continue;
      for (const k of subs) {
        kids.push(subRow(t, {
          address: k.address,
          status: subStatus(k.status),
          name: k.name || k.template || k.program?.name || k.address,
          onClick: () => run("terminal.peek", { terminal: k.address }),
        }));
      }
    }
    const open = !!st.idleOpen[space.id];
    if (r.agents.hidden > 0 || (open && r.agents.folds > 0)) {
      kids.push(moreIdle(t, {
        id: space.id, count: r.agents.hidden, open: r.agents.hidden === 0, color,
        onToggle: (cx) => this.mutate(toggle(this.state, "idleOpen", space.id), cx),
      }));
    }
    return v_flex().flex_none().mx(6).mt(5)
      .child(titleRow(t, {
        id: space.id,
        text: title.text,
        dim: title.dim,
        tooltip: title.tooltip,
        machine: space.machine,
        age: duration(r.age),
        color,
        project: r.project,
        selected: space.active,
        chip: this.over,
        font,
        onClick: () => run("space.select", { id: space.id }),
        onMenu: () => openOverlay({ mod: "worklist-menu", kind: "popup", width: 180, height: 160, props: { mode: "space", spaceId: space.id, spaceName: title.text } }),
      }))
      .when(kids.length > 0, (el) => el.child(agentsBox(t, color, space.active, kids)));
  }

  // A removed space: its dimmed title row, then its agents.
  removedGroup(t, r, font, now) {
    const { space, color } = r;
    const st = this.state;
    const tabs = new Map((space.tabs ?? []).map((c) => [c.id, c]));
    const kids = [];
    for (const a of r.agents.shown) {
      const subs = r.subs[a.address];
      const seen = st.seen[a.address];
      const status = a.address in st.done || a.status === "done" ? "done" : a.status;
      const detail = this.detailProps(t, a.address);
      kids.push(agentRow(t, {
        address: a.address,
        status,
        label: detail.flow?.opening || agentLabel(a, tabs.get(a.tab)),
        idle: true,
        age: seen ? duration(now - seen.at) : null,
        program: a.program,
        subs: subs.length,
        ...detail,
        onClick: () => run("space.select", { id: space.id }),
        onSubs: (cx) => this.mutate(toggle(this.state, "subsShut", a.address), cx),
      }));
      if (st.subsShut[a.address]) continue;
      for (const k of subs) {
        kids.push(subRow(t, {
          address: k.address,
          status: subStatus(k.status),
          name: k.name || k.template || k.program?.name || k.address,
          onClick: () => run("space.select", { id: space.id }),
        }));
      }
    }
    return v_flex().flex_none().mx(6).mt(5)
      .child(removedRow(t, {
        id: r.space.id,
        text: r.title.text,
        dim: r.title.dim,
        tooltip: r.title.tooltip,
        daysLeft: r.daysLeft,
        color,
        font,
        onClick: () => run("space.select", { id: r.space.id }),
        onRestore: (cx) => this.mutate(restore(this.state, r.space.id), cx),
        onMenu: () => openOverlay({ mod: "worklist-menu", kind: "popup", width: 180, height: 120,
          props: { mode: "removed", spaceId: r.space.id, spaceName: r.title.text } }),
      }))
      .when(kids.length > 0, (el) => el.child(agentsBox(t, color, false, kids)));
  }

  // The hot cards, each joined to its agent and to its space's row.
  hot(t, rows, removed, font, now) {
    const byAddress = new Map(agents().map((a) => [a.address, a]));
    const bySpace = new Map([...rows, ...removed].map((r) => [r.space.id, r]));
    return hotCards(this.state, [...byAddress.values()]).flatMap((c) => {
      const a = byAddress.get(c.address);
      const r = a && bySpace.get(a.space);
      if (!r) return [];
      const tab = (r.space.tabs ?? []).find((x) => x.id === a.tab);
      const detail = this.details.get(a.address);
      return [{
        ...c,
        age: duration(now - c.at),
        title: r.title,
        project: r.project,
        color: r.color,
        label: detail?.flow?.opening || agentLabel(a, tab),
        program: a.program,
        pane: a.pane,
        font,
        ...this.cardDetail(t, c.kind, a.address),
        onOpen: () => run("pane.focus", { pane: a.pane }),
        onDismiss: (cx) => this.mutate(dismiss(this.state, c.address), cx),
      }];
    });
  }

  render() {
    const t = theme();
    if (this.loaded) this.takeAction();
    if (this.loaded && this.backfilled) {
      const sp = spaces(), ag = agents(), ts = terminals(), f = focused();
      const turns = Object.fromEntries(ts.filter((x) => typeof x.turn === "number").map((x) => [x.address, x.turn]));
      if (this.pendingAway && (f?.space !== this.pendingAway || Date.now() - this.pendingAwayAt > 2000)) this.pendingAway = null;
      const shown = this.pendingAway && f?.space === this.pendingAway ? null : f?.space ?? null;
      const next = observe(this.state, { spaces: sp, agents: ag, turns, shown, born: this.born }, Date.now());
      if (next !== this.state) { this.state = next; this.dirty = true; }
    }
    const rows = this.rows();
    const removed = this.removedRows();
    setAgentOrder(rows.flatMap((r) => r.agents.shown.map((a) => a.address)));
    const font = typeof settings().font_family === "string" ? settings().font_family : null;
    const now = Date.now();
    const root = v_flex().id("worklist").size_full().min_h(0).bg(t.chrome).text_size(13)
      .on_hover((on, cx) => { this.over = on; cx.notify(); })
      .on_size_change((size, cx) => { this.size = size; cx.notify(); });
    if (narrow()) {
      const railRows = rows.map((r) => ({
        id: r.space.id,
        status: r.space.status ?? "idle",
        color: r.color,
        selected: r.space.active,
        tooltip: r.title.text,
        onClick: () => run("space.select", { id: r.space.id }),
      }));
      return root.child(v_flex().id("wl-rail").h(TALL).min_h(0).flex_shrink(1).overflow_y_scrollbar().child(rail(t, railRows, this.hot(t, rows, removed, font, now).length)));
    }
    // At most 45% of the sidebar, so the space list never leaves the screen.
    const cap = this.size ? Math.floor(0.45 * this.size.height) : undefined;
    const hot = hotSection(t, this.hot(t, rows, removed, font, now), { over: this.over, maxHeight: cap });
    root
      .when(Boolean(hot), (el) => el.child(hot))
      .child(header(t, {
        removedEl: removedChip(t, {
          count: removed.length,
          open: this.removedOpen,
          onToggle: (cx) => { this.removedOpen = !this.removedOpen; cx.notify(); },
        }),
        sort: this.state.sort,
        onSort: (cx) => this.mutate(setSort(this.state, this.state.sort === "touched" ? "created" : "touched"), cx),
      }))
      .child(v_flex().id("wl-list").flex_1().min_h(0).pb(10).overflow_y_scrollbar()
        .track_scroll(this.scroll)
        .on_size_change((_size, cx) => { if (this.scrollTarget >= 0) { this.scroll.scroll_to_item(this.scrollTarget); cx.notify(); } })
        .children([
          ...(this.removedOpen && removed.length > 0 ? removed.map((r) => this.removedGroup(t, r, font, now)) : []),
          ...rows.map((r) => this.group(t, r, font, now)),
        ]));
    const activeIdx = rows.findIndex((r) => r.space.active);
    const activeId = activeIdx >= 0 ? rows[activeIdx].space.id : null;
    const removedCount = (this.removedOpen && removed.length > 0) ? removed.length : 0;
    this.scrollTarget = activeIdx >= 0 ? removedCount + activeIdx : -1;
    if (activeId && activeId !== this.lastShownSpace) {
      this.lastShownSpace = activeId;
      this.scrollUntil = Date.now() + 4000;
    }
    if (this.scrollTarget >= 0 && Date.now() < (this.scrollUntil ?? 0)) {
      this.scroll.scroll_to_item(this.scrollTarget);
    }
    return root;
  }
}
