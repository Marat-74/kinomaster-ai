const SCALAR_FIELDS = [
  "actor", "actionConcept", "patient", "recipient", "source", "destination",
  "instrument", "manner", "negation", "embeddedNegation", "modality", "temporalOrder"
];

function normalize(value) {
  if (value === null) return null;
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
    throw new TypeError("Semantic benchmark values must be scalar strings, numbers, booleans, or null.");
  }
  return String(value).normalize("NFC").toLocaleLowerCase("ru")
    .replace(/ё/gu, "е").replace(/\s+/gu, " ").trim();
}

function emptyFieldStats() {
  return {
    total: 0,
    correct: 0,
    accuracy: 0,
    nullGoldCount: 0,
    nullCorrect: 0,
    nullAccuracy: 0,
    nonNullGoldCount: 0,
    nonNullCorrect: 0,
    nonNullAccuracy: 0,
    predictedNullCount: 0,
    predictedNullRate: 0
  };
}

function finishStats(stats) {
  return {
    ...stats,
    accuracy: stats.total === 0 ? 0 : Number((stats.correct / stats.total).toFixed(4)),
    nullAccuracy: stats.nullGoldCount === 0 ? 0 : Number((stats.nullCorrect / stats.nullGoldCount).toFixed(4)),
    nonNullAccuracy: stats.nonNullGoldCount === 0 ? 0 : Number((stats.nonNullCorrect / stats.nonNullGoldCount).toFixed(4)),
    predictedNullRate: stats.total === 0 ? 0 : Number((stats.predictedNullCount / stats.total).toFixed(4))
  };
}

/**
 * Evaluates structured semantic annotations. A null gold value explicitly
 * means unresolved/ambiguous. Missing prediction fields are always failures.
 * Legacy free-text gold labels are skipped, never assigned fake accuracy.
 */
export function evaluateSemanticCases(cases) {
  if (!Array.isArray(cases)) throw new TypeError("cases must be an array.");

  const fields = Object.fromEntries(SCALAR_FIELDS.map(field => [field, emptyFieldStats()]));
  const categories = {};
  const failures = [];
  const annotationErrors = [];
  let evaluatedCases = 0;

  for (const item of cases) {
    const id = String(item?.id ?? "unknown");
    const category = String(item?.category ?? "uncategorized");
    const gold = item?.gold;
    const predicted = item?.predicted;
    const missingFields = SCALAR_FIELDS.filter(field =>
      !gold || !Object.prototype.hasOwnProperty.call(gold, field)
    );

    if (missingFields.length) {
      annotationErrors.push({ id, code: "structured_gold_fields_missing", fields: missingFields });
      continue;
    }
    if (!predicted || typeof predicted !== "object" || Array.isArray(predicted)) {
      annotationErrors.push({ id, code: "prediction_missing" });
      continue;
    }

    evaluatedCases += 1;
    categories[category] ??= Object.fromEntries(
      SCALAR_FIELDS.map(field => [field, emptyFieldStats()])
    );

    const caseFailures = [];
    for (const field of SCALAR_FIELDS) {
      const hasPrediction = Object.prototype.hasOwnProperty.call(predicted, field);
      let expected;
      let actual;
      try {
        expected = normalize(gold[field]);
        actual = hasPrediction ? normalize(predicted[field]) : Symbol("missing");
      } catch (error) {
        annotationErrors.push({ id, code: "invalid_scalar_value", field, message: error.message });
        continue;
      }

      const correct = expected === actual;
      for (const stats of [fields[field], categories[category][field]]) {
        stats.total += 1;
        if (correct) stats.correct += 1;
        if (expected === null) {
          stats.nullGoldCount += 1;
          if (actual === null) stats.nullCorrect += 1;
        } else {
          stats.nonNullGoldCount += 1;
          if (correct) stats.nonNullCorrect += 1;
        }
        if (actual === null) stats.predictedNullCount += 1;
      }
      if (!correct) {
        caseFailures.push({
          field,
          expected: gold[field],
          actual: hasPrediction ? predicted[field] : "[missing]"
        });
      }
    }

    if (caseFailures.length) failures.push({ id, category, mismatches: caseFailures });
  }

  return {
    schemaVersion: "1.0.0",
    evaluatedCases,
    skippedCases: cases.length - evaluatedCases,
    fieldMetrics: Object.fromEntries(
      Object.entries(fields).map(([field, stats]) => [field, finishStats(stats)])
    ),
    categoryMetrics: Object.fromEntries(
      Object.entries(categories).map(([category, metrics]) => [
        category,
        Object.fromEntries(Object.entries(metrics).map(([field, stats]) => [field, finishStats(stats)]))
      ])
    ),
    failureCount: failures.length,
    failures,
    annotationErrors
  };
}


export function validateSemanticGoldCases(cases) {
  if (!Array.isArray(cases)) throw new TypeError("cases must be an array.");
  const errors = [];
  const seenIds = new Set();

  for (const item of cases) {
    const id = String(item?.id ?? "unknown");
    if (seenIds.has(id)) errors.push({ id, code: "duplicate_case_id" });
    seenIds.add(id);

    if (typeof item?.text !== "string" || !item.text.trim()) {
      errors.push({ id, code: "source_text_missing" });
    }
    if (typeof item?.category !== "string" || !item.category.trim()) {
      errors.push({ id, code: "category_missing" });
    }

    const gold = item?.gold;
    for (const field of SCALAR_FIELDS) {
      if (!gold || !Object.prototype.hasOwnProperty.call(gold, field)) {
        errors.push({ id, code: "gold_field_missing", field });
        continue;
      }
      try {
        normalize(gold[field]);
      } catch (error) {
        errors.push({ id, code: "invalid_gold_value", field, message: error.message });
      }
    }

    if (typeof item?.annotationNote !== "string" || !item.annotationNote.trim()) {
      errors.push({ id, code: "annotation_note_missing" });
    }
  }

  return {
    valid: errors.length === 0,
    caseCount: cases.length,
    uniqueCaseCount: seenIds.size,
    errors
  };
}

export const SEMANTIC_BENCHMARK_FIELDS = Object.freeze([...SCALAR_FIELDS]);

function normalizeSourceText(value) {
  return String(value ?? "").normalize("NFC").toLocaleLowerCase("ru")
    .replace(/ё/gu, "е")
    .replace(/[.,!?;:«»"“”()]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

/**
 * Joins model-produced semantic events to gold cases by exact normalized
 * source text. It deliberately refuses fuzzy guesses when no unique match
 * exists, so an unmatched source event remains a measurable failure.
 */
export function buildSemanticPredictionCases(goldCases, semanticEvents) {
  if (!Array.isArray(goldCases)) throw new TypeError("goldCases must be an array.");
  if (!Array.isArray(semanticEvents)) throw new TypeError("semanticEvents must be an array.");

  const goldSourceKeys = new Set(goldCases.map(item => normalizeSourceText(item?.text)).filter(Boolean));
  const bySourceText = new Map();
  for (const [eventIndex, event] of semanticEvents.entries()) {
    const key = normalizeSourceText(event?.sourceText);
    if (!key) continue;
    const matches = bySourceText.get(key) || [];
    matches.push({ event, eventIndex });
    bySourceText.set(key, matches);
  }

  let matchedCases = 0;
  let unmatchedCases = 0;
  let ambiguousCases = 0;
  const matchedEventIndexes = new Set();
  const additionalSameSourceEventIndexes = new Set();

  const cases = goldCases.map(item => {
    const key = normalizeSourceText(item?.text);
    let candidates = bySourceText.get(key) || [];
    let matchedByActionConcept = false;
    if (candidates.length > 1) {
      const expectedConcept = normalize(item?.gold?.actionConcept);
      const actionMatches = candidates.filter(({ event }) => {
        try {
          return normalize(event?.actionConcept) === expectedConcept;
        } catch {
          return false;
        }
      });
      if (actionMatches.length === 1) {
        const selectedIndex = actionMatches[0].eventIndex;
        for (const candidate of candidates) {
          if (candidate.eventIndex !== selectedIndex) {
            additionalSameSourceEventIndexes.add(candidate.eventIndex);
          }
        }
        candidates = actionMatches;
        matchedByActionConcept = true;
      }
    }
    if (candidates.length !== 1) {
      if (candidates.length > 1) ambiguousCases += 1;
      else unmatchedCases += 1;
      return {
        ...item,
        predicted: null,
        predictionMatch: candidates.length > 1 ? "ambiguous_source_match" : "source_event_not_found"
      };
    }

    matchedCases += 1;
    const { event, eventIndex } = candidates[0];
    matchedEventIndexes.add(eventIndex);
    const predicted = Object.fromEntries(
      SCALAR_FIELDS.map(field => [field, event[field]])
    );
    return {
      ...item,
      predicted,
      predictionMatch: matchedByActionConcept ? "exact_source_action_match" : "exact_source_match",
      matchedEventId: event.id ?? null
    };
  });

  return {
    cases,
    matching: {
      goldCaseCount: goldCases.length,
      modelEventCount: semanticEvents.length,
      matchedCases,
      unmatchedCases,
      ambiguousCases,
      eventRecall: goldCases.length === 0 ? 0 : Number((matchedCases / goldCases.length).toFixed(4)),
      eventPrecision: semanticEvents.length === 0 ? 0 : Number((matchedEventIndexes.size / semanticEvents.length).toFixed(4)),
      annotatedEventPrecision: matchedEventIndexes.size + semanticEvents.filter((event, index) =>
        !matchedEventIndexes.has(index)
        && !additionalSameSourceEventIndexes.has(index)
        && !goldSourceKeys.has(normalizeSourceText(event?.sourceText))
      ).length === 0
        ? 0
        : Number((
          matchedEventIndexes.size
          / (
            matchedEventIndexes.size
            + semanticEvents.filter((event, index) =>
              !matchedEventIndexes.has(index)
              && !additionalSameSourceEventIndexes.has(index)
              && !goldSourceKeys.has(normalizeSourceText(event?.sourceText))
            ).length
          )
        ).toFixed(4)),
      additionalSameSourceEvents: semanticEvents
        .filter((event, index) => additionalSameSourceEventIndexes.has(index))
        .map(event => ({ id: event?.id ?? null, sourceText: event?.sourceText ?? null })),
      extraModelEvents: semanticEvents
        .filter((event, index) =>
          !matchedEventIndexes.has(index)
          && !additionalSameSourceEventIndexes.has(index)
          && !goldSourceKeys.has(normalizeSourceText(event?.sourceText))
        )
        .map(event => ({ id: event?.id ?? null, sourceText: event?.sourceText ?? null }))
    }
  };
}

export function evaluateSemanticEvents(goldCases, semanticEvents) {
  const adapted = buildSemanticPredictionCases(goldCases, semanticEvents);
  return {
    ...evaluateSemanticCases(adapted.cases),
    eventMatching: adapted.matching,
    unmatchedSourceCases: adapted.cases
      .filter(item => !["exact_source_match", "exact_source_action_match"].includes(item.predictionMatch))
      .map(item => ({ id: item.id, status: item.predictionMatch }))
  };
}
