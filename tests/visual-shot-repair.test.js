import test from "node:test";
import assert from "node:assert/strict";
import { buildVisualRepairPrompt, shouldRetryVisualQc } from "../core/visual-shot-repair.js";

test("builds a compact correction prompt without replacing the original shot brief", () => {
  const prompt = buildVisualRepairPrompt({
    basePrompt: "Сцена: кухня. Действие: Кузьма прячется за занавеской.",
    qc: {
      status: "rejected",
      summary: "Нарушена видимость.",
      issues: [{ code: "BODY_VISIBLE", message: "Виден корпус гуся, хотя должны быть видны только лапы." }]
    },
    attempt: 1,
    maxAttempts: 2
  });
  assert.match(prompt, /Кузьма прячется за занавеской/u);
  assert.match(prompt, /только лапы/u);
  assert.match(prompt, /Не переделывай соседние кадры/u);
  assert.ok(prompt.length <= 2048);
});

test("allows retries for visual mismatches but not unavailable or broken QC", () => {
  assert.equal(shouldRetryVisualQc({ status: "rejected", issues: [{ code: "POSE_MISMATCH" }] }), true);
  assert.equal(shouldRetryVisualQc({ status: "uncertain", issues: [] }), true);
  assert.equal(shouldRetryVisualQc({ status: "uncertain", issues: [{ code: "VISUAL_QC_FAILED" }] }), false);
  assert.equal(shouldRetryVisualQc({ status: "approved", issues: [] }), false);
});
