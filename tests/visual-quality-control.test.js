import test from "node:test";
import assert from "node:assert/strict";
import {
  VISUAL_QC_VERSION,
  buildVisualQcPrompt,
  normalizeVisualQcResult
} from "../core/visual-quality-control.js";

test("visual QC contract has a version", () => {
  assert.equal(VISUAL_QC_VERSION, "1.0");
});

test("normalizes a strong explicit approval", () => {
  const result = normalizeVisualQcResult(JSON.stringify({
    status: "approved",
    confidence: 0.94,
    summary: "Изображение соответствует заданию.",
    issues: []
  }), { model: "mock-vision" });
  assert.equal(result.status, "approved");
  assert.equal(result.model, "mock-vision");
});

test("never approves weak confidence or an approval with issues", () => {
  const weak = normalizeVisualQcResult({
    status: "approved", confidence: 0.62, issues: []
  });
  const withIssue = normalizeVisualQcResult({
    status: "approved", confidence: 0.99,
    issues: [{ message: "Есть расхождение", severity: "error" }]
  });
  assert.equal(weak.status, "uncertain");
  assert.equal(withIssue.status, "uncertain");
});

test("preserves explicit rejection and bounded issue details", () => {
  const result = normalizeVisualQcResult({
    status: "rejected",
    confidence: 0.98,
    summary: "Нарушена композиция.",
    issues: [{ code: "BODY_VISIBLE", severity: "error", message: "Виден корпус гуся." }]
  });
  assert.equal(result.status, "rejected");
  assert.equal(result.issues[0].code, "BODY_VISIBLE");
});

test("invalid or unstructured model output becomes uncertain", () => {
  assert.equal(normalizeVisualQcResult("непонятный ответ").status, "uncertain");
  assert.equal(normalizeVisualQcResult({ status: "maybe", confidence: 1 }).status, "uncertain");
});

test("prompt explicitly checks only-visible-body-part constraints", () => {
  const prompt = buildVisualQcPrompt({
    scene: { environment: { location: "Кухня" } },
    shot: {
      action: "Из-под занавески видны только две лапы Кузьмы.",
      characterIdentityRequirements: "Кузьма: белый гусь, коричневая клетчатая кепка и заплатанный жилет.",
      continuity: ["Туловище и голова гуся скрыты."]
    }
  });
  assert.match(prompt, /Кухня/u);
  assert.match(prompt, /только две лапы/u);
  assert.match(prompt, /коричневая клетчатая кепка/u);
  assert.match(prompt, /только лапы/u);
});
