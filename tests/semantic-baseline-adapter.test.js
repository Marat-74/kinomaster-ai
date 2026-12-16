import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { evaluateSemanticEvents } from "../core/semantic-benchmark-evaluator.js";
import { buildLocalSemanticBaselineEvents } from "../core/semantic-baseline-adapter.js";

test("builds a measurable 100-case local heuristic baseline without claiming model accuracy", () => {
  const goldCases = [];
  for (let phase = 1; phase <= 5; phase += 1) {
    const fixture = JSON.parse(readFileSync(
      new URL(`./fixtures/russian-semantic-gold-phase-${phase}.json`, import.meta.url),
      "utf8"
    ));
    goldCases.push(...fixture.cases);
  }

  const events = buildLocalSemanticBaselineEvents(goldCases);
  const report = evaluateSemanticEvents(goldCases, events);

  assert.equal(events.length, 100);
  assert.equal(report.eventMatching.goldCaseCount, 100);
  assert.equal(report.eventMatching.matchedCases, 100);
  assert.equal(report.eventMatching.eventRecall, 1);
  assert.equal(report.eventMatching.eventPrecision, 1);
  assert.equal(report.evaluatedCases, 100);
  assert.equal(report.skippedCases, 0);
  assert.ok(report.fieldMetrics.actor.accuracy >= 0);
  assert.ok(report.fieldMetrics.embeddedNegation.accuracy >= 0);
  assert.equal(report.fieldMetrics.recipient.nonNullAccuracy, 0);
  assert.equal(report.fieldMetrics.recipient.nullAccuracy, 1);
  assert.equal(report.fieldMetrics.recipient.predictedNullRate, 1);
  console.log("Local heuristic baseline (not model accuracy):", JSON.stringify({
    eventRecall: report.eventMatching.eventRecall,
    eventPrecision: report.eventMatching.eventPrecision,
    actorAccuracy: report.fieldMetrics.actor.accuracy,
    actionConceptAccuracy: report.fieldMetrics.actionConcept.accuracy,
    patientAccuracy: report.fieldMetrics.patient.accuracy,
    embeddedNegationAccuracy: report.fieldMetrics.embeddedNegation.accuracy,
    modalityAccuracy: report.fieldMetrics.modality.accuracy,
    fieldMetrics: report.fieldMetrics
  }));
});
