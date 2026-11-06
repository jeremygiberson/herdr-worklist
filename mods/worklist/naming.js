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

export function spaceTitle(space, project) {
  const { name, named, branch } = space;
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
