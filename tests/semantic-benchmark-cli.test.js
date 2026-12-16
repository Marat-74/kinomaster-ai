import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("semantic benchmark CLI loads model events and reports 100-case coverage", () => {
  const fixture = JSON.parse(readFileSync(
    new URL("./fixtures/russian-semantic-gold-phase-1.json", import.meta.url),
    "utf8"
  ));
  const gold = fixture.cases[0];
  const event = {
    id: "EVT-CLI-001",
    sourceText: gold.text,
    ...gold.gold,
    unresolvedReferences: [],
    embeddedNegation: gold.gold.embeddedNegation
  };
  const directory = mkdtempSync(join(tmpdir(), "kinomaster-semantic-benchmark-"));
  const inputPath = join(directory, "events.json");
  const scriptPath = fileURLToPath(new URL("../scripts/evaluate-semantic-benchmark.js", import.meta.url));

  try {
    writeFileSync(inputPath, JSON.stringify({ semanticEvents: [event] }));
    const result = spawnSync(process.execPath, [scriptPath, inputPath], {
      encoding: "utf8"
    });

    assert.equal(result.status, 1, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.eventMatching.goldCaseCount, 100);
    assert.equal(report.eventMatching.matchedCases, 1);
    assert.equal(report.eventMatching.eventRecall, 0.01);
    assert.equal(report.eventMatching.eventPrecision, 1);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("semantic benchmark CLI scopes staged runs to their requested gold case IDs", () => {
  const fixture = JSON.parse(readFileSync(
    new URL("./fixtures/russian-semantic-gold-phase-1.json", import.meta.url),
    "utf8"
  ));
  const gold = fixture.cases[0];
  const event = {
    id: "RU-001:EVT-001",
    sourceText: gold.text,
    ...gold.gold,
    unresolvedReferences: []
  };
  const directory = mkdtempSync(join(tmpdir(), "kinomaster-semantic-batch-"));
  const inputPath = join(directory, "events.json");
  const scriptPath = fileURLToPath(new URL("../scripts/evaluate-semantic-benchmark.js", import.meta.url));

  try {
    writeFileSync(inputPath, JSON.stringify({
      semanticEvents: [event],
      requestResults: [{ caseId: gold.id, status: "success" }]
    }));
    const result = spawnSync(process.execPath, [scriptPath, inputPath], {
      encoding: "utf8"
    });

    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.eventMatching.goldCaseCount, 1);
    assert.equal(report.eventMatching.matchedCases, 1);
    assert.equal(report.eventMatching.eventRecall, 1);
    assert.equal(report.eventMatching.annotatedEventPrecision, 1);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
