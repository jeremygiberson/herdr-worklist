// Pure state reducer for the worklist mod. No host imports.

export const STALE = 30 * 86_400_000;

export function initial() {
  return { v: 1, sort: "touched", created: {}, touched: {}, shown: null, seen: {}, done: {}, idleOpen: {}, subsShut: {} };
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

  const addresses = new Set();
  for (const agent of snap.agents) {
    const { address, space, status } = agent;
    addresses.add(address);
    const prev = d.next.seen[address];
    const turn = snap.turns[address] ?? prev?.turn ?? 0;
    if (prev && turn > prev.turn) {
      d.set("touched", space, now);
      d.del("done", address);
    }
    if (status === "done" && prev?.status !== "done") d.set("done", address, { at: now, turn });
    if (status === "working") d.del("done", address);
    const at = prev && sameStatus(prev.status, status) ? prev.at : now;
    d.set("seen", address, { status, turn, at });
  }

  // Prune ids that are absent from the snapshot and untouched for STALE.
  const cutoff = now - STALE;
  const spaceKeys = new Set([...Object.keys(d.next.created), ...Object.keys(d.next.touched), ...Object.keys(d.next.idleOpen)]);
  for (const id of spaceKeys) {
    if (spaceIds.has(id)) continue;
    const t = d.next.touched[id] ?? d.next.created[id] ?? 0;
    if (t >= cutoff) continue;
    for (const key of ["created", "touched", "idleOpen"]) d.del(key, id);
  }
  const agentKeys = new Set([...Object.keys(d.next.seen), ...Object.keys(d.next.done), ...Object.keys(d.next.subsShut)]);
  for (const address of agentKeys) {
    if (addresses.has(address)) continue;
    const t = d.next.seen[address]?.at ?? d.next.done[address]?.at ?? 0;
    if (t >= cutoff) continue;
    for (const key of ["seen", "done", "subsShut"]) d.del(key, address);
  }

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

export function orderSpaces(spaces, state) {
  return spaces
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
