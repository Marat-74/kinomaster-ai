/**
 * Safe registry and import gate for expandable Russian lexicon resources.
 * Candidate entries are never activated automatically.
 */
export const RUSSIAN_LEXICON_REGISTRY_VERSION = "0.1.0";

const ALLOWED_STATUSES = new Set(["candidate", "reviewed", "active", "deprecated"]);
const ALLOWED_LICENSE_DECISIONS = new Set(["approved", "pending", "restricted", "unknown"]);
const REQUIRED_TEXT = value => typeof value === "string" && value.trim().length > 0;

function normalizePhrase(value) {
  return String(value ?? "")
    .normalize("NFC")
    .toLocaleLowerCase("ru")
    .replace(/ё/gu, "е")
    .replace(/\s+/gu, " ")
    .trim();
}

export function validateRussianLexiconEntry(entry) {
  const errors = [];
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    return { valid: false, errors: ["entry_must_be_object"] };
  }
  if (!REQUIRED_TEXT(entry.id)) errors.push("id_required");
  if (!REQUIRED_TEXT(entry.term)) errors.push("term_required");
  if (!Array.isArray(entry.triggers) || entry.triggers.length === 0 ||
      entry.triggers.some(trigger => !REQUIRED_TEXT(trigger))) {
    errors.push("non_empty_trigger_list_required");
  }
  if (!REQUIRED_TEXT(entry.category)) errors.push("category_required");
  if (!REQUIRED_TEXT(entry.meaning)) errors.push("meaning_required");
  if (!ALLOWED_STATUSES.has(entry.status)) errors.push("invalid_status");
  if (!entry.provenance || typeof entry.provenance !== "object" ||
      !REQUIRED_TEXT(entry.provenance.source)) errors.push("provenance_source_required");
  if (!entry.license || typeof entry.license !== "object" ||
      !ALLOWED_LICENSE_DECISIONS.has(entry.license.decision)) errors.push("license_decision_required");
  if (entry.license?.decision === "approved" && !REQUIRED_TEXT(entry.license.reference)) {
    errors.push("approved_license_reference_required");
  }
  if (entry.status === "active" &&
      (entry.license?.decision !== "approved" || entry.review?.approved !== true)) {
    errors.push("active_entry_requires_approved_license_and_review");
  }
  if (entry.review?.approved === true && !REQUIRED_TEXT(entry.review.reviewer)) {
    errors.push("reviewer_required_for_approval");
  }
  if (entry.review?.approved === true && !REQUIRED_TEXT(entry.review.date)) {
    errors.push("review_date_required_for_approval");
  }
  return { valid: errors.length === 0, errors };
}

export function validateRussianLexiconBatch(entries) {
  if (!Array.isArray(entries)) {
    return { valid: false, errors: ["batch_must_be_array"], duplicateIds: [], duplicateTriggers: [] };
  }
  const ids = new Set();
  const triggers = new Set();
  const duplicateIds = [];
  const duplicateTriggers = [];
  const errors = [];

  entries.forEach((entry, index) => {
    const result = validateRussianLexiconEntry(entry);
    if (!result.valid) errors.push({ index, errors: result.errors });
    if (REQUIRED_TEXT(entry?.id)) {
      if (ids.has(entry.id)) duplicateIds.push(entry.id);
      ids.add(entry.id);
    }
    for (const trigger of Array.isArray(entry?.triggers) ? entry.triggers : []) {
      const normalized = normalizePhrase(trigger);
      if (!normalized) continue;
      if (triggers.has(normalized)) duplicateTriggers.push(normalized);
      triggers.add(normalized);
    }
  });

  return {
    valid: errors.length === 0 && duplicateIds.length === 0 && duplicateTriggers.length === 0,
    errors,
    duplicateIds: [...new Set(duplicateIds)],
    duplicateTriggers: [...new Set(duplicateTriggers)]
  };
}

/**
 * Only explicitly reviewed entries with approved licensing are activated.
 * Everything else remains a candidate/review item; no network collection occurs here.
 */
export function prepareRussianLexiconImport(entries) {
  const validation = validateRussianLexiconBatch(entries);
  if (!validation.valid) {
    return { accepted: false, validation, activeEntries: [], pendingEntries: [] };
  }
  const activeEntries = [];
  const pendingEntries = [];
  for (const entry of entries) {
    const eligible = entry.status === "active" &&
      entry.license.decision === "approved" &&
      entry.review?.approved === true;
    (eligible ? activeEntries : pendingEntries).push({
      ...entry,
      triggers: entry.triggers.map(normalizePhrase)
    });
  }
  return {
    accepted: true,
    validation,
    activeEntries,
    pendingEntries,
    note: "Candidate entries are not activated; review and license approval are required."
  };
}
