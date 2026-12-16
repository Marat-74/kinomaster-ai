import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyzeStoryMeaning } from "../core/story-semantic-analyzer.js";
import { analyzeRussianText } from "../core/russian-language-core.js";
import {
  evaluateSemanticCases,
  evaluateSemanticEvents,
  buildSemanticPredictionCases,
  SEMANTIC_BENCHMARK_FIELDS,
  validateSemanticGoldCases
} from "../core/semantic-benchmark-evaluator.js";

const completeGold = {
  actor: "Кузьма",
  actionConcept: "убежать",
  patient: null,
  recipient: null,
  source: "от хозяина",
  destination: null,
  instrument: null,
  manner: null,
  negation: false,
  embeddedNegation: false,
  modality: "asserted",
  temporalOrder: "1"
};

test("semantic evaluator scores every declared field and normalizes Russian text", () => {
  const result = evaluateSemanticCases([{
    id: "T-1",
    category: "roles",
    gold: completeGold,
    predicted: {
      ...completeGold,
      actor: " КУЗЬМА ",
      actionConcept: "УБЕЖАТЬ",
      source: "от хозяина"
    }
  }]);

  assert.equal(result.evaluatedCases, 1);
  assert.equal(result.skippedCases, 0);
  assert.equal(result.fieldMetrics.actor.accuracy, 1);
  assert.equal(result.fieldMetrics.actionConcept.accuracy, 1);
  assert.equal(result.fieldMetrics.source.accuracy, 1);
  assert.equal(result.failureCount, 0);
});

test("semantic evaluator detects participant, direction, negation and modality swaps", () => {
  const result = evaluateSemanticCases([{
    id: "T-2",
    category: "contrastive",
    gold: completeGold,
    predicted: {
      ...completeGold,
      actor: "Петрович",
      source: "к хозяину",
      negation: true,
      modality: "intention"
    }
  }]);

  assert.equal(result.failureCount, 1);
  assert.deepEqual(
    result.failures[0].mismatches.map(item => item.field),
    ["actor", "source", "negation", "modality"]
  );
  assert.equal(result.fieldMetrics.actor.accuracy, 0);
  assert.equal(result.fieldMetrics.actionConcept.accuracy, 1);
});

test("explicit null preserves unresolved or ambiguous annotations", () => {
  const result = evaluateSemanticCases([{
    id: "T-3",
    category: "ambiguity",
    gold: { ...completeGold, actor: null },
    predicted: { ...completeGold, actor: null }
  }]);

  assert.equal(result.fieldMetrics.actor.accuracy, 1);
});

test("legacy free-text gold labels are skipped instead of producing false accuracy", () => {
  const result = evaluateSemanticCases([{
    id: "RU-001",
    category: "colloquial",
    gold: { actor: "Петрович", action: "съесть", target: "пирожки" },
    predicted: { actor: "Петрович" }
  }]);

  assert.equal(result.evaluatedCases, 0);
  assert.equal(result.skippedCases, 1);
  assert.equal(result.annotationErrors[0].code, "structured_gold_fields_missing");
  assert.ok(SEMANTIC_BENCHMARK_FIELDS.includes("recipient"));
});

test("missing prediction field is not treated as an intentional null", () => {
  const predicted = { ...completeGold };
  delete predicted.patient;
  const result = evaluateSemanticCases([{
    id: "T-4",
    category: "missing",
    gold: completeGold,
    predicted
  }]);

  assert.equal(result.fieldMetrics.patient.accuracy, 0);
  assert.equal(result.failures[0].mismatches[0].actual, "[missing]");
});

test("empty benchmark returns finite zero metrics", () => {
  const result = evaluateSemanticCases([]);
  assert.equal(result.evaluatedCases, 0);
  assert.equal(result.failureCount, 0);
  assert.equal(result.fieldMetrics.actor.accuracy, 0);
});

test("phase-one Russian gold annotations have complete fields and unique IDs", () => {
  const fixture = JSON.parse(readFileSync(
    new URL("./fixtures/russian-semantic-gold-phase-1.json", import.meta.url),
    "utf8"
  ));
  const result = validateSemanticGoldCases(fixture.cases);

  assert.equal(fixture.schemaVersion, "1.0.0");
  assert.equal(fixture.cases.length, 20);
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.equal(result.uniqueCaseCount, 20);
  assert.deepEqual(
    fixture.cases.map(item => item.id),
    Array.from({ length: 20 }, (_, index) => `RU-${String(index + 1).padStart(3, "0")}`)
  );
});

test("phase-one mapped action concepts are recognized by the current semantic analyzer", () => {
  const fixture = JSON.parse(readFileSync(
    new URL("./fixtures/russian-semantic-gold-phase-1.json", import.meta.url),
    "utf8"
  ));
  const mapped = fixture.cases.filter(item => item.relationCoverage === "mapped");
  const gaps = fixture.cases.filter(item => item.relationCoverage === "lexicon_gap");
  const misses = [];

  for (const item of mapped) {
    const analysis = analyzeStoryMeaning(item.text);
    const found = new Set(analysis.events.flatMap(event => event.actions.map(action => action.id)));
    for (const expectedId of item.expectedRelationIds) {
      if (!found.has(expectedId)) misses.push({ id: item.id, expectedId, text: item.text });
    }
  }

  console.log("Semantic action lexicon coverage:", JSON.stringify({
    total: fixture.cases.length,
    mapped: mapped.length,
    lexiconGaps: gaps.length,
    expectedConceptMisses: misses
  }));

  assert.equal(mapped.length + gaps.length, fixture.cases.length);
  assert.deepEqual(misses, []);
});

test("phase-two Russian morphology gold annotations have complete fields and unique IDs", () => {
  const fixture = JSON.parse(readFileSync(
    new URL("./fixtures/russian-semantic-gold-phase-2.json", import.meta.url),
    "utf8"
  ));
  const result = validateSemanticGoldCases(fixture.cases);

  assert.equal(fixture.schemaVersion, "1.0.0");
  assert.equal(fixture.cases.length, 20);
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.equal(result.uniqueCaseCount, 20);
  assert.deepEqual(
    fixture.cases.map(item => item.id),
    Array.from({ length: 20 }, (_, index) => `RU-${String(index + 21).padStart(3, "0")}`)
  );
});

test("phase-two mapped action concepts are recognized by the current semantic analyzer", () => {
  const fixture = JSON.parse(readFileSync(
    new URL("./fixtures/russian-semantic-gold-phase-2.json", import.meta.url),
    "utf8"
  ));
  const mapped = fixture.cases.filter(item => item.relationCoverage === "mapped");
  const gaps = fixture.cases.filter(item => item.relationCoverage === "lexicon_gap");
  const misses = [];

  for (const item of mapped) {
    const analysis = analyzeStoryMeaning(item.text);
    const found = new Set(analysis.events.flatMap(event => event.actions.map(action => action.id)));
    for (const expectedId of item.expectedRelationIds) {
      if (!found.has(expectedId)) misses.push({ id: item.id, expectedId, text: item.text });
    }
  }

  console.log("Phase-two semantic action coverage:", JSON.stringify({
    total: fixture.cases.length,
    mapped: mapped.length,
    lexiconGaps: gaps.length,
    expectedConceptMisses: misses
  }));

  assert.equal(mapped.length + gaps.length, fixture.cases.length);
  assert.deepEqual(misses, []);
});

for (const phase of [3, 4]) {
  test(`phase-${phase} Russian gold annotations validate and match the canonical benchmark texts`, () => {
    const fixture = JSON.parse(readFileSync(
      new URL(`./fixtures/russian-semantic-gold-phase-${phase}.json`, import.meta.url),
      "utf8"
    ));
    const benchmark = JSON.parse(readFileSync(
      new URL("./fixtures/russian-understanding-benchmark.json", import.meta.url),
      "utf8"
    ));
    const result = validateSemanticGoldCases(fixture.cases);
    const start = phase === 3 ? 61 : 81;
    const end = start + 19;
    const canonical = new Map(benchmark.cases.map(item => [item.id, item.text]));

    assert.equal(fixture.cases.length, 20);
    assert.equal(result.valid, true, JSON.stringify(result.errors));
    assert.equal(result.uniqueCaseCount, 20);
    assert.deepEqual(
      fixture.cases.map(item => item.id),
      Array.from({ length: 20 }, (_, index) => `RU-${String(start + index).padStart(3, "0")}`)
    );
    for (const item of fixture.cases) {
      assert.equal(item.text, canonical.get(item.id), `Source text mismatch for ${item.id}`);
      assert.equal(item.relationCoverage, "lexicon_gap");
      assert.deepEqual(item.expectedRelationIds, []);
    }
    assert.equal(end, Number(fixture.cases.at(-1).id.slice(3)));
  });
}

test("recognizes figurative idioms from semantic gold phase three without literalizing them", async () => {
  const { readFileSync } = await import("node:fs");
  const fixture = JSON.parse(readFileSync(
    new URL("./fixtures/russian-semantic-gold-phase-3.json", import.meta.url),
    "utf8"
  ));
  const missed = fixture.cases.filter(item => analyzeRussianText(item.text).matchedEntries.length === 0);
  assert.deepEqual(missed.map(item => item.id), []);
});

test("recognizes contextual slang and internet expressions from semantic gold phase four", async () => {
  const { readFileSync } = await import("node:fs");
  const fixture = JSON.parse(readFileSync(
    new URL("./fixtures/russian-semantic-gold-phase-4.json", import.meta.url),
    "utf8"
  ));
  const missed = fixture.cases.filter(item => analyzeRussianText(item.text).matchedEntries.length === 0);
  assert.deepEqual(missed.map(item => item.id), []);
});

test("phase-five ambiguity gold annotations preserve unresolved references and mapped actions", () => {
  const fixture = JSON.parse(readFileSync(
    new URL("./fixtures/russian-semantic-gold-phase-5.json", import.meta.url),
    "utf8"
  ));
  const benchmark = JSON.parse(readFileSync(
    new URL("./fixtures/russian-understanding-benchmark.json", import.meta.url),
    "utf8"
  ));
  const result = validateSemanticGoldCases(fixture.cases);
  const canonical = new Map(benchmark.cases.map(item => [item.id, item.text]));
  const misses = [];

  assert.equal(fixture.cases.length, 20);
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.equal(result.uniqueCaseCount, 20);
  assert.deepEqual(
    fixture.cases.map(item => item.id),
    Array.from({ length: 20 }, (_, index) => `RU-${String(index + 41).padStart(3, "0")}`)
  );
  for (const item of fixture.cases) {
    assert.equal(item.text, canonical.get(item.id), `Source text mismatch for ${item.id}`);
    assert.ok(["mapped", "lexicon_gap"].includes(item.relationCoverage));
    if (item.gold.actor === null) {
      assert.match(item.annotationNote, /неоднознач|разрешим|не выбирать/u);
    }
    const found = new Set(analyzeStoryMeaning(item.text).events.flatMap(event => event.actions.map(action => action.id)));
    for (const expectedId of item.expectedRelationIds) {
      if (!found.has(expectedId)) misses.push({ id: item.id, expectedId });
    }
  }
  assert.deepEqual(misses, []);
});

test("scores model semantic events against gold cases through exact source-text alignment", () => {
  const text = "Петрович дал Кузьме пирожок.";
  const gold = {
    actor: "Петрович",
    actionConcept: "transfer.give",
    patient: "пирожок",
    recipient: "Кузьма",
    source: null,
    destination: null,
    instrument: null,
    manner: null,
    negation: false,
    embeddedNegation: false,
    modality: "completed",
    temporalOrder: 1
  };
  const event = {
    id: "EVT-001",
    sourceText: "  ПЕТРОВИЧ дал Кузьме пирожок! ",
    ...gold,
    embeddedNegation: false,
    unresolvedReferences: []
  };
  const result = evaluateSemanticEvents([{
    id: "RU-TEST-001",
    category: "role_test",
    text,
    gold,
    annotationNote: "Simple transfer frame."
  }], [event]);

  assert.equal(result.eventMatching.matchedCases, 1);
  assert.equal(result.eventMatching.eventRecall, 1);
  assert.equal(result.eventMatching.eventPrecision, 1);
  assert.equal(result.eventMatching.extraModelEvents.length, 0);
  assert.equal(result.evaluatedCases, 1);
  assert.equal(result.failureCount, 0);
  assert.equal(result.fieldMetrics.recipient.accuracy, 1);
  assert.deepEqual(result.unmatchedSourceCases, []);
});

test("does not fuzzy-guess unmatched or duplicate source events", () => {
  const gold = {
    actor: null, actionConcept: "movement.catch_up", patient: null,
    recipient: null, source: null, destination: "у ворот",
    instrument: null, manner: null, negation: false,
    modality: "completed", temporalOrder: 1
  };
  const item = {
    id: "RU-TEST-002",
    category: "ambiguity_test",
    text: "Он догнал его у ворот.",
    gold,
    annotationNote: "Unresolved pronouns."
  };
  const unmatched = buildSemanticPredictionCases([item], [{
    id: "EVT-OTHER",
    sourceText: "Кузьма убежал.",
    ...gold
  }]);
  assert.equal(unmatched.matching.unmatchedCases, 1);
  assert.equal(unmatched.matching.eventRecall, 0);
  assert.equal(unmatched.matching.eventPrecision, 0);
  assert.equal(unmatched.matching.extraModelEvents.length, 1);
  assert.equal(unmatched.cases[0].predicted, null);

  const duplicate = buildSemanticPredictionCases([item], [
    { id: "EVT-1", sourceText: item.text, ...gold },
    { id: "EVT-2", sourceText: item.text, ...gold }
  ]);
  assert.equal(duplicate.matching.ambiguousCases, 1);
  assert.equal(duplicate.cases[0].predicted, null);
});

test("scores main-event and embedded negation independently", () => {
  const result = evaluateSemanticCases([{
    id: "T-EMBEDDED-NEGATION",
    category: "scope",
    gold: { ...completeGold, negation: false, embeddedNegation: true },
    predicted: { ...completeGold, negation: false, embeddedNegation: false }
  }]);

  assert.equal(result.fieldMetrics.negation.accuracy, 1);
  assert.equal(result.fieldMetrics.embeddedNegation.accuracy, 0);
  assert.deepEqual(
    result.failures[0].mismatches.map(item => item.field),
    ["embeddedNegation"]
  );
});

test("disambiguates multiple events from one source sentence by action concept", () => {
  const item = {
    id: "RU-TEST-MULTI",
    category: "multi_event",
    text: "Петрович сидит во дворе и предлагает Кузьме пирожок.",
    gold: {
      actor: "Петрович",
      actionConcept: "posture.sit",
      patient: null,
      recipient: null,
      source: null,
      destination: "во дворе",
      instrument: null,
      manner: null,
      negation: false,
      embeddedNegation: false,
      modality: "completed",
      temporalOrder: 1
    },
    annotationNote: "Two events share one source sentence."
  };
  const sharedSource = item.text;
  const result = buildSemanticPredictionCases([item], [
    { id: "EVT-1", sourceText: sharedSource, ...item.gold },
    { id: "EVT-2", sourceText: sharedSource, ...item.gold, actionConcept: "transfer.give" }
  ]);

  assert.equal(result.matching.matchedCases, 1);
  assert.equal(result.cases[0].predictionMatch, "exact_source_action_match");
  assert.equal(result.cases[0].predicted.actionConcept, "posture.sit");

  const scored = evaluateSemanticEvents([item], [
    { id: "EVT-1", sourceText: sharedSource, ...item.gold },
    { id: "EVT-2", sourceText: sharedSource, ...item.gold, actionConcept: "transfer.give" }
  ]);
  assert.equal(scored.eventMatching.eventPrecision, 0.5);
  assert.equal(scored.eventMatching.annotatedEventPrecision, 1);
  assert.equal(scored.eventMatching.additionalSameSourceEvents.length, 1);
  assert.equal(scored.eventMatching.extraModelEvents.length, 0);
});

test("mapped gold action concepts use canonical semantic registry IDs", () => {
  for (const phase of [1, 2]) {
    const fixture = JSON.parse(readFileSync(
      new URL(`./fixtures/russian-semantic-gold-phase-${phase}.json`, import.meta.url),
      "utf8"
    ));
    for (const item of fixture.cases) {
      assert.equal(item.relationCoverage, "mapped", item.id);
      assert.equal(item.expectedRelationIds.length, 1, item.id);
      assert.equal(item.gold.actionConcept, item.expectedRelationIds[0], item.id);
    }
  }
});
