
// KinoMaster AI 2.0 — AI Director
// Provider-neutral planning, validation and scene construction.
// No paid provider, GPU, rigging or legacy animation dependencies.

import { randomUUID } from "node:crypto";
import {
  ENGINE_SCHEMA_VERSION,
  EngineValidationError,
  assertCharacter,
  createScene
} from "./engine-contracts.js";

export const DIRECTOR_SCHEMA_VERSION = "1.0";

const CHARACTER_ORIGINS = new Set([
  "existing",
  "text_created",
  "photo_human",
  "photo_animal"
]);

const CAMERA_FIELDS = [
  "framing",
  "angle",
  "movement",
  "focus",
  "composition"
];

export class DirectorValidationError extends Error {
  constructor(errors, code = "DIRECTOR_VALIDATION_ERROR") {
    super(errors.join("; "));
    this.name = "DirectorValidationError";
    this.code = code;
    this.component = "ai-director";
    this.retryable = false;
    this.details = { errors: [...errors] };
  }
}

function isObject(value) {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null);
}

function isText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isPositive(value) {
  return Number.isFinite(value) && value > 0;
}

function clone(value) {
  return structuredClone(value);
}

function uniqueStrings(value) {
  return Array.isArray(value) &&
    value.every(isText) &&
    new Set(value).size === value.length;
}

function checkJson(value, path, errors, ancestors = new Set()) {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) return;

  if (typeof value === "number") {
    if (!Number.isFinite(value)) errors.push(`${path} must be finite`);
    return;
  }

  if (!Array.isArray(value) && !isObject(value)) {
    errors.push(`${path} must contain JSON-compatible data`);
    return;
  }

  if (ancestors.has(value)) {
    errors.push(`${path} contains a circular reference`);
    return;
  }

  ancestors.add(value);

  const entries = Array.isArray(value)
    ? value.map((item, index) => [`${path}[${index}]`, item])
    : Object.entries(value).map(([key, item]) => [`${path}.${key}`, item]);

  for (const [childPath, item] of entries) {
    checkJson(item, childPath, errors, ancestors);
  }

  ancestors.delete(value);
}

function identityDescription(character) {
  const visual = character.visualIdentity;
  const parts = [
    character.name,
    visual.appearanceDescription,
    visual.bodyType,
    visual.faceDescription,
    visual.clothing?.join(", "),
    visual.colors?.join(", "),
    visual.distinctiveFeatures?.join(", "),
    visual.visualStyle
  ];

  return parts.filter(isText).join("; ");
}

function validateCharacterProfiles(characters, errors) {
  if (!Array.isArray(characters) || characters.length === 0) {
    errors.push("characters must be a non-empty array");
    return;
  }

  const ids = new Set();

  characters.forEach((profile, index) => {
    if (!isObject(profile) || !isObject(profile.character)) {
      errors.push(`characters[${index}] must contain a character object`);
      return;
    }

    try {
      assertCharacter(profile.character);
    } catch (error) {
      errors.push(`characters[${index}]: ${error.message}`);
      return;
    }

    const id = profile.character.id;

    if (ids.has(id)) errors.push(`duplicate character ID: ${id}`);
    ids.add(id);

    if (!CHARACTER_ORIGINS.has(profile.origin)) {
      errors.push(`characters[${index}].origin is unsupported`);
    }

    if (
      profile.referenceAssetIds !== undefined &&
      !uniqueStrings(profile.referenceAssetIds)
    ) {
      errors.push(`characters[${index}].referenceAssetIds must be unique string IDs`);
    }
  });
}

export function validateDirectorRequest(request) {
  const errors = [];

  if (!isObject(request)) {
    return { valid: false, errors: ["request must be an object"] };
  }

  checkJson(request, "request", errors);

  if (!isText(request.originalPrompt)) {
    errors.push("originalPrompt must be a non-empty string");
  }

  if (!isText(request.language)) {
    errors.push("language must be a non-empty string");
  }

  if (!uniqueStrings(request.selectedCharacterIds)) {
    errors.push("selectedCharacterIds must contain unique string IDs");
  }

  validateCharacterProfiles(request.characters, errors);

  if (Array.isArray(request.characters) &&
      Array.isArray(request.selectedCharacterIds)) {
    const profileIds = request.characters
      .filter((item) => isObject(item) && isObject(item.character))
      .map((item) => item.character.id);

    if (profileIds.length !== request.selectedCharacterIds.length ||
        profileIds.some((id) => !request.selectedCharacterIds.includes(id))) {
      errors.push("character profiles must match selectedCharacterIds exactly");
    }
  }

  if (request.preferences !== undefined && !isObject(request.preferences)) {
    errors.push("preferences must be an object");
  }

  return { valid: errors.length === 0, errors };
}

export function assertDirectorRequest(request) {
  const result = validateDirectorRequest(request);
  if (!result.valid) throw new DirectorValidationError(result.errors);
  return request;
}

// Input characters are already-created character cards.
// Photo-derived people and animals arrive here only after
// Character Creation & Stylization has created their persistent identity.
export function createDirectorRequest(input) {
  if (!isObject(input)) {
    throw new DirectorValidationError(["input must be an object"]);
  }

  const characters = Array.isArray(input.characters)
    ? input.characters.map((profile) => ({
        character: clone(profile.character),
        origin: profile.origin ?? "existing",
        referenceAssetIds: [...(profile.referenceAssetIds ?? [])],
        identityPolicy: "preserve_stylized_character",
        stylizationStage: "character_creation_and_stylization"
      }))
    : input.characters;

  const request = {
    schemaVersion: DIRECTOR_SCHEMA_VERSION,
    engineSchemaVersion: ENGINE_SCHEMA_VERSION,
    projectId: input.projectId ?? null,
    originalPrompt: input.originalPrompt,
    language: input.language ?? "ru",
    selectedCharacterIds: input.selectedCharacterIds ??
      characters?.map((profile) => profile.character.id),
    characters,
    preferences: clone(input.preferences ?? {})
  };

  assertDirectorRequest(request);
  return clone(request);
}

function validateAction(action, index, allowedIds, errors) {
  const path = `scenes action ${index}`;

  if (!isObject(action)) {
    errors.push(`${path} must be an object`);
    return;
  }

  if (!allowedIds.has(action.characterId)) {
    errors.push(`${path} references an unselected character`);
  }

  if (!isText(action.description)) {
    errors.push(`${path}.description is required`);
  }

  if (!Number.isFinite(action.startTime) || action.startTime < 0) {
    errors.push(`${path}.startTime must be non-negative`);
  }

  if (!isPositive(action.durationSeconds)) {
    errors.push(`${path}.durationSeconds must be positive`);
  }

  if (action.intensity !== undefined &&
      (!Number.isFinite(action.intensity) ||
       action.intensity < 0 || action.intensity > 1)) {
    errors.push(`${path}.intensity must be between 0 and 1`);
  }

  if (action.interactionTargets !== undefined &&
      !uniqueStrings(action.interactionTargets)) {
    errors.push(`${path}.interactionTargets must be unique string IDs`);
  }
}

function validateDialogue(line, index, allowedIds, errors) {
  const path = `dialogue ${index}`;

  if (!isObject(line)) {
    errors.push(`${path} must be an object`);
    return;
  }

  if (!allowedIds.has(line.characterId)) {
    errors.push(`${path} references an unselected character`);
  }

  if (!isText(line.text)) errors.push(`${path}.text is required`);
}

function validateShotDraft(shot, index, errors) {
  const path = `shots[${index}]`;

  if (!isObject(shot)) {
    errors.push(`${path} must be an object`);
    return;
  }

  if (!isText(shot.shotDescription)) {
    errors.push(`${path}.shotDescription is required`);
  }

  if (!isPositive(shot.durationSeconds)) {
    errors.push(`${path}.durationSeconds must be positive`);
  }

  if (!isText(shot.visualPrompt)) {
    errors.push(`${path}.visualPrompt is required`);
  }

  if (!isObject(shot.camera)) {
    errors.push(`${path}.camera must be an object`);
    return;
  }

  for (const field of CAMERA_FIELDS) {
    if (!isText(shot.camera[field])) {
      errors.push(`${path}.camera.${field} is required`);
    }
  }
}

export function validateDirectorDraft(draft, request) {
  const errors = [];

  if (!isObject(draft)) {
    return { valid: false, errors: ["draft must be an object"] };
  }

  checkJson(draft, "draft", errors);

  if (!isText(draft.title)) errors.push("title is required");
  if (!isText(draft.summary)) errors.push("summary is required");

  if (!Array.isArray(draft.scenes) || draft.scenes.length === 0) {
    errors.push("draft must contain at least one scene");
    return { valid: false, errors };
  }

  const allowedIds = new Set(request.selectedCharacterIds);

  draft.scenes.forEach((scene, index) => {
    const path = `scenes[${index}]`;

    if (!isObject(scene)) {
      errors.push(`${path} must be an object`);
      return;
    }

    if (!isText(scene.description)) {
      errors.push(`${path}.description is required`);
    }

    if (!isText(scene.location)) {
      errors.push(`${path}.location is required`);
    }

    if (!Array.isArray(scene.participatingCharacterIds) ||
        !uniqueStrings(scene.participatingCharacterIds)) {
      errors.push(`${path}.participatingCharacterIds must be unique IDs`);
    } else {
      for (const id of scene.participatingCharacterIds) {
        if (!allowedIds.has(id)) {
          errors.push(`${path} references an unselected character: ${id}`);
        }
      }
    }

    if (!isPositive(scene.estimatedDurationSeconds)) {
      errors.push(`${path}.estimatedDurationSeconds must be positive`);
    }

    if (!Array.isArray(scene.actions)) {
      errors.push(`${path}.actions must be an array`);
    } else {
      scene.actions.forEach((action, i) =>
        validateAction(action, `${index}.${i}`, allowedIds, errors));
    }

    if (!Array.isArray(scene.dialogue)) {
      errors.push(`${path}.dialogue must be an array`);
    } else {
      scene.dialogue.forEach((line, i) =>
        validateDialogue(line, `${index}.${i}`, allowedIds, errors));
    }

    if (!isObject(scene.emotionalContext)) {
      errors.push(`${path}.emotionalContext must be an object`);
    }

    if (!isObject(scene.environment)) {
      errors.push(`${path}.environment must be an object`);
    }

    if (!Array.isArray(scene.shots) || scene.shots.length === 0) {
      errors.push(`${path} must contain at least one shot`);
    } else {
      scene.shots.forEach((shot, i) =>
        validateShotDraft(shot, i, errors));
    }
  });

  return { valid: errors.length === 0, errors };
}

export function assertDirectorDraft(draft, request) {
  const result = validateDirectorDraft(draft, request);
  if (!result.valid) throw new DirectorValidationError(result.errors);
  return draft;
}

function buildCharacterIdentityMap(request) {
  return new Map(request.characters.map((profile) => [
    profile.character.id,
    {
      description: identityDescription(profile.character),
      origin: profile.origin,
      referenceAssetIds: [...profile.referenceAssetIds],
      identityPolicy: "preserve_stylized_character",
      visualStyle: profile.character.visualIdentity.visualStyle
    }
  ]));
}

function buildVisualPrompt(shot, characterIds, identityMap) {
  const identities = characterIds.map((id) => {
    const identity = identityMap.get(id);
    return identity
      ? `${id}: ${identity.description}`
      : id;
  });

  return [
    shot.visualPrompt,
    identities.length
      ? `Preserve these established character identities: ${identities.join(" | ")}.`
      : "",
    "Keep each character's face, body type, clothing, distinctive features and visual style consistent.",
    "Use the existing stylized character references; do not recreate the source photograph or create duplicate characters."
  ].filter(Boolean).join(" ");
}

// Converts a validated director draft into the engine's scene contracts.
// The original prompt is kept unchanged.
export function createDirectorPlan({ request, draft }) {
  assertDirectorRequest(request);
  assertDirectorDraft(draft, request);

  const identityMap = buildCharacterIdentityMap(request);

  const scenes = draft.scenes.map((source, index) => {
    const shots = source.shots.map((shot, shotIndex) => ({
      sequence: shotIndex + 1,
      shotDescription: shot.shotDescription,
      camera: clone(shot.camera),
      durationSeconds: shot.durationSeconds,
      visualPrompt: buildVisualPrompt(
        shot,
        source.participatingCharacterIds,
        identityMap
      )
    }));

    return createScene({
      projectId: request.projectId ?? "pending_project",
      sequence: index + 1,
      description: source.description,
      characterIds: [...source.participatingCharacterIds],
      environment: clone(source.environment),
      shots,
      estimatedDurationSeconds: source.estimatedDurationSeconds,
      actions: clone(source.actions),
      dialogue: clone(source.dialogue),
      emotionalContext: clone(source.emotionalContext),
      location: source.location,
      continuityReferences: source.participatingCharacterIds.map((id) => ({
        characterId: id,
        identityPolicy: "preserve_stylized_character",
        referenceAssetIds: identityMap.get(id).referenceAssetIds
      }))
    });
  });

  const screenplay = {
    id: `screenplay_${randomUUID()}`,
    projectId: request.projectId ?? "pending_project",
    title: draft.title,
    summary: draft.summary,
    originalPrompt: request.originalPrompt,
    language: request.language,
    scenes: draft.scenes.map((scene, index) => ({
      id: `screenplay_scene_${randomUUID()}`,
      sequence: index + 1,
      description: scene.description,
      location: scene.location,
      participatingCharacterIds: [...scene.participatingCharacterIds],
      actions: clone(scene.actions),
      dialogue: clone(scene.dialogue),
      emotionalContext: clone(scene.emotionalContext),
      estimatedDurationSeconds: scene.estimatedDurationSeconds
    })),
    createdAt: new Date().toISOString()
  };

  return {
    schemaVersion: DIRECTOR_SCHEMA_VERSION,
    engineSchemaVersion: ENGINE_SCHEMA_VERSION,
    projectId: request.projectId,
    originalPrompt: request.originalPrompt,
    screenplay,
    scenes,
    characterIdentityPolicies: [...identityMap.entries()].map(
      ([characterId, identity]) => ({
        characterId,
        origin: identity.origin,
        referenceAssetIds: identity.referenceAssetIds,
        identityPolicy: identity.identityPolicy,
        visualStyle: identity.visualStyle
      })
    ),
    status: "planned"
  };
}

// A real language-model adapter can be injected later on the server.
// No adapter means an explicit error, never a fake "AI-generated" result.
export async function runDirector(request, { planner } = {}) {
  assertDirectorRequest(request);

  if (typeof planner !== "function") {
    throw new DirectorValidationError(
      ["No language-model planner is configured. Supply a server-side planner adapter."],
      "DIRECTOR_PLANNER_NOT_CONFIGURED"
    );
  }

  const draft = await planner(clone(request));
  return createDirectorPlan({ request, draft });
}
