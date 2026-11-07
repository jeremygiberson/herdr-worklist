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

export function parseConversation(text) {
  const result = { model: null, effort: null, context: null, windowSize: null, pendingTool: null, lastMessage: null };
  let last = null;
  for (const line of String(text || "").split("\n")) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      if (entry && entry.type === "assistant" && entry.message) last = entry;
    } catch {
      // skip malformed lines (e.g. partially written tail)
    }
  }
  if (!last) return result;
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
  return result;
}
