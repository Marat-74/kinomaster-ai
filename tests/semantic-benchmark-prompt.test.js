import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSemanticBenchmarkPrompt,
  SEMANTIC_BENCHMARK_PROMPT_VERSION
} from "../core/semantic-benchmark-prompt.js";

test("builds a focused semantic-only prompt with the canonical relation registry", () => {
  const prompt = buildSemanticBenchmarkPrompt({
    story: "Петрович попросил Кузьму не шуметь.",
    language: "ru",
    context: "Петрович и Кузьма — герои истории."
  });

  assert.equal(SEMANTIC_BENCHMARK_PROMPT_VERSION, "1.0.0");
  assert.match(prompt.system, /semanticRelationRegistry/);
  assert.match(prompt.system, /embeddedNegation/);
  assert.match(prompt.system, /addressee:unknown/);
  assert.match(prompt.user, /Петрович попросил Кузьму не шуметь/);
  assert.match(prompt.user, /Петрович и Кузьма/);
  assert.deepEqual(Object.keys(prompt.responseFormat), ["semanticEvents"]);
  assert.ok(Array.isArray(prompt.responseFormat.semanticEvents));
  assert.equal(prompt.responseFormat.semanticEvents[0].embeddedNegation, false);
});

test("rejects empty or oversized semantic benchmark stories", () => {
  assert.throws(() => buildSemanticBenchmarkPrompt({ story: " " }), /non-empty/);
  assert.throws(() => buildSemanticBenchmarkPrompt({ story: "а".repeat(20001) }), /20000/);
  assert.throws(() => buildSemanticBenchmarkPrompt({ story: "Текст", context: "а".repeat(5001) }), /5000/);
});
