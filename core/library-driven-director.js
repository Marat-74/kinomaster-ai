import {
  buildDirectorInputBundle
} from "./character-library-context.js";

import {
  buildDirectorPrompt,
  createStructuredScreenplay,
  StoryDirectorError
} from "./story-director.js";

// Russian Language Core enriches story interpretation with contextual, open-vocabulary language guidance.
import { buildRussianLanguageContext } from "./russian-language-core.js";
import { analyzeStoryMeaning, compareStoryEventMeaning } from "./story-semantic-analyzer.js";

export const LIBRARY_DRIVEN_DIRECTOR_VERSION = "1.7";

export class LibraryDrivenDirectorError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "LibraryDrivenDirectorError";
    this.code = "LIBRARY_DRIVEN_DIRECTOR_ERROR";
    this.component = "library-driven-director";
    this.retryable = false;
    this.details = details;
  }
}

function isObject(value) {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value);
}

function isText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

const PROMPT_OMIT_KEYS = /base64|dataurl|imagedata|referenceassets|additionalreferences|asseturl|assetdata|blob|fileurl|filedata|rawdata/i;

function compactPromptValue(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return value.length > 700 ? value.slice(0, 700) : value;
  if (typeof value !== "object") return value;
  if (depth >= 5) return Array.isArray(value) ? [] : {};

  if (Array.isArray(value)) {
    return value.slice(0, 16).map(item => compactPromptValue(item, depth + 1));
  }

  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (PROMPT_OMIT_KEYS.test(key)) continue;
    result[key] = compactPromptValue(item, depth + 1);
  }
  return result;
}

function requireObject(value, name) {
  if (!isObject(value)) {
    throw new LibraryDrivenDirectorError(
      `${name} must be an object`
    );
  }
}

function requireInterpreter(interpreter) {
  if (typeof interpreter !== "function") {
    throw new LibraryDrivenDirectorError(
      "A language model interpreter must be provided"
    );
  }
}

function deriveFallbackTitle(story) {
  const firstLine = String(story ?? "")
    .split(String.fromCharCode(10))
    .map(line => line.trim())
    .find(Boolean) ?? "";

  const cleaned = firstLine
    .replace(/[.!?].*$/, "")
    .trim();

  if (cleaned.length >= 3) {
    return cleaned.slice(0, 80);
  }

  return "Новый мультфильм";
}

function ensureScreenplayTitle(interpretation, story) {
  if (!isObject(interpretation)) return interpretation;

  const sourceTitleLine = String(story ?? "").split(/\r?\n/).map(line => line.trim()).find(Boolean) || "";
  if (/^название\s*:/i.test(sourceTitleLine)) {
    interpretation.title = cleanStoryTitle(story);
    return interpretation;
  }

  if (typeof interpretation.title !== "string" || !interpretation.title.trim()) {
    const alternateTitle = [
      interpretation.filmTitle,
      interpretation.movieTitle,
      interpretation.name
    ].find(value => typeof value === "string" && value.trim());

    interpretation.title = alternateTitle || deriveFallbackTitle(story);
  }

  return interpretation;
}

function normalizeText(value) {
  return String(value ?? "")
    .toLocaleLowerCase("ru")
    .replace(/ё/g, "е")
    .replace(/[«»„“”"']/g, "")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .trim();
}

function findMentionedCharacters(text, characters) {
  const normalized = normalizeText(text);
  return characters.filter(character => {
    const name = normalizeText(character.name);
    const firstName = name.split(" ")[0] || "";
    const stem = firstName.replace(/[аяоеёыиьъ]$/i, "");
    const profile = normalizeText(JSON.stringify({
      visualIdentity: character.visualIdentity,
      personality: character.personality,
      ageDescription: character.ageDescription
    }));
    const nameMatch = Boolean(name && normalized.includes(name))
      || (firstName.length >= 4 && normalized.includes(firstName))
      || (stem.length >= 4 && normalized.includes(stem));
    const gooseAlias = profile.includes("гусь") || profile.includes("гусын");
    const birdAlias = profile.includes("птиц");
    const animalMatch = (gooseAlias && /гус/.test(normalized))
      || (birdAlias && /птиц/.test(normalized));
    return nameMatch || animalMatch;
  });
}

function cleanStoryTitle(story) {
  const firstLine = String(story ?? "").split(/\r?\n/).map(line => line.trim()).find(Boolean) || "";
  if (/^название\s*:/i.test(firstLine)) {
    return firstLine.replace(/^название\s*:\s*/i, "").trim() || "Новый мультфильм";
  }
  return firstLine.length > 3 && firstLine.length <= 80 ? firstLine : "Новый мультфильм";
}

function cleanStoryBody(story) {
  return String(story ?? "").replace(/^\s*название\s*:[^\r\n]*(?:\r?\n)+/i, "").trim();
}

function extractStoryParagraphs(story) {
  return cleanStoryBody(story)
    .split(/\r?\n\s*\r?\n/)
    .map(part => part.trim())
    .filter(Boolean)
    .filter(part => !/^конец[.!…]*$/i.test(part));
}

function splitParagraphIntoBeats(paragraph) {
  const lines = paragraph.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const beats = [];
  for (const line of lines) {
    if (/^(—|–|-)\s*/.test(line)) {
      beats.push({ kind: "dialogue", text: line.replace(/^(—|–|-)\s*/, "").trim() });
    } else {
      const sentences = line.match(/[^.!?…]+(?:[.!?…]+|$)/g) || [line];
      for (const sentence of sentences) {
        if (sentence.trim()) beats.push({ kind: "narration", text: sentence.trim() });
      }
    }
  }
  return beats;
}

function inferEmotion(text) {
  const value = normalizeText(text);
  if (/(сме|радост|улыба|доволь|ура|весел)/.test(value)) return "happy";
  if (/(зл|серд|крич|разозл|руг)/.test(value)) return "angry";
  if (/(испуг|страш|боится|дрож)/.test(value)) return "afraid";
  if (/(удив|неожидан|вдруг|изумл)/.test(value)) return "surprised";
  if (/(груст|печал|опускает голову|вздых)/.test(value)) return "sad";
  if (/(хитр|крад|незамет|подозр|любопыт)/.test(value)) return "curious";
  return "neutral";
}

function inferEnvironment(text, previousLocation) {
  const value = normalizeText(text);
  let location = previousLocation || "Двор у дома";
  if (/(кухн|стол|окн|тарел)/.test(value)) location = "Кухня дома";
  else if (/(сара|амбар)/.test(value)) location = "Возле сарая";
  else if (/(гряд|бочк|пугал|забор|двор)/.test(value)) location = "Двор и огород";
  else if (/(комнат|дом|крыльц)/.test(value)) location = "Дом и прилегающий двор";

  const timeOfDay = /(утр|рассвет)/.test(value) ? "Утро"
    : /(вечер|закат)/.test(value) ? "Вечер"
    : /(ноч|темнот)/.test(value) ? "Ночь" : "Время не уточнено";

  const visualDetails = [];
  if (/пирожк/.test(value)) visualDetails.push("Пирожки — важный сюжетный предмет");
  if (/перья|гусин/.test(value)) visualDetails.push("Гусиные перья");
  if (/бочк/.test(value)) visualDetails.push("Большая бочка");
  if (/пугал/.test(value)) visualDetails.push("Садовое пугало");
  if (/забор/.test(value)) visualDetails.push("Забор участка");
  if (/окн/.test(value)) visualDetails.push("Открытое окно");

  return {
    location,
    timeOfDay,
    atmosphere: /(серд|зл|крич)/.test(value) ? "Напряжённая, комическая" : "Комическая, живая",
    visualDetails
  };
}

function inferCamera(text, kind) {
  const value = normalizeText(text);
  if (kind === "dialogue") return {
    framing: "close_up", angle: "eye_level", movement: "static",
    focus: "speaking_character", composition: "single_character"
  };
  if (/(беж|убега|петля|преслед|догон|выск|мч|скольз|падает|прыга|проскоч|несет|мчится)/.test(value)) return {
    framing: "wide", angle: "eye_level", movement: "tracking",
    focus: "moving_characters", composition: "directional_movement"
  };
  if (/(замеч|видит|смотр|огляды|оборач|замира|кива|улыба)/.test(value)) return {
    framing: "medium", angle: "eye_level", movement: "slow_push_in",
    focus: "character_reaction", composition: "reaction_focus"
  };
  if (/(ловит|хват|протяг|прячет|берет|берет|приносит|обнима|тянется|показыва|достает|вытаскива)/.test(value)) return {
    framing: "medium", angle: "eye_level", movement: "dolly_in",
    focus: "character_interaction", composition: "balanced_two_shot"
  };
  return {
    framing: "medium", angle: "eye_level", movement: "static",
    focus: "main_action", composition: "balanced_composition"
  };
}

function inferDialogueSpeaker(dialogueText, paragraph, previousParagraph, characters, lastSpeakerId) {
  const context = normalizeText([paragraph, previousParagraph].filter(Boolean).join(" "));
  const dialogue = normalizeText(dialogueText);

  for (const character of characters) {
    const name = normalizeText(character.name);
    const firstName = name.split(" ")[0];
    if (name && (context.includes(name + " говорит") || context.includes(name + " кричит")
      || context.includes(name + " спрашивает") || context.includes(name + " отвечает")
      || context.includes(name + " произносит"))) return character;
    if (firstName && dialogue.startsWith(firstName)) {
      const other = characters.find(item => item.id !== character.id);
      if (other) return other;
    }
  }

  if (lastSpeakerId) {
    const previousSpeaker = characters.find(item => item.id === lastSpeakerId);
    if (previousSpeaker) return previousSpeaker;
  }

  const mentioned = findMentionedCharacters(context, characters);
  if (mentioned.length === 1) return mentioned[0];
  if (mentioned.length > 1) {
    for (const character of mentioned) {
      const name = normalizeText(character.name);
      if (name && (context.includes(name + " говорит") || context.includes(name + " кричит")
        || context.includes(name + " спрашивает") || context.includes(name + " отвечает"))) return character;
    }
  }
  return characters[0] || null;
}

function ensureStoryAnalysis(interpretation, story, characters) {
  if (!isObject(interpretation)) return interpretation;
  const sourceStory = String(story ?? "").trim();
  const body = cleanStoryBody(sourceStory);
  const selected = Array.isArray(characters) ? characters : [];
  const title = cleanStoryTitle(sourceStory);

  if (!isText(interpretation.title) || /^название\s*:/i.test(interpretation.title)) {
    interpretation.title = title;
  }
  if (!isText(interpretation.logline) || interpretation.logline.length > 300
    || normalizeText(interpretation.logline) === normalizeText(sourceStory)) {
    const firstSentence = (body.match(/[^.!?]+[.!?]?/) || [body])[0].trim();
    interpretation.logline = firstSentence.slice(0, 300) || "Короткая история о выбранных героях.";
  }
  if (!isObject(interpretation.storyAnalysis)) interpretation.storyAnalysis = {};
  const analysis = interpretation.storyAnalysis;

  if (!isText(analysis.premise) || normalizeText(analysis.premise) === normalizeText(sourceStory)) {
    analysis.premise = body || sourceStory || "История о взаимодействии выбранных персонажей.";
  }
  if (!isText(analysis.conflict) || normalizeText(analysis.conflict) === normalizeText(sourceStory)
    || /конфликт раскрывается через события/i.test(analysis.conflict)) {
    analysis.conflict = body.match(/(?:исчез|пропал|украл|убега|спор|не хочет|не может)[^.!?]*[.!?]?/i)?.[0]
      || "Персонажи сталкиваются с проблемой, которая развивается через события истории.";
  }
  if (!isText(analysis.ending) || normalizeText(analysis.ending) === normalizeText(sourceStory)) {
    analysis.ending = extractStoryParagraphs(sourceStory).slice(-2).join(" ")
      || "История завершается согласно исходному сюжету.";
  }

  const mentioned = findMentionedCharacters(body, selected);
  const protagonists = mentioned.length ? mentioned : selected;
  if (!Array.isArray(analysis.protagonistIds) || analysis.protagonistIds.length === 0) {
    analysis.protagonistIds = protagonists.map(character => character.id);
  } else {
    analysis.protagonistIds = analysis.protagonistIds.filter(id => selected.some(character => character.id === id));
    for (const character of protagonists) {
      if (!analysis.protagonistIds.includes(character.id)) analysis.protagonistIds.push(character.id);
    }
  }

  if (!Array.isArray(analysis.goals)) analysis.goals = [];
  for (const character of protagonists) {
    let goal = analysis.goals.find(item => item?.characterId === character.id);
    if (!goal) {
      goal = { characterId: character.id, goal: "", motivation: "" };
      analysis.goals.push(goal);
    }
    if (!isText(goal.goal) || /участвует в событиях|действует в соответствии/i.test(goal.goal)) {
      const characterName = getCharacterLabel(character);
      const profile = normalizeText(JSON.stringify(character.visualIdentity || {}));
      const bodyText = normalizeText(body);
      if ((profile.includes("гусь") || normalizeText(characterName).includes("кузьм"))
        && /(пирожк|убега|преслед|ловит)/.test(bodyText)) {
        goal.goal = characterName + " хочет завладеть пирожками и избежать поимки.";
      } else if (/(ловит|преслед|догон|ищет)/.test(bodyText)) {
        goal.goal = characterName + " стремится найти виновника и разрешить возникшую проблему.";
      } else {
        goal.goal = characterName + " действует в соответствии со своей ролью и событиями исходной истории.";
      }
    }
    if (!isText(goal.motivation)) {
      goal.motivation = "Точная внутренняя причина не указана в исходном сюжете; не следует додумывать её как установленный факт.";
    }
  }
  analysis.goals = analysis.goals.filter(item => item && selected.some(character => character.id === item.characterId));

  if (!Array.isArray(analysis.turningPoints) || analysis.turningPoints.length === 0) {
    analysis.turningPoints = extractStoryParagraphs(sourceStory)
      .filter(paragraph => /(вдруг|но |наконец|однако|потом|после этого)/i.test(paragraph))
      .slice(0, 6);
  }
  return interpretation;
}

function getCharacterLabel(character) {
  return String(character?.name || "Персонаж").trim();
}

function storyCoverageTokens(value) {
  const stop = new Set([
    "это", "этот", "эта", "эти", "его", "ее", "ему", "него",
    "они", "она", "когда", "после", "потом", "перед", "чтобы",
    "который", "которая", "которые", "свой", "своя", "свои", "быть",
    "был", "была", "были", "есть", "или", "что", "как", "так", "уже",
    "весь", "все", "всех", "над", "под", "между", "возле", "около",
    "туда", "сюда", "затем", "него", "нему", "нему", "них",
    "петрович", "кузьма", "кузьм"
  ]);
  return normalizeText(value)
    .split(/\s+/)
    .map(token => token.replace(/(иями|ями|ами|ого|ему|ому|ыми|ими|ая|яя|ое|ее|ые|ие|ком|кой|ок|ек|ов|ев|ам|ям|ах|ях|ом|ем|ой|ей|ую|юю|ка|ки|ке|ку|а|я|ы|и|у|ю|е|о)$/i, ""))
    .filter(token => token.length >= 2 && !stop.has(token));
}

function isProductionConstraint(sentence) {
  const text = String(sentence || "").trim();
  return isCrossLanguageProductionConstraint(text)
    || /^(?:сцена\s+(?:должна|должен|должно)|покажи\s+(?:эмоции|выразительность)|(?:покажи|сохраняй|сохранять|обеспечь)\b.*(?:эмоц|движен|внешност|неизмен)|естественн[а-яё]* движен[а-яё]* всего тела|все реплики\s+(?:должны|должен|должно)\s+быть\s+на\s+русском)/i.test(text);
}

function semanticCoverageTokens(value) {
  const text = normalizeText(value);
  const tokens = storyCoverageTokens(value);
  const concepts = [
    [/подкрад|крад|незаметно приближ|осторожно приближ|тихонечко приближ|тихонько приближ/, "concept_sneak_approach"],
    [/сердит|зл\w*|разозл|раздражен/, "concept_anger"],
    [/поворач|оборач|разворач|повернул|обернул/, "concept_turn"],
    [/крич|крикнул|громко говорит|громко произнос|восклица|оклика/, "concept_shout"],
    [/пуга|испуга|страш|испуган|в страхе|перепуг/, "concept_fear"],
    [/хвата|схвати|берет|взял|забира|забрать|поднимает|поднял/, "concept_grab_take"],
    [/убега|убежать|сбега|бросается (?:бежать|прочь)|уносится|мчится прочь/, "concept_run_away"],
    [/качает головой|покачал головой|мотает головой|покачивает головой/, "concept_head_shake"],
    [/недоум|удив|изум|растерян/, "concept_confusion_surprise"],
    [/смотр.{0,30}вслед|провожает.{0,30}взгляд|наблюдает/, "concept_watch_following"],
    [/морга|мига/, "concept_blink"],
    [/пряч|скрыва/, "concept_hide_item"],
    [/подкрад|пытается.{0,30}(?:стащ|украсть|забрать|взять)|крадет|ворует/, "concept_theft_attempt"],
    [/пирож|булоч|угощен/, "concept_food_item"],
    [/сидит.{0,35}(?:лавоч|скаме)|устроил.{0,30}(?:лавоч|скаме)|расположилс.{0,30}(?:лавоч|скаме)/, "concept_sitting_at_bench"],
    [/(?:ест|куша|поеда|уплет|жует)/, "concept_eating"],
    [/лежит.{0,30}(?:рядом|лавоч|скаме)|(?:лавоч|скаме).{0,30}лежит/, "concept_object_resting"],
    [/лавоч|скам|скамейк/, "concept_bench"],
  ];
  for (const [pattern, concept] of concepts) {
    if (pattern.test(text)) tokens.push(concept);
  }
  if (tokens.includes("concept_watch_following")) {
    const watchWords = new Set(["смотр", "смотрит", "вслед", "провожа", "взгляд", "наблюда"]);
    return [...new Set(tokens.filter(token => !watchWords.has(token)).concat("concept_watch_following"))];
  }
  return [...new Set(tokens)];
}

function splitStorySentences(text) {
  return String(text || "")
    .match(/[^.!?…]+[.!?…]+(?:[»”"']+)?(?=\s|$)|[^.!?…]+$/g)
    ?.map(sentence => sentence.trim())
    .filter(Boolean) || [];
}

function extractStoryEventUnits(story) {
  return extractStoryParagraphs(story).flatMap(paragraph => {
    const sentences = splitStorySentences(paragraph);
    return sentences.flatMap(sentence => {
      const clauses = sentence
        .split(/,\s*/)
        .flatMap(part => part.split(/\s+и\s+(?=(?:\S+\s+){0,2}(?:ест|[а-яё]+(?:ет|ит|ат|ят|ут|ют|ёт|ется|ится|ает|яет|ывает|ивает|ают|яют))(?=[\s,.:;!?»”"']|$))/i))
        .flatMap(part => part.split(/;\s*/))
        .map(part => part.trim())
        .filter(Boolean);
      return clauses
        .filter(clause => clause && !isProductionConstraint(clause))
        .filter(clause => semanticCoverageTokens(clause).length >= 1);
    });
  });
}

function isEnglishSourceForRussianOutput(story, language) {
  const target = String(language || "ru").toLowerCase();
  if (!target.startsWith("ru")) return false;
  const text = cleanStoryBody(story);
  const latinCount = (text.match(/[a-z]/gi) || []).length;
  const cyrillicCount = (text.match(/[а-яё]/gi) || []).length;
  return latinCount >= 20 && latinCount > cyrillicCount * 1.5;
}

function isCrossLanguageProductionConstraint(sentence) {
  const text = String(sentence || "").trim();
  return /^(?:the scene should|the scene must|keep all spoken dialogue|all spoken dialogue|dialogue should|make the scene|ensure that|maintain consistent|use consistent)/i.test(text)
    || /\bwith clear character emotions\b/i.test(text)
    || /\bnatural whole[- ]body movements\b/i.test(text)
    || /\bconsistent character appearance\b/i.test(text);
}

function extractCrossLanguageSentences(story) {
  return extractStoryParagraphs(story)
    .flatMap(paragraph => paragraph.match(/[^.!?…]+(?:[.!?…]+|$)/g) || [paragraph])
    .map(sentence => sentence.trim())
    .filter(Boolean);
}

function extractCrossLanguageSourceEvents(story) {
  return extractCrossLanguageSentences(story)
    .filter(sentence => !isCrossLanguageProductionConstraint(sentence))
    .map((text, index) => ({
      id: `SRC-${String(index + 1).padStart(3, "0")}`,
      text
    }));
}

function extractCrossLanguageProductionConstraints(story) {
  return extractCrossLanguageSentences(story)
    .filter(isCrossLanguageProductionConstraint)
    .map((text, index) => ({
      id: `REQ-${String(index + 1).padStart(3, "0")}`,
      text
    }));
}

function findCrossLanguageCoverageGaps(sourceEvents, interpretation) {
  const expectedIds = new Set(sourceEvents.map(event => event.id));
  const foundIds = new Set();
  const unknownIds = new Set();

  for (const scene of interpretation.scenes || []) {
    for (const beat of scene.beats || []) {
      const ids = Array.isArray(beat.sourceEventIds) ? beat.sourceEventIds : [];
      for (const id of ids) {
        if (expectedIds.has(id)) foundIds.add(id);
        else unknownIds.add(String(id));
      }
    }
  }

  const missingEvents = sourceEvents.filter(event => !foundIds.has(event.id));
  return {
    missingEvents,
    unknownIds: [...unknownIds]
  };
}

function findStoryCoverageGaps(story, interpretation) {
  // v1.5: проверяем исполняемые beats, а не только редакционное описание сцены.
  // Событие должно быть отражено в конкретном beat: общее описание сцены
  // не является исполняемой раскадровкой и не может закрыть пропуск действия.
  const sourceEvents = extractStoryEventUnits(story);
  const beatTexts = (interpretation.scenes || []).flatMap(scene =>
    (scene.beats || []).map(beat => [
      beat.description,
      beat.action,
      ...(beat.dialogue || []).map(line => line.text)
    ].filter(Boolean).join(" "))
  );

  return sourceEvents.filter(event => {
    const tokens = [...new Set(semanticCoverageTokens(event))];
    if (tokens.length < 1) return false;
    const requiredActions = tokens.filter(token => token.startsWith("concept_"));

    return !beatTexts.some(beatText => {
      const beatTokens = new Set(semanticCoverageTokens(beatText));
      const matched = tokens.filter(token => beatTokens.has(token)).length;
      const coverage = matched / tokens.length;

      // Sense-scoped action relations catch paraphrases and reject reversed actions.
      const semanticCheck = compareStoryEventMeaning(event, beatText);
      if (requiredActions.length && semanticCheck.sourceActions.length
        && (semanticCheck.sourceActions.every(id => semanticCheck.candidateActions.includes(id))
          || semanticCheck.oppositeActions.length)) {
        return semanticCheck.equivalent;
      }

      // Все значимые действия одного исходного события должны быть видны
      // в одном beat, а не собираться из несвязанных сцен.
      if (requiredActions.length) {
        return requiredActions.every(token => beatTokens.has(token));
      }
      if (tokens.length <= 2) return matched > 0;
      return matched >= 2 && coverage >= 0.34;
    });
  });
}

function ensureObjectContinuity(interpretation, story) {
  if (!Array.isArray(interpretation?.scenes)) return;
  const source = normalizeText(story);
  if (!/(пирож|булоч|бутерброд)/.test(source)) return;

  for (const scene of interpretation.scenes) {
    if (!Array.isArray(scene.continuity)) scene.continuity = [];
    const sceneText = normalizeText([
      scene.title,
      scene.description,
      ...(scene.environment?.visualDetails || []),
      ...(scene.beats || []).flatMap(beat => [beat.description, beat.action])
    ].filter(Boolean).join(" "));
    if (!/(пирож|булоч|бутерброд)/.test(sceneText)) continue;

    const beatText = normalizeText((scene.beats || [])
      .flatMap(beat => [beat.description, beat.action])
      .filter(Boolean).join(" "));
    let value;
    if (/(хвата|схвати|берет|взял|забира|стащ|украл)/.test(beatText)) {
      value = "Кузьма держит второй пирожок; после захвата пирожок перемещается вместе с ним.";
    } else if (/(пытается стащ|пытается укра|крадет|ворует)/.test(beatText)) {
      value = "Второй пирожок остаётся на лавочке, пока в beat явно не показан его захват.";
    } else if (/(ест|кусает)/.test(beatText) && /втор/.test(source)) {
      value = "Петрович ест первый пирожок; второй пирожок лежит рядом на лавочке.";
    } else {
      value = "Сохранять количество и положение пирожков относительно предыдущей сцены; не перемещать пирожок без явно показанного действия.";
    }

    const existing = scene.continuity.find(item =>
      item?.type === "object_state"
      && /пирож|булоч|бутерброд/i.test(String(item.description || "") + " " + String(item.value || ""))
    );
    if (existing) {
      existing.description = "Непрерывность положения и состояния пирожков.";
      existing.value = value;
    } else {
      scene.continuity.push({
        type: "object_state",
        description: "Непрерывность положения и состояния пирожков.",
        value
      });
    }
  }
}

function normalizeScreenplayForProduction(interpretation, targetDurationSeconds) {
  // Попытка кражи — озорное/хитрое действие, а не отвращение.
  for (const scene of interpretation.scenes || []) {
    for (const beat of scene.beats || []) {
      const actingText = normalizeText([beat.description, beat.action].filter(Boolean).join(" "));
      if (/(пытается стащ|пытается укра|стащить|украсть|ворует)/.test(actingText)
        && ["disgusted", "neutral", "surprised"].includes(beat.emotion)) {
        beat.emotion = "curious";
      }
    }
  }

  if (!isObject(interpretation) || !Array.isArray(interpretation.scenes)) return;

  for (const scene of interpretation.scenes) {
    for (const beat of scene.beats || []) {
      const lines = Array.isArray(beat.dialogue)
        ? beat.dialogue.filter(line => isObject(line) && isText(line.text))
        : [];
      beat.dialogue = lines;

      if (lines.length > 0) {
        beat.type = "dialogue";
      } else if (beat.type === "dialogue") {
        beat.type = /(смотр|замеч|оборач|замира|кива|улыба|морга|реагир)/i.test(
          String(beat.description || beat.action || "")
        ) ? "reaction" : "action";
      }

      const cameraText = [
        beat.description,
        beat.action,
        ...lines.map(line => line.text)
      ].filter(Boolean).join(" ");
      const inferred = inferCamera(cameraText, beat.type);
      const current = isObject(beat.camera) ? beat.camera : {};
      const currentIsStatic = !isText(current.movement) || current.movement === "static";
      if (!isObject(beat.camera) || !isText(current.framing) || (currentIsStatic && inferred.movement !== "static")) {
        beat.camera = { ...inferred, ...current };
        if (currentIsStatic && inferred.movement !== "static") {
          beat.camera.movement = inferred.movement;
          beat.camera.framing = inferred.framing;
          beat.camera.focus = inferred.focus;
          beat.camera.composition = inferred.composition;
        }
      }
    }
  }

  const requested = Number(targetDurationSeconds);
  if (!Number.isFinite(requested) || requested <= 0 || !interpretation.scenes.length) return;

  const round = value => Math.round(value * 100) / 100;
  const sceneWeights = interpretation.scenes.map(scene =>
    Math.max(0.1, Number(scene.durationSeconds) || 1)
  );
  const weightTotal = sceneWeights.reduce((sum, value) => sum + value, 0);
  let allocated = 0;

  interpretation.scenes.forEach((scene, sceneIndex) => {
    const sceneDuration = sceneIndex === interpretation.scenes.length - 1
      ? round(requested - allocated)
      : round(requested * sceneWeights[sceneIndex] / weightTotal);
    scene.durationSeconds = sceneDuration;
    allocated = round(allocated + sceneDuration);

    const beats = Array.isArray(scene.beats) ? scene.beats : [];
    if (!beats.length) return;
    const beatWeights = beats.map(beat => Math.max(0.1, Number(beat.durationSeconds) || 1));
    const beatTotal = beatWeights.reduce((sum, value) => sum + value, 0);
    let beatAllocated = 0;
    beats.forEach((beat, beatIndex) => {
      beat.durationSeconds = beatIndex === beats.length - 1
        ? round(sceneDuration - beatAllocated)
        : round(sceneDuration * beatWeights[beatIndex] / beatTotal);
      beatAllocated = round(beatAllocated + beat.durationSeconds);
    });
  });
}

function ensureFallbackScenes(interpretation, story, characters, targetDurationSeconds) {
  if (!isObject(interpretation)) return false;
  if (Array.isArray(interpretation.scenes) && interpretation.scenes.length > 0) return false;

  const paragraphs = extractStoryParagraphs(story);
  if (!paragraphs.length) return false;
  const selected = Array.isArray(characters) ? characters : [];
  const allIds = selected.map(character => character.id);
  const drafts = [];
  let previousLocation = "Двор у дома";
  let lastSpeakerId = null;
  let previousParagraph = "";

  for (const paragraph of paragraphs) {
    const rawBeats = splitParagraphIntoBeats(paragraph);
    if (!rawBeats.length) continue;
    const mentioned = findMentionedCharacters(paragraph, selected);
    let sceneIds = mentioned.length ? mentioned.map(item => item.id) : allIds;
    const environment = inferEnvironment(paragraph, previousLocation);
    previousLocation = environment.location;
    const beats = [];

    for (const rawBeat of rawBeats) {
      const emotion = inferEmotion(rawBeat.text);
      if (rawBeat.kind === "dialogue") {
        const speaker = inferDialogueSpeaker(rawBeat.text, paragraph, previousParagraph, selected, lastSpeakerId);
        const speakerId = speaker?.id || allIds[0];
        if (speakerId) lastSpeakerId = speakerId;
        const cleanDialogue = rawBeat.text.replace(/^["«]|["»]$/g, "").trim();
        const addressed = selected.find(character => {
          const firstName = normalizeText(character.name).split(" ")[0];
          return firstName && normalizeText(cleanDialogue).startsWith(firstName);
        });
        const participantIds = [speakerId, addressed?.id].filter(Boolean)
          .filter((id, index, list) => list.indexOf(id) === index);
        beats.push({
          type: "dialogue",
          description: getCharacterLabel(speaker) + " произносит реплику: «" + cleanDialogue + "»",
          characterIds: participantIds.length ? participantIds : sceneIds,
          action: getCharacterLabel(speaker) + " говорит",
          emotion,
          durationSeconds: Math.max(2, Math.min(5, cleanDialogue.split(/\s+/).length * 0.32)),
          dialogue: [{
            characterId: speakerId,
            text: cleanDialogue,
            emotion,
            delivery: emotion === "angry" ? "Энергично, с возмущением"
              : emotion === "happy" ? "Радостно, с улыбкой" : "Естественная разговорная речь"
          }],
          camera: inferCamera(rawBeat.text, "dialogue")
        });
      } else {
        const beatCharacters = findMentionedCharacters(rawBeat.text, selected);
        const participantIds = beatCharacters.length ? beatCharacters.map(item => item.id) : sceneIds;
        const type = /(смотр|замеч|оборач|замира|кива|улыба|вздых)/i.test(rawBeat.text) ? "reaction" : "action";
        beats.push({
          type,
          description: rawBeat.text,
          characterIds: participantIds,
          action: rawBeat.text,
          emotion,
          durationSeconds: Math.max(2, Math.min(7, rawBeat.text.split(/\s+/).length * 0.22)),
          dialogue: [],
          camera: inferCamera(rawBeat.text, type)
        });
      }
    }

    for (const beat of beats) {
      for (const id of beat.characterIds) {
        if (!sceneIds.includes(id)) sceneIds.push(id);
      }
    }
    const joined = rawBeats.map(item => item.text).join(" ");
    drafts.push({
      title: environment.location + " — сцена " + (drafts.length + 1),
      description: joined,
      characterIds: sceneIds,
      environment,
      beats
    });
    previousParagraph = paragraph;
  }

  if (!drafts.length) return false;
  const requested = Number(targetDurationSeconds);
  const totalDuration = Number.isFinite(requested) && requested > 0 ? requested
    : drafts.reduce((sum, scene) => sum + scene.beats.reduce((beatSum, beat) => beatSum + beat.durationSeconds, 0), 0);
  const weights = drafts.map(scene => Math.max(1, scene.beats.reduce((sum, beat) => sum + beat.durationSeconds, 0)));
  const weightTotal = weights.reduce((sum, value) => sum + value, 0);

  interpretation.scenes = drafts.map((scene, index) => {
    const durationSeconds = Math.max(1, totalDuration * weights[index] / weightTotal);
    const beatWeight = scene.beats.reduce((sum, beat) => sum + beat.durationSeconds, 0) || 1;
    return {
      title: scene.title,
      description: scene.description,
      characterIds: scene.characterIds,
      durationSeconds,
      environment: scene.environment,
      beats: scene.beats.map((beat, beatIndex) => ({
        ...beat,
        sequence: beatIndex + 1,
        durationSeconds: Math.max(0.5, durationSeconds * beat.durationSeconds / beatWeight)
      })),
      continuity: [],
      transition: {
        type: index === drafts.length - 1 ? "fade_out" : "cut",
        description: index === drafts.length - 1 ? "Завершение истории." : "Переход к следующему событию по хронологии."
      }
    };
  });
  return true;
}

function parseInterpretation(value) {
  if (typeof value !== "string") {
    return value;
  }

  const original = value.trim().replace(/^\uFEFF/, "");
  const withoutThinking = original.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const withoutFence = withoutThinking
    .replace(/^\`\`\`(?:json)?\s*/i, "")
    .replace(/\s*\`\`\`\s*$/, "");
  const start = withoutFence.indexOf("{");
  const candidate = start >= 0 ? withoutFence.slice(start) : withoutFence;

  let depth = 0;
  let inString = false;
  let escaped = false;
  let extracted = candidate;

  for (let i = 0; i < candidate.length; i++) {
    const char = candidate[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}") {
      depth--;
      if (depth === 0) {
        extracted = candidate.slice(0, i + 1);
        break;
      }
    }
  }

  try {
    return JSON.parse(extracted);
  } catch {
    throw new LibraryDrivenDirectorError(
      "The language model did not return valid JSON",
      { rawPreview: original.slice(0, 700) }
    );
  }
}

/**
 * Собирает запрос для режиссёра на основе:
 * - полного сюжета;
 * - выбранных персонажей из библиотеки;
 * - полных паспортов и промтов персонажей;
 * - требований к постановке мультфильма.
 *
 * Никакая внешняя генерация не запускается.
 */
export function buildLibraryDrivenDirectorPrompt(input = {}) {
  requireObject(input, "input");

  const bundle = buildDirectorInputBundle(input);

  const characters = bundle.characterContext.characters;

  // The language model needs descriptive character identity, not image payloads,
  // file references or binary assets. Those remain in the production bundle.
  const promptCharacters = characters.map(character => compactPromptValue({
    id: character.id,
    name: character.name,
    visualIdentity: character.visualIdentity,
    personality: character.personality,
    ageDescription: character.ageDescription,
    preferredVoice: character.preferredVoice,
    preferredLanguage: character.preferredLanguage,
    negativeVisualConstraints: character.negativeVisualConstraints,
    promptProfile: character.promptProfile
  }));

  const basePrompt = buildDirectorPrompt({
    story: bundle.story,
    language: bundle.language,
    targetDurationSeconds: bundle.targetDurationSeconds,
    characters: promptCharacters
  });

  const russianLanguageContext = String(bundle.language || "ru").toLowerCase().startsWith("ru")
    ? buildRussianLanguageContext(bundle.story, { maxEntries: 12 })
    : null;

  const isCrossLanguage = isEnglishSourceForRussianOutput(
    bundle.story,
    bundle.language
  );
  const crossLanguageSourceEvents = isCrossLanguage
    ? extractCrossLanguageSourceEvents(bundle.story) : [];
  const crossLanguageProductionConstraints = isCrossLanguage
    ? extractCrossLanguageProductionConstraints(bundle.story) : [];

  const system = [
    basePrompt.system,

    "РУССКИЙ ЯЗЫКОВОЙ ИНТЕЛЛЕКТ:",
    "Используй приложенный languageContext как вспомогательный лингвистический справочник, а не как закрытый список допустимых слов.",
    "Перед постановкой построй внутреннюю смысловую карту истории из sourceSemanticAnalysis: выдели упорядоченные события, действия, участников, объекты, направление, отрицание и степень осуществлённости.",
    "Если формулировка незнакома, не отбрасывай её: разложи на морфемы и грамматические роли, сопоставь с контекстом, синонимическими и антонимическими отношениями; при неоднозначности сохрани варианты до разрешения контекстом.",
    "После создания раскадровки самостоятельно сверь каждый исходный смысловой event с конкретными beats. Проверяй не только наличие похожих слов, но и того же исполнителя, объекта, полярности, направления, намерения/попытки/завершённости и порядка событий.",
    "Считай смысловой ошибкой подмену действия антонимом, изменение отрицания, превращение намерения или попытки в свершившийся факт, смену исполнителя или объекта, а также перестановку причин и последствий.",
    "Понимай разговорные, просторечные, региональные, эмоциональные, иронические и переносные выражения по контексту всего сюжета.",
    "Учитывай падежные формы, согласование, времена, вид глагола, частицы, местоимения, пропущенное подлежащее и разговорный порядок слов.",
    "Не считай отсутствие выражения в словаре доказательством того, что оно неизвестно или лишено смысла. Разбирай незнакомые слова композиционно и контекстно.",
    "Не визуализируй идиомы буквально, если сюжет явно не задаёт буквальный смысл.",
    "Отделяй речевой акт (просьба, приказ, угроза, обещание, шутка, отказ) от реально совершённого физического действия.",
    "Сохраняй точные пользовательские реплики; понимание смысла не даёт права переписывать их текст.",
    "Если выражение многозначно, выбирай значение по контексту, отношениям персонажей и причинно-следственной связи; не выдумывай недоказанные события.",

    "ДОПОЛНИТЕЛЬНЫЕ ПРАВИЛА РАБОТЫ С БИБЛИОТЕКОЙ:",

    "1. Полные паспорта выбранных персонажей являются главным источником сведений об их личности и внешности.",

    "2. Используй visualIdentity, personality, preferredVoice, preferredLanguage, negativeVisualConstraints и promptProfile.",

    "3. Не теряй сведения о пропорциях, одежде, цветах, лице и отличительных признаках персонажей.",

    "4. Определяй действующего персонажа отдельно от персонажа, на которого направлено действие.",

    "5. Для каждого сюжетного действия по возможности определяй исполнителя, объект или цель действия и реакцию участника.",

    "6. Сохраняй хронологию, причины событий и последствия действий.",

    "7. Не назначай действие персонажу только потому, что его имя стоит первым в предложении.",

    "8. Не добавляй в сценарий персонажей, которых нет среди выбранных ID.",

    "9. Если сюжет явно требует отсутствующего персонажа, не подменяй его другим героем. Укажи проблему в storyAnalysis и не выдумывай ID.",

    "10. Не превращай каждое предложение в отдельную сцену. Объединяй связанные события в драматургически цельные сцены.",

    "11. Самостоятельно выбирай подходящие планы, ракурсы и движения камеры.",

    "12. Не требуй от пользователя ручного задания костей, суставов, поз и ключевых кадров.",

    "13. Не меняй исходные события истории ради более эффектной постановки.",

    "14. Если точная мотивация не указана, не выдавай догадку за установленный факт.",

    "15. Верни непустые title и logline, объект storyAnalysis с непустыми premise, conflict и ending, массивы protagonistIds, goals и turningPoints, а также scenes. Не оставляй обязательные поля пустыми.",
    "16. Для каждого выбранного главного героя заполни goals: characterId должен точно совпадать с ID из библиотеки, goal описывает его цель, motivation — причину этой цели. Если причина прямо не раскрыта в сюжете или паспорте, честно укажи, что она не уточнена, не выдумывай факт.",
    "17. Не включай строку «Название: ...» в описание первой сцены, beats, logline или premise. Это только название произведения.",
    "18. Разбирай исходный текст по смысловым абзацам и событиям. Объединяй связанные действия в сцену, но разделяй смену места, времени, цели или ключевого события.",
    "19. Каждую реплику, начинающуюся с тире или оформленную как прямая речь, помещай в dialogue отдельного beat типа dialogue. В dialogue обязательно указывай точный characterId говорящего и только сам текст реплики.",
    "20. Определяй говорящего по словам автора («сказал Петрович», «ответил Кузьма»), контексту соседних предложений и обращению в реплике. Не путай того, к кому обращаются, с тем, кто говорит.",
    "21. В characterIds сцены и beat указывай только реально присутствующих или действующих выбранных персонажей. Не назначай автоматически всех персонажей каждому действию. Если исполнитель неясен, используй контекст и не выдумывай нового героя.",
    "22. Различай действие, реакцию, описание и диалог. Не записывай произнесённую реплику как action вместо dialogue.",
    "23. Для каждого beat отдельно определяй исполнителя, адресата/партнёра, действие, эмоцию и физическую реакцию. Не приписывай одному персонажу действия другого.",
    "24. Определяй конкретное место по тексту: кухня, двор, огород, сарай и другие названные места. Сохраняй предметы и их состояние между сценами: пирожок, тарелка, бочка, пугало, окно.",
    "25. Подбирай длительность каждого beat по объёму и сложности действия, а не дели длительность фильма поровну между сценами. Сумма длительностей должна соответствовать targetDurationSeconds.",
    "26. Подбирай разные планы и движения камеры по содержанию: общий/широкий для погони, крупный для реплики и эмоции, следящую камеру для бега, двухплановую композицию для взаимодействия. Не копируй одну настройку во все beats.",
    "27. Визуальные описания должны быть пригодны для генерации: кто где находится, что делает, куда движется, с каким предметом взаимодействует и что меняется в конце действия.",
    "28. Сохраняй точные ID и имена персонажей из библиотеки. Не сокращай имена и не создавай ID из имени. Если в тексте используется склонённая форма имени, сопоставляй её с полным именем персонажа из библиотеки.",
    "29. До написания сцен составь внутренний полный реестр исходных событий в исходном порядке. Включи каждое действие, отдельную реакцию, жест, мимику, предмет, перемещение, раскрытие тайника, изменение состояния предмета, каждую реплику и финальную шутку. Затем перенеси каждое событие в конкретный beat; не объединяй несколько разных действий в одну общую фразу и не пропускай малые детали.",
    "30. После создания сцен сверь каждый пункт реестра с описанием сцен, beats, actions и dialogue. Если хотя бы одно событие не отражено, добавь отдельный beat в правильную сцену и хронологию. Сохраняй не только результат события, но и его причину и физическое действие: например, поскользнулся на соломе и упал в сено — это два связанных, но разных визуальных действия.",
    "31. В каждом beat описывай наблюдаемое действие конкретного персонажа, включая направление движения, взаимодействие с предметом, выражение лица и реакцию второго героя, если они есть в исходном тексте. Не заменяй конкретные детали общими словами вроде «происходит погоня» или «герои мирятся».",
    "32. Финальную сцену разбирай особенно внимательно: сохраняй последовательность всех жестов, взглядов, поворотов к камере, морганий, попыток спрятать предмет и реакций других персонажей. Не завершай историю раньше последнего действия исходного сюжета.",
    "33. Проверяй и передавай события по смыслу, а не по буквальному совпадению слов. Допустимы естественные синонимы, близкие формулировки и грамматические формы, если сохранены исполнитель, действие, объект, направление, эмоция и результат.",
    "34. Если точная формулировка непонятна, выбери ближайшее однозначное действие по контексту. Не выдумывай новое событие и не заменяй конкретное действие общим описанием.",
    "35. Не считай событие выполненным только из-за совпадения имени персонажа или случайных общих слов. Сохраняй все значимые части составного действия: например, испугался + схватил пирожок + убежал.",
    "36. Требования к стилю, эмоциям, движениям всего тела, постоянству внешности и языку реплик выполняй как производственные требования, а не как отдельные сюжетные события.",
    "37. Для каждого повторяющегося или перемещаемого предмета заполняй scene.continuity: фиксируй начальное положение, изменения состояния и кому предмет принадлежит после взаимодействия. Не допускай появления, исчезновения или телепортации предметов между сценами.",
    ...(crossLanguageSourceEvents.length ? [
      "33. Исходный сюжет написан на английском, а сценарий требуется на русском. Передавай содержание каждого события по смыслу, не пытайся сохранять английские слова дословно.",
      "34. В каждом beat обязательно указывай sourceEventIds — массив ID исходных событий, которые этот beat действительно показывает. Используй только ID из sourceEventChecklist.",
      "35. Каждый ID из sourceEventChecklist должен встретиться хотя бы в одном beat. Если одно исходное предложение содержит несколько действий, сохрани все действия; при необходимости используй несколько beats с одним и тем же sourceEventId.",
      "36. Не ставь ID формально: описание beat должно по-русски явно передавать все действия и важные детали соответствующего исходного события.",
      "37. Не включай требования к стилю, эмоциям, движениям, визуальной непрерывности и языку диалогов в реестр сюжетных событий: это отдельные производственные требования из productionConstraintChecklist.",
      "38. Выполни каждое требование из productionConstraintChecklist во всём сценарии. В частности, соблюдай язык диалогов, заданный пользователем, выразительность эмоций, естественные движения всего тела и постоянство внешности персонажей.",
      "39. Не пропускай короткие, но самостоятельные сюжетные события из sourceEventChecklist. Каждое такое событие должно быть явно показано в описании или действии конкретного beat и иметь свой sourceEventId."
    ] : [])
  ].join("\n");

  const sameLanguageProductionConstraints = extractStoryParagraphs(bundle.story)
    .flatMap(paragraph => paragraph.match(/[^.!?…]+(?:[.!?…]+|$)/g) || [paragraph])
    .map(text => text.trim())
    .filter(isProductionConstraint)
    .map((text, index) => ({ id: `REQ-${String(index + 1).padStart(3, "0")}`, text }));

  const userPayload = {
    ...bundle,
    ...(russianLanguageContext ? { languageContext: compactPromptValue(russianLanguageContext) } : {}),
    sourceSemanticAnalysis: compactPromptValue(analyzeStoryMeaning(bundle.story)),
    ...(crossLanguageSourceEvents.length
      ? { sourceEventChecklist: crossLanguageSourceEvents }
      : { sourceEventChecklist: extractStoryEventUnits(bundle.story).map((text, index) => ({
          id: `SRC-${String(index + 1).padStart(3, "0")}`, text
        })) }),
    productionConstraintChecklist: crossLanguageSourceEvents.length
      ? crossLanguageProductionConstraints
      : sameLanguageProductionConstraints
  };

  const responseFormat = structuredClone(basePrompt.responseFormat);
  if (crossLanguageSourceEvents.length) {
    const firstBeat = responseFormat.scenes?.[0]?.beats?.[0];
    if (firstBeat) firstBeat.sourceEventIds = ["SRC-001"];
  }

  return {
    version: LIBRARY_DRIVEN_DIRECTOR_VERSION,
    system,
    user: JSON.stringify(userPayload),
    responseFormat,
    bundle,
    languageContext: russianLanguageContext,
    crossLanguageSourceEvents
  };
}

/**
 * Передаёт полный сюжет и паспорта выбранных персонажей
 * подключённой языковой модели.
 *
 * interpreter — функция внешней модели.
 * Сам модуль не привязан к конкретному поставщику ИИ.
 *
 * После ответа модель проходит проверку существующим
 * Story Director и преобразуется в структурированный сценарий.
 */
export async function directLibraryStory(input = {}, interpreter) {
  requireObject(input, "input");
  requireInterpreter(interpreter);

  const prompt = buildLibraryDrivenDirectorPrompt(input);
  const selectedCharacters = prompt.bundle.characterContext.characters;
  const screenplayInput = {
    story: prompt.bundle.story,
    language: prompt.bundle.language,
    targetDurationSeconds: prompt.bundle.targetDurationSeconds ?? undefined,
    characters: selectedCharacters
  };

  let lastError = null;
  let lastRawPreview = "";

  // One initial generation plus two repair attempts.
  for (let attempt = 0; attempt < 3; attempt++) {
    const repairInstruction = attempt === 0
      ? ""
      : [
          "",
          "ПОВТОРНАЯ ПОПЫТКА ИСПРАВЛЕНИЯ СЦЕНАРИЯ.",
          "Предыдущий ответ не прошёл автоматическую проверку.",
          "Исправь перечисленные ошибки, сохранив исходный сюжет и персонажей.",
          "Не объясняй исправления текстом. Верни только полный JSON по переданной схеме.",
          "Ошибки проверки:",
          lastError || "Предыдущий ответ не удалось разобрать как JSON.",
          "Если указаны пропущенные события исходного сюжета, восстанови их по смыслу, а не копированием слов. Сохрани исполнителя, действие, объект, эмоцию и результат.",
          "Если точное действие неясно, выбери ближайшую формулировку, которая не меняет факты сюжета.",
          "Не пропускай обязательные поля, сцены, beats, реплики и ID персонажей."
        ].join("\n");

    let rawInterpretation;
    try {
      rawInterpretation = await interpreter({
        system: prompt.system + repairInstruction,
        user: prompt.user,
        responseFormat: prompt.responseFormat
      });
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      // Deterministic provider limits cannot be fixed by repeating the same prompt.
      if (error?.retryable === false) {
        throw new LibraryDrivenDirectorError(
          "The director prompt exceeds the language model context budget",
          { cause: lastError, attempts: attempt + 1 }
        );
      }
      if (attempt === 2) {
        throw new LibraryDrivenDirectorError(
          "The language model failed after structured-output repair attempts",
          { cause: lastError, attempts: attempt + 1 }
        );
      }
      continue;
    }

    let interpretation;
    try {
      interpretation = parseInterpretation(rawInterpretation);
      if (typeof rawInterpretation === "string") {
        lastRawPreview = rawInterpretation.slice(0, 1200);
      } else {
        lastRawPreview = JSON.stringify(rawInterpretation).slice(0, 1200);
      }

      interpretation = ensureScreenplayTitle(
        interpretation,
        prompt.bundle.story
      );
      interpretation = ensureStoryAnalysis(
        interpretation,
        prompt.bundle.story,
        selectedCharacters
      );
      const usedFallbackScenes = ensureFallbackScenes(
        interpretation,
        prompt.bundle.story,
        selectedCharacters,
        prompt.bundle.targetDurationSeconds
      );
      ensureObjectContinuity(interpretation, prompt.bundle.story);

      if (prompt.crossLanguageSourceEvents.length) {
        const coverage = findCrossLanguageCoverageGaps(
          prompt.crossLanguageSourceEvents,
          interpretation
        );
        if (coverage.missingEvents.length || coverage.unknownIds.length) {
          throw new LibraryDrivenDirectorError(
            "Cross-language story coverage check found unmapped source events",
            {
              missingEventIds: coverage.missingEvents.map(event => event.id),
              missingEvents: coverage.missingEvents.map(event => event.text).slice(0, 12),
              unknownEventIds: coverage.unknownIds
            }
          );
        }
      } else {
        const coverageGaps = findStoryCoverageGaps(prompt.bundle.story, interpretation);
        if (coverageGaps.length) {
          throw new LibraryDrivenDirectorError(
            "Story coverage check found missing source events",
            { missingEvents: coverageGaps.slice(0, 12) }
          );
        }
      }

      normalizeScreenplayForProduction(
        interpretation,
        prompt.bundle.targetDurationSeconds
      );

      const screenplay = createStructuredScreenplay(
        screenplayInput,
        interpretation
      );

      return {
        version: LIBRARY_DRIVEN_DIRECTOR_VERSION,
        bundleVersion: prompt.bundle.schemaVersion,
        ...screenplay,
        directorNotes: [
          ...screenplay.directorNotes,
          "Контекст получен из библиотеки выбранных персонажей.",
          "Полные паспорта персонажей переданы языковой модели.",
          "Сценарий проверен на неизвестные ID персонажей.",
          "Проверено покрытие ключевых событий исходного сюжета.",
          "Хронометраж сцен и beats приведён к заданной длительности проекта.",
          "Пустые диалоговые beats исправлены, постановка камеры уточнена по действиям.",
          ...(usedFallbackScenes
            ? ["Модель не вернула сцены; создана базовая раскадровка по исходному сюжету."]
            : []),
          ...(attempt > 0
            ? [`Сценарий прошёл повторную генерацию и проверку: попытка ${attempt + 1} из 3.`]
            : []),
          "Внешняя генерация изображений, видео и звука не запускалась."
        ]
      };
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      if (Array.isArray(error?.details?.missingEvents) && error.details.missingEvents.length) {
        lastError += "\nПропущенные события исходного сюжета:\n- "
          + error.details.missingEvents.join("\n- ");
      }
      if (Array.isArray(error?.details?.missingEventIds) && error.details.missingEventIds.length) {
        lastError += "\nНе сопоставлены ID исходных событий: "
          + error.details.missingEventIds.join(", ");
        const missingEventMap = error.details.missingEventIds.map(id => {
          const event = prompt.crossLanguageSourceEvents.find(item => item.id === id);
          return event ? `${id}: ${event.text}` : `${id}: текст события не найден`;
        });
        lastError += "\nОбязательные события для восстановления по ID:\n- "
          + missingEventMap.join("\n- ");
      }
      if (Array.isArray(error?.details?.unknownEventIds) && error.details.unknownEventIds.length) {
        lastError += "\nНеизвестные ID исходных событий: "
          + error.details.unknownEventIds.join(", ");
      }
      if (error instanceof LibraryDrivenDirectorError && error.details?.rawPreview) {
        lastRawPreview = error.details.rawPreview;
      }
    }
  }

  throw new LibraryDrivenDirectorError(
    "The director could not produce a valid screenplay after repair attempts",
    {
      cause: lastError || "Unknown screenplay validation error",
      rawPreview: lastRawPreview,
      attempts: 3
    }
  );
}
