
import { randomUUID } from "node:crypto";

export const SCREENPLAY_SCHEMA_VERSION = "1.0";

export const BEAT_TYPES = Object.freeze([
  "action",
  "dialogue",
  "reaction",
  "transition",
  "description"
]);

export const EMOTIONS = Object.freeze([
  "neutral",
  "happy",
  "sad",
  "angry",
  "afraid",
  "surprised",
  "disgusted",
  "curious",
  "embarrassed",
  "confident",
  "confused"
]);

export const CONTINUITY_TYPES = Object.freeze([
  "character_position",
  "character_appearance",
  "character_emotion",
  "character_action",
  "environment",
  "object_state",
  "time",
  "lighting"
]);

const CAMERA_FIELDS = Object.freeze([
  "framing",
  "angle",
  "movement",
  "focus",
  "composition"
]);

export class ScreenplayValidationError extends Error {
  constructor(errors) {
    super(`Invalid screenplay: ${errors.join("; ")}`);
    this.name = "ScreenplayValidationError";
    this.code = "SCREENPLAY_VALIDATION_ERROR";
    this.errors = [...errors];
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

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

function checkJson(value, path, errors, ancestors = new Set()) {
  if (
    value === null
    || typeof value === "string"
    || typeof value === "boolean"
  ) {
    return;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      errors.push(`${path} must contain finite numbers`);
    }
    return;
  }

  if (!Array.isArray(value) && !isObject(value)) {
    errors.push(`${path} is not JSON-compatible`);
    return;
  }

  if (ancestors.has(value)) {
    errors.push(`${path} contains a circular reference`);
    return;
  }

  ancestors.add(value);

  const entries = Array.isArray(value)
    ? Array.from(value, (item, index) => [
        `${path}[${index}]`,
        item
      ])
    : Object.entries(value).map(([key, item]) => [
        `${path}.${key}`,
        item
      ]);

  for (const [childPath, item] of entries) {
    checkJson(item, childPath, errors, ancestors);
  }

  ancestors.delete(value);
}

function checkIdArray(value, path, errors) {
  if (
    !Array.isArray(value)
    || !value.every(isText)
  ) {
    errors.push(`${path} must be an array of non-empty IDs`);
    return;
  }

  if (new Set(value).size !== value.length) {
    errors.push(`${path} must not contain duplicate IDs`);
  }
}

function checkSequence(value, path, errors) {
  if (!Number.isInteger(value) || value < 1) {
    errors.push(`${path} must be a positive integer`);
  }
}

function checkDuration(value, path, errors) {
  if (!isPositive(value)) {
    errors.push(`${path} must be a positive number`);
  }
}

function validateCamera(camera, errors, path) {
  if (!isObject(camera)) {
    errors.push(`${path} must be an object`);
    return;
  }

  for (const field of CAMERA_FIELDS) {
    if (
      camera[field] !== undefined
      && typeof camera[field] !== "string"
    ) {
      errors.push(`${path}.${field} must be a string`);
    }
  }
}

function validateDialogue(dialogue, errors, path) {
  if (!isObject(dialogue)) {
    errors.push(`${path} must be an object`);
    return;
  }

  if (!isText(dialogue.characterId)) {
    errors.push(`${path}.characterId must be a non-empty ID`);
  }

  if (!isText(dialogue.text)) {
    errors.push(`${path}.text must be non-empty`);
  }

  if (
    dialogue.emotion !== undefined
    && !EMOTIONS.includes(dialogue.emotion)
  ) {
    errors.push(`${path}.emotion is not supported`);
  }

  if (
    dialogue.delivery !== undefined
    && !isText(dialogue.delivery)
  ) {
    errors.push(`${path}.delivery must be non-empty text`);
  }

  if (
    dialogue.voiceProfile !== undefined
    && !isObject(dialogue.voiceProfile)
  ) {
    errors.push(`${path}.voiceProfile must be an object`);
  }
}

function validateBeat(beat, errors, path) {
  if (!isObject(beat)) {
    errors.push(`${path} must be an object`);
    return;
  }

  if (!isText(beat.id)) {
    errors.push(`${path}.id must be non-empty`);
  }

  checkSequence(beat.sequence, `${path}.sequence`, errors);

  if (!BEAT_TYPES.includes(beat.type)) {
    errors.push(`${path}.type is not supported`);
  }

  if (!isText(beat.description)) {
    errors.push(`${path}.description must be non-empty`);
  }

  checkIdArray(
    beat.characterIds,
    `${path}.characterIds`,
    errors
  );

  if (!Array.isArray(beat.dialogue)) {
    errors.push(`${path}.dialogue must be an array`);
  } else {
    beat.dialogue.forEach((item, index) => {
      validateDialogue(
        item,
        errors,
        `${path}.dialogue[${index}]`
      );
    });
  }

  if (
    beat.emotion !== undefined
    && !EMOTIONS.includes(beat.emotion)
  ) {
    errors.push(`${path}.emotion is not supported`);
  }

  if (
    beat.durationSeconds !== undefined
    && !isPositive(beat.durationSeconds)
  ) {
    errors.push(`${path}.durationSeconds must be positive`);
  }

  if (
    beat.action !== undefined
    && !isText(beat.action)
  ) {
    errors.push(`${path}.action must be non-empty text`);
  }

  if (
    beat.environment !== undefined
    && !isObject(beat.environment)
  ) {
    errors.push(`${path}.environment must be an object`);
  }

  if (beat.camera !== undefined) {
    validateCamera(beat.camera, errors, `${path}.camera`);
  }
}

function validateContinuity(record, errors, path) {
  if (!isObject(record)) {
    errors.push(`${path} must be an object`);
    return;
  }

  if (!CONTINUITY_TYPES.includes(record.type)) {
    errors.push(`${path}.type is not supported`);
  }

  if (!isText(record.description)) {
    errors.push(`${path}.description must be non-empty`);
  }

  if (
    record.characterId !== undefined
    && !isText(record.characterId)
  ) {
    errors.push(`${path}.characterId must be non-empty`);
  }

  if (
    record.objectId !== undefined
    && !isText(record.objectId)
  ) {
    errors.push(`${path}.objectId must be non-empty`);
  }

  if (
    record.value === undefined
    || (
      typeof record.value === "string"
      && !record.value.trim()
    )
  ) {
    errors.push(`${path}.value must be provided`);
  }
}

export function validateScreenplay(screenplay) {
  if (!isObject(screenplay)) {
    return {
      valid: false,
      errors: ["screenplay must be an object"]
    };
  }

  const errors = [];

  checkJson(screenplay, "screenplay", errors);

  if (!isText(screenplay.id)) {
    errors.push("id must be non-empty");
  }

  if (screenplay.schemaVersion !== SCREENPLAY_SCHEMA_VERSION) {
    errors.push(
      `schemaVersion must be "${SCREENPLAY_SCHEMA_VERSION}"`
    );
  }

  if (!isText(screenplay.projectId)) {
    errors.push("projectId must be non-empty");
  }

  if (!isText(screenplay.title)) {
    errors.push("title must be non-empty");
  }

  if (!isText(screenplay.language)) {
    errors.push("language must be non-empty");
  }

  if (!isText(screenplay.logline)) {
    errors.push("logline must be non-empty");
  }

  if (!Array.isArray(screenplay.characterIds)) {
    errors.push("characterIds must be an array");
  } else {
    checkIdArray(
      screenplay.characterIds,
      "characterIds",
      errors
    );
  }

  if (!Array.isArray(screenplay.scenes)) {
    errors.push("scenes must be an array");
  } else {
    const sceneIds = new Set();

    screenplay.scenes.forEach((scene, index) => {
      const path = `scenes[${index}]`;

      if (!isObject(scene)) {
        errors.push(`${path} must be an object`);
        return;
      }

      if (!isText(scene.id)) {
        errors.push(`${path}.id must be non-empty`);
      }

      if (sceneIds.has(scene.id)) {
        errors.push(`${path}.id is duplicated`);
      }
      sceneIds.add(scene.id);

      checkSequence(scene.sequence, `${path}.sequence`, errors);

      if (!isText(scene.title)) {
        errors.push(`${path}.title must be non-empty`);
      }

      if (!isText(scene.description)) {
        errors.push(`${path}.description must be non-empty`);
      }

      checkIdArray(
        scene.characterIds,
        `${path}.characterIds`,
        errors
      );

      checkDuration(
        scene.durationSeconds,
        `${path}.durationSeconds`,
        errors
      );

      if (!Array.isArray(scene.beats)) {
        errors.push(`${path}.beats must be an array`);
      } else {
        scene.beats.forEach((beat, beatIndex) => {
          validateBeat(
            beat,
            errors,
            `${path}.beats[${beatIndex}]`
          );
        });
      }

      if (!isObject(scene.environment)) {
        errors.push(`${path}.environment must be an object`);
      }

      if (!Array.isArray(scene.continuity)) {
        errors.push(`${path}.continuity must be an array`);
      } else {
        scene.continuity.forEach((item, itemIndex) => {
          validateContinuity(
            item,
            errors,
            `${path}.continuity[${itemIndex}]`
          );
        });
      }

      if (
        scene.transition !== undefined
        && !isObject(scene.transition)
      ) {
        errors.push(`${path}.transition must be an object`);
      }
    });
  }

  if (
    screenplay.targetDurationSeconds !== undefined
    && !isPositive(screenplay.targetDurationSeconds)
  ) {
    errors.push("targetDurationSeconds must be positive");
  }

  if (
    screenplay.metadata !== undefined
    && !isObject(screenplay.metadata)
  ) {
    errors.push("metadata must be an object");
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

export function assertScreenplay(screenplay) {
  const result = validateScreenplay(screenplay);

  if (!result.valid) {
    throw new ScreenplayValidationError(result.errors);
  }

  return screenplay;
}

export function createScreenplay(input = {}) {
  if (!isObject(input)) {
    throw new ScreenplayValidationError([
      "input must be an object"
    ]);
  }

  const screenplay = {
    id: `screenplay_${randomUUID()}`,
    schemaVersion: SCREENPLAY_SCHEMA_VERSION,
    projectId: input.projectId,
    title: input.title,
    language: input.language ?? "ru",
    logline: input.logline,
    characterIds: input.characterIds ?? [],
    scenes: input.scenes ?? [],
    ...(input.targetDurationSeconds !== undefined
      ? { targetDurationSeconds: input.targetDurationSeconds }
      : {}),
    metadata: input.metadata ?? {}
  };

  return structuredClone(assertScreenplay(screenplay));
}

export function createSceneRecord(input = {}) {
  if (!isObject(input)) {
    throw new ScreenplayValidationError([
      "scene input must be an object"
    ]);
  }

  return {
    id: input.id ?? `screenplay_scene_${randomUUID()}`,
    sequence: input.sequence,
    title: input.title,
    description: input.description,
    characterIds: input.characterIds ?? [],
    durationSeconds: input.durationSeconds,
    beats: input.beats ?? [],
    environment: input.environment ?? {},
    continuity: input.continuity ?? [],
    ...(input.transition !== undefined
      ? { transition: input.transition }
      : {})
  };
}

export function createBeat(input = {}) {
  if (!isObject(input)) {
    throw new ScreenplayValidationError([
      "beat input must be an object"
    ]);
  }

  return {
    id: input.id ?? `beat_${randomUUID()}`,
    sequence: input.sequence,
    type: input.type,
    description: input.description,
    characterIds: input.characterIds ?? [],
    dialogue: input.dialogue ?? [],
    ...(input.action !== undefined
      ? { action: input.action }
      : {}),
    ...(input.emotion !== undefined
      ? { emotion: input.emotion }
      : {}),
    ...(input.durationSeconds !== undefined
      ? { durationSeconds: input.durationSeconds }
      : {}),
    ...(input.environment !== undefined
      ? { environment: input.environment }
      : {}),
    ...(input.camera !== undefined
      ? { camera: structuredClone(input.camera) }
      : {})
  };
}

export function createContinuityRecord(input = {}) {
  if (!isObject(input)) {
    throw new ScreenplayValidationError([
      "continuity input must be an object"
    ]);
  }

  return {
    type: input.type,
    description: input.description,
    value: input.value,
    ...(input.characterId !== undefined
      ? { characterId: input.characterId }
      : {}),
    ...(input.objectId !== undefined
      ? { objectId: input.objectId }
      : {})
  };
}
