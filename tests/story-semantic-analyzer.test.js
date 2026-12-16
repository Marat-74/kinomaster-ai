import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeStoryMeaning,
  compareStoryEventMeaning,
  STORY_SEMANTIC_ANALYZER_VERSION
} from "../core/story-semantic-analyzer.js";

test("builds an ordered event sequence from compound story sentences", () => {
  const result = analyzeStoryMeaning("Кузьма пугается, хватает пирожок и убегает. Петрович смотрит ему вслед.");
  assert.equal(result.version, STORY_SEMANTIC_ANALYZER_VERSION);
  assert.ok(result.events.length >= 3);
  assert.deepEqual(result.events.map(event => event.sequence), result.events.map((_, index) => index + 1));
  assert.ok(result.events.some(event => event.actions.some(action => action.id === "transfer.take")));
  assert.ok(result.events.some(event => event.actions.some(action => action.id === "movement.depart")));
  const takeIndex = result.events.findIndex(event => event.actions.some(action => action.id === "transfer.take"));
  const runIndex = result.events.findIndex(event => event.actions.some(action => action.id === "movement.depart"));
  assert.ok(takeIndex < runIndex, "taking the pie must precede running away");
  assert.ok(result.events[takeIndex].actions[0].actorPhrase);
});

test("recognizes paraphrases as the same action concept", () => {
  const result = compareStoryEventMeaning("Кузьма убегает.", "Кузьма даёт дёру.");
  assert.ok(result.sourceActions.includes("movement.depart") || result.sourceActions.includes("motion.run"));
  assert.equal(result.equivalent, true);
});

test("detects an antonym that reverses the action", () => {
  const result = compareStoryEventMeaning("Петрович поднимает пирожок.", "Петрович роняет пирожок.");
  assert.equal(result.equivalent, false);
  assert.ok(result.mismatches.includes("opposite_action_detected") || result.mismatches.includes("action_concept_mismatch"));
});

test("does not confuse an attempt with a completed theft", () => {
  const result = compareStoryEventMeaning("Кузьма пытается украсть пирожок.", "Кузьма крадёт пирожок.");
  assert.equal(result.equivalent, false);
  assert.ok(result.mismatches.includes("modality_mismatch"));
});

test("detects negation changes", () => {
  const result = compareStoryEventMeaning("Петрович не замечает Кузьму.", "Петрович замечает Кузьму.");
  assert.equal(result.equivalent, false);
  assert.ok(result.mismatches.includes("negation_mismatch"));
});

test("does not treat production requirements as plot events", () => {
  const result = analyzeStoryMeaning("Кузьма убегает. Все реплики должны быть на русском языке.");
  assert.ok(result.events.some(event => /убегает/.test(event.sourceText)));
  assert.equal(result.events.some(event => /реплики должны/.test(event.sourceText)), false);
});

test("recognizes common inflected Russian transfer and departure verbs", () => {
  const cases = [
    ["Петрович дал Кузьме пирожок.", "transfer.give"],
    ["Кузьма выхватил у Петровича корзину.", "transfer.take"],
    ["Кузьма убежал от сердитого хозяина.", "movement.depart"]
  ];

  for (const [source, expectedConcept] of cases) {
    const result = analyzeStoryMeaning(source);
    assert.ok(
      result.events.some(event => event.actions.some(action => action.id === expectedConcept)),
      `Expected ${expectedConcept} in: ${source}`
    );
  }
});

test("keeps the explicit subject for a simple transfer event", () => {
  const result = analyzeStoryMeaning("Петрович дал Кузьме пирожок.");
  const action = result.events.flatMap(event => event.actions)
    .find(item => item.id === "transfer.give");
  assert.ok(action);
  assert.match(action.actorPhrase, /Петрович/u);
});

test("keeps embedded negation inside a request separate from the request itself", () => {
  const result = analyzeStoryMeaning("Петрович попросил Кузьму не шуметь.");
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].negated, false);
  assert.equal(result.events[0].embeddedNegation, true);
  assert.equal(result.events[0].modality, "request");

  const comparison = compareStoryEventMeaning(
    "Петрович попросил Кузьму не шуметь.",
    "Петрович попросил Кузьму шуметь."
  );
  assert.equal(comparison.equivalent, false);
  assert.ok(comparison.mismatches.includes("embedded_negation_mismatch"));
});

test("recognizes near-miss, belief, promise and command modalities", () => {
  const cases = [
    ["Петрович чуть не подавился.", "near_miss"],
    ["Кузьма думал, что его не заметят.", "belief"],
    ["Петрович обещал Кузьме вернуться.", "promise"],
    ["А ну верни на место!", "command"]
  ];
  for (const [source, expected] of cases) {
    const result = analyzeStoryMeaning(source);
    assert.equal(result.events[0]?.modality, expected, source);
  }
});
