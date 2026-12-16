import test from "node:test";
import assert from "node:assert/strict";

import {
  SEMANTIC_EVENT_CONTRACT_VERSION,
  SEMANTIC_EVENT_MODALITIES,
  SemanticEventContractError,
  validateSemanticEvent,
  validateSemanticEvents
} from "../core/semantic-event-contracts.js";

function makeEvent() {
  return {
    id: "EVT-001",
    sourceText: "Петрович попросил Кузьму не шуметь.",
    actor: "Петрович",
    actionConcept: "speech.request",
    patient: "содержание просьбы: не шуметь",
    recipient: "Кузьма",
    source: null,
    destination: null,
    instrument: null,
    manner: null,
    negation: false,
    embeddedNegation: true,
    modality: "request",
    temporalOrder: 1,
    unresolvedReferences: []
  };
}

test("exports a versioned semantic event contract", () => {
  assert.equal(SEMANTIC_EVENT_CONTRACT_VERSION, "1.0.0");
  assert.equal(typeof validateSemanticEvent, "function");
  assert.equal(typeof validateSemanticEvents, "function");
});

test("validates and normalizes a complete semantic event", () => {
  const event = makeEvent();
  event.sourceText = "  Петрович попросил Кузьму не шуметь.  ";
  const result = validateSemanticEvent(event);

  assert.equal(result.sourceText, "Петрович попросил Кузьму не шуметь.");
  assert.equal(result.actor, "Петрович");
  assert.equal(result.negation, false);
  assert.equal(result.embeddedNegation, true);
  assert.equal(result.modality, "request");
  assert.equal(result.recipient, "Кузьма");
});

test("preserves unresolved roles as explicit null rather than guessing", () => {
  const event = makeEvent();
  event.actor = null;
  event.patient = null;
  event.unresolvedReferences = ["он: неизвестно, Петрович или Кузьма"];
  const result = validateSemanticEvent(event);

  assert.equal(result.actor, null);
  assert.equal(result.patient, null);
  assert.equal(result.unresolvedReferences.length, 1);
});

test("rejects missing role keys instead of silently converting them to null", () => {
  const event = makeEvent();
  delete event.recipient;

  assert.throws(
    () => validateSemanticEvent(event),
    error => error instanceof SemanticEventContractError
      && /recipient is required/.test(error.message)
  );
});

test("rejects invalid polarity, modality and temporal order types", () => {
  for (const [field, value] of [
    ["negation", "false"],
    ["embeddedNegation", null],
    ["modality", "made_up"],
    ["actionConcept", "not a valid id"],
    ["temporalOrder", 0]
  ]) {
    const event = makeEvent();
    event[field] = value;
    assert.throws(
      () => validateSemanticEvent(event),
      SemanticEventContractError,
      field
    );
  }
});

test("validates event arrays and rejects duplicate IDs", () => {
  const first = makeEvent();
  const second = { ...makeEvent(), id: "EVT-002", temporalOrder: 2 };
  assert.equal(validateSemanticEvents([first, second]).length, 2);

  assert.throws(
    () => validateSemanticEvents([first, { ...second, id: first.id }]),
    /Duplicate semantic event ID/
  );
});

test("rejects an empty event list and non-text unresolved references", () => {
  assert.throws(() => validateSemanticEvents([]), SemanticEventContractError);

  const event = makeEvent();
  event.unresolvedReferences = [null];
  assert.throws(() => validateSemanticEvent(event), /unresolvedReferences/);
});

test("exposes the controlled modality vocabulary used by the model schema", () => {
  assert.ok(SEMANTIC_EVENT_MODALITIES.includes("request"));
  assert.ok(SEMANTIC_EVENT_MODALITIES.includes("near_miss"));
  assert.ok(SEMANTIC_EVENT_MODALITIES.includes("embeddedNegation") === false);
});
