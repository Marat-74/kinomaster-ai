
import { createProject } from "./engine-contracts.js";
import { validateSemanticEvents } from "./semantic-event-contracts.js";

import {
  BEAT_TYPES,
  EMOTIONS,
  createScreenplay,
  createSceneRecord,
  createBeat,
  createContinuityRecord
} from "./screenplay-contracts.js";

export const STORY_DIRECTOR_VERSION = "1.0";

const MAX_STORY_LENGTH = 20000;
const MAX_SCENES = 100;
const MAX_BEATS_PER_SCENE = 100;

const DEFAULT_CAMERA = Object.freeze({
  framing: "medium",
  angle: "eye_level",
  movement: "static",
  focus: "main_action",
  composition: "balanced_composition"
});

export class StoryDirectorError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "StoryDirectorError";
    this.code = "STORY_DIRECTOR_ERROR";
    this.component = "story-director";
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

function isPositive(value) {
  return Number.isFinite(value) && value > 0;
}

function normalizeSemanticSourceText(value) {
  return String(value ?? "")
    .normalize("NFC")
    .toLocaleLowerCase("ru")
    .replace(/ё/gu, "е")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

function extractOriginalSentences(story) {
  const source = String(story ?? "").normalize("NFC").trim();
  if (!source) return [];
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

function validateSemanticEventSourceCoverage(story, semanticEvents) {
  const sourceSentences = new Set(
    extractOriginalSentences(story)
      .map(normalizeSemanticSourceText)
      .filter(Boolean)
  );

  return semanticEvents.flatMap(event => {
    const source = normalizeSemanticSourceText(event.sourceText);
    if (source && sourceSentences.has(source)) return [];

    return [{
      code: "SEMANTIC_SOURCE_TEXT_MISMATCH",
      eventId: event.id,
      sourceText: event.sourceText,
      message: "sourceText does not match a complete original sentence"
    }];
  });
}


function requireObject(value, name) {
  if (!isObject(value)) {
    throw new StoryDirectorError(`${name} must be an object`);
  }
}

function requireText(value, name) {
  if (!isText(value)) {
    throw new StoryDirectorError(`${name} must be non-empty text`);
  }
}

function validateCharacters(characters) {
  if (!Array.isArray(characters)) {
    throw new StoryDirectorError("characters must be an array");
  }

  const ids = new Set();

  for (const character of characters) {
    if (!isObject(character) || !isText(character.id)) {
      throw new StoryDirectorError(
        "Every character must have a valid ID"
      );
    }

    if (ids.has(character.id)) {
      throw new StoryDirectorError(
        `Duplicate character ID: ${character.id}`
      );
    }

    ids.add(character.id);
  }

  return ids;
}

function validateCharacterReferences(ids, characterIds, field) {
  if (!Array.isArray(characterIds)) {
    throw new StoryDirectorError(`${field} must be an array`);
  }

  if (new Set(characterIds).size !== characterIds.length) {
    throw new StoryDirectorError(
      `${field} must not contain duplicate IDs`
    );
  }

  for (const id of characterIds) {
    if (!ids.has(id)) {
      throw new StoryDirectorError(
        `${field} contains unknown character ID: ${id}`
      );
    }
  }
}

function characterContext(characters) {
  return characters.map(character => ({
    id: character.id,
    name: character.name,
    appearance:
      character.visualIdentity?.appearanceDescription ?? "",
    face:
      character.visualIdentity?.faceDescription ?? "",
    clothing:
      character.visualIdentity?.clothing ?? [],
    distinctiveFeatures:
      character.visualIdentity?.distinctiveFeatures ?? [],
    personality:
      character.personality?.characterDescription ?? "",
    behavior:
      character.personality?.behavior ?? "",
    speakingStyle:
      character.personality?.speakingStyle ?? ""
  }));
}

function validateCamera(camera, path) {
  if (camera === undefined) {
    return;
  }

  if (!isObject(camera)) {
    throw new StoryDirectorError(`${path} must be an object`);
  }

  const fields = [
    "framing",
    "angle",
    "movement",
    "focus",
    "composition"
  ];

  for (const field of fields) {
    if (
      camera[field] !== undefined
      && typeof camera[field] !== "string"
    ) {
      throw new StoryDirectorError(
        `${path}.${field} must be a string`
      );
    }
  }
}

function normalizeCamera(camera) {
  const source = isObject(camera) ? camera : {};

  return {
    framing: isText(source.framing)
      ? source.framing
      : DEFAULT_CAMERA.framing,

    angle: isText(source.angle)
      ? source.angle
      : DEFAULT_CAMERA.angle,

    movement: isText(source.movement)
      ? source.movement
      : DEFAULT_CAMERA.movement,

    focus: isText(source.focus)
      ? source.focus
      : DEFAULT_CAMERA.focus,

    composition: isText(source.composition)
      ? source.composition
      : DEFAULT_CAMERA.composition
  };
}

/**
 * Builds the instructions for a language model.
 *
 * The model interprets the user's story.
 * The application validates and structures its response.
 */
export function buildDirectorPrompt(input = {}) {
  requireObject(input, "input");
  requireText(input.story, "story");

  const characters = input.characters ?? [];
  validateCharacters(characters);

  const language = input.language || "ru";

  const context = {
    language,
    story: input.story,
    targetDurationSeconds:
      input.targetDurationSeconds ?? null,
    characters: characterContext(characters)
  };

  const system = `
Ты — профессиональный сценарист, кинорежиссёр
и постановщик мультфильмов.

Твоя задача — не пересказывать историю и не разбивать
её механически на предложения.

Ты должен понять смысл истории и превратить её
в полноценный сценарий для автоматического производства
мультфильма.

ОБЯЗАТЕЛЬНЫЕ ПРАВИЛА:

1. Сначала пойми, что произошло в истории.
2. Определи главных героев и второстепенных участников.
3. Определи цели персонажей и их мотивы.
4. Найди конфликт и причины событий.
5. Построй последовательную драматургию.
6. Выдели завязку, развитие, кульминацию и развязку,
   если они уместны для этой истории.
7. Создай полноценные сцены, а не по одной сцене
   на каждое предложение.
8. Внутри сцен создай отдельные сюжетные действия,
   реакции, описания и диалоги.
9. Добавляй естественные диалоги, если они уместны.
10. Не меняй основные события исходной истории.
11. Не приписывай персонажам поступки, противоречащие
    их характеру без сюжетной причины.
12. Не забывай о причинно-следственных связях.
13. Следи за расположением персонажей и предметов.
14. Учитывай непрерывность времени, места и действий.
15. Для каждого действия предоставляй понятное описание,
    пригодное для генерации видео.
16. Самостоятельно определяй постановку камеры.
17. Для каждого beat возвращай camera с пятью полями:
    framing, angle, movement, focus, composition.
18. Не оставляй camera пустым объектом.
19. Подбирай план и ракурс под смысл конкретного действия.
20. Используй движение камеры осмысленно:
    static, pan, tilt, tracking, dolly, zoom или другие
    подходящие варианты.
21. Учитывай композицию кадра, взаимное положение героев,
    свободное пространство и направление движения.
22. Не используй один и тот же план автоматически
    для всех действий.
23. При смене действующего персонажа учитывай,
    кому зритель должен уделять внимание.
24. Для реакции персонажа выбирай план, позволяющий
    ясно увидеть его эмоцию.
25. Для совместных действий показывай взаимодействие
    персонажей в одном пространстве, когда это уместно.

26. В storyAnalysis.semanticEvents верни отдельную запись для каждого
    самостоятельного сюжетного события в исходном порядке.
27. Для каждого события укажи sourceText как полное исходное предложение,
    в котором описано событие, скопированное без перефразирования. Если в одном
    предложении несколько событий, их записи должны ссылаться на один sourceText.
    Затем укажи actor, actionConcept, patient, recipient, source, destination,
    instrument, manner, negation, embeddedNegation, modality и temporalOrder.
28. Не смешивай actor с recipient: говорящий/исполнитель и адресат действия
    должны быть разными ролями, когда это следует из текста.
29. Если роль не выражена или местоимение нельзя разрешить по контексту,
    укажи null и добавь объяснение в unresolvedReferences. Не угадывай.
30. В ролях actor, patient, recipient, source и destination используй
    имена персонажей или краткие точные обозначения объектов из истории.
31. Для actionConcept используй устойчивый нормализованный ID на английском,
    например transfer.give, movement.depart, speech.request.
32. Для modality используй одно из значений: completed, asserted, attempt,
    intention, possibility, request, requested, offer, promise, warning,
    command, belief, near_miss или unknown.
33. Разделяй отрицание основного события и отрицание внутри просьбы,
    обещания или другой вложенной конструкции.
34. Если действие соответствует ID из переданного semantic relation registry,
    используй именно этот ID; не придумывай параллельный ID для того же смысла.
35. Для нового смысла, которого нет в registry, создай краткий lowercase
    snake_case или dotted ID без пробелов.
36. Отличай просьбу, приказ, обещание, намерение, попытку и почти
    наступившее событие от завершённого действия.
37. Для первого лица в прямой речи используй actor="speaker", если говорящий
    совершает размечаемое действие.
38. Для второго лица и императива используй actor="addressee:ИМЯ", если адресат
    известен из обращения или контекста; иначе actor="addressee:unknown".
39. Не подменяй actor говорящим, если действие выполняет адресат; не подменяй
    actor адресатом, если действие выполняет говорящий.
40. Если грамматическим субъектом является предмет или животное, укажи его
    краткое наименование (например, "пирожок", "кепка", "гусь"), а не человека,
    который упоминается рядом.
41. Значения ролей должны быть короткими каноническими обозначениями без
    пояснений в скобках. Для вложенного содержания используй формат
    "содержание: <краткое содержание>"; не добавляй комментарии об ambiguity
    в само значение роли — помести их в unresolvedReferences.

НЕ ПРИДУМЫВАЙ:
- новых персонажей, которых нет в списке;
- необоснованные изменения внешности;
- предметы, которые внезапно появляются или исчезают;
- события, противоречащие исходному сюжету.

Если в истории есть пробелы, заполняй их
минимальными логичными постановочными решениями.

Используй естественный язык, подходящий для аудитории
выбранного языка. По умолчанию основной язык — русский.

В диалогах указывай ID говорящего персонажа.
Не заменяй ID именами.

Верни только корректный JSON без Markdown,
пояснений и текста за пределами JSON.
`;

  const responseFormat = {
    title: "Название мультфильма",
    logline: "Краткое описание всей истории",

    storyAnalysis: {
      premise: "Основная идея",
      protagonistIds: ["ID главных героев"],
      goals: [
        {
          characterId: "ID персонажа",
          goal: "Чего он хочет",
          motivation: "Почему он этого хочет"
        }
      ],
      conflict: "Главный конфликт",
      turningPoints: [
        "Важные поворотные моменты"
      ],
      semanticEvents: [
        {
          id: "EVT-001",
          sourceText: "Точный фрагмент исходной истории",
          actor: null,
          actionConcept: "normalized.action_concept",
          patient: null,
          recipient: null,
          source: null,
          destination: null,
          instrument: null,
          manner: null,
          negation: false,
          embeddedNegation: false,
          modality: "completed",
          temporalOrder: 1,
          unresolvedReferences: []
        }
      ],
      ending: "Чем заканчивается история"
    },

    scenes: [
      {
        title: "Название сцены",
        description: "Что происходит в сцене",
        characterIds: ["ID участников"],
        durationSeconds: 10,

        environment: {
          location: "Место действия",
          timeOfDay: "Время суток",
          atmosphere: "Атмосфера сцены",
          visualDetails: ["Важные детали окружения"]
        },

        beats: [
          {
            type: "action",
            description: "Конкретное действие или событие",
            characterIds: ["ID участников"],
            action: "Подробное описание действия",
            emotion: "neutral",
            durationSeconds: 3,

            dialogue: [
              {
                characterId: "ID говорящего",
                text: "Текст реплики",
                emotion: "happy",
                delivery: "Манера произношения"
              }
            ],

            environment: {},

            camera: {
              framing: "medium",
              angle: "eye_level",
              movement: "static",
              focus: "main_action",
              composition: "balanced_composition"
            }
          }
        ],

        continuity: [
          {
            type: "object_state",
            description: "Что нужно сохранить",
            value: "Состояние предмета"
          }
        ],

        transition: {
          type: "cut",
          description: "Переход к следующей сцене"
        }
      }
    ]
  };

  return {
    system,
    user: JSON.stringify(context, null, 2),
    responseFormat
  };
}

function validateInterpretation(interpretation, characterIds) {
  requireObject(interpretation, "interpretation");

  requireText(interpretation.title, "title");
  requireText(interpretation.logline, "logline");

  const analysis = interpretation.storyAnalysis;

  requireObject(analysis, "storyAnalysis");

  requireText(analysis.premise, "storyAnalysis.premise");
  requireText(analysis.conflict, "storyAnalysis.conflict");
  requireText(analysis.ending, "storyAnalysis.ending");

  if (!Array.isArray(analysis.protagonistIds)) {
    throw new StoryDirectorError(
      "storyAnalysis.protagonistIds must be an array"
    );
  }

  validateCharacterReferences(
    characterIds,
    analysis.protagonistIds,
    "storyAnalysis.protagonistIds"
  );

  if (!Array.isArray(analysis.goals)) {
    throw new StoryDirectorError(
      "storyAnalysis.goals must be an array"
    );
  }

  for (const goal of analysis.goals) {
    requireObject(goal, "goal");
    requireText(goal.characterId, "goal.characterId");
    requireText(goal.goal, "goal.goal");
    requireText(goal.motivation, "goal.motivation");

    if (!characterIds.has(goal.characterId)) {
      throw new StoryDirectorError(
        `Unknown goal character: ${goal.characterId}`
      );
    }
  }

  if (!Array.isArray(analysis.turningPoints)) {
    throw new StoryDirectorError(
      "storyAnalysis.turningPoints must be an array"
    );
  }

  if (analysis.semanticEvents !== undefined) {
    try {
      analysis.semanticEvents = validateSemanticEvents(analysis.semanticEvents);
    } catch (error) {
      throw new StoryDirectorError(
        "storyAnalysis.semanticEvents failed contract validation",
        { cause: error.message, contractDetails: error.details || {} }
      );
    }
  }

  if (
    !Array.isArray(interpretation.scenes)
    || interpretation.scenes.length === 0
  ) {
    throw new StoryDirectorError(
      "The director must create at least one scene"
    );
  }

  if (interpretation.scenes.length > MAX_SCENES) {
    throw new StoryDirectorError("Too many scenes");
  }

  interpretation.scenes.forEach((scene, sceneIndex) => {
    const scenePath = `scenes[${sceneIndex}]`;

    requireObject(scene, scenePath);
    requireText(scene.title, `${scenePath}.title`);
    requireText(scene.description, `${scenePath}.description`);

    validateCharacterReferences(
      characterIds,
      scene.characterIds,
      `${scenePath}.characterIds`
    );

    if (!isPositive(scene.durationSeconds)) {
      throw new StoryDirectorError(
        `${scenePath}.durationSeconds must be positive`
      );
    }

    requireObject(
      scene.environment,
      `${scenePath}.environment`
    );

    if (
      !Array.isArray(scene.beats)
      || scene.beats.length === 0
      || scene.beats.length > MAX_BEATS_PER_SCENE
    ) {
      throw new StoryDirectorError(
        `${scenePath}.beats must contain valid beats`
      );
    }

    scene.beats.forEach((beat, beatIndex) => {
      const path = `${scenePath}.beats[${beatIndex}]`;

      requireObject(beat, path);
      requireText(beat.description, `${path}.description`);

      if (!BEAT_TYPES.includes(beat.type)) {
        throw new StoryDirectorError(
          `${path}.type is not supported`
        );
      }

      validateCharacterReferences(
        characterIds,
        beat.characterIds,
        `${path}.characterIds`
      );

      if (
        beat.emotion !== undefined
        && !EMOTIONS.includes(beat.emotion)
      ) {
        throw new StoryDirectorError(
          `${path}.emotion is not supported`
        );
      }

      if (
        beat.durationSeconds !== undefined
        && !isPositive(beat.durationSeconds)
      ) {
        throw new StoryDirectorError(
          `${path}.durationSeconds must be positive`
        );
      }

      if (
        beat.action !== undefined
        && !isText(beat.action)
      ) {
        throw new StoryDirectorError(
          `${path}.action must be non-empty text`
        );
      }

      if (
        beat.dialogue !== undefined
        && !Array.isArray(beat.dialogue)
      ) {
        throw new StoryDirectorError(
          `${path}.dialogue must be an array`
        );
      }

      for (const line of beat.dialogue ?? []) {
        requireObject(line, `${path}.dialogue item`);
        requireText(line.characterId, "dialogue.characterId");
        requireText(line.text, "dialogue.text");

        if (!characterIds.has(line.characterId)) {
          throw new StoryDirectorError(
            `Unknown dialogue character: ${line.characterId}`
          );
        }

        if (
          line.emotion !== undefined
          && !EMOTIONS.includes(line.emotion)
        ) {
          throw new StoryDirectorError(
            "Unsupported dialogue emotion"
          );
        }

        if (
          line.delivery !== undefined
          && !isText(line.delivery)
        ) {
          throw new StoryDirectorError(
            "dialogue.delivery must be non-empty text"
          );
        }
      }

      if (
        beat.environment !== undefined
        && !isObject(beat.environment)
      ) {
        throw new StoryDirectorError(
          `${path}.environment must be an object`
        );
      }

      validateCamera(beat.camera, `${path}.camera`);
    });

    if (scene.continuity !== undefined) {
      if (!Array.isArray(scene.continuity)) {
        throw new StoryDirectorError(
          `${scenePath}.continuity must be an array`
        );
      }
    }

    if (
      scene.transition !== undefined
      && !isObject(scene.transition)
    ) {
      throw new StoryDirectorError(
        `${scenePath}.transition must be an object`
      );
    }
  });

  return interpretation;
}

function buildScreenplayScenes(interpretation) {
  return interpretation.scenes.map((scene, sceneIndex) => {
    const beats = scene.beats.map((beat, beatIndex) =>
      createBeat({
        sequence: beatIndex + 1,
        type: beat.type,
        description: beat.description,
        characterIds: beat.characterIds,
        dialogue: beat.dialogue ?? [],

        ...(beat.action !== undefined
          ? { action: beat.action }
          : {}),

        ...(beat.emotion !== undefined
          ? { emotion: beat.emotion }
          : {}),

        ...(beat.durationSeconds !== undefined
          ? { durationSeconds: beat.durationSeconds }
          : {}),

        ...(beat.environment !== undefined
          ? { environment: beat.environment }
          : {}),

        // Camera data is now explicitly preserved.
        // Missing fields receive backward-compatible defaults.
        camera: normalizeCamera(beat.camera)
      })
    );

    const continuity = (scene.continuity ?? []).map(item =>
      createContinuityRecord(item)
    );

    return createSceneRecord({
      sequence: sceneIndex + 1,
      title: scene.title,
      description: scene.description,
      characterIds: scene.characterIds,
      durationSeconds: scene.durationSeconds,
      beats,
      environment: scene.environment,
      continuity,

      ...(scene.transition !== undefined
        ? { transition: scene.transition }
        : {})
    });
  });
}

/**
 * Converts a semantic interpretation into a validated screenplay.
 *
 * No video, image, voice or paid generation is started here.
 */
export function createStructuredScreenplay(input, interpretation) {
  requireObject(input, "input");
  requireText(input.story, "story");

  if (input.story.length > MAX_STORY_LENGTH) {
    throw new RangeError("story is too long");
  }

  const characters = input.characters ?? [];
  const characterIds = validateCharacters(characters);

  validateInterpretation(interpretation, characterIds);
  const semanticSourceWarnings = Array.isArray(interpretation.storyAnalysis.semanticEvents)
    ? validateSemanticEventSourceCoverage(input.story, interpretation.storyAnalysis.semanticEvents)
    : [];

  const language = input.language || "ru";

  const totalDuration = interpretation.scenes.reduce(
    (sum, scene) => sum + scene.durationSeconds,
    0
  );

  const project = createProject({
    title: interpretation.title,
    language,
    story: input.story,
    characterIds: characters.map(character => character.id),

    ...(input.targetDurationSeconds !== undefined
      ? { targetDurationSeconds: input.targetDurationSeconds }
      : {}),

    status: "planning"
  });

  const screenplay = createScreenplay({
    projectId: project.id,
    title: interpretation.title,
    language,
    logline: interpretation.logline,
    characterIds: characters.map(character => character.id),
    scenes: buildScreenplayScenes(interpretation),
    targetDurationSeconds: totalDuration,

    metadata: {
      directorVersion: STORY_DIRECTOR_VERSION,
      analysis: interpretation.storyAnalysis,
      ...(semanticSourceWarnings.length > 0
        ? { semanticSourceWarnings }
        : {}),
      source: "language_model_interpretation"
    }
  });

  return {
    version: STORY_DIRECTOR_VERSION,
    project,
    screenplay,
    semanticEvents: Array.isArray(interpretation.storyAnalysis.semanticEvents)
      ? interpretation.storyAnalysis.semanticEvents
      : [],
    semanticSourceWarnings,

    directorNotes: [
      "История преобразована в структурированный сценарий.",
      "Сцены содержат отдельные сюжетные события и диалоги.",
      "Идентификаторы персонажей проверены.",
      "Причинно-следственный анализ сохранён в сценарии.",
      "Структурированные события с ролями, полярностью и модальностью сохранены в metadata анализа.",
      "Планы, ракурсы и движения камеры сохранены в beats.",
      "Для отсутствующих настроек камеры применены значения по умолчанию.",
      ...(semanticSourceWarnings.length > 0
        ? [`Обнаружено несовпадение исходного текста у ${semanticSourceWarnings.length} семантических событий; события сохранены, подробности находятся в semanticSourceWarnings.`]
        : []),
      "Внешняя генерация изображений и видео не запускалась."
    ]
  };
}

/**
 * Connects any language model through an injected interpreter.
 *
 * Expected interface:
 * interpreter({
 *   system,
 *   user,
 *   responseFormat
 * }) -> object or JSON string
 */
export async function directStory(input = {}, interpreter) {
  requireObject(input, "input");
  requireText(input.story, "story");

  if (input.story.length > MAX_STORY_LENGTH) {
    throw new RangeError("story is too long");
  }

  if (typeof interpreter !== "function") {
    throw new StoryDirectorError(
      "A language model interpreter must be provided"
    );
  }

  const prompt = buildDirectorPrompt(input);

  let interpretation;

  try {
    interpretation = await interpreter(prompt);
  } catch (error) {
    throw new StoryDirectorError(
      "The language model failed to interpret the story",
      {
        cause: error instanceof Error
          ? error.message
          : String(error)
      }
    );
  }

  if (typeof interpretation === "string") {
    try {
      interpretation = JSON.parse(interpretation);
    } catch {
      throw new StoryDirectorError(
        "The language model did not return valid JSON"
      );
    }
  }

  return createStructuredScreenplay(input, interpretation);
}

