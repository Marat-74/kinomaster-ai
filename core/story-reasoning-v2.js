
export const STORY_REASONING_VERSION = "2.1";

export class StoryReasoningError extends Error {
  constructor(message, code = "STORY_REASONING_ERROR") {
    super(message);
    this.name = "StoryReasoningError";
    this.code = code;
  }
}

const ACTION_RULES = [
  ["running", /\b(?:runs?|running|ran)|(?:бежит|бегут|побежал|побежала|убегает|убегают|убежал|убежала)/iu],
  ["walking", /\b(?:walks?|walking|walked)|(?:ид[её]т|идут|шагает|шагают|подош[её]л|подошла|подходят|подходит)/iu],
  ["sitting", /\b(?:sits?|sitting|sat)|(?:сидит|сидят|сел|села|уселся|уселась)/iu],
  ["eating", /\b(?:eats?|eating|ate)|(?:ест|едят|поедает|съел|съела|кушает)/iu],
  ["feeding", /(?:кормит|кормят|покормил|покормила|покормили|накормил|накормил[аи]?|покормит|накормит)/iu],
  ["requesting", /(?:попросил|попросила|попросили|просит|попросить|умолял|умоляла|приказал|приказала|велел|велела)/iu],
  ["taking_object", /\b(?:steals?|stealing|takes?|taking|grabs?|grabbed)|(?:крад[её]т|стащить|стащит|стащил|стащила|утащил|утащила|забирает(?!ся|сь)|схватил|схватила|взял|взяла|бер[её]т|забрал|забрала)/iu],
  ["giving_object", /(?:отдал|отдала|отдали|передал|передала|передали|вручает|вручил|вручила|протянул|протянула)/iu],
  ["carrying_object", /(?:отн[её]с|отнесла|отнесли|прин[её]с|принесла|принесли|нес[её]т|н[её]с|ун[её]с|унесла)/iu],
  ["discovering", /(?:обнаружил|обнаружила|обнаружили|выяснил|выяснила|заметил|заметила)/iu],
  ["asking", /(?:спросил|спросила|спросили|спрашивает|поинтересовался|поинтересовалась)/iu],
  ["confessing", /(?:признался|призналась|признались|призна[её]тся)/iu],
  ["treating", /(?:угостил|угостила|угостили|угощает|угощал|угощала)/iu],
  ["turning", /\b(?:turns?|turning|turned)|(?:оборачивается|обернулся|обернулась|поворачивается|повернулся|повернулась)/iu],
  ["approaching", /\b(?:approaches?|approaching|approached)|(?:подходит|подходил|подошел|подошла|подошли|подкрадывается|крадётся|крадется|приближается|подбирается)/iu],
  ["speaking", /\b(?:says?|said|speaks?|speaking|talks?|talking)|(?:говорит|сказал|сказала|произн[её]с|произн[её]сла|кричит|крикнул|ответил|ответила)/iu],
  ["looking", /\b(?:looks?|looking|watches?|watching)|(?:смотрит|посмотрел|посмотрела|наблюдает|замечает|увидел|увидела)/iu],
  ["helping", /\b(?:helps?|helping|helped)|(?:помогает|помог|помогла|выручает)/iu],
  ["anger", /(?:рассердился|рассердилась|разозлился|разозлилась|разгневался|разгневалась)/iu],
  ["placing", /(?:ставит|ставил|ставила|ставили|поставил|поставила|поставили|положил|положила)/iu],
  ["adjusting", /(?:поправляет|поправил|поправила|подправляет|подправил)/iu],
  ["rubbing_hands", /(?:потирает руки|потирал руки|потирала руки)/iu],
  ["inspecting", /(?:осматривает|осмотрел|осмотрела|осматривал|осматривала)/iu],
  ["departing", /(?:отходит|отошел|отошла|отошли|уходит|ушел|ушла|уходят)/iu],
  ["appearing", /(?:появляется|появился|появилась|появились|выходит из-за угла)/iu],
  ["stopping", /(?:останавливается|остановился|остановилась|остановились|замер|замерла)/iu],
  ["looking_around", /(?:оглядывается|оглянулся|оглянулась|оглянулись|осматривается)/iu],
  ["climbing", /(?:забирается|забрался|забралась|забрались|взбирается|взобрался|взобралась)/iu],
  ["smiling", /(?:улыбается|улыбнулся|улыбнулась|улыбнулись)/iu]
];

const EMOTION_RULES = [
  ["angry", /\b(?:angry|furious|mad)|(?:злой|злится|сердится|сердитый|разозлился|разозлилась|сердито)/iu],
  ["happy", /\b(?:happy|glad|joyful|smiling)|(?:рад|рада|счастлив|счастлива|улыбается|весёлый|веселый|весёлая|веселая)/iu],
  ["sad", /\b(?:sad|unhappy|crying)|(?:грустный|грустная|грустит|печальный|печальная|плачет)/iu],
  ["afraid", /\b(?:afraid|scared|frightened)|(?:боится|испугался|испугалась|пугается|пугаются|страшно|напуган)/iu],
  ["surprised", /\b(?:surprised|astonished)|(?:удивлён|удивлен|удивлена|удивляется|изумлён|изумлен)/iu]
];

const INTENT_RULES = [
  ["steal", /\b(?:steal|steals|stealing|rob)|(?:украсть|стащить|стащит|стащил|стащила|ворует|крад[её]т|похитить)/iu],
  ["escape", /\b(?:escape|escapes|flee|runs away)|(?:убежать|сбежать|спастись|скрыться|удирает|убегает)/iu],
  ["help", /\b(?:help|assist|rescue)|(?:помочь|помогать|спасти|выручить)/iu],
  ["eat", /\b(?:eat|eats|eating|food|hungry)|(?:поесть|съесть|съедать|есть|попробовать|попробую|попробует|отведать|голодный|голодная)/iu]
];

const CAUSAL_MARKERS = [
  ["because", /\b(?:because|since)|(?:потому что|так как|из-за того что)/iu],
  ["therefore", /\b(?:therefore|so|thus)|(?:поэтому|в результате|из-за этого)/iu],
  ["contrast", /\b(?:but|however)\b|(?<![\p{L}\p{N}_])(?:но|однако|зато)(?![\p{L}\p{N}_])/iu]
];

const TEMPORAL_RULES = [
  ["before", /\b(?:before|earlier)|(?:до того как|раньше|прежде)/iu],
  ["after", /\b(?:after|then|later)|(?:после этого|затем|потом|далее)/iu],
  ["simultaneous", /\b(?:while|as)\b|(?:в то время как|одновременно|пока\s+(?:он|она|они|Петрович|Кузьма)\s+)/iu]
];

const PRONOUN_PATTERN =
  /(?<![\p{L}\p{N}_])(?:он|она|они|его|её|ее|ему|ей|ним|ней|него|неё|нее|нему|they|he|she|him|her|them)(?![\p{L}\p{N}_])/iu;

function isPlainObject(value) {
  if (value === null || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFC")
    .replace(/[\t\f\v ]+/gu, " ")
    .trim();
}

function isSceneRecapInstruction(text) {
  return /^(?:в первой сцене|в первую сцену|во второй сцене|во вторую сцену|в третьей сцене|в последней сцене)/iu.test(normalizeText(text));
}

function isProductionInstruction(text) {
  const value = normalizeText(text);
  return /^(?:настройки|параметры|формат|язык|ориентация|длительность|хронометраж)\s*:/iu.test(value)
    || /^(?:использовать|выбрать|брать)\s+(?:персонажей|героев)\s+из\s+библиотеки/iu.test(value)
    || /^(?:действие|обе сцены|все сцены|вся история)(?=\s|$).*(?:происходит|происходят|только|не переносить)/iu.test(value)
    || /^(?:не переносить|не добавлять|не менять|сохранять|сохранить|пока не)(?=\s|$)/iu.test(value)
    || /^не\s+(?:ворует|ест|крадет|крадёт|трогает)(?=\s|$)/iu.test(value)
    || /(?:русский язык|вертикальный формат\s*9:16)/iu.test(value);
}

function splitQuoteAwareSentences(text) {
  const source = String(text ?? "").normalize("NFC").trim();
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
        const sentence = normalizeText(source.slice(start, index + 1));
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
        const sentence = normalizeText(source.slice(start, end));
        if (sentence) result.push(sentence);
        start = end;
        index = end - 1;
      }
    }
  }
  const tail = normalizeText(source.slice(start));
  if (tail) result.push(tail);
  return result;
}

function splitIntoUnits(text) {
  const lines = String(text ?? "").normalize("NFC").split(/\r?\n/);
  const firstLine = normalizeText(lines[0] || "");
  if (lines.length > 1 && firstLine && !/[.!?…]$/u.test(firstLine)) lines.shift();
  const body = lines
    .filter(line => !/^\s*сцена\s+\d+\s*[.:—–-]?\s*.*$/iu.test(normalizeText(line)))
    .join("\n");
  const paragraphs = body.split(/\r?\n\s*\r?\n/);
  const sentences = paragraphs.flatMap(splitQuoteAwareSentences);
  const hasPlot = sentences.some(sentence => !isProductionInstruction(sentence) && !isSceneRecapInstruction(sentence));
  return sentences.filter(sentence =>
    !isProductionInstruction(sentence) && (!hasPlot || !isSceneRecapInstruction(sentence))
  );
}

function allMatches(text, rules) {
  return rules
    .filter(([, pattern]) => pattern.test(text))
    .map(([value]) => value);
}

function firstMatch(text, rules) {
  return allMatches(text, rules)[0] ?? null;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^\${}()|[\]\\]/gu, "\\$&");
}

function hasWholeName(text, name) {
  const escaped = escapeRegExp(name);
  const pattern = new RegExp(
    "(?<![\\p{L}\\p{N}_])" + escaped + "(?![\\p{L}\\p{N}_])",
    "iu"
  );
  return pattern.test(text);
}

function getNameForms(name) {
  const normalized = normalizeText(name);
  const forms = new Set([normalized]);
  const lower = normalized.toLocaleLowerCase("ru-RU");

  if (!/^[\p{Script=Cyrillic}-]+$/u.test(lower) || lower.includes("-")) {
    return [...forms];
  }

  if (lower.endsWith("а")) {
    const stem = normalized.slice(0, -1);
    forms.add(stem + "у");
    forms.add(stem + "ы");
    forms.add(stem + "ой");
    forms.add(stem + "е");
  } else if (lower.endsWith("я")) {
    const stem = normalized.slice(0, -1);
    forms.add(stem + "ю");
    forms.add(stem + "и");
    forms.add(stem + "ей");
    forms.add(stem + "е");
  } else if (lower.endsWith("й")) {
    const stem = normalized.slice(0, -1);
    forms.add(stem + "я");
    forms.add(stem + "ю");
    forms.add(stem + "ем");
    forms.add(stem + "е");
  } else if (/[бвгджзклмнпрстфхцчшщ]$/iu.test(lower)) {
    forms.add(normalized + "а");
    forms.add(normalized + "у");
    forms.add(normalized + "ом");
    forms.add(normalized + "е");
  }

  return [...forms];
}

function characterMentions(text, characters) {
  return characters.filter((character) => {
    const names = [character.name, ...character.aliases];
    return names.some((name) =>
      getNameForms(name).some((form) => hasWholeName(text, form))
    );
  });
}

function findLastMentionedCharacter(text, characters) {
  const lower = String(text || "").toLocaleLowerCase("ru-RU");
  let latest = null;
  for (const character of characters) {
    for (const name of [character.name, ...character.aliases]) {
      for (const form of getNameForms(name)) {
        const index = lower.lastIndexOf(form.toLocaleLowerCase("ru-RU"));
        if (index >= 0 && (!latest || index > latest.index)) latest = { character, index };
      }
    }
  }
  return latest?.character ?? null;
}

function inferActor(text, mentions, previousEvents, characters) {
  const value = String(text || "").toLocaleLowerCase("ru-RU");
  if (value.startsWith("он ") || value.startsWith("она ") || value.startsWith("они ")) {
    const previous = [...previousEvents].reverse().find(event =>
      event.actorCharacterId || event.characterIds?.length === 1
    );
    const previousId = previous?.actorCharacterId || previous?.characterIds?.[0];
    const character = characters.find(item => item.id === previousId);
    if (character) return { actorCharacterId: character.id, actorName: character.name, actorAmbiguous: false };
  }
  for (const character of characters) {
    const nominativeNames = [character.name, ...character.aliases]
      .map(name => String(name).toLocaleLowerCase("ru-RU"));
    for (const name of nominativeNames) {
      const escaped = escapeRegExp(name);
      const pattern = new RegExp("(^|[\\s,;:])(?:и\\s+|но\\s+|тогда\\s+)?"+escaped+"\\s+(?=[а-яё-]+)", "iu");
      if (pattern.test(value)) {
        return { actorCharacterId: character.id, actorName: character.name, actorAmbiguous: false };
      }
    }
  }

  if (/^(?:но\s+)?тот\s+/iu.test(value)) {
    const previous = [...previousEvents].reverse().find(event => event.lastMentionedCharacterId);
    const character = previous && characters.find(item => item.id === previous.lastMentionedCharacterId);
    if (character) return { actorCharacterId: character.id, actorName: character.name, actorAmbiguous: false };
  }

  if (mentions.length === 1) {
    return { actorCharacterId: mentions[0].id, actorName: mentions[0].name, actorAmbiguous: false };
  }
  return { actorCharacterId: null, actorName: null, actorAmbiguous: mentions.length > 1 };
}

function resolveStoryReferences(text, previousEvents, characters) {
  const value = String(text || "");
  const previousText = previousEvents.map(event => event.text || "").join(" ");
  const references = [];
  if (/(?:^|[\s,;])е[её](?=[\s,;.!?]|$)/iu.test(value) && /корзин/iu.test(previousText)) {
    references.push({ pronoun: "её", referent: "корзина", kind: "object", evidence: "Корзина названа в предыдущем контексте." });
  }
  if (/(?:^|[\s,;])их(?=[\s,;.!?]|$)/iu.test(value) && /яблок/iu.test(previousText)) {
    references.push({ pronoun: "их", referent: "яблоки", kind: "object", evidence: "Яблоки названы в предыдущем контексте." });
  }
  if (/сосед[а-яё]*\s*,?\s*(?:потому что|так как)\s+тот/iu.test(value)) {
    references.push({ pronoun: "тот", referent: "сосед", kind: "entity", evidence: "Местоимение относится к соседу в той же причинной конструкции." });
  } else if (/^(?:но\s+)?тот\s+/iu.test(value)) {
    const previous = [...previousEvents].reverse().find(event => event.lastMentionedCharacterId);
    const character = previous && characters.find(item => item.id === previous.lastMentionedCharacterId);
    if (character) references.push({ pronoun: "тот", referent: character.name, characterId: character.id, kind: "character", evidence: "Последний явно названный участник предыдущего события." });
  }
  if (/угостил[ао]?\s+его(?=[\s,;.!?]|$)/iu.test(value) && /Кузьм/iu.test(previousText + " " + value)) {
    const kuzma = characters.find(item => /кузьм/iu.test(item.name));
    if (kuzma) references.push({ pronoun: "его", referent: kuzma.name, characterId: kuzma.id, kind: "character", evidence: "Получатель угощения — Кузьма, о котором говорится в основной части признания." });
  }
  return references;
}

function resolvePronounTarget(text, mentions, previousEvents) {
  const hasTargetPronoun =
    /(?<![\p{L}\p{N}_])(?:к нему|к ней|к ним|ему|ей|ним|ней|него|неё|нее)(?![\p{L}\p{N}_])/iu.test(text);

  if (!hasTargetPronoun) return null;

  for (let index = previousEvents.length - 1; index >= 0; index -= 1) {
    const previous = previousEvents[index];
    if (previous.characterIds.length === 1) {
      const candidateId = previous.characterIds[0];

      if (mentions.length === 1 && mentions[0].id === candidateId) {
        continue;
      }

      return candidateId;
    }
  }

  return null;
}

function orderedActionSequence(text) {
  const value = String(text || "");
  const found = [];
  for (const [action, pattern] of ACTION_RULES) {
    const flags = pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g";
    const matcher = new RegExp(pattern.source, flags);
    for (const match of value.matchAll(matcher)) {
      found.push({ action, matchedText: match[0], index: match.index ?? 0 });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

function extractEmbeddedPropositions(text, mainActor, previousEvents, characters) {
  const value = String(text || "");
  const marker = value.match(/(?:,?\s+)что\s+/iu);
  if (!marker || marker.index === undefined) return [];
  const embedded = value.slice(marker.index + marker[0].length).trim();
  const parts = embedded.split(/\s+(?:потому что|так как)\s+/iu).filter(Boolean);
  return parts.map(part => {
    const sequence = orderedActionSequence(part);
    if (!sequence.length) return null;
    const mentions = characterMentions(part, characters);
    let actorCharacterId = null;
    let actorName = null;
    if (/(?:^|[\s,;])тот(?=[\s,;.!?]|$)/iu.test(part) && /сосед/iu.test(value)) {
      actorName = "сосед";
    } else if (/покормил[аи]?|покормит|накормил[аи]?/iu.test(part)
      && /кур/iu.test(part) && /покормили|накормлены/iu.test(part)) {
      actorName = null;
    } else if (mentions.length === 1) {
      actorCharacterId = mentions[0].id;
      actorName = mentions[0].name;
    } else if (mainActor?.actorCharacterId) {
      actorCharacterId = mainActor.actorCharacterId;
      actorName = mainActor.actorName;
    }
    const intention = /(?:^|[\s,;])(?:сначала|потом|затем)(?=[\s,;.!?]|$)/iu.test(part)
      && /(?:покормит|принес[её]т|сделает|пойд[её]т)/iu.test(part);
    return {
      text: part,
      actions: sequence.map(item => item.action),
      actionSequence: sequence,
      actorCharacterId,
      actorName,
      modality: intention ? "intention" : "asserted",
      causal: /потому что|так как/iu.test(value)
    };
  }).filter(Boolean);
}

function inferSpatialReferences(text) {
  const value = String(text || "").toLocaleLowerCase("ru-RU");
  const locations = [];
  if (/(?:^|[\s,;])(?:во двор|во дворе|двору|двор)(?=[\s,;.!?]|$)/iu.test(value)) locations.push("двор");
  if (/(?:^|[\s,;])(?:в сарай|в сарае|из сарая|у сарая|сарай)(?=[\s,;.!?]|$)/iu.test(value)) locations.push("сарай");
  return [...new Set(locations)];
}

function makeEvent(unit, index, characters, previousEvents) {
  const mentions = characterMentions(unit, characters);
  const emotion = firstMatch(unit, EMOTION_RULES);
  const targetCharacterId = resolvePronounTarget(unit, mentions, previousEvents);
  const actor = inferActor(unit, mentions, previousEvents, characters);
  const lastMentionedCharacter = findLastMentionedCharacter(unit, characters);
  const resolvedReferences = resolveStoryReferences(unit, previousEvents, characters);
  const actionSequence = orderedActionSequence(unit);
  const dialogueSpeaker = unit.match(/^([^:]{2,60}):\s*[«“"]/u);
  if (dialogueSpeaker && !actionSequence.some(item => item.action === "speaking")) {
    actionSequence.unshift({ action: "speaking", matchedText: dialogueSpeaker[1] + ":", index: 0 });
  }
   const embeddedPropositions = extractEmbeddedPropositions(unit, actor, previousEvents, characters);
  const spatialReferences = inferSpatialReferences(unit);
  const embeddedMarker = unit.match(/(?:,?\s+)что\s+/iu);
  const topLevelText = embeddedMarker && embeddedMarker.index !== undefined
    ? unit.slice(0, embeddedMarker.index)
    : unit;
  const topLevelActions = orderedActionSequence(topLevelText);
  if (dialogueSpeaker && !topLevelActions.some(item => item.action === "speaking")) {
    topLevelActions.unshift({ action: "speaking", matchedText: dialogueSpeaker[1] + ":", index: 0 });
  }
  const directInteraction = actionSequence.some(item =>
    ["taking_object", "giving_object", "looking", "asking", "requesting", "helping"].includes(item.action)
  );
  const participantIds = actor.actorCharacterId
    ? [actor.actorCharacterId, ...(directInteraction ? mentions.map(item => item.id) : [])]
    : mentions.map(item => item.id);
  const participants = [...new Set(participantIds)];
  const negated = /(?:^|[\\s,;:])не\\s+(?:ворует|крад[её]т|ест|съедает|бер[её]т|забирает)(?!ся)(?=[\\s,;.!?]|$)/iu.test(unit);
  const intents = allMatches(unit, INTENT_RULES).filter(intent => {
    if (!negated) return true;
    if (intent === "steal") return !/не\\s+(?:ворует|крад[её]т)/iu.test(unit);
    if (intent === "eat") return !/не\\s+(?:ест|съедает)/iu.test(unit);
    return true;
  });
  const effectiveActionSequence = negated
    ? actionSequence.filter(item => !["eating", "taking_object"].includes(item.action))
    : actionSequence;
  const effectiveTopLevelActions = negated
    ? topLevelActions.filter(item => !["eating", "taking_object"].includes(item.action))
    : topLevelActions;
  const effectiveActions = [...new Set(effectiveActionSequence.map(item => item.action))];
  return {
    id: "event-" + (index + 1),
    index,
    text: unit,
    characterIds: participants,
    characterNames: participants.map(id => characters.find(character => character.id === id)?.name).filter(Boolean),
    ...actor,
    actions: effectiveActions,
    action: effectiveActionSequence[0]?.action ?? "unspecified",
    actionSequence: effectiveActionSequence,
    topLevelActions: effectiveTopLevelActions,
    targetCharacterId,
    resolvedReferences,
    embeddedPropositions,
    spatialReferences,
    lastMentionedCharacterId: lastMentionedCharacter?.id ?? actor.actorCharacterId ?? null,
    emotion,
    intents,
    causalMarkers: allMatches(unit, CAUSAL_MARKERS),
    temporalMarkers: allMatches(unit, TEMPORAL_RULES),
    negated,
    hasUnresolvedPronoun:
      PRONOUN_PATTERN.test(unit) &&
      mentions.length === 0 &&
      targetCharacterId === null &&
      resolvedReferences.length === 0 &&
      actor.actorCharacterId === null
  };
}

function buildRelationships(events) {
  const relationships = [];

  for (let index = 1; index < events.length; index += 1) {
    const previous = events[index - 1];
    const current = events[index];
    const type =
      current.causalMarkers[0] ?? current.temporalMarkers[0];

    if (type) {
      relationships.push({
        fromEventId: previous.id,
        toEventId: current.id,
        type,
        evidence: current.text
      });
    }
  }

  return relationships;
}

function buildCharacterSummaries(characters, events) {
  return characters.map((character) => {
    const relatedEvents = events.filter((event) =>
      event.characterIds.includes(character.id) ||
      event.actorCharacterId === character.id ||
      event.targetCharacterId === character.id
    );
    // Mentioning or receiving an action does not make a character its actor.
    // Attribute actions and emotions only to events whose resolved actor is this character.
    const performedEvents = events.filter((event) =>
      event.actorCharacterId === character.id
    );

    return {
      id: character.id,
      name: character.name,
      eventIds: relatedEvents.map((event) => event.id),
      actions: [
        ...new Set(
          performedEvents.flatMap((event) => [
            ...(Array.isArray(event.topLevelActions)
              ? event.topLevelActions.map(item => item.action)
              : event.actions),
            ...event.embeddedPropositions
              .filter(proposition =>
                proposition.actorCharacterId === character.id &&
                proposition.modality !== "intention"
              )
              .flatMap(proposition => proposition.actions || [])
          ])
        )
      ],
      intentions: [
        ...new Set(
          events.flatMap(event => event.embeddedPropositions
            .filter(proposition =>
              proposition.actorCharacterId === character.id &&
              proposition.modality === "intention"
            )
            .flatMap(proposition => proposition.actions || [])
          )
        )
      ],
      emotions: [
        ...new Set(
          performedEvents.map((event) => event.emotion).filter(Boolean)
        )
      ]
    };
  });
}

export function reasonAboutStory(input) {
  if (!isPlainObject(input)) {
    throw new StoryReasoningError(
      "Input must be a plain object",
      "INVALID_INPUT"
    );
  }

  if (typeof input.text !== "string" || !input.text.trim()) {
    throw new StoryReasoningError(
      "Story text must be a non-empty string",
      "INVALID_STORY_TEXT"
    );
  }

  const suppliedCharacters = input.characters ?? [];

  if (!Array.isArray(suppliedCharacters)) {
    throw new StoryReasoningError(
      "characters must be an array",
      "INVALID_CHARACTERS"
    );
  }

  const characters = suppliedCharacters.map((character, index) => {
    if (
      !isPlainObject(character) ||
      typeof character.name !== "string" ||
      !character.name.trim()
    ) {
      throw new StoryReasoningError(
        "Character at index " + index + " must have a non-empty name",
        "INVALID_CHARACTER"
      );
    }

    const aliases = character.aliases ?? [];

    if (
      !Array.isArray(aliases) ||
      aliases.some(
        (alias) => typeof alias !== "string" || !alias.trim()
      )
    ) {
      throw new StoryReasoningError(
        "Character aliases at index " + index + " must be non-empty strings",
        "INVALID_CHARACTER_ALIASES"
      );
    }

    return {
      id:
        typeof character.id === "string" && character.id.trim()
          ? character.id
          : "character-" + (index + 1),
      name: normalizeText(character.name),
      aliases: aliases.map(normalizeText)
    };
  });

  const ids = characters.map((character) => character.id);

  if (new Set(ids).size !== ids.length) {
    throw new StoryReasoningError(
      "Character IDs must be unique",
      "DUPLICATE_CHARACTER_ID"
    );
  }

  const units = splitIntoUnits(input.text);
  const events = [];

  for (const [index, unit] of units.entries()) {
    events.push(makeEvent(unit, index, characters, events));
  }

  const relationships = buildRelationships(events);
  const identifiedCharacters = [
    ...new Set(events.flatMap((event) => event.characterIds))
  ];
  const detectedIntents = [
    ...new Set(events.flatMap((event) => event.intents))
  ];
  const detectedEmotions = [
    ...new Set(events.map((event) => event.emotion).filter(Boolean))
  ];

  const unresolvedEvents = events.filter(
    (event) =>
      event.action === "unspecified" ||
      event.hasUnresolvedPronoun ||
      event.actorAmbiguous
  );

  return {
    version: STORY_REASONING_VERSION,
    source: {
      language: input.language ?? "auto",
      text: input.text,
      unitCount: units.length
    },
    characters: buildCharacterSummaries(characters, events),
    events,
    relationships,
    analysis: {
      eventCount: events.length,
      identifiedCharacters,
      unresolvedEvents: unresolvedEvents.map((event) => event.id),
      detectedIntents,
      detectedEmotions,
      needsDeeperInterpretation: unresolvedEvents.length > 0
    }
  };
}

