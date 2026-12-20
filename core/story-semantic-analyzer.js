import { analyzeRussianSemanticRelations } from "./russian-semantic-relations.js";

export const STORY_SEMANTIC_ANALYZER_VERSION = "0.1.2";

const PRODUCTION_LINE = /^(?:сцена должна|покажи эмоции|сохраняй|сохранять|все реплики должны)/iu;
const CLAUSE_SPLIT = /[,;]+|\s+и\s+(?=(?:(?:он|она|они|персонаж|гусь|герой|петрович|кузьма|[А-ЯЁ][а-яё]+)\s+)?(?:не\s+)?(?:ест|съел|съела|съели|[а-яё-]+(?:ет|ит|ат|ят|ут|ют|ёт|ется|ится|ает|яет|ывает|ивает|ают|яют|ался|алась|ались|ил|ила|или))(?=[\s,;:.!?)]|$))/iu;

function clean(value) {
  return String(value ?? "").replace(/\s+/gu, " ").trim();
}

function splitSentences(text) {
  const source = String(text ?? "").trim();
  const result = [];
  let start = 0;
  let quote = null;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quote === null && (char === "«" || char === "“" || char === "„")) {
      quote = char === "«" ? "»" : char === "“" ? "”" : "“";
      continue;
    }
    if (quote !== null && char === quote) {
      quote = null;
      const nextSentence = source.slice(index + 1).match(/^\s+([А-ЯЁ])/u);
      if (/[.!?…]/u.test(source[index - 1] || "")
        && (index + 1 >= source.length || nextSentence)) {
        const sentence = source.slice(start, index + 1).trim();
        if (sentence) result.push(sentence);
        start = index + 1;
      }
      continue;
    }
    if (quote === null && (char === '"' || char === "'")) {
      quote = char;
      continue;
    }
    if (quote === null && /[.!?…]/u.test(char)) {
      let end = index + 1;
      while (end < source.length && /[.!?…»”"']/u.test(source[end])) end += 1;
      if (end === source.length || /\s/u.test(source[end])) {
        const sentence = clean(source.slice(start, end));
        if (sentence) result.push(sentence);
        start = end;
        index = end - 1;
      }
    }
  }
  const tail = clean(source.slice(start));
  if (tail) result.push(tail);
  return result;
}

function splitClauses(sentence) {
  return sentence.split(CLAUSE_SPLIT).map(clean).filter(Boolean);
}

function hasEmbeddedNegation(text) {
  return /(?:^|[\s,;:])(?:попросил[аи]?|попросить|просит|просил[аи]?|приказал[аи]?|приказать|велел[аи]?|запретил[аи]?|посоветовал[аи]?|умолял[аи]?)(?=[\s,;:!?)]|$)[\s\S]{0,80}(?:^|[\s,;:])не\s+[а-яё-]+(?:ть|ти|чь)(?=[\s,;:.!?)]|$)/iu.test(text);
}

function detectNegation(text) {
  if (hasEmbeddedNegation(text)) return false;
  return /(?:^|[\s,;:([{«])(?:не|ни|никогда не|ни разу не)(?=[\s,;:!?)}\]»]|$)/iu.test(text);
}

function detectModality(text) {
  if (/(?:^|[\s,;:])(?:попросил[аи]?|попросить|просит|просил[аи]?|умолял[аи]?|приказал[аи]?|велел[аи]?)(?=[\s,;:!?)]|$)/iu.test(text)) return "request";
  if (/(?:^|[\s,;:])(?:обещал[аи]?|обещает|обещать|пообещал[аи]?)(?=[\s,;:!?)]|$)/iu.test(text)) return "promise";
  if (/(?:^|[\s,;:])(?:предупредил[аи]?|предупреждает|угрожал[аи]?|угрожает)(?=[\s,;:!?)]|$)/iu.test(text)) return "warning";
  if (/^\s*(?:а ну|ну-ка|эй)?\s*(?:верни|держи|держите|иди|идите|уйди|уйдите|отдай|отдайте|прекрати|прекратите)(?=[\s,;:!?)]|$)/iu.test(text)) return "command";
  if (/(?:^|[\s,;:])(?:чуть не|едва не|почти)(?=[\s,;:!?)]|$)/iu.test(text)) return "near_miss";
  if (/(?:^|[\s,;:])(?:думал[аи]?|думает|думают|считает|считал[аи]?|полагает|полагал[аи]?)(?=[\s,;:!?)]|$)/iu.test(text)) return "belief";
  if (/(?:пытает(?:ся|ься)|попытал(?:ся|ась|ись)|старает(?:ся|ься)|пробует|попытка|attempts? to|tries? to)(?=[\s,;:!?)]|$)/iu.test(text)) return "attempt";
  if (/(?:собирает(?:ся|ься)|намерен|намеревал(?:ся|ась|ись)|хочет|планирует|решил(?:а|и)?|собирался|собиралась|intends? to|plans? to|wants? to)(?=[\s,;:!?)]|$)/iu.test(text)) return "intention";
  if (/(?:^|[\s,;:])(?:может|возможно|вероятно|might|may|could)(?=[\s,;:!?)]|$)/iu.test(text)) return "possibility";
  return "asserted";
}

function findActionRelations(text) {
  const lower = String(text ?? "").toLocaleLowerCase("ru").replace(/ё/gu, "е");
  return analyzeRussianSemanticRelations(text).matches
    .filter(match => match.matchedSynonyms.length > 0)
    .map(match => {
      const matchedForm = match.matchedSynonyms
        .map(form => ({ form, position: lower.indexOf(String(form).toLocaleLowerCase("ru").replace(/ё/gu, "е")) }))
        .filter(item => item.position >= 0)
        .sort((a, b) => a.position - b.position)[0];
      return {
        id: match.id,
        concept: match.concept,
        matchedForm: matchedForm?.form ?? match.matchedSynonyms[0],
        position: matchedForm?.position ?? -1,
        oppositeForms: match.oppositeTerms ?? []
      };
    })
    .sort((a, b) => a.position - b.position);
}

function inferActorPhrase(text, relation) {
  const source = String(text ?? "");
  const form = relation?.matchedForm;
  if (!form) return null;
  const lower = source.toLocaleLowerCase("ru").replace(/ё/gu, "е");
  const index = lower.indexOf(String(form).toLocaleLowerCase("ru").replace(/ё/gu, "е"));
  if (index < 0) return null;
  const prefix = clean(source.slice(0, index))
    .replace(/^(?:и|а|но|затем|потом|после этого)\s+/iu, "");
  const suffix = clean(source.slice(index + String(form).length));
  const postVerbalSubject = relation.id === "movement.appear"
    ? suffix.match(/^(?:[—–,:]\s*)?([А-ЯЁ][а-яё-]+)(?=\s|$|[,.!?;:])/u)
    : null;
  if (postVerbalSubject) return postVerbalSubject[1];
  const capitalizedSubjects = [...prefix.matchAll(/[А-ЯЁ][а-яё-]+/gu)];
  return capitalizedSubjects.length
    ? capitalizedSubjects[capitalizedSubjects.length - 1][0]
    : null;
}

function inferTargetPhrase(text, relation) {
  if (!relation || relation.position < 0) return null;
  const start = relation.position + String(relation.matchedForm || "").length;
  return clean(String(text ?? "").slice(start))
    .replace(/^(?:к|ко|на|в|во|из|от|с|со|у|для|над|под|за)\s+/iu, "") || null;
}

export function analyzeStoryMeaning(story) {
  const events = [];
  let lastExplicitActor = null;

  for (const sentence of splitSentences(story)) {
    if (PRODUCTION_LINE.test(sentence)) continue;
    // Keep the original sentence as the source anchor, while preserving
    // independently ordered clauses and actions for semantic coverage.
    for (const clause of splitClauses(sentence)) {
      if (!clause) continue;
      const actions = findActionRelations(clause);
      const orderedActions = actions.map((action, actionIndex) => {
        const inferredActor = inferActorPhrase(clause, action);
        const isPronounActor = /^(?:он|она|они|оно)$/iu.test(String(inferredActor || ""));
        const actorPhrase = isPronounActor ? lastExplicitActor : (inferredActor || lastExplicitActor);
        if (inferredActor && !isPronounActor) lastExplicitActor = inferredActor;
        return {
          ...action,
          order: actionIndex + 1,
          actorPhrase,
          targetPhrase: inferTargetPhrase(clause, action)
        };
      });

      events.push({
        id: "EVT-" + String(events.length + 1).padStart(3, "0"),
        sequence: events.length + 1,
        sourceText: sentence,
        clauseText: clause,
        actions: orderedActions,
        negated: detectNegation(clause),
        embeddedNegation: hasEmbeddedNegation(clause),
        modality: detectModality(clause),
        interpretationGuidance: [
          "Preserve the event's actor and affected participant/object.",
          "Preserve action direction, manner, result, negation, and modality.",
          "A negated action is not a completed event or an intention to perform it.",
          "Do not replace an action with its antonym or turn an attempt/intention into a completed event.",
          "Resolve pronouns and omitted subjects using the surrounding story, not by guessing."
        ]
      });
    }
  }

  return {
    version: STORY_SEMANTIC_ANALYZER_VERSION,
    eventCount: events.length,
    events,
    globalRules: [
      "Events are ordered by their appearance in the source story.",
      "Every sourceText is a complete original sentence; clauseText identifies the clause being interpreted.",
      "A sentence may contain multiple independent actions; preserve each action in source order.",
      "Negated actions remain marked as negated and must not be treated as performed.",
      "Production instructions are not plot events.",
      "Unknown wording must be interpreted compositionally from context; do not silently discard it."
    ]
  };
}
export function compareStoryEventMeaning(sourceEventText, candidateText) {
  const sourceActions = findActionRelations(sourceEventText);
  const candidateSegments = splitSentences(candidateText).flatMap(splitClauses);
  const sourceNegated = detectNegation(sourceEventText);
  const sourceEmbeddedNegation = hasEmbeddedNegation(sourceEventText);
  const sourceModality = detectModality(sourceEventText);
  const matchingSegment = candidateSegments.find(segment => {
    const ids = findActionRelations(segment).map(action => action.id);
    return sourceActions.length > 0
      && sourceActions.every(action => ids.includes(action.id))
      && detectNegation(segment) === sourceNegated
      && hasEmbeddedNegation(segment) === sourceEmbeddedNegation
      && detectModality(segment) === sourceModality;
  }) || candidateSegments.find(segment => {
    const ids = findActionRelations(segment).map(action => action.id);
    return sourceActions.length > 0 && sourceActions.every(action => ids.includes(action.id));
  });
  const oppositeSegment = candidateSegments.find(segment => {
    const ids = findActionRelations(segment).map(action => action.id);
    return sourceActions.some(action => !ids.includes(action.id)
      && action.oppositeForms.some(form =>
        segment.toLocaleLowerCase("ru").includes(String(form).toLocaleLowerCase("ru"))
      ));
  });
  const candidateSegment = matchingSegment || oppositeSegment || candidateText;
  const candidateActions = findActionRelations(candidateSegment);
  const candidateNegated = detectNegation(candidateSegment);
  const candidateEmbeddedNegation = hasEmbeddedNegation(candidateSegment);
  const candidateModality = detectModality(candidateSegment);

  const missingActions = sourceActions.filter(sourceAction =>
    !candidateActions.some(candidateAction => candidateAction.id === sourceAction.id)
  );
  const oppositeActions = sourceActions.filter(sourceAction =>
    !candidateActions.some(candidateAction => candidateAction.id === sourceAction.id)
    && sourceAction.oppositeForms.some(form =>
      candidateSegment.toLocaleLowerCase("ru").includes(String(form).toLocaleLowerCase("ru"))
    )
  );

  const mismatches = [];
  if (missingActions.length) mismatches.push("action_concept_mismatch");
  if (oppositeActions.length) mismatches.push("opposite_action_detected");
  if (sourceNegated !== candidateNegated) mismatches.push("negation_mismatch");
  if (sourceEmbeddedNegation !== candidateEmbeddedNegation) mismatches.push("embedded_negation_mismatch");
  if (sourceModality !== candidateModality) mismatches.push("modality_mismatch");

  return {
    equivalent: mismatches.length === 0,
    sourceActions: sourceActions.map(item => item.id),
    candidateActions: candidateActions.map(item => item.id),
    missingActions: missingActions.map(item => item.id),
    oppositeActions: oppositeActions.map(item => item.id),
    sourceNegated,
    candidateNegated,
    sourceEmbeddedNegation,
    candidateEmbeddedNegation,
    sourceModality,
    candidateModality,
    mismatches
  };
}
