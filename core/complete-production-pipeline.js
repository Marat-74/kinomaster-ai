
import {
  createNarrativeProduction
} from "./narrative-production-pipeline.js";

import {
  planScreenplayProduction
} from "./screenplay-production-planner.js";

export const COMPLETE_PRODUCTION_PIPELINE_VERSION = "1.0";

export class CompleteProductionPipelineError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "CompleteProductionPipelineError";
    this.code = "COMPLETE_PRODUCTION_PIPELINE_ERROR";
    this.component = "complete-production-pipeline";
    this.retryable = false;
    this.details = details;
  }
}

function isObject(value) {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value);
}

/**
 * Соединяет результат повествовательного конвейера
 * с производственным планировщиком.
 *
 * Никакая генерация изображений, видео или звука
 * этим модулем не запускается.
 */
export function buildCompleteProductionPlan(
  narrativeProduction,
  options = {}
) {
  if (!isObject(narrativeProduction)) {
    throw new CompleteProductionPipelineError(
      "narrativeProduction must be an object"
    );
  }

  if (!isObject(narrativeProduction.screenplay)) {
    throw new CompleteProductionPipelineError(
      "Narrative production does not contain a screenplay"
    );
  }

  const selectedCharacterIds =
    options.selectedCharacterIds;

  if (
    !Array.isArray(selectedCharacterIds)
    || selectedCharacterIds.length === 0
  ) {
    throw new CompleteProductionPipelineError(
      "selectedCharacterIds must be a non-empty array"
    );
  }

  const projectId =
    options.projectId
    ?? narrativeProduction.project?.id
    ?? narrativeProduction.projectId;

  if (typeof projectId !== "string" || !projectId.trim()) {
    throw new CompleteProductionPipelineError(
      "A projectId is required to build the production plan",
      {
        expected: [
          "options.projectId",
          "narrativeProduction.project.id",
          "narrativeProduction.projectId"
        ]
      }
    );
  }

  const screenplay = {
    ...narrativeProduction.screenplay,

    characterIds:
      narrativeProduction.screenplay.characterIds
      ?? selectedCharacterIds
  };

  let productionPlan;

  try {
    productionPlan = planScreenplayProduction({
      projectId,
      selectedCharacterIds,
      screenplay
    });
  } catch (error) {
    throw new CompleteProductionPipelineError(
      "Could not build the production plan",
      {
        stage: "production-planning",
        cause: {
          name: error?.name ?? typeof error,
          message: error instanceof Error
            ? error.message
            : String(error),
          code: error?.code ?? null,
          details: error?.details ?? null
        }
      }
    );
  }

  return {
    pipelineVersion:
      COMPLETE_PRODUCTION_PIPELINE_VERSION,

    projectId,

    narrativeProduction,

    productionPlan,

    summary: {
      sceneCount:
        productionPlan.summary.sceneCount,

      shotCount:
        productionPlan.summary.shotCount,

      totalDurationSeconds:
        productionPlan.summary.totalDurationSeconds,

      selectedCharacterCount:
        selectedCharacterIds.length
    },

    productionNotes: [
      "Повествовательный конвейер завершил подготовку сценария.",
      "Сценарий передан производственному планировщику.",
      "Производственные сцены и кадры созданы.",
      "Идентификаторы выбранных персонажей сохранены.",
      "Генерация изображений, видео и звука не запускалась."
    ]
  };
}

/**
 * Полный путь:
 * история → анализ → сценарий → производственные сцены и кадры.
 *
 * Для языкового анализа требуются подключённые interpreter-функции.
 */
export async function createCompleteProduction(
  input = {},
  interpreters = {}
) {
  if (!isObject(input)) {
    throw new CompleteProductionPipelineError(
      "input must be an object"
    );
  }

  let narrativeProduction;

  try {
    narrativeProduction = await createNarrativeProduction(
      input,
      interpreters
    );
  } catch (error) {
    throw new CompleteProductionPipelineError(
      "Narrative production stage failed",
      {
        stage: "narrative-production",
        cause: {
          name: error?.name ?? typeof error,
          message: error instanceof Error
            ? error.message
            : String(error),
          code: error?.code ?? null,
          details: error?.details ?? null
        }
      }
    );
  }

  return buildCompleteProductionPlan(
    narrativeProduction,
    {
      projectId:
        input.projectId
        ?? input.project?.id
        ?? narrativeProduction.project?.id
        ?? narrativeProduction.projectId,

      selectedCharacterIds:
        input.selectedCharacterIds
    }
  );
}
