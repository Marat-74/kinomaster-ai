export const STORY_REASONING_VERSION = "2.0";

const ACTION_RULES = [
  ["running", /бежит|бежать|убегает|убегают|побежал|побежала|мчится|несётся|несется/i],
  ["walking", /идёт|идут|пошёл|пошла|шагает|подходит|уходит|приходит/i],
  ["sitting", /сидит|сидят|сел|села|присел|присела/i],
  ["standing", /стоит|встал|встала|поднялся|поднялась/i],
  ["eating", /ест|едят|кусает|жует|жуёт|съедает|пирож/i],
  ["speaking", /говорит|сказал|сказала|спрашивает|отвечает|кричит|шепчет/i],
  ["looking", /смотрит|посмотрел|посмотрела|наблюдает|замечает|увидел|увидела/i],
  ["turning", /оборачивается|поворачивается|оглядывается|повернулся|повернулась|обернулся|обернулась/i],
  ["approaching", /подкрадывается|крадётся|крадется|приближается|подбирается/i],
  ["taking_object", /крадёт|крадет|хватает|забирает|тащит|ворует|отнимает|стащить/i],
  ["giving_object", /отдаёт|отдает|передаёт|передает|дарит|протягивает/i],
  ["falling", /падает|упал|упала|споткнулся|споткнулась/i],
  ["laughing", /смеётся|смеется|рассмеялся|рассмеялась|хохочет/i],
  ["crying", /плачет|заплакал|заплакала|рыдает/i],
  ["fighting", /дерётся|дерется|дрался|дралась|толкает|ударил|ударила/i],
  ["thinking", /думает|размышляет|решает|задумался|задумалась/i],
  ["sleeping", /спит|уснул|уснула|засыпает/i]
];

const EMOTION_RULES = [
  ["angry", /сердится|сердит|злится|разозлился|разозлилась|гневается|яростно|сердито/i],
  ["happy", /радуется|счастлив|счастлива|доволен|довольна|весело|улыбается/i],
  ["sad", /грустит|печалится|расстроен|расстроена|тоскливо/i],
  ["afraid", /боится|испугался|испугалась|страшно|испуганно/i],
  ["surprised", /удивился|удивилась|удивлён|удивлен|удивлена|ошарашен/i],
  ["curious", /интересуется|любопытно|с любопытством/i],
  ["confused", /растерялся|растерялась|не понимает|озадачен/i],
  ["embarrassed", /смущается|смущён|смущен|смущена/i]
];

const INTENT_RULES = [
  ["steal", /хочет украсть|пытается украсть|решил украсть|решила украсть|хочет стащить|попытался украсть|попыталась украсть/i],
  ["escape", /хочет убежать|пытается сбежать|пытается скрыться|решил сбежать|убежал|убежала/i],
  ["help", /хочет помочь|пытается помочь|решил помочь|решила помочь/i],
  ["get_object", /хочет получить|пытается достать|хочет забрать|хочет взять/i],
  ["hide", /хочет спрятаться|пытается спрятаться|прячется/i],
  ["approach", /хочет подойти|пытается подойти|решил подойти/i]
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
  ["escalation", /всё сильнее|еще сильнее|ещё больше|снова пытается|становится хуже/i],
  ["climax", /в самый момент|в последний момент|внезапно|решающий момент/i],
  ["resolution", /наконец|в итоге|после этого всё|с тех пор|помирились|вернулся домой/i]
];

const SUBJECT_PRONOUNS = new Set(["он", "она", "оно", "они"]);
const OBJECT_PRONOUNS = new Set(["его", "ему", "ним", "него", "нему", "её", "ее", "ей", "ими", "них"]);
const CAUSAL_MARKERS = ["потому что", "так как", "из-за этого", "поэтому", "в результате", "благодаря этому", "из-за того что", "следовательно"];

export class StoryReasoningError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "StoryReasoningError";
    this.code = "STORY_REASONING_ERROR";
    this.details = details;
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeText(value) {
  return value.normalize("NFC").replace(/\\s+/gu, " ").trim();
}

function splitIntoUnits(story) {
  return story.split(/(?<=[.!?…])\\s+|\\n+/u).map(normalizeText).filter(Boolean);
}

function findRule(text, rules) {
  return rules.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&");
}

function getCharacterForms(character) {
  const forms = new Set([character.name]);
  if (Array.isArray(character.aliases)) {
    for (const alias of character.aliases) {
      if (typeof alias === "string" && alias.trim()) forms.add(alias);
    }
  }
  const name = normalizeText(character.name).toLocaleLowerCase("ru");
  if (!name.includes(" ")) {
    if (name.endsWith("а")) {
      const stem = name.slice(0, -1);
      [stem + "ы", stem + "е", stem + "у", stem + "ой"].forEach(x => forms.add(x));
    } else if (name.endsWith("я")) {
      const stem = name.slice(0, -1);
      [stem + "и", stem + "е", stem + "ю", stem + "ей"].forEach(x => forms.add(x));
    } else if (name.endsWith("й") || name.endsWith("ь")) {
      const stem = name.slice(0, -1);
      [stem + "я", stem + "ю", stem + "ем", stem + "е"].forEach(x => forms.add(x));
    } else {
      [name + "а", name + "у", name + "ом", name + "е"].forEach(x => forms.add(x));
    }
  }
  return [...forms].map(x => normalizeText(x).toLocaleLowerCase("ru"))
    .filter(Boolean).sort((a, b) => b.length - a.length);
}

function findCharacterMentions(text, characters) {
  const mentions = [];
  for (const character of characters) {
    for (const form of getCharacterForms(character)) {
      const pattern = new RegExp("(^|[^\\p{L}])(" + escapeRegExp(form) + ")( ?=$|[^\\p{L}])".replace(" ", ""), "giu");
      for (const match of text.matchAll(pattern)) {
        const start = match.index + match[1].length;
        mentions.push({ characterId: character.id, start, end: start + match[2].length, text: match[2] });
      }
    }
  }
  const unique = new Map();
  for (const mention of mentions) {
    const key = mention.characterId + ":" + mention.start;
    const previous = unique.get(key);
    if (!previous || previous.end < mention.end) unique.set(key, mention);
  }
  return [...unique.values()].sort((a, b) => a.start - b.start);
}

function findPronouns(text) {
  const result = [];
  for (const match of text.matchAll(/\\p{L}+/gu)) {
    const word = match[0].toLocaleLowerCase("ru");
    if (SUBJECT_PRONOUNS.has(word)) result.push({ text: word, role: "subject", start: match.index });
    else if (OBJECT_PRONOUNS.has(word)) result.push({ text: word, role: "object", start: match.index });
  }
  return result;
}

function resolvePronoun(pronoun, state, explicitActorId) {
  let candidates = pronoun.role === "subject"
    ? [state.lastTargetId, state.lastActorId, ...state.recentCharacterIds]
    : [state.lastActorId, state.lastTargetId, ...state.recentCharacterIds];
  candidates = [...new Set(candidates.filter(Boolean))];
  if (explicitActorId && pronoun.role === "object") candidates = candidates.filter(id => id !== explicitActorId);
  return {
    text: pronoun.text, role: pronoun.role,
    characterId: candidates.length === 1 ? candidates[0] : null,
    candidates, resolved: candidates.length === 1,
    confidence: candidates.length === 1 ? 0.65 : candidates.length ? 0.3 : 0
  };
}

function detectActionPosition(text) {
  const matches = [];
  for (const [action, pattern] of ACTION_RULES) {
    const match = pattern.exec(text);
    if (match) matches.push({ action, index: match.index });
  }
  return matches.sort((a, b) => a.index - b.index)[0] ?? null;
}

function extractEvent(unit, index, characters, total, state) {
  const mentions = findCharacterMentions(unit, characters);
  const actionMatch = detectActionPosition(unit);
  const action = actionMatch?.action ?? "unknown";
  const emotion = findRule(unit, EMOTION_RULES);
  const intent = findRule(unit, INTENT_RULES);
  const explicitActor = actionMatch
    ? mentions.filter(m => m.start <= actionMatch.index).sort((a, b) => b.start - a.start)[0]
    : mentions[0];
  const pronounReferences = findPronouns(unit).map(p => resolvePronoun(p, state, explicitActor?.characterId ?? null));
  const subjectReference = pronounReferences.find(p => p.role === "subject" && p.resolved);
  const actorCharacterId = explicitActor?.characterId ?? subjectReference?.characterId ?? null;
  const targetCharacterIds = [...new Set([
    ...mentions.filter(m => m.characterId !== actorCharacterId).map(m => m.characterId),
    ...pronounReferences.filter(p => p.role === "object" && p.characterId).map(p => p.characterId)
  ])];
  const characterIds = [...new Set([
    ...mentions.map(m => m.characterId),
    ...pronounReferences.filter(p => p.characterId).map(p => p.characterId),
    ...(actorCharacterId ? [actorCharacterId] : [])
  ])];
  const event = {
    id: "event_" + (index + 1), sequence: index + 1, sourceText: unit,
    characterIds, actorCharacterId, targetCharacterIds, pronounReferences,
    action,
    eventType: /спрашивает|говорит|отвечает|кричит|шепчет/i.test(unit) ? "dialogue"
      : /замечает|испугался|испугалась|удивился|обернулся|обернулась/i.test(unit) ? "reaction"
      : action === "unknown" ? "description" : "action",
    emotion, intent,
    narrativeRole: findRule(unit, STORY_ROLES) ?? (index === 0 ? "opening" : index === total - 1 ? "ending" : "development"),
    temporalMarkers: TEMPORAL_MARKERS.filter(([, r]) => r.test(unit)).map(([k]) => k),
    causalMarkers: CAUSAL_MARKERS.filter(marker => unit.toLocaleLowerCase("ru").includes(marker)),
    importance: characterIds.length || action !== "unknown" ? "normal" : "needs_interpretation"
  };
  if (actorCharacterId) state.lastActorId = actorCharacterId;
  if (targetCharacterIds.length) state.lastTargetId = targetCharacterIds[0];
  state.recentCharacterIds = [...new Set([
    ...(actorCharacterId ? [actorCharacterId] : []), ...targetCharacterIds, ...state.recentCharacterIds
  ])].slice(0, 5);
  return event;
}

function buildRelationships(events) {
  const relationships = [];
  events.forEach((event, index) => {
    const previous = events[index - 1];
    if (previous) relationships.push({ from: previous.id, to: event.id, type: "sequence", confidence: 1 });
    if (event.actorCharacterId) relationships.push({ from: event.actorCharacterId, to: event.id, type: "performs", confidence: 0.8 });
    for (const targetId of event.targetCharacterIds) relationships.push({ from: event.id, to: targetId, type: "acts_on", confidence: 0.7 });
    if (event.causalMarkers.length) relationships.push({ from: event.id, to: event.id, type: "causal_language_detected", confidence: 0.5, evidence: event.causalMarkers });
  });
  return relationships;
}

function buildCharacterSummaries(events, characters) {
  return characters.map(character => {
    const related = events.filter(event => event.characterIds.includes(character.id));
    const performed = related.filter(event => event.actorCharacterId === character.id);
    return {
      characterId: character.id, name: character.name,
      eventIds: related.map(event => event.id),
      performedEventIds: performed.map(event => event.id),
      actions: [...new Set(performed.map(event => event.action).filter(x => x !== "unknown"))],
      emotions: [...new Set(related.map(event => event.emotion).filter(Boolean))],
      intentions: [...new Set(performed.map(event => event.intent).filter(Boolean))]
    };
  });
}

/** Экспериментальный rule-based анализатор сюжета. Не заменяет языковую модель. */
export function reasonAboutStory(input = {}) {
  if (!isObject(input)) throw new StoryReasoningError("Input must be an object");
  if (typeof input.story !== "string") throw new StoryReasoningError("Story must be a string");
  const story = normalizeText(input.story);
  if (!story) throw new StoryReasoningError("Story must not be empty");
  if (story.length > 30000) throw new StoryReasoningError("Story is too long");
  const characters = input.characters ?? [];
  if (!Array.isArray(characters)) throw new StoryReasoningError("Characters must be an array");
  const ids = new Set();
  for (const character of characters) {
    if (!isObject(character) || typeof character.id !== "string" || !character.id.trim()
      || typeof character.name !== "string" || !character.name.trim()) {
      throw new StoryReasoningError("Every character must have an ID and a name");
    }
    if (ids.has(character.id)) throw new StoryReasoningError("Duplicate character ID: " + character.id);
    ids.add(character.id);
  }
  const units = splitIntoUnits(story);
  if (!units.length) throw new StoryReasoningError("No story events found");
  const state = { lastActorId: null, lastTargetId: null, recentCharacterIds: [] };
  const events = units.map((unit, index) => extractEvent(unit, index, characters, units.length, state));
  return {
    version: STORY_REASONING_VERSION,
    source: { language: input.language ?? "ru", text: story, unitCount: units.length },
    characters: buildCharacterSummaries(events, characters), events,
    relationships: buildRelationships(events),
    analysis: {
      eventCount: events.length,
      identifiedCharacters: [...new Set(events.flatMap(event => event.characterIds))],
      unresolvedEvents: events.filter(event => event.importance === "needs_interpretation").map(event => event.id),
      ambiguousPronouns: events.flatMap(event => event.pronounReferences.filter(reference => !reference.resolved)
        .map(reference => ({ eventId: event.id, text: reference.text, candidates: reference.candidates }))),
      detectedIntents: events.filter(event => event.intent).map(event => ({ eventId: event.id, intent: event.intent })),
      detectedEmotions: events.filter(event => event.emotion).map(event => ({ eventId: event.id, emotion: event.emotion })),
      needsDeeperInterpretation: true
    }
  };
}
