import test from "node:test";
import assert from "node:assert/strict";

import {
  RUSSIAN_MORPHOLOGY_VERSION,
  analyzeRussianMorphology,
  analyzeRussianMorphologySync
} from "../core/russian-morphology.js";

test("returns explicit uncertainty instead of claiming complete parsing", () => {
  const result = analyzeRussianMorphologySync("Петровичу дали пирожок.");
  assert.equal(result.provider, "builtin-heuristic");
  assert.equal(result.isComplete, false);
  assert.ok(result.tokens.length >= 3);
});

test("recognizes inflected pronouns and their possible grammatical cases", () => {
  const result = analyzeRussianMorphologySync("Он подошёл к нему и увидел его.");
  const pronouns = result.tokens.filter(token => token.probableClass === "pronoun");
  assert.ok(pronouns.some(token => token.normalized === "он"));
  assert.ok(pronouns.some(token => token.normalized === "нему"));
  assert.ok(pronouns.some(token => token.normalized === "его"));
});

test("detects verb-form hypotheses across tense and person endings", () => {
  const result = analyzeRussianMorphologySync("Кузьма бежит, Петрович кричал, а гусь будет есть.");
  const verbTokens = result.tokens.filter(token =>
    token.candidates.some(candidate => candidate.partOfSpeech === "verb")
  );
  assert.ok(verbTokens.some(token => token.normalized === "бежит"));
  assert.ok(verbTokens.some(token => token.normalized === "кричал"));
  assert.ok(verbTokens.some(token => token.normalized === "есть"));
});

test("uses preposition context to produce case hypotheses", () => {
  const result = analyzeRussianMorphologySync("Кузьма подошёл к Петровичу.");
  assert.ok(result.sentenceHints.prepositionLinks.some(link =>
    link.preposition === "к" && link.expectedCase === "dative"
  ));
});

test("supports a replaceable external morphology provider", async () => {
  const provider = {
    name: "test-tagger",
    async analyze(text) {
      return {
        tokens: [{ surface: text, candidates: [] }],
        isComplete: true
      };
    }
  };
  const result = await analyzeRussianMorphology("Любая новая фраза", { provider });
  assert.equal(result.provider, "test-tagger");
  assert.equal(result.isComplete, true);
});

test("falls back safely when an optional provider fails", async () => {
  const provider = { async analyze() { throw new Error("offline"); } };
  const result = await analyzeRussianMorphology("Он убежал", { provider });
  assert.equal(result.provider, "builtin-heuristic");
  assert.equal(result.isComplete, false);
});

test("rejects silent provider fallback when explicitly disabled", async () => {
  const provider = { async analyze() { throw new Error("offline"); } };
  await assert.rejects(
    () => analyzeRussianMorphology("Он убежал", {
      provider,
      fallbackOnProviderError: false
    }),
    /offline/
  );
});

test("exports a stable morphology version", () => {
  assert.equal(RUSSIAN_MORPHOLOGY_VERSION, "0.1.0");
});
