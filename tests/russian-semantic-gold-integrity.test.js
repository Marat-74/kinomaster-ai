import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SEMANTIC_EVENT_MODALITIES } from "../core/semantic-event-contracts.js";

test("all 100 Russian gold annotations have canonical, internally consistent semantic fields", () => {
  const cases = [];
  for (let phase = 1; phase <= 5; phase += 1) {
    const fixture = JSON.parse(readFileSync(
      new URL(`./fixtures/russian-semantic-gold-phase-${phase}.json`, import.meta.url),
      "utf8"
    ));
    cases.push(...fixture.cases);
  }

  assert.equal(cases.length, 100);
  assert.equal(new Set(cases.map(item => item.id)).size, 100);

  for (const item of cases) {
    assert.ok(item.text.trim(), `${item.id}: source text must be present`);
    assert.ok(item.gold && typeof item.gold === "object", `${item.id}: gold record missing`);
    for (const field of [
      "actor", "actionConcept", "patient", "recipient", "source", "destination",
      "instrument", "manner", "negation", "embeddedNegation", "modality", "temporalOrder"
    ]) {
      assert.ok(Object.hasOwn(item.gold, field), `${item.id}: missing ${field}`);
    }

    assert.match(
      item.gold.actionConcept,
      /^[a-z][a-z0-9_]*(?:[.][a-z][a-z0-9_]*)*$/u,
      `${item.id}: actionConcept must be a canonical semantic ID`
    );
    assert.ok(SEMANTIC_EVENT_MODALITIES.includes(item.gold.modality), `${item.id}: invalid modality`);
    assert.equal(typeof item.gold.negation, "boolean", `${item.id}: negation must be boolean`);
    assert.equal(typeof item.gold.embeddedNegation, "boolean", `${item.id}: embeddedNegation must be boolean`);
    assert.ok(Number.isInteger(item.gold.temporalOrder) && item.gold.temporalOrder > 0, `${item.id}: invalid temporalOrder`);

    for (const role of ["actor", "patient", "recipient", "source", "destination", "instrument", "manner"]) {
      const value = item.gold[role];
      if (typeof value === "string") {
        assert.doesNotMatch(value, /[()\\/;]/u, `${item.id}: ${role} must not contain annotation commentary or alternative labels`);
      }
    }

    if (item.relationCoverage === "mapped") {
      assert.ok(item.expectedRelationIds.length > 0, `${item.id}: mapped case must declare a relation ID`);
      assert.equal(item.gold.actionConcept, item.expectedRelationIds[0], `${item.id}: mapped action must use canonical relation ID`);
    } else {
      assert.equal(item.relationCoverage, "lexicon_gap", `${item.id}: unknown relation coverage status`);
      assert.deepEqual(item.expectedRelationIds, [], `${item.id}: unmapped case must not claim relation IDs`);
    }
  }
});
