// KinoMaster AI 2.0 - core engine contracts.
// Implements the project, character, scene, shot, production task and error
// contracts from ENGINE_CONTRACTS.md (version 1.0).
// No dependencies on legacy 2D rigging modules or on any AI provider.

import { randomUUID } from "node:crypto";

export const ENGINE_SCHEMA_VERSION = "1.0";

export const PROJECT_STATUSES = Object.freeze({
  DRAFT: "draft",
  PLANNING: "planning",
  READY: "ready",
  GENERATING: "generating",
  EDITING: "editing",
  COMPLETED: "completed",
  FAILED: "failed",
  CANCELLED: "cancelled"
});

export const SCENE_STATUSES = Object.freeze({
  PLANNED: "planned",
  QUEUED: "queued",
  GENERATING: "generating",
  GENERATED: "generated",
  REVIEWING: "reviewing",
  APPROVED: "approved",
  FAILED: "failed",
  CANCELLED: "cancelled"
});

export const TASK_STATUSES = Object.freeze({
  PENDING: "pending",
  QUEUED: "queued",
  PROCESSING: "processing",
  COMPLETED: "completed",
  FAILED: "failed",
  CANCELLED: "cancelled"
});

export class EngineValidationError extends Error {
  constructor(recordType, errors) {
    super(`Invalid ${recordType}: ${errors.join("; ")}`);
    this.name = "EngineValidationError";
    this.code = "VALIDATION_ERROR";
    this.component = "engine-contracts";
    this.retryable = false;
    this.details = { recordType, errors: [...errors] };
  }
}

// ---------- helpers ----------

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

function isPlainObject(value) {
  if (value === null || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isTimestamp(value) {
  if (typeof value !== "string" || !ISO_UTC.test(value)) return false;
  const time = Date.parse(value);
  // The round trip rejects impossible dates such as February 30.
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 19) === value.slice(0, 19);
}

function checkJson(value, path, errors, ancestors = new Set()) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) errors.push(`${path} must be a finite number`);
    return;
  }
  if (!Array.isArray(value) && !isPlainObject(value)) {
    errors.push(`${path} is not JSON-compatible`);
    return;
  }
  if (ancestors.has(value)) {
    errors.push(`${path} contains a circular reference`);
    return;
  }
  ancestors.add(value);
  const entries = Array.isArray(value)
    ? Array.from(value, (item, index) => [`${path}[${index}]`, item])
    : Object.entries(value).map(([key, item]) => [`${path}.${key}`, item]);
  for (const [childPath, item] of entries) checkJson(item, childPath, errors, ancestors);
  ancestors.delete(value);
}

function requireText(record, field, errors, prefix = "") {
  if (!isText(record[field])) errors.push(`${prefix}${field} must be a non-empty string`);
}

function requireString(record, field, errors, prefix = "") {
  if (typeof record[field] !== "string") errors.push(`${prefix}${field} must be a string`);
}

function requireArray(record, field, errors) {
  if (!Array.isArray(record[field])) errors.push(`${field} must be an array`);
}

function requireIdArray(record, field, errors) {
  const list = record[field];
  if (!Array.isArray(list) || !Array.from(list).every(isText)) {
    errors.push(`${field} must be an array of non-empty string IDs`);
  } else if (new Set(list).size !== list.length) {
    errors.push(`${field} must not contain duplicate IDs`);
  }
}

function requireTimestamps(record, errors) {
  for (const field of ["createdAt", "updatedAt"]) {
    if (!isTimestamp(record[field])) errors.push(`${field} must be an ISO 8601 UTC timestamp`);
  }
  if (isTimestamp(record.createdAt) && isTimestamp(record.updatedAt)
      && Date.parse(record.updatedAt) < Date.parse(record.createdAt)) {
    errors.push("updatedAt must not be earlier than createdAt");
  }
}

function requireStatus(record, statuses, errors) {
  const allowed = Object.values(statuses);
  if (!allowed.includes(record.status)) errors.push(`status must be one of: ${allowed.join(", ")}`);
}

function requirePositive(record, field, errors, prefix = "") {
  if (!Number.isFinite(record[field]) || record[field] <= 0) {
    errors.push(`${prefix}${field} must be a positive number`);
  }
}

function requireSequence(record, errors, prefix = "") {
  if (!Number.isInteger(record.sequence) || record.sequence < 0) {
    errors.push(`${prefix}sequence must be a non-negative integer`);
  }
}

function validateRecord(record, checkFields) {
  if (!isPlainObject(record)) {
    return { valid: false, errors: ["record must be a plain object"] };
  }
  const errors = [];
  checkJson(record, "record", errors);
  requireText(record, "id", errors);
  if (record.schemaVersion !== ENGINE_SCHEMA_VERSION) {
    errors.push(`schemaVersion must be "${ENGINE_SCHEMA_VERSION}"`);
  }
  checkFields(record, errors);
  return { valid: errors.length === 0, errors };
}

function assertRecord(recordType, record, validate) {
  const result = validate(record);
  if (!result.valid) throw new EngineValidationError(recordType, result.errors);
  return record;
}

// Drops undefined values of one level so that defaults apply to them.
function withoutUndefined(object) {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined));
}

function definedFields(recordType, input) {
  if (!isPlainObject(input)) {
    throw new EngineValidationError(recordType, ["input must be a plain object"]);
  }
  return withoutUndefined(input);
}

// Validates first, then returns a deep copy detached from the caller's input.
function finalize(recordType, record, validate) {
  assertRecord(recordType, record, validate);
  return structuredClone(record);
}

function baseFields(prefix, data) {
  return { id: `${prefix}_${randomUUID()}`, schemaVersion: ENGINE_SCHEMA_VERSION, ...data };
}

function withTimestamps(prefix, data) {
  const createdAt = data.createdAt ?? new Date().toISOString();
  return { ...baseFields(prefix, data), createdAt, updatedAt: data.updatedAt ?? createdAt };
}

// ---------- project ----------

export function validateProject(project) {
  return validateRecord(project, (record, errors) => {
    requireText(record, "title", errors);
    requireText(record, "language", errors);
    requireString(record, "story", errors);
    requireIdArray(record, "characterIds", errors);
    requireStatus(record, PROJECT_STATUSES, errors);
    requireTimestamps(record, errors);
    if (record.targetDurationSeconds !== undefined) {
      requirePositive(record, "targetDurationSeconds", errors);
    }
  });
}

export function assertProject(project) {
  return assertRecord("project", project, validateProject);
}

export function createProject(input = {}) {
  const data = definedFields("project", input);
  return finalize("project", {
    language: "ru",
    story: "",
    characterIds: [],
    status: PROJECT_STATUSES.DRAFT,
    ...withTimestamps("project", data)
  }, validateProject);
}

// ---------- character ----------

const VISUAL_IDENTITY_TEXT = ["appearanceDescription", "bodyType", "faceDescription", "visualStyle"];
const VISUAL_IDENTITY_LISTS = ["clothing", "colors", "distinctiveFeatures"];
const PERSONALITY_TEXT = ["characterDescription", "behavior", "speakingStyle"];

export function validateCharacter(character) {
  return validateRecord(character, (record, errors) => {
    requireText(record, "name", errors);

    const visual = record.visualIdentity;
    if (!isPlainObject(visual)) {
      errors.push("visualIdentity must be an object");
    } else {
      for (const field of VISUAL_IDENTITY_TEXT) {
        requireString(visual, field, errors, "visualIdentity.");
      }
      for (const field of VISUAL_IDENTITY_LISTS) {
        if (!Array.isArray(visual[field])) errors.push(`visualIdentity.${field} must be an array`);
      }
    }

    const personality = record.personality;
    if (!isPlainObject(personality)) {
      errors.push("personality must be an object");
    } else {
      for (const field of PERSONALITY_TEXT) {
        requireString(personality, field, errors, "personality.");
      }
      if (!Array.isArray(personality.emotionalTraits)) {
        errors.push("personality.emotionalTraits must be an array");
      }
    }

    requireArray(record, "referenceAssets", errors);
    requireTimestamps(record, errors);
  });
}

export function assertCharacter(character) {
  return assertRecord("character", character, validateCharacter);
}

function mergeSection(defaults, value) {
  if (value === undefined) return defaults;
  return isPlainObject(value) ? { ...defaults, ...withoutUndefined(value) } : value;
}

export function createCharacter(input = {}) {
  const data = definedFields("character", input);
  return finalize("character", {
    referenceAssets: [],
    ...withTimestamps("character", data),
    visualIdentity: mergeSection({
      appearanceDescription: "",
      bodyType: "",
      faceDescription: "",
      clothing: [],
      colors: [],
      distinctiveFeatures: [],
      visualStyle: ""
    }, data.visualIdentity),
    personality: mergeSection({
      characterDescription: "",
      behavior: "",
      speakingStyle: "",
      emotionalTraits: []
    }, data.personality)
  }, validateCharacter);
}

// Returns a new version of the same character. Identity (id, createdAt) is
// preserved and partial visualIdentity / personality changes are merged, so
// appearance, clothing, personality and voice are not lost between scenes.
export function updateCharacter(character, changes = {}) {
  assertCharacter(character);
  const data = definedFields("character changes", changes);
  for (const field of ["id", "schemaVersion", "createdAt"]) {
    if (field in data && data[field] !== character[field]) {
      throw new EngineValidationError("character changes", [`${field} cannot be changed`]);
    }
  }
  const now = new Date(Math.max(Date.now(), Date.parse(character.updatedAt))).toISOString();
  return finalize("character", {
    ...character,
    ...data,
    visualIdentity: mergeSection(character.visualIdentity, data.visualIdentity),
    personality: mergeSection(character.personality, data.personality),
    updatedAt: data.updatedAt ?? now
  }, validateCharacter);
}

// ---------- shot ----------

const CAMERA_FIELDS = ["framing", "angle", "movement", "focus", "composition"];

function checkShotFields(shot, errors, prefix = "") {
  requireText(shot, "id", errors, prefix);
  requireText(shot, "sceneId", errors, prefix);
  requireSequence(shot, errors, prefix);
  requireText(shot, "shotDescription", errors, prefix);
  if (!isPlainObject(shot.camera)) {
    errors.push(`${prefix}camera must be an object`);
  } else {
    // Camera values are chosen by the planner; the list of movements is open.
    for (const field of CAMERA_FIELDS) {
      if (shot.camera[field] !== undefined) {
        requireString(shot.camera, field, errors, `${prefix}camera.`);
      }
    }
  }
  requirePositive(shot, "durationSeconds", errors, prefix);
  requireText(shot, "visualPrompt", errors, prefix);
}

export function validateShot(shot) {
  if (!isPlainObject(shot)) {
    return { valid: false, errors: ["record must be a plain object"] };
  }
  const errors = [];
  checkJson(shot, "record", errors);
  checkShotFields(shot, errors);
  return { valid: errors.length === 0, errors };
}

export function assertShot(shot) {
  return assertRecord("shot", shot, validateShot);
}

export function createShot(input = {}) {
  const data = definedFields("shot", input);
  return finalize("shot", {
    id: `shot_${randomUUID()}`,
    ...data,
    camera: mergeSection(Object.fromEntries(CAMERA_FIELDS.map((field) => [field, ""])), data.camera)
  }, validateShot);
}

// ---------- scene ----------

function checkSceneShots(scene, errors) {
  if (!Array.isArray(scene.shots)) {
    errors.push("shots must be an array");
    return;
  }
  const ids = new Set();
  // Array.from also visits holes in sparse arrays.
  Array.from(scene.shots).forEach((shot, index) => {
    if (!isPlainObject(shot)) {
      errors.push(`shots[${index}] must be an object`);
      return;
    }
    checkShotFields(shot, errors, `shots[${index}].`);
    if (shot.sceneId !== scene.id) errors.push(`shots[${index}].sceneId must match the scene id`);
    if (ids.has(shot.id)) errors.push(`shots[${index}].id is duplicated`);
    ids.add(shot.id);
  });
}

export function validateScene(scene) {
  return validateRecord(scene, (record, errors) => {
    requireText(record, "projectId", errors);
    requireSequence(record, errors);
    requireText(record, "description", errors);
    requireIdArray(record, "characterIds", errors);
    if (!isPlainObject(record.environment)) errors.push("environment must be an object");
    checkSceneShots(record, errors);
    requirePositive(record, "estimatedDurationSeconds", errors);
    requireStatus(record, SCENE_STATUSES, errors);
    // The scene contract does not require timestamps; check them when present.
    for (const field of ["createdAt", "updatedAt"]) {
      if (record[field] !== undefined && !isTimestamp(record[field])) {
        errors.push(`${field} must be an ISO 8601 UTC timestamp`);
      }
    }
    if (isTimestamp(record.createdAt) && isTimestamp(record.updatedAt)
        && Date.parse(record.updatedAt) < Date.parse(record.createdAt)) {
      errors.push("updatedAt must not be earlier than createdAt");
    }
  });
}

export function assertScene(scene) {
  return assertRecord("scene", scene, validateScene);
}

export function createScene(input = {}) {
  const data = definedFields("scene", input);
  const scene = {
    characterIds: [],
    environment: {},
    shots: [],
    status: SCENE_STATUSES.PLANNED,
    ...withTimestamps("scene", data)
  };
  // Shots passed without id or sceneId receive them here. A different
  // sceneId is kept as is and rejected by validation.
  if (Array.isArray(scene.shots)) {
    scene.shots = Array.from(scene.shots, (shot) =>
      isPlainObject(shot) ? createShot({ sceneId: scene.id, ...withoutUndefined(shot) }) : shot);
  }
  return finalize("scene", scene, validateScene);
}

// ---------- production task ----------

export function validateProductionTask(task) {
  return validateRecord(task, (record, errors) => {
    requireText(record, "projectId", errors);
    requireText(record, "type", errors);
    requireStatus(record, TASK_STATUSES, errors);
    requireTimestamps(record, errors);
    if (record.attempts !== undefined
        && (!Number.isInteger(record.attempts) || record.attempts < 0)) {
      errors.push("attempts must be a non-negative integer");
    }
    // The documents define no scale for progress.
    if (record.progress !== undefined
        && (!Number.isFinite(record.progress) || record.progress < 0)) {
      errors.push("progress must be a non-negative number");
    }
  });
}

export function assertProductionTask(task) {
  return assertRecord("production task", task, validateProductionTask);
}

export function createProductionTask(input = {}) {
  const data = definedFields("production task", input);
  return finalize("production task", {
    status: TASK_STATUSES.PENDING,
    attempts: 0,
    progress: 0,
    ...withTimestamps("task", data)
  }, validateProductionTask);
}

// ---------- errors ----------

const SECRET_KEY = /(api[-_]?key|secret|token|password|authorization|cookie|credential|private[-_]?key|^key$)/i;
const REDACTED = "[REDACTED]";

function redactText(text) {
  return text
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, REDACTED)
    .replace(/((?:authorization|cookie)["']?\s*[=:]\s*["']?)[^"'\r\n}]+/gi, `$1${REDACTED}`)
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, REDACTED)
    .replace(/\b(AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,})/g, REDACTED)
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, `$1 ${REDACTED}`)
    .replace(/\b(sk|rk|pk|hf|ghp|gho|github_pat|r8)[-_][A-Za-z0-9_-]{8,}/g, REDACTED)
    .replace(/\b\d{6,}:[A-Za-z0-9_-]{30,}/g, REDACTED)
    .replace(/((?:api[-_]?key|access[-_]?token|token|secret|password|key)["']?\s*[=:]\s*["']?)[^\s"'&,;}]+/gi, `$1${REDACTED}`)
    .replace(/(\/\/)[^/\s:@]+:[^/\s@]+@/g, `$1${REDACTED}@`);
}

// Converts any value to redacted, JSON-compatible data.
function sanitize(value, ancestors = new Set()) {
  if (typeof value === "string") return redactText(value);
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean" || value === null) return value;
  if (typeof value === "bigint") return value.toString();
  if (typeof value !== "object") return null;
  if (ancestors.has(value)) return "[Circular]";
  ancestors.add(value);
  let result;
  if (value instanceof Date) {
    result = Number.isNaN(value.getTime()) ? null : value.toISOString();
  } else if (Array.isArray(value)) {
    result = value.map((item) => sanitize(item, ancestors));
  } else {
    const source = value instanceof Error
      ? { name: value.name, message: value.message, ...value }
      : value;
    result = Object.fromEntries(Object.entries(source).map(([key, item]) =>
      [redactText(key), SECRET_KEY.test(key) ? REDACTED : sanitize(item, ancestors)]));
  }
  ancestors.delete(value);
  return result;
}

// Returns { code, message, component, retryable, details, timestamp }.
// Never throws for ordinary thrown values (Error, string, object, null).
export function normalizeEngineError(error, defaults = {}) {
  const source = error !== null && typeof error === "object" ? error : {};
  const options = defaults ?? {};
  const pick = (...values) => values.find(isText);
  const message = pick(
    typeof error === "string" ? error : source.message,
    options.message,
    "Unknown engine error"
  );
  const retryable = [source.retryable, options.retryable]
    .find((value) => typeof value === "boolean") ?? false;

  return {
    code: redactText(pick(source.code, options.code, "ENGINE_ERROR")),
    message: redactText(message),
    component: redactText(pick(source.component, options.component, "engine")),
    retryable,
    details: sanitize(source.details ?? options.details ?? null),
    timestamp: isTimestamp(source.timestamp) ? source.timestamp : new Date().toISOString()
  };
}
 
