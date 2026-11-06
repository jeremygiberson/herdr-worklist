export const NAME_PREFIXES = ["jeremygiberson", "jeremy-giberson"];
export const DEFAULT_BRANCHES = ["main", "master"];
export const PALETTE = ["#5b8def", "#8b7cf6", "#22a99a", "#e3814f", "#3fae6a", "#d9649a", "#c9a227", "#4fb3d9"];

export function trimBranch(branch, prefixes = NAME_PREFIXES) {
  const parts = branch.split("/");
  if (prefixes.includes(parts[0]) && parts.length > 1 && parts[1] !== "") parts.shift();
  const story = /^sc-(\d+)$/i.exec(parts[0]);
  if (story) parts[0] = story[1];
  return parts.join("/");
}

// Separators other tools put between a repo and a branch in a space's name ("vizion · feature/x").
const NAME_SEPARATORS = [" \u00b7 ", "\u00b7", " - ", " \u2013 "];

// A name made from the branch (by the worktree mod or another tool), not typed by hand.
export function fromBranch(name, branch) {
  const n = (name ?? "").trim();
  if (!branch || !n) return false;
  const last = branch.split("/").filter(Boolean).pop();
  return n === branch || n === last || n === trimBranch(branch) || NAME_SEPARATORS.some((sep) => n.endsWith(sep + branch));
}

export function spaceTitle(space, project) {
  const { name, branch } = space;
  const named = space.named && !fromBranch(name, branch);
  let text = name;
  let dim = null;
  if (!named && branch) {
    if (DEFAULT_BRANCHES.includes(branch)) {
      text = project;
      dim = branch;
    } else {
      text = trimBranch(branch);
    }
  }
  return { text: text || project, dim, tooltip: branch || name };
}

const lastSegment = (path) => path.replace(/\/+$/, "").split("/").pop();

export function projectName(commonDir, folder, home) {
  if (commonDir) {
    if (commonDir.endsWith("/.git")) return lastSegment(commonDir.slice(0, -"/.git".length));
    return lastSegment(commonDir).replace(/\.git$/, "");
  }
  if (!folder || folder === home) return "~";
  return lastSegment(folder);
}

export function projectColor(name) {
  let hash = 0;
  let power = 1;
  for (let i = 0; i < name.length; i++) {
    hash = (hash + Math.imul(name.charCodeAt(i), power)) >>> 0;
    power = Math.imul(power, 31);
  }
  return PALETTE[hash % PALETTE.length];
}

export function duration(ms) {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}
