import test from "node:test";
import assert from "node:assert/strict";

import {
  analyzeRussianText,
  buildRussianLanguageContext
} from "../core/russian-language-core.js";
import {
  RUSSIAN_YOUTH_SLANG,
  RUSSIAN_YOUTH_SLANG_VERSION,
  getRussianYouthSlangStats
} from "../core/russian-youth-slang.js";

test("recognizes a broad starter set of contemporary youth slang", () => {
  const text = "Это кринж, но вайб имба. Мы просто чиллим, а он опять рофлит.";
  const result = analyzeRussianText(text);
  const ids = result.matchedEntries.map(entry => entry.id);
  for (const id of ["slang_cringe", "slang_vibe", "slang_imba", "slang_chill", "slang_rofl"]) {
    assert.ok(ids.includes(id), `Expected slang entry: ${id}`);
  }
});

test("recognizes inflected and derived slang forms", () => {
  const result = analyzeRussianText("Он зафлексил, потом зарейджил и начал игнорить всех.");
  const ids = result.matchedEntries.map(entry => entry.id);
  assert.ok(ids.includes("slang_flex"));
  assert.ok(ids.includes("slang_rage"));
  assert.ok(ids.includes("slang_ghost"));
});

test("preserves polysemy candidates instead of forcing one slang meaning", () => {
  const result = analyzeRussianText("Он устроил флекс под музыку.");
  const flex = result.matchedEntries.find(entry => entry.id === "slang_flex");
  assert.ok(flex);
  assert.equal(flex.meanings.length, 2);
});

test("does not mistake ordinary literal base for slang without a phrase trigger", () => {
  const result = analyzeRussianText("Он положил инструменты на базу.");
  assert.equal(result.matchedEntries.some(entry => entry.id === "slang_base"), false);
});

test("makes youth slang available in the director context", () => {
  const context = buildRussianLanguageContext("Это кринж, но у нас сегодня вайб и полная жиза.");
  const ids = context.contextualExpressions.map(entry => entry.id);
  assert.ok(ids.includes("slang_cringe"));
  assert.ok(ids.includes("slang_vibe"));
  assert.ok(ids.includes("slang_zhiza"));
  assert.ok(context.interpretationRules.some(rule => rule.includes("youth slang")));
});

test("keeps slang versioned and reviewable as data", () => {
  const stats = getRussianYouthSlangStats();
  assert.equal(stats.version, RUSSIAN_YOUTH_SLANG_VERSION);
  assert.equal(stats.entryCount, RUSSIAN_YOUTH_SLANG.length);
  assert.ok(stats.entryCount >= 20);
});
