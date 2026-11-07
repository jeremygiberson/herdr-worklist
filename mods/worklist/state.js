// Pure state reducer for the worklist mod. No host imports.

export const STALE = 30 * 86_400_000;
export const EXPIRY = 7 * 86_400_000;

export function initial() {
  return { v: 1, sort: "touched", created: {}, touched: {}, shown: null, seen: {}, done: {}, idleOpen: {}, subsShut: {}, gone: {}, removed: {} };
}

const sameStatus = (a, b) => (a === "done" ? "idle" : a) === (b === "done" ? "idle" : b);

// Copy-on-write draft: a map is cloned the first time it is written.
function draft(state) {
  const next = { ...state };
  const cloned = new Set();
  let changed = false;
  const own = (key) => {
    if (!cloned.has(key)) { next[key] = { ...state[key] }; cloned.add(key); }
    return next[key];
  };
  return {
    next,
    get changed() { return changed; },
    set(key, id, value) {
      if (JSON.stringify(next[key][id]) === JSON.stringify(value)) return;
      own(key)[id] = value;
      changed = true;
    },
    del(key, id) {
      if (!(id in next[key])) return;
      delete own(key)[id];
      changed = true;
    },
    scalar(key, value) {
      if (next[key] === value) return;
      next[key] = value;
      changed = true;
    },
  };
}

export function observe(state, snap, now) {
  if (!snap.spaces || snap.spaces.length === 0) return state;
  const d = draft(state);
  const spaceIds = new Set(snap.spaces.map((s) => s.id));

  for (const id of spaceIds) {
    if (d.next.created[id] === undefined) d.set("created", id, snap.born?.[id] ?? now);
  }

  if (snap.shown && snap.shown !== d.next.shown) {
    d.scalar("shown", snap.shown);
    d.set("touched", snap.shown, now);
  }
  if (snap.shown) d.del("removed", snap.shown);

  const addresses = new Set();
  for (const agent of snap.agents) {
    const { address, space, status } = agent;
    addresses.add(address);
    const prev = d.next.seen[address];
    const turn = snap.turns[address] ?? prev?.turn ?? 0;
    if (prev && (turn > prev.turn || !sameStatus(prev.status, status))) d.del("removed", space);
    if (prev && turn > prev.turn) {
      d.set("touched", space, now);
      d.del("done", address);
    }
    if (status === "done" && prev?.status !== "done") d.set("done", address, { at: now, turn });
    if (status === "working") d.del("done", address);
    const at = prev && sameStatus(prev.status, status) ? prev.at : now;
    d.set("seen", address, { status, turn, at });
  }

  // Absence bookkeeping: remember when an id first went missing; drop its
  // entries only after it has been gone for STALE. An empty agents list is
  // treated like an empty spaces list: Herdr may not have reported yet.
  const track = (keys, present, ids) => {
    for (const id of ids) {
      if (present.has(id)) { d.del("gone", id); continue; }
      if (d.next.gone[id] === undefined) d.set("gone", id, now);
      else if (now - d.next.gone[id] > STALE) for (const key of [...keys, "gone"]) d.del(key, id);
    }
  };
  const idsOf = (keys) => new Set(keys.flatMap((k) => Object.keys(d.next[k])));
  const agentKeys = ["seen", "done", "subsShut"];
  const spaceKeys = ["created", "touched", "idleOpen"];
  const agentIds = idsOf(agentKeys);
  const spaceIdsKnown = new Set([...idsOf(spaceKeys), ...Object.keys(d.next.gone)].filter((id) => !agentIds.has(id)));
  track(spaceKeys, spaceIds, spaceIdsKnown);
  if (snap.agents.length > 0) track(agentKeys, addresses, agentIds);

  for (const id of Object.keys(d.next.removed)) if (!spaceIds.has(id)) d.del("removed", id);

  return d.changed ? d.next : state;
}

export function dismiss(state, address) {
  if (!(address in state.done)) return state;
  const done = { ...state.done };
  delete done[address];
  return { ...state, done };
}

export function setSort(state, sort) {
  if ((sort !== "touched" && sort !== "created") || sort === state.sort) return state;
  return { ...state, sort };
}

export function toggle(state, key, id) {
  const map = { ...state[key] };
  if (map[id]) delete map[id]; else map[id] = true;
  return { ...state, [key]: map };
}

const sortKey = (state, id) =>
  (state.sort === "created" ? state.created[id] : state.touched[id] ?? state.created[id]) ?? 0;

export function softRemove(state, id, now) {
  return { ...state, removed: { ...state.removed, [id]: now }, shown: state.shown === id ? null : state.shown };
}

export function restore(state, id) {
  if (!(id in state.removed)) return state;
  const removed = { ...state.removed };
  delete removed[id];
  return { ...state, removed };
}

export function expiredRemovals(state, now) {
  return Object.entries(state.removed).filter(([, at]) => now - at > EXPIRY).map(([id]) => id);
}

export function splitSpaces(spaces, state) {
  const gone = new Set(Object.keys(state.removed));
  return { active: orderSpaces(spaces, state), removed: spaces.filter((s) => gone.has(s.id)) };
}

export function orderSpaces(spaces, state) {
  return spaces
    .filter((s) => !(s.id in state.removed))
    .map((space, i) => ({ space, i, k: sortKey(state, space.id) }))
    .sort((x, y) => y.k - x.k || x.i - y.i)
    .map((x) => x.space);
}

export function ageOf(state, spaceId, now) {
  return now - sortKey(state, spaceId);
}

export function hotCards(state, agents) {
  const blocked = [];
  const done = [];
  for (const { address, status } of agents) {
    if (status === "blocked") blocked.push({ address, kind: "blocked", at: state.seen[address]?.at ?? 0 });
    else if (state.done[address]) done.push({ address, kind: "done", at: state.done[address].at });
  }
  const newest = (a, b) => b.at - a.at;
  return [...blocked.sort(newest), ...done.sort(newest)];
}
