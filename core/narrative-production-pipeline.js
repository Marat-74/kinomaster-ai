
import {
  directStoryWithSemanticAnalysis,
  buildStoryAnalysisPipelinePrompt
} from "./story-analysis-pipeline.js";

import {
  reasonAboutNarrative,
  NARRATIVE_REASONING_VERSION
} from "./narrative-reasoning.js";

export const NARRATIVE_PRODUCTION_PIPELINE_VERSION = "1.0";

export class NarrativeProductionPipelineError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "NarrativeProductionPipelineError";
    this.code = "NARRATIVE_PRODUCTION_PIPELINE_ERROR";
    this.component = "narrative-production-pipeline";
    this.retryable = false;
    this.details = details;
  }
}

function isObject(value) {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value);
}

function requireInput(input) {
  if (!isObject(input)) {
    throw new NarrativeProductionPipelineError(
      "input must be an object"
    );
  }

  if (
    typeof input.story !== "string"
    || !input.story.trim()
  ) {
    throw new NarrativeProductionPipelineError(
      "story must be non-empty text"
    );
  }

  if (!Array.isArray(input.characters)) {
    throw new NarrativeProductionPipelineError(
      "characters must be an array"
    );
  }

  if (!Array.isArray(input.selectedCharacterIds)) {
    throw new NarrativeProductionPipelineError(
      "selectedCharacterIds must be an array"
    );
  }
}

function requireInterpreter(interpreter, name) {
  if (typeof interpreter !== "function") {
    throw new NarrativeProductionPipelineError(
      `${name} must be a function`
    );
  }
}

function describeError(error) {
  return {
    name: error?.name ?? typeof error,
    message: error instanceof Error
      ? error.message
      : String(error),
    code: error?.code ?? null,
    component: error?.component ?? null,
    details: error?.details ?? null
  };
}

function wrapError(message, error, stage) {
  return new NarrativeProductionPipelineError(
    message,
    {
      stage,
      cause: describeError(error),
      originalCode: error?.code ?? null
    }
  );
}

/**
 * Единый конвейер подготовки мультфильма:
 *
 * 1. Предварительный смысловой анализ.
 * 2. Глубокий драматургический анализ.
 * 3. Передача анализов ИИ-режиссёру.
 * 4. Получение структурированного сценария.
 *
 * Все языковые модели подключаются через interpreter-функции.
 * Внешняя генерация изображений, видео и звука не запускается.
 */
export async function createNarrativeProduction(
  input = {},
  interpreters = {}
) {
  requireInput(input);

  requireInterpreter(
    interpreters.narrativeInterpreter,
    "narrativeInterpreter"
  );

  requireInterpreter(
    interpreters.directorInterpreter,
    "directorInterpreter"
  );

  // ЭТАП 1. Предварительный смысловой анализ.
  let preliminaryAnalysis;

  try {
    const preliminaryPrompt =
      buildStoryAnalysisPipelinePrompt(input);

    preliminaryAnalysis =
      preliminaryPrompt.semanticAnalysis;
  } catch (error) {
    throw wrapError(
      "Preliminary semantic analysis failed",
      error,
      "preliminary-analysis"
    );
  }

  // ЭТАП 2. Глубокий драматургический анализ.
  let narrativeResult;

  try {
    narrativeResult = await reasonAboutNarrative(
      {
        ...input,
        preliminaryAnalysis
      },
      interpreters.narrativeInterpreter
    );
  } catch (error) {
    throw wrapError(
      "Deep narrative reasoning failed",
      error,
      "narrative-reasoning"
    );
  }

  // ЭТАП 3. Передача обоих анализов режиссёру.
  let directingResult;

  try {
    directingResult = await directStoryWithSemanticAnalysis(
      input,
      async directorPrompt => {
        let directorUser;

        try {
          directorUser = JSON.parse(directorPrompt.user);
        } catch (error) {
          throw wrapError(
            "Could not read the director input bundle",
            error,
            "director-input"
          );
        }

        // ВАЖНО:
        // semanticAnalysis уже добавлен в directorPrompt.user
        // внутренним модулем story-analysis-pipeline.js.
        // Поэтому берём его из разобранного directorUser.
        const semanticAnalysis =
          directorUser.semanticAnalysis;

        if (!isObject(semanticAnalysis)) {
          throw new NarrativeProductionPipelineError(
            "Semantic analysis is missing from the director input",
            {
              stage: "director-input",
              availableKeys: Object.keys(directorUser)
            }
          );
        }

        return interpreters.directorInterpreter({
          system: [
            directorPrompt.system,
            "",
            "ГЛУБОКИЙ ДРАМАТУРГИЧЕСКИЙ АНАЛИЗ:",
            "Используй проверенный анализ как дополнительный источник понимания истории.",
            "Не считай предположения установленными фактами.",
            "Если анализ противоречит исходному тексту, приоритет имеет исходный текст.",
            "Не добавляй события, отсутствующие в исходной истории."
          ].join("\n"),

          user: JSON.stringify({
            ...directorUser,
            semanticAnalysis,
            narrativeReasoning: narrativeResult
          }, null, 2),

          responseFormat: directorPrompt.responseFormat
        });
      }
    );
  } catch (error) {
    throw wrapError(
      "Semantic analysis and directing failed",
      error,
      "directing"
    );
  }

  // ЭТАП 4. Проверка результата режиссёра.
  if (
    !isObject(directingResult)
    || !isObject(directingResult.screenplay)
  ) {
    throw new NarrativeProductionPipelineError(
      "The director did not return a structured screenplay",
      {
        stage: "screenplay-validation",
        receivedType: typeof directingResult,
        receivedKeys: isObject(directingResult)
          ? Object.keys(directingResult)
          : []
      }
    );
  }

  return {
    productionPipelineVersion:
      NARRATIVE_PRODUCTION_PIPELINE_VERSION,

    narrativeReasoningVersion:
      NARRATIVE_REASONING_VERSION,

    analysisPipelineVersion:
      directingResult.analysisPipelineVersion,

    narrativeAnalysis:
      narrativeResult.analysis,

    narrativeValidation:
      narrativeResult.validation,

    semanticAnalysis:
      directingResult.semanticAnalysis,

    project:
      directingResult.project,

    screenplay:
      directingResult.screenplay,

    directorNotes:
      directingResult.directorNotes ?? [],

    productionNotes: [
      "Предварительный смысловой анализ выполнен.",
      "Его результаты переданы глубокому анализатору.",
      "Глубокий драматургический анализ выполнен и проверен.",
      "Оба анализа переданы ИИ-режиссёру.",
      "Сценарий создан через существующий Story Director.",
      "Сценарий проверен существующими контрактами.",
      "Идентификаторы выбранных персонажей сохранены.",
      "Внешняя генерация изображений, видео и звука не запускалась.",
      "Для работы языковых моделей необходимы подключённые interpreter-функции."
    ]
  };
}
