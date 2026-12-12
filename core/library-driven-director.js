import {
  buildDirectorInputBundle
} from "./character-library-context.js";

import {
  buildDirectorPrompt,
  createStructuredScreenplay,
  StoryDirectorError
} from "./story-director.js";

export const LIBRARY_DRIVEN_DIRECTOR_VERSION = "1.1";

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

function ensureStoryAnalysis(interpretation, story, characters) {
  if (!isObject(interpretation)) return interpretation;

  const sourceStory = String(story ?? "").trim();
  if (!interpretation.logline || !String(interpretation.logline).trim()) {
    interpretation.logline = sourceStory.slice(0, 500)
      || "Краткое описание истории не предоставлено.";
  }

  if (!isObject(interpretation.storyAnalysis)) {
    interpretation.storyAnalysis = {};
  }

  const analysis = interpretation.storyAnalysis;

  if (!analysis.premise || !String(analysis.premise).trim()) {
    analysis.premise = sourceStory
      || "Основная идея раскрывается через события сценария.";
  }

  if (!analysis.conflict || !String(analysis.conflict).trim()) {
    analysis.conflict = "Конфликт раскрывается через события исходной истории.";
  }

  if (!analysis.ending || !String(analysis.ending).trim()) {
    analysis.ending = sourceStory
      || "Развязка следует из событий подготовленного сценария.";
  }

  if (!Array.isArray(analysis.protagonistIds)) {
    analysis.protagonistIds = [];
  }

  if (!Array.isArray(analysis.goals)) {
    analysis.goals = [];
  }

  const selectedCharacters = Array.isArray(characters) ? characters : [];
  const fallbackMotivation = character =>
    `Мотивация определяется обстоятельствами исходной истории и характером персонажа; отдельная причина в сюжете не уточнена.`;

  if (analysis.goals.length === 0) {
    analysis.goals = selectedCharacters.map(character => ({
      characterId: character.id,
      goal: `${character.name || "Персонаж"} участвует в событиях исходной истории и действует в соответствии с описанными обстоятельствами.`,
      motivation: fallbackMotivation(character)
    }));
  } else {
    analysis.goals = analysis.goals.map(goal => {
      if (!isObject(goal)) return goal;
      const character = selectedCharacters.find(item => item.id === goal.characterId);
      if (!goal.goal || !String(goal.goal).trim()) {
        goal.goal = `${character?.name || "Персонаж"} действует в рамках событий исходной истории.`;
      }
      if (!goal.motivation || !String(goal.motivation).trim()) {
        goal.motivation = fallbackMotivation(character);
      }
      return goal;
    });
  }

  if (!Array.isArray(analysis.turningPoints)) {
    analysis.turningPoints = [];
  }

  return interpretation;
}

function ensureFallbackScenes(interpretation, story, characters, targetDurationSeconds) {
  if (!isObject(interpretation)) return false;
  if (Array.isArray(interpretation.scenes) && interpretation.scenes.length > 0) {
    return false;
  }

  const source = String(story ?? "").trim();
  if (!source) return false;

  const paragraphs = source
    .split(/\n\s*\n|\r\n\s*\r\n/)
    .map(part => part.trim())
    .filter(Boolean);

  const sourceParts = paragraphs.length > 0 ? paragraphs : [source];
  const grouped = [];
  for (let index = 0; index < sourceParts.length; index += 1) {
    if (grouped.length < 11) {
      grouped.push(sourceParts[index]);
    } else {
      grouped[10] += " " + sourceParts[index];
    }
  }

  const selectedIds = (Array.isArray(characters) ? characters : [])
    .map(character => character.id)
    .filter(id => typeof id === "string" && id.trim());

  const totalDuration = Number.isFinite(targetDurationSeconds)
    && targetDurationSeconds > 0
    ? targetDurationSeconds
    : grouped.length * 8;
  const sceneDuration = Math.max(1, totalDuration / grouped.length);

  interpretation.scenes = grouped.map((description, index) => ({
    title: `Сцена ${index + 1}`,
    description,
    characterIds: selectedIds,
    durationSeconds: sceneDuration,
    environment: {
      location: "Место действия исходной истории",
      timeOfDay: "Как указано в исходной истории",
      atmosphere: "Соответствует событиям исходной истории",
      visualDetails: []
    },
    beats: [{
      type: "action",
      description,
      action: description,
      characterIds: selectedIds,
      emotion: "neutral",
      durationSeconds: sceneDuration,
      dialogue: [],
      camera: {
        framing: "medium",
        angle: "eye_level",
        movement: "static",
        focus: "main_action",
        composition: "balanced_composition"
      }
    }],
    continuity: [],
    transition: {
      type: "cut",
      description: "Переход по хронологии исходной истории."
    }
  }));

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

  const promptCharacters = characters.map(character => ({
    id: character.id,
    name: character.name,
    visualIdentity: character.visualIdentity,
    personality: character.personality,
    ageDescription: character.ageDescription,
    preferredVoice: character.preferredVoice,
    preferredLanguage: character.preferredLanguage,
    negativeVisualConstraints: character.negativeVisualConstraints,
    additionalReferences: character.additionalReferences,
    referenceAssets: character.referenceAssets,
    promptProfile: character.promptProfile
  }));

  const basePrompt = buildDirectorPrompt({
    story: bundle.story,
    language: bundle.language,
    targetDurationSeconds: bundle.targetDurationSeconds,
    characters: promptCharacters
  });

  const system = [
    basePrompt.system,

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
    "16. Для каждого выбранного главного героя заполни goals: characterId должен точно совпадать с ID из библиотеки, goal описывает его цель, motivation — причину этой цели. Если причина прямо не раскрыта в сюжете или паспорте, честно укажи, что она не уточнена, не выдумывай факт."
  ].join("\n");

  return {
    version: LIBRARY_DRIVEN_DIRECTOR_VERSION,
    system,
    user: JSON.stringify(bundle, null, 2),
    responseFormat: basePrompt.responseFormat,
    bundle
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

  let interpretation;

  try {
    interpretation = await interpreter({
      system: prompt.system,
      user: prompt.user,
      responseFormat: prompt.responseFormat
    });
  } catch (error) {
    throw new LibraryDrivenDirectorError(
      "The language model failed to interpret the library-driven story",
      {
        cause: error instanceof Error
          ? error.message
          : String(error)
      }
    );
  }

  interpretation = ensureScreenplayTitle(
    parseInterpretation(interpretation),
    prompt.bundle.story
  );
  interpretation = ensureStoryAnalysis(
    interpretation,
    prompt.bundle.story,
    prompt.bundle.characterContext.characters
  );
  const usedFallbackScenes = ensureFallbackScenes(
    interpretation,
    prompt.bundle.story,
    prompt.bundle.characterContext.characters,
    prompt.bundle.targetDurationSeconds
  );

  const selectedCharacters = prompt.bundle.characterContext.characters;

  try {
    const screenplay = createStructuredScreenplay(
      {
        story: prompt.bundle.story,
        language: prompt.bundle.language,
        targetDurationSeconds:
          prompt.bundle.targetDurationSeconds ?? undefined,
        characters: selectedCharacters
      },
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
        ...(usedFallbackScenes
          ? ["Модель не вернула сцены; создана базовая раскадровка по исходному сюжету."]
          : []),
        "Внешняя генерация изображений, видео и звука не запускалась."
      ]
    };
  } catch (error) {
    if (error instanceof StoryDirectorError) {
      throw new LibraryDrivenDirectorError(
        "The director returned an invalid screenplay",
        {
          cause: error.message,
          originalDetails: error.details ?? {}
        }
      );
    }

    throw error;
  }
}
