import { analyzeStoryMeaning } from "./story-semantic-analyzer.js";
import { validateSemanticEvents } from "./semantic-event-contracts.js";

/**
 * Produces a deliberately conservative baseline from the local heuristic
 * analyzer. These are not AI model predictions and must be reported separately.
 */
export function buildLocalSemanticBaselineEvents(goldCases) {
  if (!Array.isArray(goldCases)) {
    throw new TypeError("goldCases must be an array.");
  }

  const events = goldCases.map((item, index) => {
    const analysis = analyzeStoryMeaning(item.text);
    const sourceEvent = analysis.events[0] || {};
    const action = Array.isArray(sourceEvent.actions) ? sourceEvent.actions[0] : null;
    const actor = typeof sourceEvent.actorPhrase === "string" && sourceEvent.actorPhrase.trim()
      ? sourceEvent.actorPhrase.trim()
      : null;
    const patient = typeof sourceEvent.targetPhrase === "string" && sourceEvent.targetPhrase.trim()
      ? sourceEvent.targetPhrase.trim()
      : null;
    const modality = typeof sourceEvent.modality === "string"
      ? sourceEvent.modality
      : "unknown";

    return {
      id: `BASE-${item.id || String(index + 1).padStart(3, "0")}`,
      sourceText: item.text,
      actor,
      actionConcept: typeof action?.id === "string" ? action.id : "unknown",
      patient,
      recipient: null,
      source: null,
      destination: null,
      instrument: null,
      manner: null,
      negation: sourceEvent.negated === true,
      embeddedNegation: sourceEvent.embeddedNegation === true,
      modality,
      temporalOrder: Number.isInteger(sourceEvent.sequence) && sourceEvent.sequence > 0
        ? sourceEvent.sequence
        : 1,
      unresolvedReferences: actor === null
        ? ["Local heuristic analyzer did not resolve an actor."]
        : []
    };
  });

  return validateSemanticEvents(events);
}
