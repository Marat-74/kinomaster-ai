import {
  reasonAboutStory,
  STORY_REASONING_VERSION
} from "./story-reasoning-v2.js";

import {
  buildLibraryDrivenDirectorPrompt,
  directLibraryStory,
  LibraryDrivenDirectorError
} from "./library-driven-director.js";

export const STORY_ANALYSIS_PIPELINE_VERSION = "1.0";

export class StoryAnalysisPipelineError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "StoryAnalysisPipelineError";
    this.code = "STORY_ANALYSIS_PIPELINE_ERROR";
    this.component = "story-analysis-pipeline";
    this.retryable = false;
    this.details = details;
  }
}

function isObject(value) {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value);
}

function buildSemanticAnalysis(bundle) {
  const characters = bundle.characterContext.characters.map(character => ({
    id: character.id,
    name: character.name,
    aliases: Array.isArray(character.aliases)
      ? character.aliases
      : []
  }));

  try {
    return reasonAboutStory({
      text: bundle.story,
      language: bundle.language,
      characters
    });
  } catch (error) {
    throw new StoryAnalysisPipelineError(
      "Could not analyze the story semantically",
      {
        cause: error instanceof Error
          ? error.message
          : String(error)
      }
    );
  }
}

function compactSemanticAnalysisForPrompt(analysis) {
  return {
    ...analysis,
    // The original story is already a top-level prompt field.
    source: {
      language: analysis.source?.language ?? "auto",
      unitCount: analysis.source?.unitCount ?? analysis.events?.length ?? 0
    }
  };
}

function buildAnalysisInstructions() {
  return [
    "РЕЗУЛЬТАТ ПРЕДВАРИТЕЛЬНОГО СМЫСЛОВОГО АНАЛИЗА ПЕРЕДАН В ПОЛЕ semanticAnalysis:",
    "ОБЯЗАТЕЛЬНО УЧТИ ЭТИ ПРАВИЛА:",
    "1. Предварительный анализ является подсказкой, а не безусловной истиной.",
    "2. Сверяй каждое событие с исходным текстом истории.",
    "3. Не считай словарное распознавание доказательством мотива или причины.",
    "4. Если исполнитель действия неоднозначен, разреши неоднозначность по контексту. Если это невозможно, не выдумывай исполнителя.",
    "5. Не считай неразрешённое местоимение установленным персонажем.",
    "6. Сохраняй последовательность событий и причинно-следственные связи.",
    "7. Объединяй связанные события в цельные сцены, не теряя отдельные действия и реакции.",
    "8. Не добавляй новые события, меняющие смысл исходной истории.",
    "9. Если предварительный анализ противоречит исходному тексту, приоритет имеет исходный текст.",
    "10. Не выдавай предположение о мотивации персонажа за факт."
  ].join("\n");
}

/**
 * Создаёт полный пакет для смыслового анализа и режиссёра.
 * Не вызывает внешнюю модель и не запускает генерацию.
 */
export function buildStoryAnalysisPipelinePrompt(input = {}) {
  if (!isObject(input)) {
    throw new StoryAnalysisPipelineError(
      "input must be an object"
    );
  }

  let directorPrompt;

  try {
    directorPrompt = buildLibraryDrivenDirectorPrompt(input);
  } catch (error) {
    throw new StoryAnalysisPipelineError(
      "Could not build the director prompt",
      {
        cause: error instanceof Error
          ? error.message
          : String(error)
      }
    );
  }

  const semanticAnalysis = buildSemanticAnalysis(
    directorPrompt.bundle
  );
  const promptSemanticAnalysis = compactSemanticAnalysisForPrompt(semanticAnalysis);

  return {
    version: STORY_ANALYSIS_PIPELINE_VERSION,
    reasoningVersion: STORY_REASONING_VERSION,
    system: [
      directorPrompt.system,
      "",
      buildAnalysisInstructions()
    ].join("\n"),
    user: JSON.stringify({
      ...JSON.parse(directorPrompt.user),
      semanticAnalysis: promptSemanticAnalysis
    }, null, 2),
    responseFormat: directorPrompt.responseFormat,
    bundle: directorPrompt.bundle,
    semanticAnalysis,
    promptSemanticAnalysis
  };
}

/**
 * Выполняет смысловой анализ, передаёт его режиссёру
 * и возвращает проверенный структурированный сценарий.
 *
 * interpreter — подключаемая функция языковой модели.
 * Внешняя генерация изображений, видео и звука не запускается.
 */
export async function directStoryWithSemanticAnalysis(
  input = {},
  interpreter
) {
  if (!isObject(input)) {
    throw new StoryAnalysisPipelineError(
      "input must be an object"
    );
  }

  if (typeof interpreter !== "function") {
    throw new StoryAnalysisPipelineError(
      "A language model interpreter must be provided"
    );
  }

  const pipelinePrompt = buildStoryAnalysisPipelinePrompt(input);

  try {
    const result = await directLibraryStory(
      input,
      async directorPrompt => {
        return interpreter({
          system: [
            directorPrompt.system,
            "",
            buildAnalysisInstructions()
          ].join("\n"),

          user: JSON.stringify({
            ...JSON.parse(directorPrompt.user),
            semanticAnalysis: pipelinePrompt.promptSemanticAnalysis
          }, null, 2),

          responseFormat: directorPrompt.responseFormat
        });
      }
    );

    return {
      ...result,
      analysisPipelineVersion:
        STORY_ANALYSIS_PIPELINE_VERSION,
      semanticAnalysis: pipelinePrompt.semanticAnalysis,
      directorNotes: [
        ...result.directorNotes,
        "Выполнен предварительный смысловой анализ сюжета.",
        "Результаты анализа переданы ИИ-режиссёру.",
        "Неоднозначности предварительного анализа не считаются установленными фактами.",
        "Исходный текст остаётся главным источником смысла истории.",
        "Внешняя генерация изображений, видео и звука не запускалась."
      ]
    };
  } catch (error) {
    if (error instanceof StoryAnalysisPipelineError) {
      throw error;
    }

    throw new StoryAnalysisPipelineError(
      "The semantic analysis and directing pipeline failed",
      {
        cause: error instanceof Error
          ? error.message
          : String(error),
        directorError:
          error instanceof LibraryDrivenDirectorError
            ? error.code
            : null
      }
    );
  }
}
