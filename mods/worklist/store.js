// Saved-state validation and (de)serialisation. No host imports.
import { initial } from "./state.js";

export const FILE = "data/worklist.json";

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const num = (x) => typeof x === "number" && Number.isFinite(x);

// Copy the entries of `raw` whose value passes `ok`; map them through `pick`.
function entries(raw, ok, pick = (v) => v) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) if (ok(v)) out[k] = pick(v);
  return out;
}

export function normalize(raw) {
  if (!isObj(raw) || raw.v !== 1) return initial();
  return {
    v: 1,
    sort: raw.sort === "created" ? "created" : "touched",
    created: entries(raw.created, num),
    touched: entries(raw.touched, num),
    shown: typeof raw.shown === "string" ? raw.shown : null,
    seen: entries(raw.seen, (v) => isObj(v) && typeof v.status === "string" && num(v.turn) && num(v.at),
      (v) => ({ status: v.status, turn: v.turn, at: v.at })),
    done: entries(raw.done, (v) => isObj(v) && num(v.at) && num(v.turn), (v) => ({ at: v.at, turn: v.turn })),
    idleOpen: entries(raw.idleOpen, (v) => v === true),
    subsShut: entries(raw.subsShut, (v) => v === true),
    gone: entries(raw.gone, num),
    removed: entries(raw.removed, num),
  };
}

export function serialize(state) {
  return JSON.stringify(state, null, 2) + "\n";
}

export async function load(read) {
  try {
    const text = await read(FILE);
    if (text == null) return initial();
    return normalize(JSON.parse(text));
  } catch {
    return initial();
  }
}
