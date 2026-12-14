
import { auditStoryInterpretation } from "./story-interpretation-audit.js";

export const STORY_REASONING_VERSION = "1.1";

const ACTION_RULES = [
  ["running", /бежит|бежать|убега(?:ет|ют|л)|побежал|побежала|мчится|несётся/i],
  ["walking", /идёт|идут|пошёл|пошла|шагает|подходит|уходит|приходит/i],
  ["sitting", /сидит|сидят|сел|села|присел|присела/i],
  ["standing", /стоит|встал|встала|поднялся|поднялась/i],
  ["eating", /ест|едят|кусает|жует|жуёт|съедает|пирож/i],
  ["speaking", /говорит|сказал|сказала|спрашивает|отвечает|кричит|шепчет/i],
  ["looking", /смотрит|посмотрел|посмотрела|наблюдает|замечает|увидел|увидела/i],
  ["turning", /оборачивается|поворачивается|оглядывается|повернулся|повернулась/i],
  ["approaching", /подкрадывается|крадётся|приближается|подбирается/i],
  ["taking_object", /крадёт|крадет|хватает|забирает|тащит|ворует|отнимает/i],
  ["giving_object", /отдаёт|отдает|передаёт|передает|дарит|протягивает/i],
  ["falling", /падает|упал|упала|споткнулся|споткнулась/i],
  ["laughing", /смеётся|смеется|рассмеялся|рассмеялась|хохочет/i],
  ["crying", /плачет|заплакал|заплакала|рыдает/i],
  ["fighting", /дерётся|дерется|дрался|дралась|толкает|ударил|ударила/i],
  ["thinking", /думает|размышляет|решает|задумался|задумалась/i],
  ["sleeping", /спит|уснул|уснула|засыпает/i]
];

const EMOTION_RULES = [
  ["angry", /сердится|сердит|злится|разозлился|разозлилась|гневается|яростно/i],
  ["happy", /радуется|счастлив|счастлива|доволен|довольна|весело|улыбается/i],
  ["sad", /грустит|печалится|расстроен|расстроена|тоскливо/i],
  ["afraid", /боится|испугался|испугалась|страшно|испуганно/i],
  ["surprised", /удивился|удивилась|удивлён|удивлен|удивлена|ошарашен/i],
  ["curious", /интересуется|любопытно|с любопытством/i],
  ["confused", /растерялся|растерялась|не понимает|озадачен/i],
  ["embarrassed", /смущается|смущён|смущен|смущена/i]
];

const INTENT_RULES = [
  ["steal", /хочет украсть|пытается украсть|решил украсть|решила украсть|хочет стащить/i],
  ["escape", /хочет убежать|пытается сбежать|пытается скрыться|решил сбежать/i],
  ["help", /хочет помочь|пытается помочь|решил помочь|решила помочь/i],
  ["get_object", /хочет получить|пытается достать|хочет забрать|хочет взять/i],
  ["hide", /хочет спрятаться|пытается спрятаться|прячется/i],
  ["approach", /хочет подойти|пытается подойти|решил подойти/i]
];

const CAUSAL_MARKERS = [
  "потому что",
  "так как",
  "из-за этого",
  "поэтому",
  "в результате",
  "благодаря этому",
  "из-за того что",
  "следовательно"
];

const TEMPORAL_MARKERS = [
  ["before", /до этого|прежде чем|сначала/i],
  ["after", /после этого|затем|потом|следом/i],
  ["simultaneous", /одновременно|в это время|тем временем/i],
  ["ending", /наконец|в конце|напоследок/i]
];

const STORY_ROLES = [
  ["opening", /однажды|жил-был|жила-была|как-то раз|одним утром/i],
  ["conflict", /но вдруг|однако|проблема|неожиданно|мешает|отказывается/i],
  ["escalation", /всё сильнее|ещё больше|снова пытается|становится хуже/i],
  ["climax", /в самый момент|в последний момент|внезапно|решающий момент/i],
  ["resolution", /наконец|в итоге|после этого всё|с тех пор|помирились|вернулся домой/i]
];

export class StoryReasoningError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "StoryReasoningError";
    this.code = "STORY_REASONING_ERROR";
    this.details = details;
  }
}

function isObject(value) {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value);
}

function normalizeText(value) {
  return value
    .normalize("NFC")
    .replace(/\s+/gu, " ")
    .trim();
}

function splitIntoUnits(story) {
  return story
    .split(/(?<=[.!?…])\s+|\n+/u)
    .map(normalizeText)
    .filter(Boolean);
}

function findRule(text, rules, fallback = null) {
  return rules.find(([, pattern]) => pattern.test(text))?.[0]
    ?? fallback;
}

function findCharacters(text, characters) {
  const normalized = text.toLocaleLowerCase("ru");

  return characters
    .filter(character => {
      const name = normalizeText(character.name)
        .toLocaleLowerCase("ru");

      return name.length > 0 && normalized.includes(name);
    })
    .map(character => character.id);
}

function detectIntent(text) {
  return findRule(text, INTENT_RULES);
}

function detectTemporalMarkers(text) {
  return TEMPORAL_MARKERS
    .filter(([, pattern]) => pattern.test(text))
    .map(([type]) => type);
}

function detectCausalMarkers(text) {
  const normalized = text.toLocaleLowerCase("ru");

  return CAUSAL_MARKERS.filter(marker =>
    normalized.includes(marker)
  );
}

function classifyNarrativeRole(text, index, total) {
  const detected = findRule(text, STORY_ROLES);

  if (detected) return detected;
  if (index === 0) return "opening";
  if (index === total - 1) return "ending";

  return "development";
}

function inferEventType(action, text) {
  if (/спрашивает|говорит|отвечает|кричит|шепчет/i.test(text)) {
    return "dialogue";
  }

  if (/замечает|испугался|испугалась|удивился|обернулся/i.test(text)) {
    return "reaction";
  }

  if (action) return "action";

  return "description";
}

function extractEvent(unit, index, characters, total) {
  const characterIds = findCharacters(unit, characters);
  const action = findRule(unit, ACTION_RULES, "unknown");
  const emotion = findRule(unit, EMOTION_RULES);
  const intent = detectIntent(unit);
  const interpretationAudit = auditStoryInterpretation(unit, { action });

  return {
    id: `event_${index + 1}`,
    sequence: index + 1,
    sourceText: unit,
    characterIds,
    action,
    eventType: inferEventType(action, unit),
    emotion,
    intent,
    interpretationAudit,
    narrativeRole: classifyNarrativeRole(unit, index, total),
    temporalMarkers: detectTemporalMarkers(unit),
    causalMarkers: detectCausalMarkers(unit),
    importance: characterIds.length > 0 || action !== "unknown"
      ? "normal"
      : "needs_interpretation"
  };
}

function buildRelationships(events) {
  const relationships = [];

  for (let i = 0; i < events.length; i++) {
    const current = events[i];
    const previous = events[i - 1];

    if (previous) {
      relationships.push({
        from: previous.id,
        to: current.id,
        type: "sequence",
        confidence: 1
      });

      const hasConsequenceMarker = current.causalMarkers.some(
        marker => [
          "поэтому",
          "из-за этого",
          "в результате",
          "благодаря этому",
          "следовательно"
        ].includes(marker)
      );

      if (hasConsequenceMarker) {
        relationships.push({
          from: previous.id,
          to: current.id,
          type: "possible_cause",
          confidence: 0.6,
          evidence: current.causalMarkers
        });
      }
    }

    if (current.causalMarkers.length > 0) {
      relationships.push({
        from: current.id,
        to: current.id,
        type: "causal_language_detected",
        confidence: 0.5,
        evidence: current.causalMarkers
      });
    }
  }

  return relationships;
}

function buildCharacterSummaries(events, characters) {
  return characters.map(character => {
    const characterEvents = events.filter(event =>
      event.characterIds.includes(character.id)
    );

    return {
      characterId: character.id,
      name: character.name,
      eventIds: characterEvents.map(event => event.id),
      actions: [...new Set(
        characterEvents.map(event => event.action)
          .filter(action => action !== "unknown")
      )],
      emotions: [...new Set(
        characterEvents.map(event => event.emotion)
          .filter(Boolean)
      )],
      intentions: [...new Set(
        characterEvents.map(event => event.intent)
          .filter(Boolean)
      )]
    };
  });
}

/**
 * Собственный базовый механизм анализа сюжета.
 *
 * Не использует внешние API, языковые модели,
 * платные сервисы или сетевые запросы.
 *
 * Результат является предварительной смысловой
 * структурой, а не окончательным сценарием.
 */
export function reasonAboutStory(input = {}) {
  if (!isObject(input)) {
    throw new StoryReasoningError(
      "Input must be an object"
    );
  }

  if (typeof input.story !== "string") {
    throw new StoryReasoningError(
      "Story must be a string"
    );
  }

  const story = normalizeText(input.story);

  if (!story) {
    throw new StoryReasoningError(
      "Story must not be empty"
    );
  }

  if (story.length > 30000) {
    throw new StoryReasoningError(
      "Story is too long"
    );
  }

  const characters = input.characters ?? [];

  if (!Array.isArray(characters)) {
    throw new StoryReasoningError(
      "Characters must be an array"
    );
  }

  const ids = new Set();

  for (const character of characters) {
    if (
      !isObject(character)
      || typeof character.id !== "string"
      || !character.id.trim()
      || typeof character.name !== "string"
      || !character.name.trim()
    ) {
      throw new StoryReasoningError(
        "Every character must have an ID and a name"
      );
    }

    if (ids.has(character.id)) {
      throw new StoryReasoningError(
        `Duplicate character ID: ${character.id}`
      );
    }

    ids.add(character.id);
  }

  const units = splitIntoUnits(story);

  if (!units.length) {
    throw new StoryReasoningError(
      "No story events found"
    );
  }

  const events = units.map((unit, index) =>
    extractEvent(unit, index, characters, units.length)
  );

  return {
    version: STORY_REASONING_VERSION,
    source: {
      language: input.language ?? "ru",
      text: story,
      unitCount: units.length
    },
    characters: buildCharacterSummaries(events, characters),
    events,
    relationships: buildRelationships(events),
    analysis: {
      eventCount: events.length,
      identifiedCharacters: [
        ...new Set(events.flatMap(event => event.characterIds))
      ],
      unresolvedEvents: events
        .filter(event => event.importance === "needs_interpretation")
        .map(event => event.id),
      detectedIntents: events
        .filter(event => event.intent)
        .map(event => ({
          eventId: event.id,
          intent: event.intent
        })),
      detectedEmotions: events
        .filter(event => event.emotion)
        .map(event => ({
          eventId: event.id,
          emotion: event.emotion
        })),
      needsDeeperInterpretation: events.some(event => event.interpretationAudit.needsReview || event.importance === "needs_interpretation"),
      interpretationAuditCount: events.filter(event => event.interpretationAudit.needsReview).length,
      unresolvedInterpretationChecks: events.flatMap(event => event.interpretationAudit.checks
        .filter(check => check.status === "unresolved" || check.status === "review")
        .map(check => ({ eventId: event.id, code: check.code })))
    }
  };
}
