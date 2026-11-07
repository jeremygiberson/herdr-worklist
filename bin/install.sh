#!/bin/sh
# Copies the mod into Herdr's folder. mod.json goes first: Herdr docks a stray
# block for a mod folder it first sees without one.
set -e
src="$(cd "$(dirname "$0")/.." && pwd)/mods/worklist"
dest="$HOME/.config/herdr-app/mods/worklist"
mkdir -p "$dest"
cp "$src/mod.json" "$dest/mod.json"
rsync -a --delete --exclude jsconfig.json --exclude '*.d.ts' "$src/" "$dest/"
# The menu mod has no SVGs, so it can be a link.
mkdir -p "$HOME/.config/herdr-app/mods"
ln -sfn "$(cd "$(dirname "$0")/.." && pwd)/mods/worklist-menu" "$HOME/.config/herdr-app/mods/worklist-menu"
