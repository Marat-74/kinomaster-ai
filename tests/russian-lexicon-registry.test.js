import test from "node:test";
import assert from "node:assert/strict";

import {
  RUSSIAN_LEXICON_REGISTRY_VERSION,
  validateRussianLexiconEntry,
  validateRussianLexiconBatch,
  prepareRussianLexiconImport
} from "../core/russian-lexicon-registry.js";

const approvedEntry = (overrides = {}) => ({
  id: "slang_test_term",
  term: "тестовое слово",
  triggers: ["тестовое слово", "тестовый термин"],
  category: "youth_slang",
  meaning: "Проверочное значение.",
  status: "active",
  provenance: { source: "editorial review", collectedAt: "2026-12-14" },
  license: { decision: "approved", reference: "CC0-1.0" },
  review: { approved: true, reviewer: "maintainer", date: "2026-12-14" },
  ...overrides
});

test("validates a fully reviewed and license-approved lexicon entry", () => {
  assert.equal(validateRussianLexiconEntry(approvedEntry()).valid, true);
});

test("rejects entries without provenance or a license decision", () => {
  const entry = approvedEntry({ provenance: null, license: null });
  const result = validateRussianLexiconEntry(entry);
  assert.ok(result.errors.includes("provenance_source_required"));
  assert.ok(result.errors.includes("license_decision_required"));
});

test("prevents activation before explicit review and license approval", () => {
  const candidate = approvedEntry({
    status: "candidate",
    license: { decision: "pending" },
    review: { approved: false }
  });
  const result = prepareRussianLexiconImport([candidate]);
  assert.equal(result.accepted, true);
  assert.equal(result.activeEntries.length, 0);
  assert.equal(result.pendingEntries.length, 1);
});

test("requires reviewer and date for an approved review", () => {
  const result = validateRussianLexiconEntry(approvedEntry({
    review: { approved: true }
  }));
  assert.ok(result.errors.includes("reviewer_required_for_approval"));
  assert.ok(result.errors.includes("review_date_required_for_approval"));
});

test("detects duplicate IDs and normalized trigger phrases", () => {
  const first = approvedEntry();
  const second = approvedEntry({
    id: "another_id",
    triggers: ["ТЕСТОВОЕ СЛОВО", "другая форма"]
  });
  const result = validateRussianLexiconBatch([first, second]);
  assert.equal(result.valid, false);
  assert.deepEqual(result.duplicateTriggers, ["тестовое слово"]);
});

test("does not partially import a batch with validation errors", () => {
  const result = prepareRussianLexiconImport([
    approvedEntry(),
    approvedEntry({ id: "", term: "" })
  ]);
  assert.equal(result.accepted, false);
  assert.equal(result.activeEntries.length, 0);
});

test("normalizes trigger spelling without changing source meaning", () => {
  const result = prepareRussianLexiconImport([
    approvedEntry({ triggers: ["Ёлки   Палки"] })
  ]);
  assert.equal(result.activeEntries[0].triggers[0], "елки палки");
});

test("exports a stable registry version", () => {
  assert.equal(RUSSIAN_LEXICON_REGISTRY_VERSION, "0.1.0");
});
