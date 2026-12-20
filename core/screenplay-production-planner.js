
import {
  createScene,
  validateScene,
  SCENE_STATUSES
} from "./engine-contracts.js";
import {
  validateContinuity,
  buildShotContinuityContext
} from "./continuity-engine.js";
import { buildContinuityLedger } from "./continuity-state-ledger.js";

export const SCREENPLAY_PRODUCTION_PLANNER_VERSION = "1.0";

export class ScreenplayProductionPlannerError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "ScreenplayProductionPlannerError";
    this.code = "SCREENPLAY_PRODUCTION_PLANNER_ERROR";
    this.component = "screenplay-production-planner";
    this.retryable = false;
    this.details = details;
  }
}

function isObject(value) {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value);
}

function requireText(value, field) {
  if (typeof value !== "string" || !value.trim()) {
    throw new ScreenplayProductionPlannerError(
      `${field} must be non-empty text`,
      { field }
    );
  }
}

function requirePositiveNumber(value, field) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new ScreenplayProductionPlannerError(
      `${field} must be a positive number`,
      { field, received: value }
    );
  }
}

function requireUniqueIds(ids, field) {
  if (
    !Array.isArray(ids)
    || !ids.every(id => typeof id === "string" && id.trim())
  ) {
    throw new ScreenplayProductionPlannerError(
      `${field} must be an array of non-empty IDs`,
      { field }
    );
  }

  if (new Set(ids).size !== ids.length) {
    throw new ScreenplayProductionPlannerError(
      `${field} must not contain duplicate IDs`,
      { field }
    );
  }
}

function validateInput(input) {
  if (!isObject(input)) {
    throw new ScreenplayProductionPlannerError(
      "input must be an object"
    );
  }

  requireText(input.projectId, "projectId");

  if (!isObject(input.screenplay)) {
    throw new ScreenplayProductionPlannerError(
      "screenplay must be an object"
    );
  }

  requireUniqueIds(
    input.selectedCharacterIds,
    "selectedCharacterIds"
  );

  requireUniqueIds(
    input.screenplay.characterIds,
    "screenplay.characterIds"
  );

  const selectedIds = new Set(input.selectedCharacterIds);

  for (const id of input.screenplay.characterIds) {
    if (!selectedIds.has(id)) {
      throw new ScreenplayProductionPlannerError(
        `Screenplay references an unselected character: ${id}`,
        { characterId: id }
      );
    }
  }

  if (
    !Array.isArray(input.screenplay.scenes)
    || input.screenplay.scenes.length === 0
  ) {
    throw new ScreenplayProductionPlannerError(
      "screenplay.scenes must be a non-empty array"
    );
  }
}

function normalizeCamera(camera = {}) {
  const source = isObject(camera) ? camera : {};

  return {
    framing: source.framing ?? "medium",
    angle: source.angle ?? "eye_level",
    movement: source.movement ?? "static",
    focus: source.focus ?? "main_action",
    composition: source.composition ?? "balanced_composition"
  };
}

function getBeatDescription(beat, sceneIndex, beatIndex) {
  const description =
    typeof beat.description === "string" && beat.description.trim()
      ? beat.description.trim()
      : typeof beat.action === "string" && beat.action.trim()
        ? beat.action.trim()
        : null;

  if (!description) {
    throw new ScreenplayProductionPlannerError(
      "Every beat must have a description or action",
      {
        sceneIndex,
        beatIndex
      }
    );
  }

  return description;
}

function buildShot(beat, scene, sceneId, sequence, sceneIndex, beatIndex, previousBeat = null, ledgerEntry = null) {
  if (!isObject(beat)) {
    throw new ScreenplayProductionPlannerError(
      "Every beat must be an object",
      { sceneIndex, beatIndex }
    );
  }

  const description = getBeatDescription(
    beat,
    sceneIndex,
    beatIndex
  );

  const durationSeconds =
    beat.durationSeconds
    ?? scene.durationSeconds / scene.beats.length;

  requirePositiveNumber(
    durationSeconds,
    `scenes[${sceneIndex}].beats[${beatIndex}].durationSeconds`
  );

  const characterIds =
    beat.characterIds ?? scene.characterIds;

  requireUniqueIds(
    characterIds,
    `scenes[${sceneIndex}].beats[${beatIndex}].characterIds`
  );

  const sceneCharacterIds = new Set(scene.characterIds);

  for (const id of characterIds) {
    if (!sceneCharacterIds.has(id)) {
      throw new ScreenplayProductionPlannerError(
        `Beat references a character not assigned to its scene: ${id}`,
        {
          sceneIndex,
          beatIndex,
          characterId: id
        }
      );
    }
  }

  const shotEnvironment = {
    ...(isObject(scene.environment) ? scene.environment : {}),
    ...(isObject(beat.environment) ? beat.environment : {})
  };
  const continuityContext = buildShotContinuityContext({
    scene,
    beat,
    previousBeat
  });
  // An unannounced location change is not allowed to leak into the image prompt.
  if (continuityContext.location && !continuityContext.transitionAllowed) {
    shotEnvironment.location = continuityContext.location;
  }
  const visualPrompt = [
    `Описание сцены: ${scene.description}`,
    `Действие кадра: ${description}`,
    `Персонажи: ${characterIds.join(", ") || "не указаны"}`,
    `Окружение: ${JSON.stringify(shotEnvironment)}`,
    "Сохранять утверждённый внешний вид персонажей и непрерывность сцены.",
    "Не добавлять события, которых нет в сценарии.",
    continuityContext.prompt,
    ledgerEntry?.prompt
  ].filter(Boolean).join("\n");

  return {
    sceneId,
    sequence,
    characterIds: [...characterIds],
    shotDescription: description,
    environment: structuredClone(shotEnvironment),
    continuity: [
      ...(Array.isArray(scene.continuity) ? scene.continuity : []),
      ...(Array.isArray(beat.continuity) ? beat.continuity : [])
    ],
    continuityContext,
    stateBefore: ledgerEntry?.stateBefore ?? (isObject(beat.stateBefore) ? structuredClone(beat.stateBefore) : null),
    stateAfter: ledgerEntry?.stateAfter ?? (isObject(beat.stateAfter) ? structuredClone(beat.stateAfter) : null),
    continuityLedger: ledgerEntry ? structuredClone(ledgerEntry) : null,
    transition: isObject(beat.transition) ? structuredClone(beat.transition) : null,
    camera: normalizeCamera(beat.camera),
    durationSeconds,
    visualPrompt,
    sourceBeatId:
      typeof beat.id === "string" ? beat.id : null,
    action: beat.action ?? description,
    emotion: beat.emotion ?? null,
    dialogue: Array.isArray(beat.dialogue)
      ? beat.dialogue
      : []
  };
}

/**
 * Преобразует структурированный сценарий в производственные сцены.
 *
 * Модуль не генерирует изображения, видео или звук.
 * Он создаёт валидированные записи сцен и кадров
 * по контрактам engine-contracts.js.
 */
export function planScreenplayProduction(input = {}) {
  validateInput(input);

  const selectedIds = new Set(input.selectedCharacterIds);
  const plannedScenes = [];
  const continuityLedger = buildContinuityLedger(input.screenplay.scenes);

  for (
    let sceneIndex = 0;
    sceneIndex < input.screenplay.scenes.length;
    sceneIndex += 1
  ) {
    const sourceScene = input.screenplay.scenes[sceneIndex];

    if (!isObject(sourceScene)) {
      throw new ScreenplayProductionPlannerError(
        "Every screenplay scene must be an object",
        { sceneIndex }
      );
    }

    requireText(
      sourceScene.description,
      `scenes[${sceneIndex}].description`
    );

    const characterIds =
      sourceScene.characterIds
      ?? input.screenplay.characterIds;

    requireUniqueIds(
      characterIds,
      `scenes[${sceneIndex}].characterIds`
    );

    for (const id of characterIds) {
      if (!selectedIds.has(id)) {
        throw new ScreenplayProductionPlannerError(
          `Scene references an unselected character: ${id}`,
          { sceneIndex, characterId: id }
        );
      }
    }

    if (
      !Array.isArray(sourceScene.beats)
      || sourceScene.beats.length === 0
    ) {
      throw new ScreenplayProductionPlannerError(
        "Every screenplay scene must contain at least one beat",
        { sceneIndex }
      );
    }

    const durationSeconds =
      sourceScene.durationSeconds
      ?? sourceScene.beats.reduce(
        (total, beat) =>
          total + (
            Number.isFinite(beat?.durationSeconds)
              ? beat.durationSeconds
              : 0
          ),
        0
      );

    requirePositiveNumber(
      durationSeconds,
      `scenes[${sceneIndex}].durationSeconds`
    );

    const sceneId = `planned_scene_${sceneIndex + 1}`;

    const shots = sourceScene.beats.map(
      (beat, beatIndex) =>
        buildShot(
          beat,
          {
            ...sourceScene,
            characterIds,
            durationSeconds
          },
          sceneId,
          beatIndex + 1,
          sceneIndex,
          beatIndex,
          beatIndex > 0 ? sourceScene.beats[beatIndex - 1] : null,
          continuityLedger.scenes[sceneIndex][beatIndex]
        )
    );

    const scene = createScene({
      id: sceneId,
      projectId: input.projectId,
      sequence: sceneIndex + 1,
      description: sourceScene.description,
      characterIds,
      environment: isObject(sourceScene.environment)
        ? sourceScene.environment
        : {},
      continuity: Array.isArray(sourceScene.continuity)
        ? sourceScene.continuity
        : [],
      transition: isObject(sourceScene.transition)
        ? sourceScene.transition
        : null,
      shots,
      estimatedDurationSeconds: durationSeconds,
      status: SCENE_STATUSES.PLANNED
    });

    const validation = validateScene(scene);

    if (!validation.valid) {
      throw new ScreenplayProductionPlannerError(
        "Generated production scene failed engine validation",
        {
          sceneIndex,
          errors: validation.errors
        }
      );
    }

    plannedScenes.push(scene);
  }

  const continuityReport = validateContinuity(input.screenplay.scenes);

  const totalDurationSeconds = plannedScenes.reduce(
    (total, scene) =>
      total + scene.estimatedDurationSeconds,
    0
  );

  return {
    plannerVersion:
      SCREENPLAY_PRODUCTION_PLANNER_VERSION,

    projectId:
      input.projectId,

    sourceScreenplayTitle:
      input.screenplay.title ?? null,

    selectedCharacterIds: [
      ...input.selectedCharacterIds
    ],

    scenes: plannedScenes,
    continuityReport,
    continuityLedger,

    summary: {
      sceneCount: plannedScenes.length,
      shotCount: plannedScenes.reduce(
        (total, scene) => total + scene.shots.length,
        0
      ),
      totalDurationSeconds
    },

    productionNotes: [
      "Сценарий преобразован в производственные сцены.",
      "Каждый сценарный бит преобразован в отдельный кадр.",
      "Идентификаторы выбранных персонажей проверены.",
      "Сцены проверены контрактами движка.",
      continuityReport.valid
        ? "Проверка непрерывности: нарушений локаций не обнаружено."
        : "Проверка непрерывности обнаружила " + continuityReport.summary.issueCount + " потенциальных нарушений; требуется исправить план до генерации.",
      "Генерация изображений, видео и звука не запускалась."
    ]
  };
}
