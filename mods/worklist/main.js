// The worklist sidebar: every space by recency, each with its agents folded in.
// State and wiring live here; the pure rules are in naming/state/agents/store,
// the drawing in ui.js.

import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import {
  spaces, agents, terminals, panes, focused, layout, theme, settings, run, openOverlay, setAgentOrder,
  exec, hc, home, appHome, readTextFile, writeTextFile,
} from "herdr";
import { spaceTitle, projectName, projectColor, duration } from "./naming.js";
import { initial, observe, setSort, toggle, orderSpaces, ageOf, hotCards, dismiss } from "./state.js";
import { agentLabel, listAgents, subAgents } from "./agents.js";
import { FILE, load, serialize } from "./store.js";
import { header, titleRow, agentsBox, agentRow, subRow, moreIdle, rail, hotSection } from "./ui.js";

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
    this.ticking = false;
    cx.spawn(async (cx) => {
      this.state = await load(async (file) => {
        const text = await readTextFile(`${appHome()}/${file}`);
        this.lastText = text;
        return text;
      });
      this.loaded = true;
      this.tick(cx);
      cx.notify();
    });
    cx.timer.every(2000, (cx) => this.tick(cx));
    cx.timer.every(30000, (cx) => cx.notify());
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
        changed = (await this.lookProjects()) || changed;
        if (changed) cx.notify();
      } finally {
        this.ticking = false;
      }
    });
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

  mutate(next, cx) {
    if (next === this.state) return;
    this.state = next;
    this.dirty = true;
    cx.notify();
  }

  // One space: its title row, then its agents on the faint bar.
  group(t, r, font, now) {
    const { space, title, color } = r;
    const st = this.state;
    const tabs = new Map((space.tabs ?? []).map((c) => [c.id, c]));
    const kids = [];
    for (const a of r.agents.shown) {
      const subs = r.subs[a.address];
      const seen = st.seen[a.address];
      const status = a.address in st.done || a.status === "done" ? "done" : a.status;
      kids.push(agentRow(t, {
        address: a.address,
        status,
        label: agentLabel(a, tabs.get(a.tab)),
        idle: status === "idle",
        age: seen ? duration(now - seen.at) : null,
        program: a.program,
        subs: subs.length,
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
        onMenu: () => openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260, props: { tab: "space", target: { id: space.id } } }),
      }))
      .when(kids.length > 0, (el) => el.child(agentsBox(t, color, kids)));
  }

  // The hot cards, each joined to its agent and to its space's row.
  hot(rows, font, now) {
    const byAddress = new Map(agents().map((a) => [a.address, a]));
    const bySpace = new Map(rows.map((r) => [r.space.id, r]));
    return hotCards(this.state, [...byAddress.values()]).flatMap((c) => {
      const a = byAddress.get(c.address);
      const r = a && bySpace.get(a.space);
      if (!r) return [];
      const tab = (r.space.tabs ?? []).find((x) => x.id === a.tab);
      return [{
        ...c,
        age: duration(now - c.at),
        title: r.title,
        project: r.project,
        color: r.color,
        label: agentLabel(a, tab),
        program: a.program,
        pane: a.pane,
        font,
        onOpen: () => run("pane.focus", { pane: a.pane }),
        onDismiss: (cx) => this.mutate(dismiss(this.state, c.address), cx),
      }];
    });
  }

  render() {
    const t = theme();
    if (this.loaded && this.backfilled) {
      const sp = spaces(), ag = agents(), ts = terminals(), f = focused();
      const turns = Object.fromEntries(ts.filter((x) => typeof x.turn === "number").map((x) => [x.address, x.turn]));
      const next = observe(this.state, { spaces: sp, agents: ag, turns, shown: f?.space ?? null, born: this.born }, Date.now());
      if (next !== this.state) { this.state = next; this.dirty = true; }
    }
    const rows = this.rows();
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
      return root.child(v_flex().id("wl-rail").h(TALL).min_h(0).flex_shrink(1).overflow_y_scrollbar().child(rail(t, railRows, this.hot(rows, font, now).length)));
    }
    // At most 45% of the sidebar, so the space list never leaves the screen.
    const cap = this.size ? Math.floor(0.45 * this.size.height) : undefined;
    const hot = hotSection(t, this.hot(rows, font, now), { over: this.over, maxHeight: cap });
    return root
      .when(Boolean(hot), (el) => el.child(hot))
      .child(header(t, {
        sort: this.state.sort,
        onSort: (cx) => this.mutate(setSort(this.state, this.state.sort === "touched" ? "created" : "touched"), cx),
      }))
      .child(v_flex().id("wl-list").h(TALL).min_h(0).flex_shrink(1).pb(10).overflow_y_scrollbar()
        .children(rows.map((r) => this.group(t, r, font, now))));
  }
}
