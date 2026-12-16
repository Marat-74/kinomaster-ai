export const SEMANTIC_EVENT_CONTRACT_VERSION = "1.0.0";

export const SEMANTIC_EVENT_MODALITIES = Object.freeze([
  "completed", "asserted", "attempt", "intention", "possibility",
  "request", "requested", "offer", "promise", "warning", "command",
  "belief", "near_miss", "unknown"
]);

export const SEMANTIC_EVENT_ROLE_FIELDS = Object.freeze([
  "actor",
  "patient",
  "recipient",
  "source",
  "destination",
  "instrument",
  "manner"
]);

export class SemanticEventContractError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "SemanticEventContractError";
    this.code = "SEMANTIC_EVENT_CONTRACT_ERROR";
    this.details = details;
  }
}

function requireObject(value, name) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new SemanticEventContractError(`${name} must be an object`);
  }
}

function requireText(value, name) {
  if (typeof value !== "string" || !value.trim()) {
    throw new SemanticEventContractError(`${name} must be non-empty text`);
  }
}

function requireNullableText(value, name) {
  if (value !== null && (typeof value !== "string" || !value.trim())) {
    throw new SemanticEventContractError(`${name} must be non-empty text or null`);
  }
}

/**
 * Validates one model-produced event without guessing missing roles.
 * Null is an explicit unresolved/not-applicable value; missing keys are errors.
 */
export function validateSemanticEvent(event, index = 0) {
  const path = `semanticEvents[${index}]`;
  requireObject(event, path);

  for (const field of ["id", "sourceText", "actionConcept", "modality"]) {
    requireText(event[field], `${path}.${field}`);
  }

  if (!/^[a-z][a-z0-9_]*(?:\\.[a-z][a-z0-9_]*)*$/u.test(event.actionConcept)) {
    throw new SemanticEventContractError(
      `${path}.actionConcept must be a normalized semantic ID`,
      { index, field: "actionConcept" }
    );
  }

  if (!SEMANTIC_EVENT_MODALITIES.includes(event.modality)) {
    throw new SemanticEventContractError(
      `${path}.modality is not a supported semantic modality`,
      { index, field: "modality", value: event.modality }
    );
  }

  for (const field of SEMANTIC_EVENT_ROLE_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(event, field)) {
      throw new SemanticEventContractError(
        `${path}.${field} is required; use null when unresolved`,
        { index, field }
      );
    }
    requireNullableText(event[field], `${path}.${field}`);
  }

  for (const field of ["negation", "embeddedNegation"]) {
    if (typeof event[field] !== "boolean") {
      throw new SemanticEventContractError(
        `${path}.${field} must be boolean`,
        { index, field }
      );
    }
  }

  if (!Number.isInteger(event.temporalOrder) || event.temporalOrder < 1) {
    throw new SemanticEventContractError(
      `${path}.temporalOrder must be a positive integer`,
      { index, field: "temporalOrder" }
    );
  }

  if (!Array.isArray(event.unresolvedReferences)
    || event.unresolvedReferences.some(value => typeof value !== "string" || !value.trim())) {
    throw new SemanticEventContractError(
      `${path}.unresolvedReferences must be an array of non-empty strings`,
      { index, field: "unresolvedReferences" }
    );
  }

  return {
    id: event.id.trim(),
    sourceText: event.sourceText.trim(),
    actor: event.actor,
    actionConcept: event.actionConcept.trim(),
    patient: event.patient,
    recipient: event.recipient,
    source: event.source,
    destination: event.destination,
    instrument: event.instrument,
    manner: event.manner,
    negation: event.negation,
    embeddedNegation: event.embeddedNegation,
    modality: event.modality.trim(),
    temporalOrder: event.temporalOrder,
    unresolvedReferences: [...event.unresolvedReferences]
  };
}

export function validateSemanticEvents(events, options = {}) {
  if (!Array.isArray(events)) {
    throw new SemanticEventContractError("semanticEvents must be an array");
  }

  const maxEvents = Number.isInteger(options.maxEvents)
    ? Math.max(1, Math.min(options.maxEvents, 500))
    : 200;

  if (events.length === 0 || events.length > maxEvents) {
    throw new SemanticEventContractError(
      `semanticEvents must contain between 1 and ${maxEvents} events`,
      { count: events.length, maxEvents }
    );
  }

  const ids = new Set();
  const normalized = events.map((event, index) => {
    const result = validateSemanticEvent(event, index);
    if (ids.has(result.id)) {
      throw new SemanticEventContractError(
        `Duplicate semantic event ID: ${result.id}`,
        { index, id: result.id }
      );
    }
    ids.add(result.id);
    return result;
  });

  return normalized;
}
