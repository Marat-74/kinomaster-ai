
import { randomUUID } from "node:crypto";

export const PRODUCTION_SCHEMA_VERSION = "1.0.0";

export const PRODUCTION_TASK_STATUSES = Object.freeze({
  PENDING: "pending",
  READY: "ready",
  RUNNING: "running",
  RETRY_WAIT: "retry_wait",
  COMPLETED: "completed",
  FAILED: "failed",
  CANCEL_REQUESTED: "cancel_requested",
  CANCELLED: "cancelled",
  SKIPPED: "skipped"
});

export const PROVIDER_JOB_STATUSES = Object.freeze({
  SUBMITTED: "submitted",
  QUEUED: "queued",
  RUNNING: "running",
  SUCCEEDED: "succeeded",
  FAILED: "failed",
  CANCEL_REQUESTED: "cancel_requested",
  CANCELLED: "cancelled",
  UNKNOWN: "unknown"
});

export const ASSET_TYPES = Object.freeze([
  "image",
  "video",
  "audio",
  "subtitle",
  "project",
  "other"
]);

export const AUDIO_TYPES = Object.freeze([
  "dialogue",
  "voiceover",
  "music",
  "sound_effect",
  "ambience"
]);

export const QUALITY_STATUSES = Object.freeze([
  "pending",
  "passed",
  "failed",
  "needs_review"
]);

export const EXPORT_STATUSES = Object.freeze([
  "pending",
  "processing",
  "completed",
  "failed",
  "cancelled"
]);

export const BUDGET_DECISIONS = Object.freeze([
  "pending",
  "approved",
  "rejected",
  "expired"
]);

export const TASK_EVENT_TYPES = Object.freeze([
  "created",
  "ready",
  "started",
  "progress",
  "retry_scheduled",
  "completed",
  "failed",
  "cancel_requested",
  "cancelled",
  "skipped",
  "recovered",
  "provider_submitted",
  "provider_updated",
  "asset_created",
  "quality_checked",
  "export_created",
  "budget_decided"
]);

export class ProductionContractError extends Error {
  constructor(recordType, errors) {
    super(`Invalid ${recordType}: ${errors.join("; ")}`);
    this.name = "ProductionContractError";
    this.code = "PRODUCTION_CONTRACT_VALIDATION_ERROR";
    this.component = "production-contracts";
    this.retryable = false;
    this.details = {
      recordType,
      errors: [...errors]
    };
  }
}

function isObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isTimestamp(value) {
  if (typeof value !== "string") return false;

  const time = Date.parse(value);

  return Number.isFinite(time)
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)
    && new Date(time).toISOString().slice(0, 19) === value.slice(0, 19);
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
      errors.push(`${path} must be a finite number`);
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
    ? value.map((item, index) => [`${path}[${index}]`, item])
    : Object.entries(value).map(([key, item]) => [`${path}.${key}`, item]);

  for (const [childPath, item] of entries) {
    checkJson(item, childPath, errors, ancestors);
  }

  ancestors.delete(value);
}

function validateBase(record, type, requiredFields = []) {
  if (!isObject(record)) {
    return { valid: false, errors: ["record must be a plain object"] };
  }

  const errors = [];

  checkJson(record, "record", errors);

  if (!isText(record.id)) errors.push("id must be a non-empty string");

  if (record.schemaVersion !== PRODUCTION_SCHEMA_VERSION) {
    errors.push(`schemaVersion must be "${PRODUCTION_SCHEMA_VERSION}"`);
  }

  for (const field of requiredFields) {
    if (!isText(record[field])) {
      errors.push(`${field} must be a non-empty string`);
    }
  }

  for (const field of ["createdAt", "updatedAt"]) {
    if (!isTimestamp(record[field])) {
      errors.push(`${field} must be an ISO 8601 UTC timestamp`);
    }
  }

  if (
    isTimestamp(record.createdAt)
    && isTimestamp(record.updatedAt)
    && Date.parse(record.updatedAt) < Date.parse(record.createdAt)
  ) {
    errors.push("updatedAt must not be earlier than createdAt");
  }

  return {
    valid: errors.length === 0,
    errors,
    type
  };
}

function finish(type, record, validator) {
  const result = validator(record);

  if (!result.valid) {
    throw new ProductionContractError(type, result.errors);
  }

  return structuredClone(record);
}

function makeRecord(prefix, input = {}) {
  if (!isObject(input)) {
    throw new ProductionContractError("input", [
      "input must be a plain object"
    ]);
  }

  const now = new Date().toISOString();
  const {
    id = `${prefix}_${randomUUID()}`,
    schemaVersion = PRODUCTION_SCHEMA_VERSION,
    createdAt = now,
    updatedAt = createdAt,
    ...fields
  } = input;

  return {
    id,
    schemaVersion,
    ...fields,
    createdAt,
    updatedAt
  };
}

function requireEnum(record, field, values, errors) {
  if (!values.includes(record[field])) {
    errors.push(`${field} must be one of: ${values.join(", ")}`);
  }
}

function requireNumber(record, field, errors, options = {}) {
  const value = record[field];

  if (!Number.isFinite(value)) {
    errors.push(`${field} must be a finite number`);
    return;
  }

  if (options.positive && value <= 0) {
    errors.push(`${field} must be positive`);
  }

  if (options.nonNegative && value < 0) {
    errors.push(`${field} must be non-negative`);
  }
}

function requireStringArray(record, field, errors) {
  if (
    !Array.isArray(record[field])
    || !record[field].every(isText)
  ) {
    errors.push(`${field} must be an array of non-empty strings`);
  }
}

function validateUniqueIds(value, field, errors) {
  if (!Array.isArray(value) || !value.every(isText)) {
    errors.push(`${field} must be an array of non-empty IDs`);
    return;
  }

  if (new Set(value).size !== value.length) {
    errors.push(`${field} must not contain duplicate IDs`);
  }
}

// ---------- Internal production task ----------

export function validateProductionTaskRecord(record) {
  const result = validateBase(
    record,
    "productionTask",
    ["projectId", "type", "idempotencyKey"]
  );

  if (!result.valid && !isObject(record)) return result;

  const errors = [...result.errors];

  requireEnum(
    record,
    "status",
    Object.values(PRODUCTION_TASK_STATUSES),
    errors
  );

  requireStringArray(record, "dependencyIds", errors);

  if (Array.isArray(record.dependencyIds)) {
    if (record.dependencyIds.includes(record.id)) {
      errors.push("task cannot depend on itself");
    }

    if (new Set(record.dependencyIds).size !== record.dependencyIds.length) {
      errors.push("dependencyIds must not contain duplicates");
    }
  }

  requireNumber(record, "attempts", errors, { nonNegative: true });
  requireNumber(record, "maxAttempts", errors, { nonNegative: true });
  requireNumber(record, "progress", errors, { nonNegative: true });

  if (
    Number.isFinite(record.progress)
    && (record.progress < 0 || record.progress > 100)
  ) {
    errors.push("progress must be between 0 and 100");
  }

  if (
    Number.isInteger(record.attempts)
    && Number.isInteger(record.maxAttempts)
    && record.attempts > record.maxAttempts
  ) {
    errors.push("attempts must not exceed maxAttempts");
  }

  if (
    record.nextAttemptAt !== undefined
    && !isTimestamp(record.nextAttemptAt)
  ) {
    errors.push("nextAttemptAt must be an ISO 8601 UTC timestamp");
  }

  if (
    record.startedAt !== undefined
    && !isTimestamp(record.startedAt)
  ) {
    errors.push("startedAt must be an ISO 8601 UTC timestamp");
  }

  if (
    record.completedAt !== undefined
    && !isTimestamp(record.completedAt)
  ) {
    errors.push("completedAt must be an ISO 8601 UTC timestamp");
  }

  if (
    record.status === PRODUCTION_TASK_STATUSES.COMPLETED
    && record.progress !== 100
  ) {
    errors.push("completed task must have progress 100");
  }

  return { valid: errors.length === 0, errors };
}

export function createProductionTaskRecord(input = {}) {
  const record = makeRecord("production_task", {
    status: PRODUCTION_TASK_STATUSES.PENDING,
    dependencyIds: [],
    attempts: 0,
    maxAttempts: 3,
    progress: 0,
    ...input
  });

  return finish(
    "productionTask",
    record,
    validateProductionTaskRecord
  );
}

// ---------- Task dependency ----------

export function validateTaskDependency(record) {
  const result = validateBase(
    record,
    "taskDependency",
    ["projectId", "taskId", "dependsOnTaskId"]
  );

  if (!result.valid && !isObject(record)) return result;

  const errors = [...result.errors];

  if (record.taskId === record.dependsOnTaskId) {
    errors.push("task cannot depend on itself");
  }

  if (record.condition !== undefined) {
    requireEnum(
      record,
      "condition",
      ["completed", "succeeded"],
      errors
    );
  }

  return { valid: errors.length === 0, errors };
}

export function createTaskDependency(input = {}) {
  const record = makeRecord("task_dependency", {
    condition: "completed",
    ...input
  });

  return finish("taskDependency", record, validateTaskDependency);
}

// ---------- External provider job ----------

export function validateProviderJob(record) {
  const result = validateBase(
    record,
    "providerJob",
    ["projectId", "taskId", "providerId", "operation"]
  );

  if (!result.valid && !isObject(record)) return result;

  const errors = [...result.errors];

  requireEnum(
    record,
    "status",
    Object.values(PROVIDER_JOB_STATUSES),
    errors
  );

  if (
    record.providerJobId !== undefined
    && !isText(record.providerJobId)
  ) {
    errors.push("providerJobId must be non-empty text when provided");
  }

  if (
    record.submittedAt !== undefined
    && !isTimestamp(record.submittedAt)
  ) {
    errors.push("submittedAt must be an ISO 8601 UTC timestamp");
  }

  if (
    record.lastCheckedAt !== undefined
    && !isTimestamp(record.lastCheckedAt)
  ) {
    errors.push("lastCheckedAt must be an ISO 8601 UTC timestamp");
  }

  return { valid: errors.length === 0, errors };
}

export function createProviderJob(input = {}) {
  const record = makeRecord("provider_job", {
    status: PROVIDER_JOB_STATUSES.SUBMITTED,
    ...input
  });

  return finish("providerJob", record, validateProviderJob);
}

// ---------- Media asset ----------

export function validateMediaAsset(record) {
  const result = validateBase(
    record,
    "mediaAsset",
    ["projectId", "type", "storageKey"]
  );

  if (!result.valid && !isObject(record)) return result;

  const errors = [...result.errors];

  requireEnum(record, "type", ASSET_TYPES, errors);

  if (
    record.mimeType !== undefined
    && !isText(record.mimeType)
  ) {
    errors.push("mimeType must be non-empty text when provided");
  }

  if (record.sizeBytes !== undefined) {
    requireNumber(record, "sizeBytes", errors, { nonNegative: true });
  }

  if (record.durationSeconds !== undefined) {
    requireNumber(
      record,
      "durationSeconds",
      errors,
      { positive: true }
    );
  }

  if (record.provenance !== undefined && !isObject(record.provenance)) {
    errors.push("provenance must be an object");
  }

  if (record.license !== undefined && !isObject(record.license)) {
    errors.push("license must be an object");
  }

  if (record.metadata !== undefined && !isObject(record.metadata)) {
    errors.push("metadata must be an object");
  }

  return { valid: errors.length === 0, errors };
}

export function createMediaAsset(input = {}) {
  const record = makeRecord("asset", {
    metadata: {},
    ...input
  });

  return finish("mediaAsset", record, validateMediaAsset);
}

// ---------- Audio asset ----------

export function validateAudioAsset(record) {
  const result = validateBase(
    record,
    "audioAsset",
    ["projectId", "storageKey", "audioType"]
  );

  if (!result.valid && !isObject(record)) return result;

  const errors = [...result.errors];

  requireEnum(record, "audioType", AUDIO_TYPES, errors);

  requireNumber(
    record,
    "durationSeconds",
    errors,
    { positive: true }
  );

  if (
    record.sampleRate !== undefined
    && (!Number.isInteger(record.sampleRate) || record.sampleRate <= 0)
  ) {
    errors.push("sampleRate must be a positive integer");
  }

  if (
    record.channels !== undefined
    && (!Number.isInteger(record.channels) || record.channels <= 0)
  ) {
    errors.push("channels must be a positive integer");
  }

  if (
    record.characterId !== undefined
    && !isText(record.characterId)
  ) {
    errors.push("characterId must be non-empty text when provided");
  }

  if (
    record.dialogueText !== undefined
    && typeof record.dialogueText !== "string"
  ) {
    errors.push("dialogueText must be a string when provided");
  }

  return { valid: errors.length === 0, errors };
}

export function createAudioAsset(input = {}) {
  const record = makeRecord("audio_asset", input);

  return finish("audioAsset", record, validateAudioAsset);
}

// ---------- Quality report ----------

export function validateQualityReport(record) {
  const result = validateBase(
    record,
    "qualityReport",
    ["projectId", "subjectId", "subjectType"]
  );

  if (!result.valid && !isObject(record)) return result;

  const errors = [...result.errors];

  requireEnum(record, "status", QUALITY_STATUSES, errors);

  if (!Array.isArray(record.checks)) {
    errors.push("checks must be an array");
  } else {
    record.checks.forEach((check, index) => {
      if (!isObject(check)) {
        errors.push(`checks[${index}] must be an object`);
        return;
      }

      if (!isText(check.name)) {
        errors.push(`checks[${index}].name must be non-empty text`);
      }

      if (typeof check.passed !== "boolean") {
        errors.push(`checks[${index}].passed must be boolean`);
      }
    });
  }

  if (
    record.score !== undefined
    && (
      !Number.isFinite(record.score)
      || record.score < 0
      || record.score > 100
    )
  ) {
    errors.push("score must be between 0 and 100");
  }

  return { valid: errors.length === 0, errors };
}

export function createQualityReport(input = {}) {
  const record = makeRecord("quality_report", {
    status: "pending",
    checks: [],
    ...input
  });

  return finish("qualityReport", record, validateQualityReport);
}

// ---------- Export ----------

export function validateExport(record) {
  const result = validateBase(
    record,
    "export",
    ["projectId", "format"]
  );

  if (!result.valid && !isObject(record)) return result;

  const errors = [...result.errors];

  requireEnum(record, "status", EXPORT_STATUSES, errors);

  if (
    record.width !== undefined
    && (!Number.isInteger(record.width) || record.width <= 0)
  ) {
    errors.push("width must be a positive integer");
  }

  if (
    record.height !== undefined
    && (!Number.isInteger(record.height) || record.height <= 0)
  ) {
    errors.push("height must be a positive integer");
  }

  if (
    record.frameRate !== undefined
    && (!Number.isFinite(record.frameRate) || record.frameRate <= 0)
  ) {
    errors.push("frameRate must be positive");
  }

  if (
    record.durationSeconds !== undefined
    && (!Number.isFinite(record.durationSeconds) || record.durationSeconds <= 0)
  ) {
    errors.push("durationSeconds must be positive");
  }

  if (
    record.status === "completed"
    && !isText(record.storageKey)
  ) {
    errors.push("completed export must have a storageKey");
  }

  return { valid: errors.length === 0, errors };
}

export function createExportRecord(input = {}) {
  const record = makeRecord("export", {
    status: "pending",
    ...input
  });

  return finish("export", record, validateExport);
}

// ---------- Budget estimate and approval gate ----------

export function validateBudgetApproval(record) {
  const result = validateBase(
    record,
    "budgetApproval",
    ["projectId", "currency", "purpose"]
  );

  if (!result.valid && !isObject(record)) return result;

  const errors = [...result.errors];

  requireEnum(record, "decision", BUDGET_DECISIONS, errors);
  requireNumber(record, "estimatedAmount", errors, { nonNegative: true });

  if (
    record.approvedAmount !== undefined
    && (
      !Number.isFinite(record.approvedAmount)
      || record.approvedAmount < 0
    )
  ) {
    errors.push("approvedAmount must be non-negative");
  }

  if (
    record.decision === "approved"
    && !Number.isFinite(record.approvedAmount)
  ) {
    errors.push("approved decision requires approvedAmount");
  }

  if (
    record.decidedAt !== undefined
    && !isTimestamp(record.decidedAt)
  ) {
    errors.push("decidedAt must be an ISO 8601 UTC timestamp");
  }

  if (
    record.decision !== "pending"
    && !isTimestamp(record.decidedAt)
  ) {
    errors.push("a final decision requires decidedAt");
  }

  return { valid: errors.length === 0, errors };
}

export function createBudgetApproval(input = {}) {
  const record = makeRecord("budget_approval", {
    decision: "pending",
    estimatedAmount: 0,
    ...input
  });

  return finish(
    "budgetApproval",
    record,
    validateBudgetApproval
  );
}

// ---------- Immutable production event ----------

export function validateProductionEvent(record) {
  const result = validateBase(
    record,
    "productionEvent",
    ["projectId", "eventType", "entityId"]
  );

  if (!result.valid && !isObject(record)) return result;

  const errors = [...result.errors];

  requireEnum(record, "eventType", TASK_EVENT_TYPES, errors);

  if (!isTimestamp(record.occurredAt)) {
    errors.push("occurredAt must be an ISO 8601 UTC timestamp");
  }

  if (record.payload !== undefined && !isObject(record.payload)) {
    errors.push("payload must be an object");
  }

  return { valid: errors.length === 0, errors };
}

export function createProductionEvent(input = {}) {
  const now = new Date().toISOString();

  const record = makeRecord("production_event", {
    payload: {},
    occurredAt: now,
    ...input
  });

  return finish(
    "productionEvent",
    record,
    validateProductionEvent
  );
}

// ---------- Shared helpers ----------

export function assertProductionRecord(record, validator, type) {
  const result = validator(record);

  if (!result.valid) {
    throw new ProductionContractError(type, result.errors);
  }

  return record;
}

export function validateDependencyGraph(tasks, dependencies = []) {
  const errors = [];

  if (!Array.isArray(tasks)) {
    return { valid: false, errors: ["tasks must be an array"] };
  }

  if (!Array.isArray(dependencies)) {
    return {
      valid: false,
      errors: ["dependencies must be an array"]
    };
  }

  const taskIds = new Set();

  for (const task of tasks) {
    if (!isObject(task) || !isText(task.id)) {
      errors.push("every task must have a non-empty id");
      continue;
    }

    if (taskIds.has(task.id)) {
      errors.push(`duplicate task id: ${task.id}`);
    }

    taskIds.add(task.id);
  }

  const edges = new Map(
    Array.from(taskIds, id => [id, new Set()])
  );

  for (const dependency of dependencies) {
    if (!isObject(dependency)) {
      errors.push("every dependency must be an object");
      continue;
    }

    const { taskId, dependsOnTaskId } = dependency;

    if (!taskIds.has(taskId)) {
      errors.push(`unknown taskId: ${taskId}`);
      continue;
    }

    if (!taskIds.has(dependsOnTaskId)) {
      errors.push(`unknown dependsOnTaskId: ${dependsOnTaskId}`);
      continue;
    }

    if (taskId === dependsOnTaskId) {
      errors.push(`task ${taskId} cannot depend on itself`);
      continue;
    }

    edges.get(taskId).add(dependsOnTaskId);
  }

  const visiting = new Set();
  const visited = new Set();

  function visit(id) {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;

    visiting.add(id);

    for (const dependencyId of edges.get(id) ?? []) {
      if (visit(dependencyId)) return true;
    }

    visiting.delete(id);
    visited.add(id);
    return false;
  }

  for (const id of taskIds) {
    if (visit(id)) {
      errors.push("dependency graph contains a cycle");
      break;
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}
