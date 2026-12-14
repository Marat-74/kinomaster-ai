import test from "node:test";
import assert from "node:assert/strict";
import {
  auditStoryInterpretation,
  STORY_INTERPRETATION_AUDIT_VERSION
} from "../core/story-interpretation-audit.js";

test("exports a stable interpretation audit version", () => {
  assert.equal(STORY_INTERPRETATION_AUDIT_VERSION, "0.1.1");
});

test("preserves negation as a mandatory interpretation check", () => {
  const result = auditStoryInterpretation("Кузьма не убежал со двора.", { action: "running" });
  assert.equal(result.interpretation.hasNegation, true);
  assert.ok(result.checks.some(check => check.code === "negation_must_be_preserved"));
});

test("keeps intention separate from a completed physical action", () => {
  const result = auditStoryInterpretation("Кузьма хочет стащить пирожок.", { action: "taking_object" });
  assert.equal(result.interpretation.hasIntent, true);
  assert.ok(result.checks.some(check => check.code === "intention_is_not_completed_action"));
});

test("flags opposite semantic evidence for a second contextual review", () => {
  const result = auditStoryInterpretation(
    "Петрович сначала поднял коробку, а затем опустил её.",
    { action: "general_action" }
  );
  assert.equal(result.interpretation.hasContrast, true);
  assert.ok(result.checks.some(check => check.code === "opposite_meanings_in_same_unit"));
  assert.equal(result.needsReview, true);
});

test("keeps unknown action wording as a candidate instead of inventing a meaning", () => {
  const result = auditStoryInterpretation("Кузьма шмыгнул за сарай.", { action: "unknown" });
  assert.ok(result.checks.some(check =>
    check.code === "action_requires_contextual_interpretation" &&
    check.status === "candidate_found"
  ));
  assert.equal(result.confidence, "heuristic");
});

test("marks an unexplained non-action phrase as unresolved", () => {
  const result = auditStoryInterpretation("Синее небо над тихим двором.", { action: "unknown" });
  assert.ok(result.checks.some(check =>
    check.code === "action_requires_contextual_interpretation" &&
    check.status === "unresolved"
  ));
});
