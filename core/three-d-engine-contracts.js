import { randomUUID } from "node:crypto";

export const THREE_D_SCHEMA_VERSION = "1.0.0";

export const CHARACTER_BODY_TYPES = Object.freeze([
  "humanoid", "bird", "quadruped", "aquatic", "serpentine",
  "insectoid", "fantasy_creature", "object", "custom"
]);

export const MODEL_FORMATS = Object.freeze(["glb", "gltf", "fbx", "usd"]);
export const RIGGING_STATUSES = Object.freeze([
  "unrigged", "queued", "processing", "ready", "failed"
]);
export const MOTION_STATUSES = Object.freeze([
  "planned", "queued", "generating", "ready", "failed"
]);
export const RENDER_STATUSES = Object.freeze([
  "planned", "queued", "rendering", "completed", "failed"
]);

export class ThreeDEngineValidationError extends Error {
  constructor(recordType, errors) {
    super(`Invalid ${recordType}: ${errors.join("; ")}`);
    this.name = "ThreeDEngineValidationError";
    this.code = "THREE_D_VALIDATION_ERROR";
    this.component = "three-d-engine-contracts";
    this.retryable = false;
    this.details = { recordType, errors: [...errors] };
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function isText(value) { return typeof value === "string" && value.trim().length > 0; }
function isFiniteNumber(value) { return typeof value === "number" && Number.isFinite(value); }
function checkJson(value, path, errors, ancestors = new Set()) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) errors.push(`${path} must be finite`);
    return;
  }
  if (!Array.isArray(value) && !isObject(value)) {
    errors.push(`${path} must contain JSON-compatible data`);
    return;
  }
  if (ancestors.has(value)) { errors.push(`${path} contains a cycle`); return; }
  ancestors.add(value);
  const entries = Array.isArray(value)
    ? Array.from(value, (item, index) => [`${path}[${index}]`, item])
    : Object.entries(value).map(([key, item]) => [`${path}.${key}`, item]);
  for (const [childPath, item] of entries) checkJson(item, childPath, errors, ancestors);
  ancestors.delete(value);
}
function baseErrors(record, type) {
  if (!isObject(record)) return ["record must be a plain object"];
  const errors = [];
  checkJson(record, "record", errors);
  if (!isText(record.id)) errors.push("id must be a non-empty string");
  if (record.schemaVersion !== THREE_D_SCHEMA_VERSION) errors.push(`schemaVersion must be "${THREE_D_SCHEMA_VERSION}"`);
  return errors;
}
function finish(type, record, validator) {
  const result = validator(record);
  if (!result.valid) throw new ThreeDEngineValidationError(type, result.errors);
  return structuredClone(record);
}
function makeRecord(prefix, fields) {
  if (!isObject(fields)) throw new ThreeDEngineValidationError("input", ["input must be a plain object"]);
  const { id = `${prefix}_${randomUUID()}`, schemaVersion = THREE_D_SCHEMA_VERSION, ...rest } = fields;
  return { id, schemaVersion, ...rest };
}
function enumValue(value, allowed, field, errors) {
  if (!allowed.includes(value)) errors.push(`${field} must be one of: ${allowed.join(", ")}`);
}
function text(value, field, errors) { if (!isText(value)) errors.push(`${field} must be a non-empty string`); }
function number(value, field, errors, min = 0) {
  if (!isFiniteNumber(value) || value < min) errors.push(`${field} must be a number >= ${min}`);
}
function uniqueTextArray(value, field, errors, allowEmpty = true) {
  if (!Array.isArray(value) || !value.every(isText)) {
    errors.push(`${field} must be an array of non-empty strings`);
    return;
  }
  if (!allowEmpty && value.length === 0) errors.push(`${field} must not be empty`);
  if (new Set(value).size !== value.length) errors.push(`${field} must not contain duplicates`);
}

export function validate3DCharacterAsset(record) {
  const errors = baseErrors(record, "3D character asset");
  if (!isObject(record)) return { valid: false, errors };
  text(record.characterId, "characterId", errors);
  text(record.name, "name", errors);
  enumValue(record.bodyType, CHARACTER_BODY_TYPES, "bodyType", errors);
  enumValue(record.modelFormat, MODEL_FORMATS, "modelFormat", errors);
  text(record.assetUri, "assetUri", errors);
  if (record.dimension !== 3) errors.push("dimension must be 3; 2D puppet assets are not accepted");
  enumValue(record.riggingStatus, RIGGING_STATUSES, "riggingStatus", errors);
  if (!isObject(record.identity)) errors.push("identity must be an object containing persistent visual identity");
  if (!isObject(record.provenance)) errors.push("provenance must record asset origin and licence");
  else {
    text(record.provenance.origin, "provenance.origin", errors);
    text(record.provenance.license, "provenance.license", errors);
  }
  if (record.riggingStatus === "ready") {
    if (!isObject(record.skeleton)) errors.push("ready rig requires a skeleton");
    else {
      text(record.skeleton.profileId, "skeleton.profileId", errors);
      if (!Array.isArray(record.skeleton.joints) || record.skeleton.joints.length === 0) {
        errors.push("ready rig requires at least one joint");
      } else {
        const names = record.skeleton.joints.map(joint => joint?.name);
        if (!names.every(isText)) errors.push("every skeleton joint requires a name");
        if (new Set(names).size !== names.length) errors.push("skeleton joint names must be unique");
        const known = new Set(names);
        for (const joint of record.skeleton.joints) {
          if (joint?.parent && !known.has(joint.parent)) errors.push(`unknown parent joint: ${joint.parent}`);
        }
      }
    }
  }
  return { valid: errors.length === 0, errors };
}
export function create3DCharacterAsset(input = {}) {
  const record = makeRecord("character3d", {
    dimension: 3,
    riggingStatus: "unrigged",
    identity: {},
    provenance: { origin: "unspecified", license: "unknown" },
    ...input
  });
  return finish("3D character asset", record, validate3DCharacterAsset);
}
export function assert3DCharacterAsset(record) {
  const result = validate3DCharacterAsset(record);
  if (!result.valid) throw new ThreeDEngineValidationError("3D character asset", result.errors);
  return record;
}

export function validateMotionRequest(record) {
  const errors = baseErrors(record, "motion request");
  if (!isObject(record)) return { valid: false, errors };
  text(record.characterAssetId, "characterAssetId", errors);
  text(record.action, "action", errors);
  enumValue(record.bodyType, CHARACTER_BODY_TYPES, "bodyType", errors);
  number(record.durationSeconds, "durationSeconds", errors, 0.1);
  number(record.fps, "fps", errors, 1);
  if (!isObject(record.constraints)) errors.push("constraints must be an object");
  else {
    if (record.constraints.mustPreserve !== undefined) uniqueTextArray(record.constraints.mustPreserve, "constraints.mustPreserve", errors);
    if (record.constraints.avoid !== undefined) uniqueTextArray(record.constraints.avoid, "constraints.avoid", errors);
  }
  if (record.actorIds !== undefined) uniqueTextArray(record.actorIds, "actorIds", errors);
  return { valid: errors.length === 0, errors };
}
export function createMotionRequest(input = {}) {
  return finish("motion request", makeRecord("motion_request", {
    fps: 24,
    constraints: { mustPreserve: [], avoid: [] },
    ...input
  }), validateMotionRequest);
}
export function assertMotionRequest(record) {
  const result = validateMotionRequest(record);
  if (!result.valid) throw new ThreeDEngineValidationError("motion request", result.errors);
  return record;
}

export function validateMotionClip(record) {
  const errors = baseErrors(record, "motion clip");
  if (!isObject(record)) return { valid: false, errors };
  text(record.characterAssetId, "characterAssetId", errors);
  text(record.skeletonProfileId, "skeletonProfileId", errors);
  text(record.assetUri, "assetUri", errors);
  number(record.durationSeconds, "durationSeconds", errors, 0.1);
  number(record.fps, "fps", errors, 1);
  number(record.frameCount, "frameCount", errors, 1);
  if (isFiniteNumber(record.durationSeconds) && isFiniteNumber(record.fps)
      && isFiniteNumber(record.frameCount)
      && Math.abs(record.frameCount - record.durationSeconds * record.fps) > record.fps) {
    errors.push("frameCount must approximately match durationSeconds * fps");
  }
  enumValue(record.status, MOTION_STATUSES, "status", errors);
  return { valid: errors.length === 0, errors };
}
export function createMotionClip(input = {}) {
  return finish("motion clip", makeRecord("motion_clip", {
    status: "planned",
    fps: 24,
    ...input
  }), validateMotionClip);
}

export function validate3DScene(record) {
  const errors = baseErrors(record, "3D scene");
  if (!isObject(record)) return { valid: false, errors };
  text(record.projectId, "projectId", errors);
  text(record.sceneDescription, "sceneDescription", errors);
  uniqueTextArray(record.characterAssetIds, "characterAssetIds", errors);
  if (!Array.isArray(record.shots) || record.shots.length === 0) errors.push("shots must be a non-empty array");
  else {
    const ids = record.shots.map(shot => shot?.id);
    if (!ids.every(isText) || new Set(ids).size !== ids.length) errors.push("shots require unique non-empty IDs");
    for (const shot of record.shots) {
      if (!isObject(shot)) { errors.push("each shot must be an object"); continue; }
      text(shot.description, "shot.description", errors);
      text(shot.camera, "shot.camera", errors);
      number(shot.durationSeconds, "shot.durationSeconds", errors, 0.1);
      if (!Array.isArray(shot.actions)) errors.push("shot.actions must be an array");
      else for (const action of shot.actions) {
        if (!isObject(action)) { errors.push("each action must be an object"); continue; }
        text(action.characterAssetId, "action.characterAssetId", errors);
        text(action.action, "action.action", errors);
        text(action.emotion ?? "neutral", "action.emotion", errors);
      }
      if (!Array.isArray(shot.dialogue)) errors.push("shot.dialogue must be an array");
      else for (const line of shot.dialogue) {
        if (!isObject(line)) { errors.push("each dialogue line must be an object"); continue; }
        text(line.speakerCharacterId, "dialogue.speakerCharacterId", errors);
        text(line.text, "dialogue.text", errors);
        if (line.voiceover === true || line.narrator === true) {
          errors.push("narration is disabled by default; dialogue belongs to characters");
        }
      }
    }
  }
  return { valid: errors.length === 0, errors };
}
export function create3DScene(input = {}) {
  return finish("3D scene", makeRecord("scene3d", {
    characterAssetIds: [],
    shots: [],
    environment: {},
    ...input
  }), validate3DScene);
}

export function validateRenderJob(record) {
  const errors = baseErrors(record, "3D render job");
  if (!isObject(record)) return { valid: false, errors };
  text(record.sceneId, "sceneId", errors);
  enumValue(record.renderer, ["blender", "other_local"], "renderer", errors);
  enumValue(record.status, RENDER_STATUSES, "status", errors);
  if (!isObject(record.output)) errors.push("output must be an object");
  else {
    enumValue(record.output.format, ["mp4", "webm", "png_sequence"], "output.format", errors);
    number(record.output.width, "output.width", errors, 1);
    number(record.output.height, "output.height", errors, 1);
  }
  if (record.execution !== "local") errors.push('execution must be "local"; cloud generation providers are not part of this engine contract');
  return { valid: errors.length === 0, errors };
}
export function createRenderJob(input = {}) {
  return finish("3D render job", makeRecord("render3d", {
    renderer: "blender",
    status: "planned",
    execution: "local",
    output: { format: "mp4", width: 1080, height: 1920 },
    ...input
  }), validateRenderJob);
}
