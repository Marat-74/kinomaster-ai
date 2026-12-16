#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { evaluateSemanticEvents } from "../core/semantic-benchmark-evaluator.js";
import { validateSemanticEvents } from "../core/semantic-event-contracts.js";

const inputPath = process.argv[2];

if (!inputPath) {
  console.error("Usage: npm run evaluate:semantic-benchmark -- <model-events.json>");
  process.exitCode = 2;
} else {
  try {
    const payload = JSON.parse(await readFile(resolve(inputPath), "utf8"));
    const semanticEvents = Array.isArray(payload)
      ? payload
      : payload?.semanticEvents;

    if (!Array.isArray(semanticEvents)) {
      throw new Error("Input must be an array of semantic events or an object with semanticEvents.");
    }

    const validatedEvents = validateSemanticEvents(semanticEvents);
    const goldCases = [];

    for (let phase = 1; phase <= 5; phase += 1) {
      const fixturePath = new URL(
        `../tests/fixtures/russian-semantic-gold-phase-${phase}.json`,
        import.meta.url
      );
      const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
      goldCases.push(...fixture.cases);
    }

    const requestedCaseIds = Array.isArray(payload?.requestResults)
      ? [...new Set(payload.requestResults
        .map(item => item?.caseId)
        .filter(value => typeof value === "string" && value.trim()))]
      : [];

    const selectedGoldCases = requestedCaseIds.length
      ? goldCases.filter(item => requestedCaseIds.includes(item.id))
      : goldCases;

    if (requestedCaseIds.length && selectedGoldCases.length !== requestedCaseIds.length) {
      throw new Error("Benchmark output references case IDs that are not present in the gold fixtures.");
    }

    const report = evaluateSemanticEvents(selectedGoldCases, validatedEvents);
    console.log(JSON.stringify(report, null, 2));

    if (report.eventMatching.eventRecall < 1 || report.failureCount > 0) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(`Semantic benchmark evaluation failed: ${error.message}`);
    process.exitCode = 1;
  }
}
