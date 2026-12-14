import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeRussianSemanticRelations,
  getRussianActionConcepts,
  RUSSIAN_SEMANTIC_RELATIONS_VERSION
} from "../core/russian-semantic-relations.js";

test("recognizes context-scoped paraphrases for departure", () => {
  const result = analyzeRussianSemanticRelations("Кузьма дал дёру со двора.");
  const match = result.matches.find(item => item.id === "movement.depart");
  assert.ok(match);
  assert.ok(match.matchedSynonyms.includes("дать деру"));
});

test("distinguishes approach from departure", () => {
  const approach = analyzeRussianSemanticRelations("Гусь тихонько подкрадывается к лавочке.");
  const departure = analyzeRussianSemanticRelations("Гусь умчался прочь.");
  assert.ok(approach.matches.some(item => item.id === "movement.approach"));
  assert.ok(departure.matches.some(item => item.id === "movement.depart"));
});

test("exposes explicit antonym contrasts for vertical movement", () => {
  const result = analyzeRussianSemanticRelations("Петрович уронил пирожок.");
  const match = result.matches.find(item => item.id === "posture.lower");
  assert.ok(match);
  assert.ok(match.matchedSynonyms.includes("уронить"));
  assert.ok(match.matchedOpposites.includes("поднять"));
});

test("keeps emotional state separate from visible action", () => {
  const result = analyzeRussianSemanticRelations("Кузьма испугался.");
  const match = result.matches.find(item => item.id === "emotion.fear");
  assert.ok(match);
  assert.match(match.frames[0], /do not infer a visible action/);
});

test("does not match a trigger as a substring inside another word", () => {
  const result = analyzeRussianSemanticRelations("Он побежал.");
  assert.equal(result.matches.some(item => item.id === "motion.stop"), false);
});

test("provides reusable action concepts and a stable version", () => {
  assert.equal(RUSSIAN_SEMANTIC_RELATIONS_VERSION, "0.1.0");
  assert.ok(getRussianActionConcepts().length >= 10);
});
