# herdr-worklist

A Herdr app mod named `worklist` that replaces the Spaces and Agents blocks in the sidebar with one list: a transient "Needs you" hot list on top, then every space newest first, each with its agents folded underneath. See `docs/superpowers/specs/2026-11-06-worklist-design.md`.

Run the tests with `node --test test/*.test.mjs`.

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
