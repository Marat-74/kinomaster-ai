import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyzeRussianText } from "../core/russian-language-core.js";
import { analyzeStoryMeaning } from "../core/story-semantic-analyzer.js";

const benchmark = JSON.parse(readFileSync(
  new URL("./fixtures/russian-understanding-benchmark.json", import.meta.url),
  "utf8"
));

test("Russian understanding benchmark contains 100 annotated cases", () => {
  assert.equal(benchmark.caseCount, 100);
  assert.equal(benchmark.cases.length, 100);
  assert.deepEqual(benchmark.categories, {
    colloquial: 20,
    morphology_cases: 20,
    ambiguity_context: 20,
    idiom_figures: 20,
    slang_internet: 20
  });
});

test("every benchmark case is analyzable by the current Russian core", () => {
  for (const item of benchmark.cases) {
    assert.ok(item.id && item.text && item.category, `Invalid case: ${item.id}`);
    assert.ok(item.gold && item.gold.actor && item.gold.action, `Missing annotation: ${item.id}`);
    const result = analyzeRussianText(item.text);
    assert.ok(result.tokens.length > 0, `No tokens: ${item.id}`);
    assert.equal(result.languageHint, "ru", `Wrong language hint: ${item.id}`);
    assert.ok(result.morphology, `No morphology result: ${item.id}`);
    const story = analyzeStoryMeaning(item.text);
    assert.ok(story.eventCount > 0, `No story event: ${item.id}`);
  }
});
