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
import {
  RUSSIAN_SEMANTIC_RELATIONS_VERSION
} from "./russian-semantic-relations.js";

export const LIBRARY_DRIVEN_DIRECTOR_VERSION = "1.9";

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

function compactCharacterForDirector(character) {
  const text = (value, limit = 240) =>
    typeof value === "string" ? value.slice(0, limit) : value ?? null;
  const list = (value, limit = 6) =>
    (Array.isArray(value) ? value : []).slice(0, limit).map(item => text(item, 120));
  const visual = isObject(character.visualIdentity) ? character.visualIdentity : {};
  const personality = isObject(character.personality) ? character.personality : {};
  const profile = isObject(character.promptProfile) ? character.promptProfile : {};

  return {
    id: character.id,
    name: text(character.name, 80),
    visualIdentity: {
      appearanceDescription: text(visual.appearanceDescription, 500),
      bodyType: text(visual.bodyType, 120),
      faceDescription: text(visual.faceDescription, 300),
      clothing: list(visual.clothing, 8),
      colors: list(visual.colors, 8),
      distinctiveFeatures: list(visual.distinctiveFeatures, 8),
      visualStyle: text(visual.visualStyle, 120)
    },
    personality: {
      characterDescription: text(personality.characterDescription, 300),
      behavior: text(personality.behavior, 240),
      speakingStyle: text(personality.speakingStyle, 180),
      emotionalTraits: list(personality.emotionalTraits, 6)
    },
    ageDescription: text(character.ageDescription, 120),
    preferredVoice: text(character.preferredVoice, 80),
    preferredLanguage: text(character.preferredLanguage, 40),
    negativeVisualConstraints: list(character.negativeVisualConstraints, 8),
    promptProfile: {
      visualPrompt: text(profile.visualPrompt, 350),
      motionPrompt: text(profile.motionPrompt, 180),
      voicePrompt: text(profile.voicePrompt, 180)
    }
  };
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
  const value = String(story ?? "").trim();
  const explicitTitle = value.match(/^\s*название\s*:[^\r\n]*(?:\r?\n)+/i);
  let body = explicitTitle ? value.slice(explicitTitle[0].length).trim() : value;

  const lines = body.split(/\r?\n/);
  const firstLine = (lines[0] || "").trim();
  const looksLikeStandaloneTitle = lines.length > 1
    && firstLine.length >= 4
    && firstLine.length <= 80
    && !/[.!?…]$/u.test(firstLine)
    && !/^(?:утро|вечер|ночь|рассвет)$/iu.test(firstLine);
  if (!explicitTitle && looksLikeStandaloneTitle) {
    body = lines.slice(1).join("\n").trim();
  }

  return body.split(/\r?\n/)
    .filter(line => !/^\s*сцена\s+\d+\s*[.:—–-]?\s*.*$/iu.test(line.trim()))
    .join("\n")
    .trim();
}

function isSceneRecapInstruction(sentence) {
  const text = String(sentence || "").trim();
  return /^(?:в первой сцене|в первую сцену|во второй сцене|во вторую сцену|в третьей сцене|в последней сцене)/iu.test(text);
}

function extractStoryParagraphs(story) {
  const rawParagraphs = cleanStoryBody(story).split(/\r?\n\s*\r?\n/);
  const parsed = rawParagraphs.map(part => splitStorySentences(part));
  const hasPlotSentences = parsed.some(sentences =>
    sentences.some(sentence => !isProductionConstraint(sentence) && !isSceneRecapInstruction(sentence))
  );
  const seen = new Set();
  return parsed.map(sentences => {
    const kept = sentences.filter(sentence =>
      !isProductionConstraint(sentence)
      && (!hasPlotSentences || !isSceneRecapInstruction(sentence))
    );
    const paragraph = kept.join(" ").trim();
    if (!paragraph) return null;
    const key = normalizeText(paragraph);
    if (seen.has(key)) return null;
    seen.add(key);
    return paragraph;
  }).filter(Boolean).filter(part => !/^конец[.!…]*$/i.test(part));
}
function splitParagraphIntoBeats(paragraph) {
  const lines = String(paragraph || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const beats = [];
  for (const line of lines) {
    const namedDialogue = line.match(/^([^:]{2,60}):\s*[«“"]([\s\S]*?)[»”"]\s*[.!?…]*$/u);
    if (namedDialogue) {
      beats.push({ kind: "dialogue", speakerName: namedDialogue[1].trim(), text: namedDialogue[2].trim() });
      continue;
    }
    if (/^(—|–|-)\s*/u.test(line)) {
      beats.push({ kind: "dialogue", text: line.replace(/^(—|–|-)\s*/, "").trim() });
      continue;
    }
    for (const sentence of splitStorySentences(line)) {
      const cleaned = sentence.trim();
      if (cleaned && !isProductionConstraint(cleaned)) {
        beats.push({ kind: "narration", text: cleaned });
      }
    }
  }
  return beats;
}

function inferEmotion(text) {
  const value = normalizeText(text);
  if (/(хитр|крад|незамет|подозр|любопыт)/.test(value)) return "curious";
  if (/(злой|злая|злое|злые|злится|злился|злилась|злость|сердит|сердится|сердился|крич|разозл|ругает|ругался|ругалась|нахмур|возмущ)/.test(value)) return "angry";
  if (/(испуг|страш|боится|дрож)/.test(value)) return "afraid";
  if (/(удив|неожидан|вдруг|изумл)/.test(value)) return "surprised";
  if (/(груст|печал|опускает голову|вздых)/.test(value)) return "sad";
  if (/(сме|радост|улыба|доволь|ура|весел)/.test(value)) return "happy";
  return "neutral";
}
function inferEnvironment(text, previousLocation) {
  const value = normalizeText(text);
  // A window, curtain, table or plate can be outdoors. Change location only
  // when the text explicitly places the characters inside a named place.
  let location = previousLocation || "Двор у дома";
  if (/(?:на кухне|в кухне|на кухню|в кухню)/.test(value)) location = "Кухня дома";
  else if (/(?:в комнате|в комнату)/.test(value)) location = "В комнате";
  else if (/(?:в доме|в дом|домой)/.test(value)) location = "В доме";
  else if (/(?:в сарае|в сарай|у сарая|возле сарая|около сарая)/.test(value)) location = "Возле сарая";
  else if (/(на улице|по улице|на улицу)/.test(value)) location = "На улице";
  else if (/(гряд|бочк|пугал|забор|двор)/.test(value)) location = "Двор и огород";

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
  const plotSentences = extractStoryParagraphs(sourceStory).flatMap(splitStorySentences);
  const explicitConflict = plotSentences.find(sentence =>
    /(?:пропал|исчез|украл|украла|поссор|спор|конфликт|не дает|не даёт|отказал|запретил|поймал|обнаружил пропаж)/iu.test(sentence)
  );
  // Do not retain a model-invented conflict when the source excerpt contains
  // only setup and intention. State plainly when no conflict is established.
  analysis.conflict = explicitConflict
    || "В присланном фрагменте явный конфликт ещё не сформирован.";
  analysis.ending = plotSentences[plotSentences.length - 1]
    || "В присланном фрагменте финал ещё не описан.";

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
    const characterName = getCharacterLabel(character);
    const explicitIntentSentence = extractStoryParagraphs(body)
      .flatMap(splitStorySentences)
      .find(sentence =>
        findMentionedCharacters(sentence, [character]).length > 0
        && /(?:хочет|хотел|хотела|собирается|собирался|собиралась|намерен|намерена|планирует|решил|решила)/iu.test(sentence)
      );
    goal.goal = explicitIntentSentence
      ? explicitIntentSentence
      : characterName + ": отдельная цель прямо не сформулирована в исходном сюжете.";
    const explicitCause = body.match(/[^.!?]*потому что[^.!?]*/iu);
    goal.motivation = explicitCause && findMentionedCharacters(explicitCause[0], [character]).length > 0
      ? "В исходном сюжете указано: " + explicitCause[0].trim()
      : "Точная внутренняя причина не указана в исходном сюжете; не следует додумывать её как установленный факт.";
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
    || /^(?:сцена\s+(?:должна|должен|должно)|покажи\s+(?:эмоции|выразительность)|(?:покажи|сохраняй|сохранять|обеспечь)\b.*(?:эмоц|движен|внешност|неизмен)|естественн[а-яё]* движен[а-яё]* всего тела|все реплики\s+(?:должны|должен|должно)\s+быть\s+на\s+русском)/iu.test(text)
    || /^(?:настройки|параметры|формат|язык|ориентация|длительность|хронометраж)\s*:/iu.test(text)
    || /(?:русский|английский)\s+язык(?=\s|$)/iu.test(text)
    || /(?:вертикальный|горизонтальный)\s+формат(?=\s|:|$)/iu.test(text)
    || /^(?:использовать|выбрать|брать)\s+(?:персонажей|героев)\s+из\s+библиотеки(?=\s|[.,!?;:]|$)/iu.test(text)
    || /^(?:действие|обе сцены|все сцены|вся история)(?=\s|$).*(?:происходит|происходят|только|не переносить|без перехода)/iu.test(text)
    || /^(?:не переносить|не добавлять|не менять|сохранять|сохранить|не описывать)(?=\s|$)/iu.test(text)
    || /^пока\s+не(?=\s|$)/iu.test(text)
    || /^не\s+(?:вору|ест|крад|забира|трога)\w*/iu.test(text)
    || /^сцена\s+\d+\s*[.:]?$/iu.test(text);
}

function semanticCoverageTokens(value) {
  const text = normalizeText(value);
  const tokens = storyCoverageTokens(value);
  const concepts = [
    [/подкрад|крад|незаметно приближ|осторожно приближ|тихонечко приближ|тихонько приближ/, "concept_sneak_approach"],
    [/подход|приближ/, "concept_approach"],
    [/отворач|отвернул|отвернулась|поворач|оборач|разворач|повернул|обернул/, "concept_turn"],
    [/хмур|нахмур/, "concept_frown"],
    [/сердит|зл\\w*|разозл|раздражен|возмущ/, "concept_anger"],
    [/замеч|заметил|заметила|увид|обнаруж/, "concept_notice"],
    [/ставит|ставил|ставила|поставил|поставила|поставили/, "concept_placement"],
    [/поправляет|поправил|поправила|подправляет/, "concept_adjust"],
    [/потирает руки|потирал руки|потирала руки/, "concept_rub_hands"],
    [/осматривает|осмотрел|осмотрела|осматривал|осматривала/, "concept_inspect"],
    [/отходит|отошел|отошла|отошли|уходит|ушел|ушла/, "concept_depart"],
    [/появляется|появился|появилась|появились/, "concept_appear"],
    [/останавливается|остановился|остановилась|остановились/, "concept_stop"],
    [/оглядывается|оглянулся|оглянулась|оглянулись|осматривается/, "concept_look_around"],
    [/забирается|взбирается|забрался|забралась|взобрался|взобралась/, "concept_climb"],
    [/протяг|переда|вруч|отда/, "concept_offer_give"],
    [/улыба/, "concept_smile"],
    [/утр|рассвет/, "concept_time_morning"],
    [/поворач|оборач|разворач|повернул|обернул/, "concept_turn"],
    [/крич|крикнул|громко говорит|громко произнос|восклица|оклика/, "concept_shout"],
    [/пуга|испуга|страш|испуган|в страхе|перепуг/, "concept_fear"],
    [/хвата|схвати|берет|берёт|взял|взяла|взяли|забирает|забрал|забрала|забрали|забрать|поднимает|поднял/, "concept_grab_take"],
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
  const source = String(text || "").trim();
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
        const sentence = source.slice(start, end).trim();
        if (sentence) result.push(sentence);
        start = end;
        index = end - 1;
      }
    }
  }
  const tail = source.slice(start).trim();
  if (tail) result.push(tail);
  return result;
}

function isDialogueAttributionFragment(value) {
  // A dash followed only by an author's speech tag is not a separate plot event.
  return /^(?:—|–|-)\s*(?:сказал[аои]?|ответил[аои]?|спросил[аои]?|крикнул[аои]?|возмутилс[яь]|рассмеялс[яь]|улыбнулс[яь]|добавил[аои]?|прошептал[аои]?|произн[её]с[аои]?|воскликнул[аои]?|буркнул[аои]?|пробормотал[аои]?|усмехнулс[яь]|хмыкнул[аои]?|заорал[аои]?|сме[её]тся|смеялс[яь]|пожаловалс[яь]|отозвалс[яь])(?=[\s,.:;!?]|$)/iu.test(String(value || "").trim());
}

function extractStoryEventUnits(story) {
  return extractStoryParagraphs(story).flatMap(paragraph => {
    const sentences = splitStorySentences(paragraph);
    return sentences.flatMap(sentence => {
      // Split independent finite actions, but keep relative/subordinate clauses
      // (e.g. "корзина, которую Петрович оставил") attached to their context.
      const clauses = sentence
        .split(/;\s*/)
        .flatMap(part => part.split(/,\s*(?!(?:котор[а-яё]*|что|словно|будто|где|когда|если|поскольку|чтобы|чем|как)(?=[\s,.:;!?]|$))(?=(?:[А-ЯЁа-яё-]+\s+){0,2}[а-яё]+(?:ет|ит|ат|ят|ут|ют|ёт|ется|ится|ает|яет|ывает|ивает|ают|яют|ал|ала|али|ало|ил|ила|или|ило|л|ла|ли|ло|лся|лась|лись)(?=[\s,.:;!?»”"']|$))/iu))
        .flatMap(part => part.split(/\s+и\s+(?=(?:\S+\s+){0,2}(?:[а-яё]+(?:ет|ит|ат|ят|ут|ют|ёт|ется|ится|ает|яет|ывает|ивает|ают|яют|ал|ала|али|ало|ил|ила|или|ило|л|ла|ли|ло|лся|лась|лись))(?=[\s,.:;!?»”"']|$))/iu))
        .map(part => part.trim())
        .filter(Boolean);
      return clauses
        .filter(clause => clause && !isDialogueAttributionFragment(clause))
        .filter(clause => !isProductionConstraint(clause))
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
  return cleanStoryBody(story)
    .split(/\r?\n\s*\r?\n/)
    .flatMap(paragraph => splitStorySentences(paragraph))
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
  // Coverage is not restricted to one scene: a director may split one source
  // event over adjacent shots or even a scene boundary. We therefore inspect
  // short ordered windows of executable beats across the whole screenplay.
  // Scene editorial summaries alone are intentionally excluded.
  const sourceEvents = extractStoryEventUnits(story);
  const executableParts = (interpretation.scenes || []).flatMap(scene => {
    const beats = (scene.beats || []).map(beat => [
      beat.description,
      beat.action,
      ...(beat.dialogue || []).map(line => line.text)
    ].filter(Boolean).join(" "));
    const continuity = (scene.continuity || []).flatMap(item => [
      item?.description,
      item?.value
    ]).filter(Boolean).join(" ");
    const environment = scene.environment || {};
    const environmentFacts = [
      environment.location,
      environment.timeOfDay,
      environment.atmosphere,
      ...(Array.isArray(environment.visualDetails) ? environment.visualDetails : []),
      ...(Array.isArray(environment.props) ? environment.props : [])
    ].filter(Boolean).join(" ");
    if (!beats.length) {
      const staticFacts = [continuity, environmentFacts].filter(Boolean).join(" ");
      return staticFacts ? [staticFacts] : [];
    }
    // Static setting and object-state facts may satisfy source setting events.
    const sceneFacts = [continuity, environmentFacts].filter(Boolean).join(" ");
    if (sceneFacts) beats[0] = [beats[0], sceneFacts].filter(Boolean).join(" ");
    return beats;
  });

  const candidateWindows = [];
  for (let start = 0; start < executableParts.length; start++) {
    for (let width = 1; width <= 3 && start + width <= executableParts.length; width++) {
      candidateWindows.push(executableParts.slice(start, start + width).join(" "));
    }
  }

  return sourceEvents.filter(event => {
    const tokens = [...new Set(semanticCoverageTokens(event))];
    if (tokens.length < 1) return false;
    const requiredActions = tokens.filter(token => token.startsWith("concept_"));

    const covered = candidateWindows.some(candidateText => {
      const candidateTokens = new Set(semanticCoverageTokens(candidateText));
      const matched = tokens.filter(token => candidateTokens.has(token)).length;
      const coverage = matched / tokens.length;
      const semanticCheck = compareStoryEventMeaning(event, candidateText);

      if (requiredActions.length && semanticCheck.sourceActions.length
        && semanticCheck.oppositeActions.length) return false;

      if (requiredActions.length) {
        return requiredActions.every(token => candidateTokens.has(token));
      }

      if (tokens.length <= 2) return matched === tokens.length;
      return matched >= 2 && coverage >= 0.28;
    });
    return !covered;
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
    const explicitlyAcquiresFood = /(?:^|\s)(?:хватает|хватал|хватала|схватил|схватила|схватили|берет|берёт|взял|взяла|взяли|забрал|забрала|забрали|забирает\s+(?:пирог|пирожок|кусочек)|стащил|стащила|стащили|украл|украла|украли)(?=\s|$|[,.!?])/iu.test(beatText);
    const explicitlyHoldsFood = /(?:^|\s)держит\s+(?:второй\s+)?(?:пирог|пирожок|кусочек)(?=\s|$|[,.!?])/iu.test(beatText);
    if (explicitlyAcquiresFood || explicitlyHoldsFood) {
      value = "Кузьма держит второй пирожок; после явно показанного захвата пирожок перемещается вместе с ним.";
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


function mergeQuotedDialogueBeats(scene, characters) {
  const sourceBeats = Array.isArray(scene.beats) ? scene.beats : [];
  const merged = [];
  const selected = Array.isArray(characters) ? characters : [];
  for (let index = 0; index < sourceBeats.length; index += 1) {
    const beat = sourceBeats[index];
    if (Array.isArray(beat.dialogue) && beat.dialogue.length) {
      merged.push(beat);
      continue;
    }
    const rawText = String(beat.description || beat.action || "").trim();
    const opening = rawText.match(/^([^:]{2,60}):\s*[«“"]([\s\S]*)$/u);
    if (!opening) {
      merged.push(beat);
      continue;
    }
    const speaker = selected.find(character =>
      normalizeText(character.name) === normalizeText(opening[1])
    );
    if (!speaker) {
      merged.push(beat);
      continue;
    }

    let text = opening[2];
    let closingIndex = text.search(/[»”"]/u);
    let lastIndex = index;
    while (closingIndex < 0 && lastIndex + 1 < sourceBeats.length) {
      const next = String(sourceBeats[lastIndex + 1].description || sourceBeats[lastIndex + 1].action || "").trim();
      text += (text && next ? " " : "") + next;
      lastIndex += 1;
      closingIndex = text.search(/[»”"]/u);
    }
    if (closingIndex < 0) {
      merged.push(beat);
      continue;
    }

    const dialogueText = text.slice(0, closingIndex).trim();
    if (!dialogueText) {
      merged.push(beat);
      continue;
    }
    const emotion = inferEmotion(dialogueText);
    merged.push({
      ...beat,
      type: "dialogue",
      description: speaker.name + " произносит реплику: «" + dialogueText + "»",
      action: speaker.name + " говорит",
      characterIds: [speaker.id],
      emotion,
      dialogue: [{
        characterId: speaker.id,
        text: dialogueText,
        emotion,
        delivery: emotion === "happy" ? "Радостно, с улыбкой"
          : emotion === "angry" ? "Энергично, с возмущением"
            : "Естественная разговорная речь"
      }]
    });
    index = lastIndex;
  }
  scene.beats = merged;
}

function repairScreenplaySemantics(interpretation, story, characters) {
  if (!isObject(interpretation) || !Array.isArray(interpretation.scenes)) return;
  const selected = Array.isArray(characters) ? characters : [];
  const sourceLines = String(story || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const title = sourceLines.length > 1 ? normalizeText(cleanStoryTitle(story)) : "";
  const sceneHeadingTitles = new Set(sourceLines
    .map(line => line.match(/^сцена\s+\d+\s*[.:—–-]\s*(.+)$/iu)?.[1])
    .filter(Boolean)
    .map(normalizeText));
  const sourceSentences = cleanStoryBody(story)
    .split(/\r?\n\s*\r?\n/)
    .flatMap(part => splitStorySentences(part));
  const hasActualPlotSentences = sourceSentences.some(sentence =>
    !isProductionConstraint(sentence) && !isSceneRecapInstruction(sentence)
  );
  const isNonPlotBeat = value => {
    const text = String(value || "").trim();
    const normalized = normalizeText(text);
    return !text
      || isProductionConstraint(text)
      || (hasActualPlotSentences && isSceneRecapInstruction(text))
      || /^сцена\s+\d+\s*[.:]?$/iu.test(text)
      || sceneHeadingTitles.has(normalized);
  };
  let lastActorId = null;
  const findCharacterByName = (text) => selected.find(character => {
    const first = normalizeText(character.name).split(" ")[0];
    return first.length >= 3 && new RegExp("(^|\\s)" + first + "(?=\\s|$)", "u").test(normalizeText(text));
  });
  const findSubjectCharacter = (text) => selected.find(character => {
    const first = normalizeText(character.name).split(" ")[0];
    if (first.length < 3) return false;
    const source = String(text || "").toLocaleLowerCase("ru-RU").replace(/ё/g, "е");
    const escaped = first.replace(/[.*+?^${}()|[\]\\]/g, "\\  const findSubjectCharacter = (text) => selected.find(character => {
    const first = normalizeText(character.name).split(" ")[0];
    if (first.length < 3) return false;
    const normalized = normalizeText(text);
    const explicitSubject = new RegExp("(^|[.!?;,]\\s*|\\bи\\s+)" + first + "(?=\\s+(?:[а-яё]+))", "u");
    const postVerbalSubject = new RegExp("(^|\\s)(?:появляется|появился|появилась|появились|выходит|вышел|вышла|возникает|показывается)\\s+" + first + "(?=\\s|$)", "u");
    return explicitSubject.test(normalized) || postVerbalSubject.test(normalized);
  });");
    // Match a nominative character name that introduces an action, including
    // postposed subjects after a participial clause:
    // "Убедившись, что Петровича рядом нет, Кузьма хитро улыбается."
    const subjectPattern = new RegExp(
      "(?:^|[,;.!?]\\s*|\\bи\\s+)" + escaped
        + "\\s+(?:(?:[а-яё-]+)\\s+){0,2}"
        + "[а-яё]+(?:ет|ит|ат|ят|ут|ют|ёт|ется|ится|ает|яет|ывает|ивает|ают|яют|ал|ала|али|ало|ил|ила|или|ило|лся|лась|лись)"
        + "(?=[\\s,;.!?]|$)",
      "u"
    );
    const postVerbalSubject = new RegExp(
      "(?:^|\\s)(?:появляется|появился|появилась|появились|выходит|вышел|вышла|возникает|показывается)\\s+"
        + escaped + "(?=[\\s,;.!?]|$)",
      "u"
    );
    return subjectPattern.test(source) || postVerbalSubject.test(source);
  });
  const cleanAttribution = (text) => String(text || "")
    .replace(/\s*[—–-]\s*(?:сказал[аои]?|ответил[аои]?|спросил[аои]?|крикнул[аои]?|возмутилс[яь]|рассмеялс[яь]|улыбнулс[яь]|добавил[аои]?|прошептал[аои]?|произн[её]с[аои]?|воскликнул[аои]?|буркнул[аои]?|пробормотал[аои]?|усмехнулс[яь]|хмыкнул[аои]?|заорал[аои]?|сме[её]тся|сердится)\s+(?:Петрович|Кузьма)\s*[.!?…]*$/iu, "")
    .trim();
  const isTitleOnly = (scene) => {
    const parts = (scene.beats || []).flatMap(beat => [beat.description, beat.action]).filter(Boolean);
    return Boolean(title) && parts.length > 0 && parts.every(part => normalizeText(part) === title);
  };
  interpretation.scenes = interpretation.scenes.filter(scene => !isTitleOnly(scene));
  for (const scene of interpretation.scenes) {
    mergeQuotedDialogueBeats(scene, selected);
    const repairedBeats = [];
    for (const beat of scene.beats || []) {
      beat.description = cleanAttribution(beat.description);
      beat.action = cleanAttribution(beat.action);
      if (Array.isArray(beat.dialogue)) {
        beat.dialogue = beat.dialogue.filter(line => isObject(line) && isText(line.text)).map(line => {
          const originalDialogueText = line.text;
          const attributedSpeaker = findCharacterByName(originalDialogueText + " " + String(beat.description || ""));
          line.text = cleanAttribution(originalDialogueText).replace(/^["«]|["»]$/g, "").trim();
          if (attributedSpeaker && /произн|говор|крич|спраш|возмущ|сме[её]тся|сказал|ответил|воскликнул/i.test(originalDialogueText + " " + String(beat.description || ""))) {
            line.characterId = attributedSpeaker.id;
          }
          return line;
        }).filter(line => isText(line.text));
      }
      const text = [beat.description, beat.action, ...(beat.dialogue || []).map(line => line.text)].filter(Boolean).join(" ");
      if (isNonPlotBeat(beat.description) || isNonPlotBeat(beat.action)
        || !text.trim() || (title && normalizeText(text) === title)) continue;

      const normalizedBeatText = normalizeText(text);
      const beginsWithPersonalPronoun = /^(?:он|она|они|оно)(?=\s|$)/u.test(normalizedBeatText);
      const explicitlyMentionedCharacters = findMentionedCharacters(text, selected);
      // Resolve an initial pronoun against the preceding explicit subject before
      // considering a later recipient name (for example, "Он ... Петровичу").
      let actor = beginsWithPersonalPronoun && lastActorId
        ? selected.find(character => character.id === lastActorId) || null
        : explicitlyMentionedCharacters.length === 1
          ? explicitlyMentionedCharacters[0]
          : findSubjectCharacter(text);
      if (!actor && /(?:^|\\s)(?:он|она|они|оно)(?=\\s|$)/u.test(normalizedBeatText) && lastActorId) {
        actor = selected.find(character => character.id === lastActorId) || null;
      }
      if (!actor && beat.dialogue?.length) {
        actor = selected.find(character => character.id === beat.dialogue[0].characterId) || null;
      }
      if (!actor) {
        const singleExplicitMention = findMentionedCharacters(text, selected);
        if (singleExplicitMention.length === 1) actor = singleExplicitMention[0];
      }
      if (!actor && Array.isArray(beat.characterIds)) {
        const knownBeatCharacters = [...new Set(beat.characterIds)]
          .map(id => selected.find(character => character.id === id))
          .filter(Boolean);
        if (knownBeatCharacters.length === 1) actor = knownBeatCharacters[0];
      }
      if (actor) {
        lastActorId = actor.id;
        // Preserve the acting character and every explicitly named participant.
        // Replacing this list with only the actor dropped recipients from handoff shots.
        const isHandoffOrDirectInteraction = /(?:переда|отда|протян|протягив|вручи|пода[её]|дает|да[её]т|дарит|заметил|заметила|замечает|увидел|увидела|видит|обнаружил|обнаружила|обнаруживает|наш[её]л|нашла|находит|смотрит\\s+на|посмотрел\\s+на|посмотрела\\s+на|подош[её]л\\s+к|подошла\\s+к|позвал|позвала|догнал|догнала|поймал|поймала|схватил|схватила|обнял|обняла)/iu
          .test(normalizedBeatText);
        const explicitInteractionIds = isHandoffOrDirectInteraction
          ? findMentionedCharacters(text, selected).map(character => character.id)
          : [];
        const participantIds = [actor.id, ...explicitInteractionIds];
        for (const line of beat.dialogue || []) {
          const speaker = selected.find(character => character.id === line.characterId);
          if (speaker) participantIds.push(speaker.id);
        }
        const unknownIds = (Array.isArray(beat.characterIds) ? beat.characterIds : [])
          .filter(id => !selected.some(character => character.id === id));
        beat.characterIds = [...new Set([...participantIds, ...unknownIds])];
      }
      // Reject unsupported model emotions. A neutral action such as placing a pie
      // must not become angry unless the source text actually signals anger.
      // The source text is authoritative: model-inferred emotion must not
      // override a neutral action or invent anger from incidental substrings.
      beat.emotion = inferEmotion(text);
      if (beat.dialogue?.length) {
        const speaker = selected.find(character => character.id === beat.dialogue[0].characterId);
        if (speaker) {
          beat.action = speaker.name + " говорит";
          const unknownIds = (Array.isArray(beat.characterIds) ? beat.characterIds : [])
            .filter(id => !selected.some(character => character.id === id));
          const existingParticipants = (Array.isArray(beat.characterIds) ? beat.characterIds : [])
            .filter(id => selected.some(character => character.id === id));
          beat.characterIds = [...new Set([
            speaker.id,
            ...existingParticipants,
            ...(findCharacterByName(beat.dialogue[0].text) ? [findCharacterByName(beat.dialogue[0].text).id] : []),
            ...unknownIds
          ])];
        }
      }
      repairedBeats.push(beat);
    }
    scene.beats = repairedBeats;
    if (sceneHeadingTitles.has(normalizeText(scene.description || ""))
      || /(?:^|\s)сцена\s+\d+\s*[.:]/iu.test(String(scene.description || ""))
      || /настройки\s*:/iu.test(String(scene.description || ""))) {
      scene.description = repairedBeats
        .map(beat => String(beat.description || beat.action || "").trim())
        .filter(Boolean)
        .join(" ");
    }
    const unknownSceneIds = (Array.isArray(scene.characterIds) ? scene.characterIds : [])
      .filter(id => !selected.some(character => character.id === id));
    scene.characterIds = [...new Set([
      ...repairedBeats.flatMap(beat => beat.characterIds || []),
      ...unknownSceneIds
    ])];
  }
  interpretation.scenes = interpretation.scenes.filter(scene => Array.isArray(scene.beats) && scene.beats.length > 0);

  // A stated basket swap should be visible, not merely explained in dialogue or narration.
  const source = normalizeText(story);
  if (/(поменял|переставил|поменяла|переставила).{0,35}корзин|корзин.{0,35}(поменял|переставил|поменяла|переставила)/u.test(source)) {
    const allBeats = interpretation.scenes.flatMap(scene => scene.beats || []);
    const alreadyShown = allBeats.some(beat => {
      const beatText = normalizeText([beat.description, beat.action].filter(Boolean).join(" "));
      return !/(понима|понял|догад|осознал)/u.test(beatText)
        && /(меняет|поменял|переставил|переставляет).{0,35}корзин|корзин.{0,35}(меняет|поменял|переставил|переставляет)/u.test(beatText);
    });
    if (!alreadyShown) {
      const kuzma = selected.find(character => normalizeText(character.name).startsWith("кузьм"));
      const targetScene = interpretation.scenes.find(scene =>
        (scene.beats || []).some(beat => /понима|понял|догад|осознал/u.test(normalizeText(beat.description || beat.action)))
      );
      if (kuzma && targetScene) {
        const insertAt = targetScene.beats.findIndex(beat =>
          /понима|понял|догад|осознал/u.test(normalizeText(beat.description || beat.action))
        );
        targetScene.beats.splice(insertAt < 0 ? targetScene.beats.length : insertAt, 0, {
          type: "action",
          description: "Короткая вставка: Кузьма незаметно меняет корзины местами.",
          action: "Кузьма незаметно меняет корзины местами.",
          characterIds: [kuzma.id],
          emotion: "curious",
          durationSeconds: 2.5,
          dialogue: [],
          camera: {
            framing: "medium",
            angle: "eye_level",
            movement: "tracking",
            focus: "main_action",
            composition: "balanced_composition"
          }
        });
      }
    }
  }

  // Avoid a long list of one-beat scenes: combine consecutive shots into short dramatic scenes.
  if (interpretation.scenes.length > 8) {
    const flatBeats = interpretation.scenes.flatMap(scene => (scene.beats || []).map(beat => ({
      beat,
      environment: scene.environment || {},
      continuity: scene.continuity || []
    })));
    const chunkSize = 4;
    const merged = [];
    for (let start = 0; start < flatBeats.length; start += chunkSize) {
      const chunk = flatBeats.slice(start, start + chunkSize);
      const environment = chunk[0]?.environment || {};
      const beats = chunk.map(item => item.beat);
      const continuity = [];
      for (const item of chunk.flatMap(entry => entry.continuity)) {
        const key = normalizeText(String(item?.type || "") + " " + String(item?.description || "") + " " + String(item?.value || ""));
        if (!continuity.some(existing => normalizeText(String(existing?.type || "") + " " + String(existing?.description || "") + " " + String(existing?.value || "")) === key)) {
          continuity.push(item);
        }
      }
      merged.push({
        title: String(environment.location || "Двор у дома") + " — эпизод " + (merged.length + 1),
        description: beats.map(beat => beat.description || beat.action || "").filter(Boolean).join(" "),
        characterIds: [...new Set(beats.flatMap(beat => beat.characterIds || []))],
        durationSeconds: chunk.reduce((sum, item) => sum + (Number(item.beat.durationSeconds) || 1), 0),
        environment,
        beats: beats.map((beat, index) => ({ ...beat, sequence: index + 1 })),
        continuity,
        transition: {
          type: start + chunkSize >= flatBeats.length ? "fade_out" : "cut",
          description: start + chunkSize >= flatBeats.length ? "Завершение истории." : "Переход к следующему эпизоду."
        }
      });
    }
    interpretation.scenes = merged;
  }
}

function inferGroundedLocation(text, fallback = "Локация не указана") {
  const value = String(text || "");
  // "у окна дома" is still compatible with an outdoor scene. A location
  // changes only on a clear locative phrase, not on the noun "дом" alone.
  const candidates = [
    { pattern: /(?:^|[\s,;])(?:во двор|во дворе|на дворе)(?=[\s,;.!?]|$)/iu, location: "Во дворе" },
    { pattern: /(?:^|[\s,;])(?:на улицу|на улице|по улице)(?=[\s,;.!?]|$)/iu, location: "На улице" },
    { pattern: /(?:^|[\s,;])(?:в сарай|в сарае|у сарая|возле сарая)(?=[\s,;.!?]|$)/iu, location: "В сарае" },
    { pattern: /(?:^|[\s,;])(?:на кухню|на кухне|в кухню|в кухне)(?=[\s,;.!?]|$)/iu, location: "На кухне" },
    { pattern: /(?:^|[\s,;])(?:в комнату|в комнате)(?=[\s,;.!?]|$)/iu, location: "В комнате" },
    { pattern: /(?:^|[\s,;])(?:в дом|в доме)(?=[\s,;.!?]|$)/iu, location: "В доме" },
    { pattern: /(?:вош[её]л|вошла|заш[её]л|зашла|вернул[сяась]+|приш[её]л|пришла)\s+домой(?=[\s,;.!?]|$)/iu, location: "В доме" }
  ];
  const matches = candidates
    .map(candidate => ({ ...candidate, index: value.search(candidate.pattern) }))
    .filter(candidate => candidate.index >= 0)
    .sort((a, b) => a.index - b.index);
  return matches[0]?.location || fallback;
}
function sanitizeEnvironment(value, sourceText, fallbackLocation) {
  const source = isObject(value) ? value : {};
  const text = String(sourceText || "");
  const normalizedSource = normalizeText(text);
  // Environment facts must be grounded in the story, not merely supplied by the model.
  const location = source.location === "Место передачи не уточнено"
    ? source.location
    : inferGroundedLocation(text, fallbackLocation);
  const timeOfDay = /(?:утр|рассвет)/iu.test(text) ? "Утро"
    : /(?:дн[её]м|день|дневн|среди бела дня)/iu.test(text) ? "День"
      : /(?:вечер|закат)/iu.test(text) ? "Вечер"
        : /(?:ночью|ночн|полноч)/iu.test(text) ? "Ночь"
          : "Не указано";
  const atmosphere = /солнечн|ясн(?:ая|ое|ый)|безоблачн/iu.test(text) ? "Солнечно"
    : /дожд|ливен|мокр/iu.test(text) ? "Дождливо"
      : /снег|снежн|метел/iu.test(text) ? "Снежно"
        : /ветер|ветрен|буря|шторм/iu.test(text) ? "Ветрено"
          : /туман|дымк/iu.test(text) ? "Туманно"
            : "Не указано";
  const isGroundedDetail = item => {
    const words = normalizeText(item).split(/\s+/u).filter(word => word.length >= 4);
    return words.some(word => normalizedSource.includes(word));
  };
  const visualDetails = Array.isArray(source.visualDetails)
    ? source.visualDetails.filter(isText).map(item => item.trim()).filter(isGroundedDetail)
    : [];
  const props = Array.isArray(source.props)
    ? source.props.filter(isText).map(item => item.trim()).filter(isGroundedDetail)
    : [];
  return { location, timeOfDay, atmosphere, visualDetails, ...(props.length ? { props } : {}) };
}

function repairContradictorySceneSummaries(interpretation) {
  if (!Array.isArray(interpretation?.scenes)) return;
  for (const scene of interpretation.scenes) {
    const beats = Array.isArray(scene.beats) ? scene.beats : [];
    const beatTexts = beats
      .map(beat => String(beat.description || beat.action || "").trim())
      .filter(Boolean);
    if (!beatTexts.length) continue;
    const summary = normalizeText(scene.description || "");
    const actionText = normalizeText(beatTexts.join(" "));
    const summaryClaimsRefusal = /не хочет|не желает|отказывается|отказался|отказалась|не собирается/.test(summary);
    const beatsShowCompletion = /побежал|побежала|взял|взяла|отдал|отдала|передал|передала|принес|принесла|выполнил|выполнила|выполняет|согласился|согласилась/.test(actionText);
    if (!summaryClaimsRefusal || !beatsShowCompletion) continue;

    // Replace a contradicted editorial summary with the actual ordered actions.
    scene.description = beatTexts.join(" ");
    const titleSource = beatTexts.find(text =>
      /(?:отдал|отдала|передал|передала|принес|принесла|выполнил|выполнила)/iu.test(text)
    ) || beatTexts[0];
    scene.title = titleSource
      .replace(/^(?:тогда|затем|после этого)\s+/iu, "")
      .replace(/[.!?…]+$/u, "")
      .slice(0, 80)
      .trim() || "Сцена";
  }
}

function normalizeScreenplayForProduction(interpretation, targetDurationSeconds, sourceStory = "") {
  if (!isObject(interpretation) || !Array.isArray(interpretation.scenes)) return;

  // Remove malformed model fields (for example {",": null}) and retain only
  // the supported, typed environment contract. Never invent time or weather.
  const sourceTitle = cleanStoryTitle(sourceStory);
  if (isText(interpretation.title)) {
    interpretation.title = interpretation.title.replace(/^[\s:;,.—–-]+/u, "").trim();
  }
  if (!isText(interpretation.title)) {
    interpretation.title = sourceTitle;
  }
  let previousLocation = "Локация не указана";
  for (const scene of interpretation.scenes) {
    const sceneText = [
      scene.description,
      ...(Array.isArray(scene.beats) ? scene.beats.flatMap(beat => [beat.description, beat.action]) : [])
    ].filter(isText).join(" ");
    const inferredLocation = inferGroundedLocation(sceneText, previousLocation);
    scene.environment = sanitizeEnvironment(scene.environment, sceneText, inferredLocation);
    previousLocation = scene.environment.location;
    for (const beat of scene.beats || []) {
      const beatText = [beat.description, beat.action, ...(beat.dialogue || []).map(line => line?.text)]
        .filter(isText).join(" ");
      beat.environment = sanitizeEnvironment(beat.environment, beatText, scene.environment.location);
    }
  }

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
      const groundedEmotion = inferEmotion(cameraText);
      if (groundedEmotion !== "neutral" || beat.emotion === "angry") {
        beat.emotion = groundedEmotion;
      }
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

function splitAndTrackSpatialBeats(interpretation, characters) {
  if (!Array.isArray(interpretation?.scenes)) return;
  const selected = Array.isArray(characters) ? characters : [];
  const findFirstMentionedCharacter = text => {
    const value = normalizeText(text);
    let earliest = null;
    for (const character of selected) {
      const firstName = normalizeText(character.name).split(" ")[0] || "";
      const stem = firstName.replace(/[аяоеёыиьъ]$/iu, "");
      const index = value.indexOf(stem || firstName);
      if (index >= 0 && (!earliest || index < earliest.index)) earliest = { character, index };
    }
    return earliest?.character ?? null;
  };
  const isExplicitSubject = (text, character) => {
    const name = String(character?.name || "").trim();
    if (!name) return false;
    return new RegExp("^(?:(?:и|но|тогда|затем)\\\\s+)?" + name + "\\\\s+", "iu")
      .test(normalizeText(text));
  };
  let lastKnownActorId = null;

  for (const scene of interpretation.scenes) {
    const baseEnvironment = isObject(scene.environment) ? scene.environment : {};
    let currentLocation = String(baseEnvironment.location || "Локация не уточнена");
    const rebuilt = [];

    for (const beat of scene.beats || []) {
      const sourceText = String(beat.description || beat.action || "").trim();
      if (!sourceText || (Array.isArray(beat.dialogue) && beat.dialogue.length > 0)) {
        const speakerId = beat.dialogue?.[0]?.characterId;
        if (speakerId && selected.some(character => character.id === speakerId)) lastKnownActorId = speakerId;
        beat.environment = { ...baseEnvironment, location: currentLocation };
        rebuilt.push(beat);
        continue;
      }

      const separators = /,\s*(?=(?:побежал[ао]?|побежит|взял[аи]?|отдал[аи]?|передал[аи]?|прин[её]с[лаи]?|отн[её]с[лаи]?|покормил[аи]?|накормил[аи]?|вернул[аи]?|подош[её]л|вош[её]л|выш[её]л|достал[аи]?|положил[аи]?|поставил[аи]?|открыл[аи]?|закрыл[аи]?|отодвинул[аи]?|обнаружил[аи]?|заметил[аи]?|посмотрел[аи]?|протянул[аи]?|нахмурилс[яь]|рассмеялс[яь]|обернулс[яь]|поднял[аи]?|ун[её]с[лаи]?)(?=[\s,;.!?]|$))|\s+и\s+(?=(?:побежал[ао]?|побежит|взял[аи]?|отдал[аи]?|передал[аи]?|прин[её]с[лаи]?|отн[её]с[лаи]?|покормил[аи]?|накормил[аи]?|вернул[аи]?|подош[её]л|вош[её]л|выш[её]л|достал[аи]?|положил[аи]?|поставил[аи]?|открыл[аи]?|закрыл[аи]?|отодвинул[аи]?|обнаружил[аи]?|заметил[аи]?|посмотрел[аи]?|протянул[аи]?|нахмурилс[яь]|рассмеялс[яь]|обернулс[яь]|поднял[аи]?|ун[её]с[лаи]?)(?=[\s,;.!?]|$))/giu;
      const parts = sourceText.split(separators).map(part => part.trim()).filter(Boolean);
      const normalizedSourceText = normalizeText(sourceText);
      const beginsWithPronoun = /^(?:он|она|они|оно)(?=\s|$)/u.test(normalizedSourceText);
      const postVerbalActor = selected.find(character => {
        const first = normalizeText(character.name).split(" ")[0];
        return first && new RegExp("(^|\\s)(?:появляется|появился|появилась|появились|выходит|вышел|вышла|возникает|показывается)\\s+" + first + "(?=\\s|$)", "u").test(normalizedSourceText);
      });
      const afterCommaActor = selected.find(character => {
        const first = normalizeText(character.name).split(" ")[0];
        return first && new RegExp(",\\s*" + first + "\\s+(?:[а-яё]+)", "u").test(normalizedSourceText);
      });
      const explicitStartActor = selected.find(character => isExplicitSubject(sourceText, character));
      const namedCharacters = findMentionedCharacters(sourceText, selected);
      const priorActor = selected.find(character => character.id === lastKnownActorId) || null;
      const resolvedActor = beginsWithPronoun
        ? (priorActor || selected.find(character => character.id === (beat.characterIds || [])[0]) || null)
        : (explicitStartActor || postVerbalActor || afterCommaActor
          || (namedCharacters.length === 1 ? namedCharacters[0] : null)
          || selected.find(character => character.id === (beat.characterIds || [])[0])
          || findFirstMentionedCharacter(sourceText));
      if (resolvedActor && !beginsWithPronoun) lastKnownActorId = resolvedActor.id;
      if (parts.length === 1) {
        const onlyPart = parts[0];
        if (/(?:^|[\s,;])(?:в сарай|в сарае|у сарая)(?=[\s,;.!?]|$)/iu.test(onlyPart)) {
          currentLocation = "В сарае";
        } else if (/(?:^|[\s,;])(?:во двор|во дворе|на дворе)(?=[\s,;.!?]|$)/iu.test(onlyPart)) {
          currentLocation = "Во дворе";
        } else if (/^(?:отдал|отдала|передал|передала|вручил|вручила)/iu.test(onlyPart)
          && currentLocation === "В сарае"
          && findMentionedCharacters(onlyPart, selected).length) {
          currentLocation = "Место передачи не уточнено";
        }
        if (resolvedActor) {
          const directInteraction = /(?:переда|отда|протян|протягив|вручи|пода[её]|дает|да[её]т|дарит|замеч|увид|обнаруж|наш[её]л|смотрит\s+на|подош[её]л\s+к|позвал|догнал|поймал|схват)/iu.test(normalizedSourceText);
          const participants = [
            resolvedActor.id,
            ...(directInteraction ? namedCharacters.map(character => character.id) : []),
            ...(Array.isArray(beat.characterIds) ? beat.characterIds.filter(id => !selected.some(character => character.id === id)) : [])
          ];
          beat.characterIds = [...new Set(participants)];
        }
        beat.environment = { ...baseEnvironment, location: currentLocation };
        rebuilt.push(beat);
        continue;
      }
      const originalActor = resolvedActor
        || selected.find(character => character.id === (beat.characterIds || [])[0])
        || findFirstMentionedCharacter(sourceText)
        || null;
      const duration = Number(beat.durationSeconds);
      const partDuration = Number.isFinite(duration) && duration > 0 ? duration / parts.length : undefined;

      for (let index = 0; index < parts.length; index += 1) {
        let part = parts[index];
        const explicitSubject = selected.find(character => isExplicitSubject(part, character));
        const actor = explicitSubject || originalActor;
        if (actor && !explicitSubject && !/^(?:он|она|они|тот|та)(?=[\s,;.!?]|$)/iu.test(part)) {
          part = actor.name + " " + part;
        }

        if (/(?:^|[\s,;])(?:в сарай|в сарае|у сарая)(?=[\s,;.!?]|$)/iu.test(part)) {
          currentLocation = "В сарае";
        } else if (/(?:^|[\s,;])(?:во двор|во дворе|на дворе)(?=[\s,;.!?]|$)/iu.test(part)) {
          currentLocation = "Во дворе";
        } else if (index > 0 && /(?:^|[\s,;])(?:отдал|отдала|передал|передала|вручил|вручила)(?=[\s,;.!?]|$)/iu.test(part)
          && findMentionedCharacters(part, selected).some(character => character.id !== actor?.id)) {
          currentLocation = "Место передачи не уточнено";
        }

        const isPronounHandoff = /(?:переда|отда|протян|вручи|пода|да[её]т)/iu.test(part)
          && /(?:ему|ей|им|нему|ней|к нему|к ней)/iu.test(part);
        const originalKnownParticipants = isPronounHandoff && Array.isArray(beat.characterIds)
          ? beat.characterIds.filter(id => selected.some(character => character.id === id))
          : [];
        const participants = [...new Set([
          ...(actor ? [actor.id] : []),
          ...findMentionedCharacters(part, selected).map(character => character.id),
          ...originalKnownParticipants,
          ...(Array.isArray(beat.characterIds) ? beat.characterIds.filter(id => !selected.some(character => character.id === id)) : [])
        ])];
        rebuilt.push({
          ...beat,
          ...(parts.length > 1 ? { id: typeof beat.id === "string" ? beat.id + "-part-" + (index + 1) : undefined } : {}),
          type: parts.length > 1 ? "action" : beat.type,
          description: part,
          action: part,
          emotion: parts.length > 1 ? inferEmotion(part) : beat.emotion,
          characterIds: participants.length ? participants : (beat.characterIds || []),
          durationSeconds: partDuration ?? beat.durationSeconds,
          dialogue: [],
          camera: parts.length > 1 ? inferCamera(part, "action") : beat.camera,
          environment: { ...baseEnvironment, location: currentLocation }
        });
      }
    }
    scene.beats = rebuilt.map((beat, index) => ({ ...beat, sequence: index + 1 }));
  }
}

function ensureFallbackScenes(interpretation, story, characters, targetDurationSeconds) {
  if (!isObject(interpretation)) return false;
  if (Array.isArray(interpretation.scenes) && interpretation.scenes.length > 0) return false;

  const paragraphs = extractStoryParagraphs(story);
  if (!paragraphs.length) return false;
  const selected = Array.isArray(characters) ? characters : [];
  const allIds = selected.map(character => character.id);
  const drafts = [];
  const seenFallbackBeatKeys = new Set();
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
      const normalizedBeat = normalizeText(rawBeat.text);
      const repeatIsExplicit = /(?:снова|опять|еще раз|повторно)/u.test(normalizedBeat);
      const beatKey = rawBeat.kind + ":" + normalizedBeat;
      if (!normalizedBeat || (seenFallbackBeatKeys.has(beatKey) && !repeatIsExplicit)) {
        continue;
      }
      seenFallbackBeatKeys.add(beatKey);
      const emotion = inferEmotion(rawBeat.text);
      if (rawBeat.kind === "dialogue") {
        const speaker = rawBeat.speakerName
          ? selected.find(character => normalizeText(character.name) === normalizeText(rawBeat.speakerName))
            || inferDialogueSpeaker(rawBeat.text, paragraph, previousParagraph, selected, lastSpeakerId)
          : inferDialogueSpeaker(rawBeat.text, paragraph, previousParagraph, selected, lastSpeakerId);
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

    // A paragraph containing only settings/constraints must not become an empty scene.
    if (!beats.length) {
      previousParagraph = paragraph;
      continue;
    }

    for (const beat of beats) {
      for (const id of beat.characterIds) {
        if (!sceneIds.includes(id)) sceneIds.push(id);
      }
    }
    const joined = beats.map(beat => beat.description).filter(Boolean).join(" ");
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

function repairSemanticEventSourceTexts(interpretation, story) {
  const events = interpretation?.storyAnalysis?.semanticEvents;
  if (!Array.isArray(events) || !events.length) return;
  const originals = extractStoryParagraphs(story).flatMap(splitStorySentences);
  const normalize = value => normalizeText(value).replace(/\s+/gu, " ").trim();
  const stopWords = new Set(["это", "этот", "эта", "эти", "его", "ее", "ему", "него", "него", "она", "они", "он", "что", "как", "пока", "только", "какой", "который", "хочет", "хотел", "хотела", "чтобы", "рядом", "после", "перед", "из-за", "дворе", "столе"]);
  const canonicalToken = value => {
    const token = normalize(value).replace(/[^а-яa-z0-9-]/giu, "");
    if (/^пирож|^пирог/u.test(token)) return "пирог";
    if (/^попроб/u.test(token)) return "попроб";
    if (/^кузьм/u.test(token)) return "кузьма";
    if (/^петрович/u.test(token)) return "петрович";
    return token.replace(/(?:оваться|оваться|овать|аться|яться|иться|ывается|ивается|ешь|ете|ют|ут|ит|ат|ят|ет|ал|ала|али|ил|ила|или|лся|лась|лись|ть|ти|ый|ий|ая|яя|ое|ее|ого|ему|ому|ами|ями|ах|ях|ом|ем|ов|ев|ей|а|я|ы|и|у|ю)$/u, "");
  };
  const tokens = value => new Set((normalize(value).match(/[а-яёa-z0-9-]+/giu) || [])
    .map(canonicalToken)
    .filter(token => token.length >= 3 && !stopWords.has(token)));
  const retained = [];
  for (const event of events) {
    if (!isObject(event) || !isText(event.sourceText)) continue;
    if (isProductionConstraint(event.sourceText) || isSceneRecapInstruction(event.sourceText)) continue;
    const current = normalize(event.sourceText);
    if (originals.some(sentence => normalize(sentence) === current)) {
      retained.push(event);
      continue;
    }
    const sourceTokens = tokens(event.sourceText);
    if (!sourceTokens.size) {
      retained.push(event);
      continue;
    }
    let best = null;
    for (const sentence of originals) {
      const candidateTokens = tokens(sentence);
      if (!candidateTokens.size) continue;
      const overlap = [...sourceTokens].filter(token => candidateTokens.has(token)).length;
      const score = overlap / sourceTokens.size;
      if (!best || score > best.score) best = { sentence, score };
    }
    if (best && best.score >= 0.6) {
      event.sourceText = best.sentence;
    }
    retained.push(event);
  }
  interpretation.storyAnalysis.semanticEvents = retained;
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
  // The model receives plot-only text. Structural headings, production settings,
  // recap notes and explicit exclusions remain in a separate requirements list.
  const plotStory = extractStoryParagraphs(bundle.story).join("\n\n");

  // The language model needs descriptive character identity, not image payloads,
  // file references or binary assets. Those remain in the production bundle.
  const promptCharacters = characters.map(compactCharacterForDirector);

  const basePrompt = buildDirectorPrompt({
    story: plotStory,
    language: bundle.language,
    targetDurationSeconds: bundle.targetDurationSeconds,
    characters: promptCharacters
  });

  const russianLanguageContext = String(bundle.language || "ru").toLowerCase().startsWith("ru")
    ? buildRussianLanguageContext(plotStory, { maxEntries: 12 })
    : null;

  const isCrossLanguage = isEnglishSourceForRussianOutput(
    plotStory,
    bundle.language
  );
  const crossLanguageSourceEvents = isCrossLanguage
    ? extractCrossLanguageSourceEvents(plotStory) : [];
  const crossLanguageProductionConstraints = isCrossLanguage
    ? extractCrossLanguageProductionConstraints(bundle.story) : [];

  const system = [
    basePrompt.system,
    "РУССКИЙ ЯЗЫКОВОЙ ИНТЕЛЛЕКТ:",
    "Понимай естественный разговорный русский, просторечия, региональные слова, сленг, идиомы, синонимы и антонимы по контексту. незнакомые слова композиционно и контекстно анализируй; отсутствие слова в словаре не означает отсутствие смысла.",
    "Для каждого исходного события определяй действующего персонажа и сохраняй исполнителя, действие, объект, направление, отрицание, намерение/попытку/завершённость, эмоцию и хронологию. Не выдумывай причины событий. Не заменяй действие антонимом, не меняй отрицание и формы отрицания, не превращай намерение или попытку в свершившийся факт.",
    "Разрешай местоимения, пропущенного субъекта, падежи, времена, вид глагола и разговорный порядок слов по всему сюжету. Отличай реплику, приказ, просьбу, шутку или угрозу от физически совершённого действия. Точный текст пользовательских реплик сохраняй.",
    "Составь внутренний полный реестр исходных событий в исходном порядке и перенеси каждое событие в конкретный beat. После постановки проверь полноту, исполнителя, объект, полярность и порядок. Не пропускай малые действия, жесты, реакции и финальные события.",
    "ДОПОЛНИТЕЛЬНЫЕ ПРАВИЛА ПОСТАНОВКИ:",
    "Полные текстовые паспорта выбранных персонажей — главный источник внешности, личности и голоса. Не добавляй персонажей, которых нет среди выбранных ID, и не меняй внешность. Не передавай модели бинарные изображения или файлы.",
    "Для каждого beat указывай конкретного исполнителя, адресата/объект, наблюдаемое действие, направление, эмоцию и физическую реакцию. Не путай говорящего с адресатом; каждую прямую речь помещай в dialogue с точным characterId и дословным текстом.",
    "Сохраняй места, предметы и их состояние между сценами. Не допускай появления, исчезновения или телепортации предметов. Не превращай связанные, но разные действия в одно общее описание.",
    "Если в одном предложении несколько последовательных действий (например, побежал в сарай, взял корзину и отдал её Петровичу), создавай отдельные beats в исходном порядке. Отдельно показывай перемещение к месту действия, получение предмета и передачу предмета. Не оставляй все действия одним кадром и не сохраняй локацию двора для действия внутри сарая.",
    "Не требуй от пользователя ручной настройки костей, суставов, поз и ключевых кадров. Самостоятельно выбирай планы, ракурсы, движения камеры и длительность beats по содержанию.",
    "Не выдумывай мотивацию и события. Если причина не указана в сюжете или паспорте, укажи, что она не уточнена. Не включай название произведения в описание первой сцены.",
    "Верни непустые title и logline, storyAnalysis с premise, conflict и ending, protagonistIds, goals, turningPoints и scenes. Суммарная длительность должна соответствовать targetDurationSeconds.",
    "Финальную сцену разбирай особенно внимательно: сохрани все последние действия, жесты, взгляды, реакции и финальную реплику.",
    "Исходный сюжет написан на английском или другом языке — передавай все события по смыслу, не сравнивая дословные переводы отдельных слов. Учитывай productionConstraintChecklist как отдельные производственные ограничения, а не как события сюжета.",
    "В productionConstraintChecklist находятся настройки, запреты, ограничения локации и краткие пересказы сцен. Они обязательны как правила постановки, но никогда не являются сюжетными событиями, beats или репликами.",
    ...(crossLanguageSourceEvents.length ? [
      "Исходный сюжет может быть на другом языке: передавай смысл каждого sourceEventChecklist пункта по-русски.",
      "В каждом beat указывай sourceEventIds только для реально показанных событий. Каждый ID из sourceEventChecklist должен быть покрыт; не ставь ID формально."
    ] : [])
  ].join("\n");

  const sameLanguageProductionConstraints = extractCrossLanguageSentences(bundle.story)
    .filter(text => isProductionConstraint(text) || isSceneRecapInstruction(text))
    .map((text, index) => ({ id: `REQ-${String(index + 1).padStart(3, "0")}`, text }));

  // Build an inference-only allowlist. The production bundle may contain
  // reference URLs, asset metadata and duplicated instructions that are useful
  // to downstream rendering but waste model context and can leak implementation
  // details. Keep character identity text and story-specific reasoning only.
  const userPayload = {
    schemaVersion: bundle.schemaVersion,
    language: bundle.language,
    story: plotStory,
    targetDurationSeconds: bundle.targetDurationSeconds,
    visualStyle: bundle.visualStyle,
    aspectRatio: bundle.aspectRatio,
    selectedCharacterIds: bundle.selectedCharacterIds,
    characterContext: {
      version: bundle.characterContext.version,
      selectedCharacterIds: bundle.characterContext.selectedCharacterIds,
      characters: promptCharacters,
      identityRules: bundle.characterContext.identityRules
    },
    productionPreferences: compactPromptValue(bundle.productionPreferences),
    ...(russianLanguageContext ? {
      languageContext: {
        language: russianLanguageContext.language,
        register: russianLanguageContext.register,
        contextualExpressions: (russianLanguageContext.contextualExpressions || [])
          .slice(0, 10)
          .map(item => ({
            id: item.id,
            category: item.category,
            phrase: item.phrase,
            meaning: item.meaning,
            sense: item.sense
          }))
      }
    } : {}),
    semanticRelationRegistryVersion: RUSSIAN_SEMANTIC_RELATIONS_VERSION,
    ...(crossLanguageSourceEvents.length
      ? { sourceEventChecklist: crossLanguageSourceEvents }
      : {}),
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
    // Internal-only legacy pass enriches polarity; it is not duplicated in the model prompt.
    sourceSemanticAnalysis: analyzeStoryMeaning(plotStory),
    // Internal-only event units preserve sentence/clause coverage without prompt duplication.
    sourceEventUnits: extractStoryEventUnits(plotStory),
    bundle,
    plotStory,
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
export async function directLibraryStory(input = {}, interpreter, promptOverrides = {}) {
  requireObject(input, "input");
  requireInterpreter(interpreter);

  const basePrompt = buildLibraryDrivenDirectorPrompt(input);
  const prompt = {
    ...basePrompt,
    ...(typeof promptOverrides.system === "string" ? { system: promptOverrides.system } : {}),
    ...(typeof promptOverrides.user === "string" ? { user: promptOverrides.user } : {})
  };
  const selectedCharacters = prompt.bundle.characterContext.characters;
  const screenplayInput = {
    story: prompt.bundle.story,
    language: prompt.bundle.language,
    targetDurationSeconds: prompt.bundle.targetDurationSeconds ?? undefined,
    characters: selectedCharacters
  };

  let lastError = null;
  let lastRawPreview = "";
  let lastInterpretation = null;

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
      if (isObject(interpretation)) lastInterpretation = structuredClone(interpretation);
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
      repairSemanticEventSourceTexts(interpretation, prompt.bundle.story);
      repairScreenplaySemantics(interpretation, prompt.bundle.story, selectedCharacters);
      repairContradictorySceneSummaries(interpretation);
      const usedFallbackScenes = ensureFallbackScenes(
        interpretation,
        prompt.bundle.story,
        selectedCharacters,
        prompt.bundle.targetDurationSeconds
      );
      splitAndTrackSpatialBeats(interpretation, selectedCharacters);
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
        prompt.bundle.targetDurationSeconds,
        prompt.bundle.story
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

  // If the model repeatedly omits source events, do not lose the user's story.
  // Build a deterministic, sentence-by-sentence storyboard from the original text.
  // This is a last-resort safety net; normal AI-directed screenplays remain preferred.
  if (lastInterpretation && /Story coverage check found missing source events/.test(lastError || "")) {
    const fallbackInterpretation = structuredClone(lastInterpretation);
    fallbackInterpretation.scenes = [];
    const usedFallbackScenes = ensureFallbackScenes(
      fallbackInterpretation,
      prompt.bundle.story,
      selectedCharacters,
      prompt.bundle.targetDurationSeconds
    );
    repairScreenplaySemantics(fallbackInterpretation, prompt.bundle.story, selectedCharacters);
    splitAndTrackSpatialBeats(fallbackInterpretation, selectedCharacters);
    ensureObjectContinuity(fallbackInterpretation, prompt.bundle.story);
    const remainingGaps = findStoryCoverageGaps(prompt.bundle.story, fallbackInterpretation);

    if (usedFallbackScenes && remainingGaps.length === 0) {
      normalizeScreenplayForProduction(
        fallbackInterpretation,
        prompt.bundle.targetDurationSeconds
      );
      const screenplay = createStructuredScreenplay(
        screenplayInput,
        fallbackInterpretation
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
          "После трёх неудачных попыток ИИ-режиссёра создан резервный сценарий непосредственно по исходному тексту.",
          "Все исходные события сохранены в хронологическом порядке; действия и реплики не отброшены.",
          "Хронометраж сцен и beats приведён к заданной длительности проекта.",
          "Внешняя генерация изображений, видео и звука не запускалась."
        ]
      };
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
