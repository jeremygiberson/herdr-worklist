import test from "node:test";
import assert from "node:assert/strict";
import { modelName, contextPercent, contextColor, contextWindow, windowLabel, parseConversation, firstSentence } from "../mods/worklist/details.js";

test("modelName maps known models", () => {
  assert.equal(modelName("claude-opus-4-6"), "Opus 4.6");
  assert.equal(modelName("claude-sonnet-5-5"), "Sonnet 5.5");
  assert.equal(modelName("claude-haiku-5-5"), "Haiku 5.5");
  assert.equal(modelName("claude-fable-5-1"), "Fable 5.1");
  assert.equal(modelName("claude-sonnet-4-5-20250514"), "Sonnet 4.5");
  assert.equal(modelName("unknown-model"), "unknown-model");
});

test("contextPercent calculates from usage", () => {
  const usage = { input_tokens: 50, cache_creation_input_tokens: 500, cache_read_input_tokens: 99450 };
  assert.equal(contextPercent(usage, "claude-opus-4-6"), 50);
  assert.equal(contextPercent(null, "claude-opus-4-6"), null);
  assert.equal(contextPercent({}, "claude-opus-4-6"), 0);
});

test("contextWindow returns model window or default", () => {
  assert.equal(contextWindow("claude-opus-4-6"), 200000);
  assert.equal(contextWindow("unknown-model"), 200000);
});

test("windowLabel formats token counts", () => {
  assert.equal(windowLabel(200000), "200k");
  assert.equal(windowLabel(1000000), "1M");
  assert.equal(windowLabel(256000), "256k");
});

test("contextColor thresholds", () => {
  assert.equal(contextColor(0), "green");
  assert.equal(contextColor(49), "green");
  assert.equal(contextColor(50), "amber");
  assert.equal(contextColor(79), "amber");
  assert.equal(contextColor(80), "red");
  assert.equal(contextColor(100), "red");
});

test("parseConversation extracts last assistant info", () => {
  const lines = [
    JSON.stringify({ type: "assistant", message: { model: "claude-opus-4-6", content: [{ type: "text", text: "Hello world. More text." }], usage: { input_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } }, effort: "high" }),
    JSON.stringify({ type: "assistant", message: { model: "claude-sonnet-5-5", content: [{ type: "text", text: "Done now." }, { type: "tool_use", name: "Bash", input: { command: "ls" } }], usage: { input_tokens: 0, cache_creation_input_tokens: 1000, cache_read_input_tokens: 99000 } }, effort: "medium" }),
  ].join("\n");
  const r = parseConversation(lines);
  assert.equal(r.model, "Sonnet 5.5");
  assert.equal(r.effort, "medium");
  assert.equal(r.context, 50);
  assert.equal(r.windowSize, "200k");
  assert.equal(r.pendingTool.name, "Bash");
  assert.equal(r.pendingTool.input.command, "ls");
  assert.equal(r.lastMessage, "Done now.");
});

test("parseConversation with no assistant entries", () => {
  const lines = JSON.stringify({ type: "system", content: "hello" });
  const r = parseConversation(lines);
  assert.equal(r.model, null);
  assert.equal(r.effort, null);
  assert.equal(r.context, null);
  assert.equal(r.pendingTool, null);
  assert.equal(r.lastMessage, null);
});

test("parseConversation pending tool only when last content block is tool_use", () => {
  const lines = [
    JSON.stringify({ type: "assistant", message: { model: "claude-opus-4-6", content: [{ type: "tool_use", name: "Read", input: { file_path: "/a" } }, { type: "text", text: "All done." }], usage: { input_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } }, effort: "high" }),
  ].join("\n");
  const r = parseConversation(lines);
  assert.equal(r.pendingTool, null);
  assert.equal(r.lastMessage, "All done.");
});

test("parseConversation skips malformed lines", () => {
  const good = JSON.stringify({ type: "assistant", message: { model: "claude-opus-4-6", content: [] } });
  const r = parseConversation("not json\n" + good + "\n{broken");
  assert.equal(r.model, "Opus 4.6");
});

test("firstSentence extracts first sentence", () => {
  assert.equal(firstSentence("Hello world. More stuff."), "Hello world.");
  assert.equal(firstSentence("Done!\nNext line"), "Done!");
  assert.equal(firstSentence("A".repeat(200)), "A".repeat(120) + "…");
  assert.equal(firstSentence(""), null);
  assert.equal(firstSentence(null), null);
});
