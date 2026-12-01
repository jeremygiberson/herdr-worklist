# herdr-worklist

A sidebar mod for [Herdr](https://herdr.dev) that replaces the default Spaces and Agents blocks with a unified worklist view. Every space is listed by recency, with its Claude Code agents folded in underneath — including live model info, context usage, and conversation excerpts.

![Worklist sidebar](screenshot.png)

## Features

**Hot cards** — Agents that need your attention ("blocked" or "done") float to the top in a "NEEDS YOU" section with dismiss buttons, so you never miss a blocked agent buried in a long space list.

**Agent details** — Each agent row shows:
- The opening message of the conversation (instead of just the terminal label)
- Model, effort level, and context window usage (e.g. `Opus 4.6 · high · 76% [200k]`)
- Conversation excerpts: the last human message, earlier turn count, and Claude's latest reply

**Active space highlight** — The active space gets a 2px full-color left border (instead of the default 1px dimmed one), and the focused agent row gets a persistent hover background so you can always see where you are.

**Auto-scroll** — When you switch spaces, the sidebar auto-scrolls to bring the active space into view, with a 4-second settling window to handle backfill timing.

**Soft-removed spaces** — Spaces you've soft-removed are hidden behind a "N removed" toggle. They stay accessible but out of the way.

**Sort** — Toggle between sorting by creation date or last-touched.

**Sub-agents** — Expandable sub-agent counts on each agent row.

## Structure

| File | Purpose |
|------|---------|
| `main.js` | View class: state management, data fetching, rendering |
| `ui.js` | Drawing helpers: title rows, agent rows, hot cards, conversation excerpts |
| `details.js` | Conversation JSONL parsing: model, context %, message flow extraction |
| `state.js` | Pure state logic: sorting, hot card tracking, soft-remove, expiry |
| `agents.js` | Agent listing and labeling helpers |
| `naming.js` | Space title, project name/color derivation, duration formatting |
| `store.js` | Persistent state load/save with compare-and-write |

## Install

1. `bin/install.sh` copies `mods/worklist` to `~/.config/herdr-app/mods/worklist`. Run it again after every change. It makes a copy because a symlink leaves the icons blank.
2. In `~/.config/herdr-app/layouts/main-launcher.json`, inside the node `id: "sidebar-lists"`:
   - in the block `id: "spaces"`, change `"content": { "mod": "spaces" }` to `"content": { "mod": "worklist" }`, keeping its id and size;
   - delete the block `id: "agents"` (`"content": { "mod": "agents" }`).
3. Check: `herdr-app check mods/worklist`, then `herdr-app status` should show `"errors": []`, and there should be no `~/.config/herdr-app/layout.error`.

The mod saves its state (space order, sort choice, Done cards) in `~/.config/herdr-app/data/worklist.json`. It installs no keys.

## Remove

1. In `~/.config/herdr-app/layouts/main-launcher.json`, put `"mod": "spaces"` back in the `spaces` block. Inside `sidebar-lists`, after `spaces-section`, re-add:
   ```json
   { "id": "agents", "type": "block", "content": { "mod": "agents" }, "size": { "weight": 1 }, "min": 90 }
   ```
2. Delete `~/.config/herdr-app/mods/worklist/` and `~/.config/herdr-app/data/worklist.json`.
3. Remove the `mods/worklist` entry from `~/.config/herdr-app/CUSTOMIZATIONS.md`.

## Tests

```bash
node --test test/*.test.mjs
```

## License

MIT
