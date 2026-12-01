// Pure parsing/formatting helpers for Claude Code session details. No Herdr imports.

const MODEL_NAMES = {
  "claude-opus-4-6": "Opus 4.6",
  "claude-sonnet-5-5": "Sonnet 5.5",
  "claude-haiku-5-5": "Haiku 5.5",
  "claude-fable-5-1": "Fable 5.1",
  "claude-sonnet-4-5-20250514": "Sonnet 4.5",
};

const DEFAULT_WINDOW = 200000;

const MODEL_WINDOWS = {
  "claude-opus-4-6": 200000,
  "claude-sonnet-5-5": 200000,
  "claude-haiku-5-5": 200000,
  "claude-fable-5-1": 200000,
  "claude-sonnet-4-5-20250514": 200000,
};

export function modelName(id) {
  return MODEL_NAMES[id] ?? id;
}

export function contextWindow(model) {
  return MODEL_WINDOWS[model] ?? DEFAULT_WINDOW;
}

export function windowLabel(tokens) {
  if (tokens >= 1000000) return `${tokens / 1000000}M`;
  return `${tokens / 1000}k`;
}

export function contextPercent(usage, model) {
  if (!usage) return null;
  const used =
    (usage.input_tokens || 0) +
    (usage.cache_creation_input_tokens || 0) +
    (usage.cache_read_input_tokens || 0);
  const window = contextWindow(model);
  return Math.round((used / window) * 100);
}

export function contextColor(pct) {
  return pct < 50 ? "green" : pct < 80 ? "amber" : "red";
}

export function firstSentence(text) {
  if (!text) return null;
  const line = String(text).trim().split("\n")[0];
  const m = line.match(/^.*?[.!?](?=\s|$)/);
  let s = (m ? m[0] : line).trim();
  if (!s) return null;
  if (s.length > 120) s = s.slice(0, 120) + "…";
  return s;
}

function messageText(entry) {
  if (entry.type !== "user" && entry.type !== "assistant") return null;
  const content = entry.message?.content;
  if (typeof content === "string") {
    const t = content.trim();
    return t || null;
  }
  if (Array.isArray(content)) {
    for (const block of content) {
      if (block?.type === "text" && block.text?.trim()) return block.text.trim();
    }
  }
  return null;
}

function isRealUserText(text) {
  if (!text) return false;
  if (text.startsWith("<")) return false;
  if (text.startsWith("[Image:")) return false;
  if (text.startsWith("Base directory for this skill:")) return false;
  return true;
}

function truncMsg(text) {
  if (!text) return null;
  const line = text.split("\n").find((l) => l.trim()) || "";
  const t = line.trim();
  return !t ? null : t.length <= 150 ? t : t.slice(0, 150) + "…";
}

function buildFlow(msgs) {
  const flow = { opening: null, lastHuman: null, followingAgent: null, omittedAgentCount: 0, turnsBetween: 0, isSingle: false, isComplete: false };
  if (!msgs.length) return flow;
  const userIdxs = [];
  for (let i = 0; i < msgs.length; i++) if (msgs[i].role === "user") userIdxs.push(i);
  if (!userIdxs.length) return flow;
  flow.opening = truncMsg(msgs[userIdxs[0]].text);
  flow.isComplete = true;
  const lastHI = userIdxs[userIdxs.length - 1];
  flow.lastHuman = truncMsg(msgs[lastHI].text);
  flow.isSingle = userIdxs.length === 1;
  if (userIdxs.length >= 2) {
    flow.turnsBetween = userIdxs.length - 2;
  }
  const after = [];
  for (let i = lastHI + 1; i < msgs.length; i++) if (msgs[i].role === "assistant") after.push(i);
  if (after.length > 0) {
    flow.followingAgent = truncMsg(msgs[after[after.length - 1]].text);
    flow.omittedAgentCount = after.length - 1;
  }
  return flow;
}

export function parseConversation(text) {
  const result = { model: null, effort: null, context: null, windowSize: null, pendingTool: null, lastMessage: null, flow: null };
  let last = null;
  const msgs = [];
  for (const line of String(text || "").split("\n")) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      if (!entry) continue;
      if (entry.type === "assistant" && entry.message) last = entry;
      const t = messageText(entry);
      if (t && (entry.type === "assistant" || isRealUserText(t))) msgs.push({ role: entry.type, text: t });
    } catch {}
  }
  if (last) {
    const msg = last.message;
    const content = Array.isArray(msg.content) ? msg.content : [];
    result.model = msg.model ? modelName(msg.model) : null;
    result.effort = last.effort ?? null;
    result.context = contextPercent(msg.usage, msg.model);
    result.windowSize = windowLabel(contextWindow(msg.model));
    const tail = content[content.length - 1];
    if (tail && tail.type === "tool_use") result.pendingTool = { name: tail.name, input: tail.input };
    const texts = content.filter((b) => b.type === "text");
    if (texts.length) result.lastMessage = firstSentence(texts[texts.length - 1].text);
  }
  result.flow = buildFlow(msgs);
  return result;
}

