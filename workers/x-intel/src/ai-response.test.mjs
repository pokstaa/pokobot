import test from "node:test";
import assert from "node:assert/strict";
import { parseWorkersAiResponse } from "./ai-response.mjs";

test("accepts Workers AI JSON mode response objects", () => {
  const result = parseWorkersAiResponse({ response: { summary: "Measured evidence only.", riskLevel: "UNKNOWN" } });
  assert.equal(result.summary, "Measured evidence only.");
  assert.equal(result.riskLevel, "UNKNOWN");
});

test("parses fenced JSON from OpenAI-compatible message content", () => {
  const result = parseWorkersAiResponse({ choices: [{ message: { content: '```json\n{"summary":"Parsed text","riskLevel":"LOW"}\n```' } }] });
  assert.equal(result.summary, "Parsed text");
  assert.equal(result.riskLevel, "LOW");
});

test("parses text content parts", () => {
  const result = parseWorkersAiResponse({ choices: [{ message: { content: [{ type: "text", text: '{"summary":"Text part"}' }] } }] });
  assert.equal(result.summary, "Text part");
});

test("rejects unstructured model output", () => {
  assert.throws(() => parseWorkersAiResponse({ response: "I cannot provide JSON" }), /structured JSON/);
});
