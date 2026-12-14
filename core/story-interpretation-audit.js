import { analyzeRussianText } from "./russian-language-core.js";
import { analyzeRussianSemanticRelations } from "./russian-semantic-relations.js";

export const STORY_INTERPRETATION_AUDIT_VERSION = "0.1.0";

const INTENT_MARKERS = /\\b(хочет|хотел|хотела|хотели|пытается|пытался|пыталась|собирается|собрался|собралась|решил|решила|решили|намерен|намерена)\\b/iu;
const NEGATION = /\\b(не|ни)\\b/iu;
const CONTRAST = /\\b(а|но|однако|зато)\\b/iu;
const ACTION_VERB_HINT = /\\b[а-яё]+(?:ть|ти|чь|ет|ит|ут|ют|ат|ят|ешь|ишь|лся|лась|лись)\\b/iu;

function unique(values) {
  return [...new Set(values)];
}

function collectVerbCandidates(morphology) {
  return (morphology?.tokens || [])
    .filter(token => token.candidates?.some(candidate =>
      candidate.partOfSpeech === "verb"
    ))
    .map(token => ({
      surface: token.surface,
      normalized: token.normalized,
      confidence: Math.max(
        ...token.candidates
          .filter(candidate => candidate.partOfSpeech === "verb")
          .map(candidate => candidate.confidence || 0)
      ),
      source: "morphology_candidate"
    }));
}

/**
 * Produces a transparent second-pass audit for one source unit.
 * It does not invent an action: uncertain readings remain explicit candidates.
 */
export function auditStoryInterpretation(value, options = {}) {
  const sourceText = String(value ?? "").normalize("NFC").trim();
  const language = analyzeRussianText(sourceText);
  const relations = analyzeRussianSemanticRelations(sourceText);
  const normalized = sourceText.toLocaleLowerCase("ru").replace(/ё/gu, "е");

  const relationConflicts = relations.matches
    .filter(match => match.matchedSynonyms.length > 0 && match.matchedOpposites.length > 0)
    .map(match => ({
      conceptId: match.id,
      positiveEvidence: match.matchedSynonyms,
      oppositeEvidence: match.matchedOpposites,
      severity: "review"
    }));

  const verbCandidates = collectVerbCandidates(language.morphology);
  const hasActionHint = ACTION_VERB_HINT.test(normalized);
  const hasIntent = INTENT_MARKERS.test(normalized);
  const hasNegation = NEGATION.test(normalized);
  const hasContrast = CONTRAST.test(normalized);

  const checks = [];
  if (relationConflicts.length) {
    checks.push({
      code: "opposite_meanings_in_same_unit",
      status: "review",
      evidence: relationConflicts
    });
  }
  if (hasNegation) {
    checks.push({
      code: "negation_must_be_preserved",
      status: "required",
      evidence: ["не", "ни"].filter(marker => new RegExp(`\\\\b${marker}\\\\b`, "iu").test(normalized))
    });
  }
  if (hasIntent) {
    checks.push({
      code: "intention_is_not_completed_action",
      status: "required",
      evidence: normalized.match(INTENT_MARKERS)?.[0] || null
    });
  }
  if (hasContrast) {
    checks.push({
      code: "contrast_or_correction",
      status: "review",
      evidence: normalized.match(CONTRAST)?.[0] || null
    });
  }
  if (options.action === "unknown" || options.action == null) {
    checks.push({
      code: "action_requires_contextual_interpretation",
      status: hasActionHint || verbCandidates.length ? "candidate_found" : "unresolved",
      evidence: verbCandidates
    });
  }

  const needsReview = checks.some(check =>
    check.status === "review" || check.status === "unresolved"
  );

  return {
    version: STORY_INTERPRETATION_AUDIT_VERSION,
    sourceText,
    languageSignals: language.signals,
    semanticRelations: relations.matches,
    verbCandidates,
    interpretation: {
      hasNegation,
      hasIntent,
      hasContrast,
      actionCandidates: unique([
        ...relations.matches.map(match => match.concept),
        ...verbCandidates.map(candidate => candidate.normalized)
      ])
    },
    checks,
    needsReview,
    confidence: needsReview ? "provisional" : "heuristic"
  };
}
