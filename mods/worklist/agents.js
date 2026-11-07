// Which agents a space lists, and what each is called. Pure: no host imports.

export const IDLE_SHOWN = 2;
export const GENERIC_TAB_NAMES = ["terminal", "shell"];

const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();

// Same judgment as Herdr's shipped agents mod: a title that names the work, not the shell or program.
// The path and host checks run on the raw title: stripping would turn "~/x" into "x".
function isTelling(title, raw, program) {
  return (
    title !== "" &&
    title !== program?.name &&
    title.toLowerCase() !== program?.key &&
    !/^[~/]|^[A-Za-z]:\\/.test(raw.trim()) &&
    !title.includes("@")
  );
}

export function agentLabel(agent, tab) {
  if (tab?.named && tab.name !== agent.program?.name && !GENERIC_TAB_NAMES.includes(tab.name.trim().toLowerCase())) return tab.name;
  const raw = agent.title ?? "";
  const title = clean(raw);
  return isTelling(title, raw, agent.program) ? title : agent.program.name;
}

export function listAgents(agents, ctx) {
  const always = (a) => a.status === "working" || a.status === "blocked" || a.address in ctx.done || a.address === ctx.focused;
  const seenAt = (a) => ctx.seen[a.address]?.at ?? 0;
  const idle = agents.filter((a) => !always(a));
  const keep = new Set(ctx.open ? idle : [...idle].sort((x, y) => seenAt(y) - seenAt(x)).slice(0, IDLE_SHOWN));
  const shown = agents.filter((a) => always(a) || keep.has(a)).sort((x, y) => seenAt(y) - seenAt(x));
  return { shown, hidden: agents.length - shown.length };
}

export function subAgents(terminals, address) {
  const out = [];
  const walk = (parent) => {
    for (const t of terminals) {
      if (t.parent === parent && t.state === "live") {
        out.push(t);
        walk(t.address);
      }
    }
  };
  walk(address);
  return out;
}
