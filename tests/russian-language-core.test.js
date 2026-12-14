import test from "node:test";
import assert from "node:assert/strict";

import {
  RUSSIAN_LANGUAGE_CORE_VERSION,
  analyzeRussianText,
  buildRussianLanguageContext,
  getRussianLanguageResourceStats,
  normalizeRussianText,
  splitRussianSentences,
  tokenizeRussianText
} from "../core/russian-language-core.js";

test("normalizes Russian orthographic variants without losing the source", () => {
  assert.equal(normalizeRussianText("Ёлки-палки, ДА ЛАДНО!"), "елки-палки, да ладно!");
  assert.deepEqual(tokenizeRussianText("Петровичу дали пирожок."), ["петровичу", "дали", "пирожок"]);
});

test("splits Russian dialogue and narration into sentences", () => {
  assert.deepEqual(
    splitRussianSentences("Ну что? Пошли! — сказал он. А потом вернулся."),
    ["Ну что?", "Пошли!", "— сказал он.", "А потом вернулся."]
  );
});

test("recognizes idiomatic departure without literal interpretation", () => {
  const result = analyzeRussianText("Кузьма дал дёру, когда Петрович обернулся!");
  const entry = result.matchedEntries.find(item => item.id === "departure_run_01");
  assert.ok(entry);
  assert.ok(result.signals.includes("emphatic_or_emotional_delivery"));
  assert.equal(result.languageHint, "ru");
  assert.ok(result.morphology);
  assert.equal(result.morphology.provider, "builtin-heuristic");
});

test("recognizes colloquial theft and stealth vocabulary", () => {
  const result = analyzeRussianText("Он втихаря прикарманил чужую вещь.");
  assert.ok(result.matchedEntries.some(item => item.id === "steal_take_01"));
  assert.ok(result.matchedEntries.some(item => item.id === "sneak_01"));
});

test("recognizes speech acts separately from physical events", () => {
  const result = analyzeRussianText("Держи язык за зубами, а то я тебе покажу!");
  assert.ok(result.matchedEntries.some(item => item.id === "silence_01"));
  assert.ok(result.matchedEntries.some(item => item.id === "warning_01"));
  assert.ok(result.signals.includes("emphatic_or_emotional_delivery"));
});

test("recognizes figurative emotions and sarcasm as contextual possibilities", () => {
  const result = analyzeRussianText("Ну конечно, ты просто молодец! Я чуть со смеху не умер.");
  assert.ok(result.matchedEntries.some(item => item.id === "sarcasm_01"));
  assert.ok(result.matchedEntries.some(item => item.id === "exaggeration_01"));
});

test("builds a provider-neutral language context for the director", () => {
  const context = buildRussianLanguageContext(
    "Кузьма решил смыться, но Петрович заметил его и крикнул: «Ну ты даёшь!»"
  );
  assert.equal(context.language, "ru");
  assert.ok(context.interpretationRules.length >= 8);
  assert.ok(context.contextualExpressions.some(item => item.id === "departure_run_01"));
  assert.ok(context.contextualExpressions.some(item => item.id === "reaction_surprise_01"));
});

test("keeps the vocabulary open rather than treating unknown words as errors", () => {
  const result = analyzeRussianText("Персонаж использовал новое слово из местного говора.");
  assert.equal(result.languageHint, "ru");
  assert.equal(result.matchedEntries.length, 0);
});

test("reports reviewed resource size and category coverage", () => {
  const stats = getRussianLanguageResourceStats();
  assert.equal(RUSSIAN_LANGUAGE_CORE_VERSION, "0.1.0");
  assert.ok(stats.expressionCount >= 35);
  assert.ok(stats.categories.speech_act >= 1);
  assert.ok(stats.categories.action_idiom >= 1);
});


test("exposes morphology hypotheses to the director language context", () => {
  const context = buildRussianLanguageContext("Петровичу дали пирожок, а Кузьма убежал.");
  assert.ok(context.morphology);
  assert.ok(context.morphology.tokens.length > 0);
  assert.equal(context.morphology.isComplete, false);
});
