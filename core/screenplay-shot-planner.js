
import { assertScreenplay } from "./screenplay-contracts.js";
import {
  createScene,
  SCENE_STATUSES,
  validateScene
} from "./engine-contracts.js";

export const SCREENPLAY_SHOT_PLANNER_VERSION = "1.0.0";

export class ShotPlannerError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "ShotPlannerError";
    this.code = "SHOT_PLANNER_ERROR";
    this.component = "screenplay-shot-planner";
    this.details = structuredClone(details);
  }
}

const DEFAULT_CAMERA = Object.freeze({
  framing: "medium shot",
  angle: "eye level",
  movement: "static",
  focus: "main character",
  composition: "clear cinematic composition"
});

function isObject(value) {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value);
}

function text(value, fallback = "") {
  return typeof value === "string" && value.trim()
    ? value.trim()
    : fallback;
}

function positive(value) {
  return Number.isFinite(value) && value > 0;
}

function normalizeCamera(camera = {}) {
  if (!isObject(camera)) {
    throw new ShotPlannerError("Beat camera must be an object");
  }

  return Object.fromEntries(
    Object.entries(DEFAULT_CAMERA).map(([field, fallback]) => [
      field,
      text(camera[field], fallback)
    ])
  );
}

function serializeEnvironment(environment) {
  if (!isObject(environment)) return "";

  return Object.entries(environment)
    .map(([key, value]) => {
      if (typeof value === "string") {
        return `${key}: ${value}`;
      }

      if (
        typeof value === "number"
        || typeof value === "boolean"
      ) {
        return `${key}: ${value}`;
      }

      return `${key}: ${JSON.stringify(value)}`;
    })
    .join("; ");
}

function buildDialogueText(dialogue = []) {
  return dialogue.map((line) => {
    const speaker = text(line.characterId, "unknown character");
    const words = text(line.text);

    return words ? `${speaker} says: "${words}"` : "";
  }).filter(Boolean).join(" ");
}

function buildVisualPrompt({
  scene,
  beat,
  camera,
  dialogueText
}) {
  const parts = [
    `Scene: ${text(scene.title, "Untitled scene")}.`,
    `Scene context: ${text(scene.description)}.`,
    `Action: ${text(beat.action, beat.description)}.`,
    `Characters: ${(beat.characterIds ?? []).join(", ")}.`,
    `Emotion: ${text(beat.emotion, "not specified")}.`,
    `Environment: ${serializeEnvironment({
      ...scene.environment,
      ...(beat.environment ?? {})
    })}.`,
    `Camera framing: ${camera.framing}.`,
    `Camera angle: ${camera.angle}.`,
    `Camera movement: ${camera.movement}.`,
    `Focus: ${camera.focus}.`,
    `Composition: ${camera.composition}.`
  ];

  if (dialogueText) {
    parts.push(`Dialogue: ${dialogueText}`);
  }

  return parts.filter(Boolean).join("\n");
}

function calculateShotDurations(scene) {
  const beats = scene.beats ?? [];

  if (beats.length === 0) return [];

  const explicit = beats.map((beat) =>
    positive(beat.durationSeconds)
      ? beat.durationSeconds
      : null
  );

  const knownTotal = explicit.reduce(
    (sum, duration) => sum + (duration ?? 0),
    0
  );

  const missingCount = explicit.filter(
    (duration) => duration === null
  ).length;

  if (missingCount === 0) return explicit;

  const remaining = Math.max(
    0.1 * missingCount,
    scene.durationSeconds - knownTotal
  );

  const fallbackDuration = remaining / missingCount;

  return explicit.map((duration) =>
    duration ?? fallbackDuration
  );
}

function buildShots(scene) {
  const beats = scene.beats ?? [];
  const durations = calculateShotDurations(scene);

  return beats.map((beat, index) => {
    const camera = normalizeCamera(beat.camera);
    const dialogueText = buildDialogueText(beat.dialogue);

    const shot = {
      sequence: index,
      shotDescription: [
        beat.description,
        beat.action ? `Action: ${beat.action}` : "",
        beat.emotion ? `Emotion: ${beat.emotion}` : ""
      ].filter(Boolean).join(" "),
      camera,
      durationSeconds: durations[index],
      visualPrompt: buildVisualPrompt({
        scene,
        beat,
        camera,
        dialogueText
      }),

      // Source references allow later production modules
      // to trace every shot back to its screenplay beat.
      sourceBeatId: beat.id,
      sourceBeatType: beat.type,
      characterIds: [...(beat.characterIds ?? [])],
      dialogue: structuredClone(beat.dialogue ?? []),
      ...(beat.emotion !== undefined
        ? { emotion: beat.emotion }
        : {}),
      ...(beat.action !== undefined
        ? { action: beat.action }
        : {})
    };

    return shot;
  });
}

/**
 * Converts a validated screenplay into production-ready scenes
 * containing shots that satisfy engine-contracts.js.
 *
 * This module performs deterministic structural planning.
 * It does not call external AI providers or start generation.
 *
 * @param {object} screenplay - Valid screenplay from Story Director.
 * @param {object} options - Optional planner settings.
 * @returns {object} Production plan with validated engine scenes.
 */
export function planScreenplayShots(screenplay, options = {}) {
  try {
    assertScreenplay(screenplay);
  } catch (error) {
    throw new ShotPlannerError(
      "Input screenplay failed validation",
      {
        cause: error.message,
        errors: error.errors ?? []
      }
    );
  }

  if (!isObject(options)) {
    throw new ShotPlannerError("Options must be an object");
  }

  const projectId = text(
    options.projectId,
    screenplay.projectId
  );

  const productionScenes = screenplay.scenes.map(
    (sourceScene, sceneIndex) => {
      const shots = buildShots(sourceScene);

      const estimatedDurationSeconds = shots.length
        ? shots.reduce(
            (sum, shot) => sum + shot.durationSeconds,
            0
          )
        : sourceScene.durationSeconds;

      const scene = createScene({
        projectId,
        sequence: sceneIndex,
        description: sourceScene.description,
        characterIds: sourceScene.characterIds,
        environment: structuredClone(sourceScene.environment),
        shots,
        estimatedDurationSeconds,
        status: SCENE_STATUSES.PLANNED,

        // Preserve screenplay context for later modules.
        sourceScreenplaySceneId: sourceScene.id,
        title: sourceScene.title,
        continuity: structuredClone(sourceScene.continuity),
        ...(sourceScene.transition !== undefined
          ? { transition: structuredClone(sourceScene.transition) }
          : {})
      });

      const validation = validateScene(scene);

      if (!validation.valid) {
        throw new ShotPlannerError(
          `Production scene ${sceneIndex} failed validation`,
          { errors: validation.errors }
        );
      }

      return scene;
    }
  );

  const totalShots = productionScenes.reduce(
    (sum, scene) => sum + scene.shots.length,
    0
  );

  const totalDurationSeconds = productionScenes.reduce(
    (sum, scene) => sum + scene.estimatedDurationSeconds,
    0
  );

  return {
    version: SCREENPLAY_SHOT_PLANNER_VERSION,
    projectId,
    screenplayId: screenplay.id,
    scenes: productionScenes,
    summary: {
      sceneCount: productionScenes.length,
      shotCount: totalShots,
      estimatedDurationSeconds: totalDurationSeconds
    },
    notes: [
      "Screenplay converted into production scenes and shots.",
      "Camera settings preserved or filled with defaults.",
      "Dialogue, emotions and character IDs preserved.",
      "Source screenplay scene and beat references preserved.",
      "All production scenes validated against engine contracts.",
      "No external image or video generation was started."
    ]
  };
}
