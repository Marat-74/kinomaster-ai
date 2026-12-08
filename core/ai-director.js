
import {
  assertCharacter,
  createProject,
  createScene
} from "./engine-contracts.js";

export const DIRECTOR_PLAN_VERSION = "1.0";

const EMOTIONS = [
  ["angry", /сердит|злится|разозлил|гнев|ругает|кричит/i],
  ["happy", /рад|сме[её]тся|улыба|весел|счастлив/i],
  ["sad", /груст|печал|плачет|расстро/i],
  ["afraid", /боится|испуг|страшно|страх/i],
  ["surprised", /удив|неожидан|ошараш/i]
];

const ACTIONS = [
  ["running", /бежит|убега|побежал|мчится/i],
  ["walking", /ид[её]т|шагает|подходит|уходит/i],
  ["sitting", /сидит|сел|села|присел/i],
  ["eating", /ест|кусает|жует|жу[её]т|пирож/i],
  ["speaking", /говорит|спрашивает|отвечает|кричит|шепчет/i],
  ["turning", /оборачивается|поворачивается|оглядывается/i],
  ["approaching", /подкрадывается|крад[её]тся|приближается/i],
  ["taking_object", /крад[её]т|хватает|забирает|тащит/i]
];

function splitStory(story) {
  return story
    .split(/(?<=[.!?…])\s+|\n+/u)
    .map(x => x.trim())
    .filter(Boolean);
}

function detect(text, rules, fallback) {
  return rules.find(([, pattern]) => pattern.test(text))?.[0] ?? fallback;
}

function cameraFor(text, index) {
  if (/бежит|убега|погон|догон/i.test(text)) {
    return {
      framing: "wide",
      angle: "eye_level",
      movement: "tracking",
      focus: "moving_characters",
      composition: "action"
    };
  }

  if (/говорит|спрашивает|отвечает/i.test(text)) {
    return {
      framing: "medium",
      angle: "eye_level",
      movement: "static",
      focus: "speaking_character",
      composition: "dialogue"
    };
  }

  if (/лицо|глаза|взгляд|улыб|слез/i.test(text)) {
    return {
      framing: "close_up",
      angle: "eye_level",
      movement: "static",
      focus: "face",
      composition: "character_emotion"
    };
  }

  return {
    framing: index === 0 ? "wide" : "medium",
    angle: "eye_level",
    movement: "static",
    focus: "main_action",
    composition: "cinematic"
  };
}

function selectCharacters(text, characters) {
  const mentioned = characters.filter(character =>
    text.toLocaleLowerCase().includes(character.name.toLocaleLowerCase())
  );
  return mentioned.length ? mentioned : characters;
}

function visualDescription(character) {
  const v = character.visualIdentity;
  const details = [
    v.appearanceDescription,
    v.bodyType,
    v.faceDescription,
    ...v.clothing,
    ...v.colors,
    ...v.distinctiveFeatures,
    v.visualStyle
  ].filter(x => typeof x === "string" && x.trim());

  return details.length
    ? `${character.name}: ${details.join(", ")}`
    : character.name;
}

function allocateDurations(count, target) {
  if (target === undefined) return Array(count).fill(4);

  if (!Number.isFinite(target) || target <= 0) {
    throw new TypeError("targetDurationSeconds must be positive");
  }

  const base = Math.floor(target / count * 10) / 10;
  let remainder = Math.round((target - base * count) * 10);

  return Array.from({ length: count }, () => {
    const extra = remainder > 0 ? 0.1 : 0;
    remainder -= extra ? 1 : 0;
    return Math.max(0.1, base + extra);
  });
}

/**
 * Превращает сюжет пользователя в структурированный
 * план сцен и кадров.
 *
 * Это базовый режиссёрский алгоритм без внешних API.
 * Позже сюда подключается языковая модель через адаптер.
 */
export function createDirectorPlan(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Director input must be an object");
  }

  const story = typeof input.story === "string"
    ? input.story.trim()
    : "";

  if (!story) throw new TypeError("story must be non-empty");
  if (story.length > 20000) {
    throw new RangeError("story is too long");
  }

  const characters = input.characters ?? [];
  if (!Array.isArray(characters)) {
    throw new TypeError("characters must be an array");
  }

  characters.forEach(assertCharacter);

  const beats = splitStory(story);
  if (!beats.length) throw new TypeError("No story beats found");

  const durations = allocateDurations(
    beats.length,
    input.targetDurationSeconds
  );

  const project = createProject({
    title: input.title?.trim() || beats[0].slice(0, 70),
    language: input.language || "ru",
    story,
    characterIds: characters.map(x => x.id),
    targetDurationSeconds: input.targetDurationSeconds,
    status: "planning"
  });

  const scenes = beats.map((beat, index) => {
    const participants = selectCharacters(beat, characters);
    const visualBrief = participants
      .map(visualDescription)
      .join("; ");

    const visualPrompt = [
      beat,
      visualBrief
        ? `Сохранять внешность персонажей: ${visualBrief}.`
        : "",
      "Сохранять единый визуальный стиль мультфильма."
    ].filter(Boolean).join(" ");

    return createScene({
      projectId: project.id,
      sequence: index + 1,
      description: beat,
      characterIds: participants.map(x => x.id),
      environment: {
        description: "Определяется по контексту сюжета",
        continuity: "preserve_between_scenes"
      },
      estimatedDurationSeconds: durations[index],
      status: "planned",
      shots: [{
        sequence: 1,
        shotDescription: beat,
        durationSeconds: durations[index],
        camera: cameraFor(beat, index),
        visualPrompt
      }]
    });
  });

  return {
    version: DIRECTOR_PLAN_VERSION,
    project,
    screenplay: {
      logline: beats.length === 1
        ? beats[0]
        : `${beats[0]} … ${beats[beats.length - 1]}`,
      beats: beats.map((text, index) => ({
        sequence: index + 1,
        text,
        action: detect(text, ACTIONS, "general_action"),
        emotion: detect(text, EMOTIONS, "neutral")
      }))
    },
    scenes,
    directorNotes: [
      "Базовый автоматический режиссёрский план.",
      "Идентичность выбранных персонажей включена в визуальные задания.",
      "Внешняя генерация видео и изображений не запускалась."
    ]
  };
}
