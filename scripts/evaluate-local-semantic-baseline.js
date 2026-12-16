#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { evaluateSemanticEvents } from "../core/semantic-benchmark-evaluator.js";
import { buildLocalSemanticBaselineEvents } from "../core/semantic-baseline-adapter.js";

const goldCases = [];

for (let phase = 1; phase <= 5; phase += 1) {
  const fixture = JSON.parse(await readFile(
    new URL(`../tests/fixtures/russian-semantic-gold-phase-${phase}.json`, import.meta.url),
    "utf8"
  ));
  goldCases.push(...fixture.cases);
}

const semanticEvents = buildLocalSemanticBaselineEvents(goldCases);
const report = evaluateSemanticEvents(goldCases, semanticEvents);

console.log(JSON.stringify({
  baseline: "local_heuristic_not_model_accuracy",
  caseCount: goldCases.length,
  eventMatching: report.eventMatching,
  evaluatedCases: report.evaluatedCases,
  skippedCases: report.skippedCases,
  failureCount: report.failureCount,
  fieldMetrics: report.fieldMetrics,
  sampleFailures: report.failures.slice(0, 25)
}, null, 2));
