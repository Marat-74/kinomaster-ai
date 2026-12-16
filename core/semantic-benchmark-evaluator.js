const SCALAR_FIELDS = [
  "actor",
  "actionConcept",
  "patient",
  "recipient",
  "source",
  "destination",
  "instrument",
  "manner",
  "negation",
  "modality",
  "temporalOrder"
];

function normalize(value) {
  if (value === null) return null;
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
    throw new TypeError("Semantic benchmark values must be scalar strings, numbers, booleans, or null.");
  }
  return String(value)
    .normalize("NFC")
    .toLocaleLowerCase("ru")
    .replace(/ё/gu, "е")
    .replace(/\\s+/gu, " ")
    .trim();
}

function emptyFieldStats() {
  return { total: 0, correct: 0, accuracy: 0 };
}

function finishStats(stats) {
  return {
    ...stats,
    accuracy: stats.total === 0 ? 0 : Number((stats.correct / stats.total).toFixed(4))
  };
}

/**
 * Evaluates structured semantic annotations without pretending that legacy
 * free-text labels are machine-comparable. A null gold value means that the
 * annotation intentionally leaves the field unresolved or ambiguous.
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
    if (!predicted || typeof predicted !== "object") {
      annotationErrors.push({ id, code: "prediction_missing" });
      continue;
    }

    evaluatedCases += 1;
    categories[category] ??= Object.fromEntries(
      SCALAR_FIELDS.map(field => [field, emptyFieldStats()])
    );

    const caseFailures = [];
    for (const field of SCALAR_FIELDS) {
      let expected;
      let actual;
      try {
        expected = normalize(gold[field]);
        actual = normalize(
          Object.prototype.hasOwnProperty.call(predicted, field) ? predicted[field] : null
        );
      } catch (error) {
        annotationErrors.push({ id, code: "invalid_scalar_value", field, message: error.message });
        continue;
      }

      const correct = expected === actual;
      for (const stats of [fields[field], categories[category][field]]) {
        stats.total += 1;
        if (correct) stats.correct += 1;
      }
      if (!correct) {
        caseFailures.push({
          field,
          expected: gold[field],
          actual: Object.prototype.hasOwnProperty.call(predicted, field) ? predicted[field] : null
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

export const SEMANTIC_BENCHMARK_FIELDS = Object.freeze([...SCALAR_FIELDS]);
