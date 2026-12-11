import {
  directStoryWithSemanticAnalysis,
  StoryAnalysisPipelineError
} from "./story-analysis-pipeline.js";
import {
  reasonAboutNarrative,
  NARRATIVE_REASONING_VERSION,
  NarrativeReasoningError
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
function wrapError(message, error) {
  return new NarrativeProductionPipelineError(
    message,
    {
      cause: error instanceof Error
        ? error.message
        : String(error),
      originalCode: error?.code ?? null
    }
  );
}
/**
 * Единый конвейер подготовки мультфильма:
 *
 * 1. Предварительный смысловой анализ истории.
 * 2. Глубокий драматургический анализ.
 * 3. Передача обоих анализов ИИ-режиссёру.
 * 4. Получение проверенного структурированного сценария.
 *
 * Все языковые модели подключаются через interpreter-функции.
 * Конкретный поставщик ИИ здесь не выбирается.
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
  let narrativeResult;
  try {
    narrativeResult = await reasonAboutNarrative(
      input,
      interpreters.narrativeInterpreter
    );
  } catch (error) {
    if (
      error instanceof NarrativeReasoningError
      || error instanceof NarrativeProductionPipelineError
    ) {
      throw wrapError(
        "Deep narrative reasoning failed",
        error
      );
    }
    throw wrapError(
      "Deep narrative reasoning failed",
      error
    );
  }
  let directingResult;
  try {
    directingResult = await directStoryWithSemanticAnalysis(
      input,
      async directorPrompt => {
        let directorUser;
        try {
          directorUser = JSON.parse(directorPrompt.user);
        } catch (error) {
          throw new NarrativeProductionPipelineError(
            "Could not read the director input bundle",
            {
              cause: error instanceof Error
                ? error.message
                : String(error)
            }
          );
        }
        return interpreters.directorInterpreter({
          system: [
            directorPrompt.system,
            "",
            "ГЛУБОКИЙ ДРАМАТУРГИЧЕСКИЙ АНАЛИЗ:",
            "Используй следующий проверенный анализ как дополнительный источник понимания истории.",
            "Не считай предположения установленными фактами.",
            "Если анализ противоречит исходному тексту, приоритет имеет исходный текст.",
            "Не добавляй события, отсутствующие в исходной истории."
          ].join("\n"),
          user: JSON.stringify({
            ...directorUser,
            semanticAnalysis:
              directorPrompt.semanticAnalysis,
            narrativeReasoning: narrativeResult
          }, null, 2),
          responseFormat: directorPrompt.responseFormat
        });
      }
    );
  } catch (error) {
    if (error instanceof StoryAnalysisPipelineError) {
      throw wrapError(
        "Semantic analysis and directing failed",
        error
      );
    }
    throw wrapError(
      "Semantic analysis and directing failed",
      error
    );
  }
  if (
    !isObject(directingResult)
    || !isObject(directingResult.screenplay)
  ) {
    throw new NarrativeProductionPipelineError(
      "The director did not return a structured screenplay"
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
