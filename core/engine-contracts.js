import { randomUUID } from “node:crypto”;

export const ENGINE_SCHEMA_VERSION = “2.0”;

export const PROJECT_STATUSES = [
“draft”,
“planning”,
“ready”,
“generating”,
“editing”,
“completed”,
“failed”,
“cancelled”
];

export const SCENE_STATUSES = [
“planned”,
“queued”,
“generating”,
“generated”,
“reviewing”,
“approved”,
“failed”,
“cancelled”
];

export const TASK_STATUSES = [
“pending”,
“queued”,
“processing”,
“completed”,
“failed”,
“cancelled”
];

const isObject = (value) =>
value !== null &&
typeof value === “object” &&
!Array.isArray(value);

const makeId = (prefix) => ${prefix}_${randomUUID()};

const now = () => new Date().toISOString();

function requireString(value, field) {
if (typeof value !== “string” || value.trim() === “”) {
throw new TypeError(${field}: должно быть непустой строкой);
}
}

function requireArray(value, field) {
if (!Array.isArray(value)) {
throw new TypeError(${field}: должно быть массивом);
}
}

function requireObject(value, field) {
if (!isObject(value)) {
throw new TypeError(${field}: должен быть объектом);
}
}

function requireTimestamp(value, field) {
requireString(value, field);

if (Number.isNaN(Date.parse(value))) {
throw new TypeError(${field}: некорректная дата);
}
}

function requireStatus(value, allowed, field) {
if (!allowed.includes(value)) {
throw new TypeError(
${field}: недопустимый статус "${value}"
);
}
}

function requirePositiveNumber(value, field) {
if (
typeof value !== “number” ||
!Number.isFinite(value) ||
value <= 0
) {
throw new TypeError(
${field}: должно быть положительным числом
);
}
}

function validateBaseRecord(record, field) {
requireObject(record, field);
requireString(record.id, ${field}.id);
requireString(record.schemaVersion, ${field}.schemaVersion);
requireTimestamp(record.createdAt, ${field}.createdAt);
requireTimestamp(record.updatedAt, ${field}.updatedAt);
}

// PROJECT

export function createProjectRecord(input = {}) {
const timestamp = now();

return {
id: input.id ?? makeId(“project”),
schemaVersion: ENGINE_SCHEMA_VERSION,
title: input.title ?? “Новый мультфильм”,
language: input.language ?? “ru”,
story: input.story ?? “”,
characterIds: input.characterIds ?? [],
status: input.status ?? “draft”,
createdAt: input.createdAt ?? timestamp,
updatedAt: timestamp,
…(input.description !== undefined && {
description: input.description
}),
…(input.targetDurationSeconds !== undefined && {
targetDurationSeconds: input.targetDurationSeconds
}),
…(input.aspectRatio !== undefined && {
aspectRatio: input.aspectRatio
})
};
}

export function validateProjectRecord(project) {
validateBaseRecord(project, “project”);

requireString(project.title, “project.title”);
requireString(project.language, “project.language”);

if (typeof project.story !== “string”) {
throw new TypeError(“project.story: должно быть строкой”);
}

requireArray(project.characterIds, “project.characterIds”);

project.characterIds.forEach((id, index) => {
requireString(id, project.characterIds[${index}]);
});

requireStatus(
project.status,
PROJECT_STATUSES,
“project.status”
);

return true;
}

// CHARACTER

export function createCharacterRecord(input = {}) {
const timestamp = now();

return {
id: input.id ?? makeId(“character”),
schemaVersion: ENGINE_SCHEMA_VERSION,
name: input.name ?? “Новый персонаж”,

visualIdentity: {
  appearanceDescription: "",
  bodyType: "",
  faceDescription: "",
  clothing: [],
  colors: [],
  distinctiveFeatures: [],
  visualStyle: "",
  ...input.visualIdentity
},
personality: {
  characterDescription: "",
  behavior: "",
  speakingStyle: "",
  emotionalTraits: [],
  ...input.personality
},
referenceAssets: input.referenceAssets ?? [],
...(input.preferredVoice !== undefined && {
  preferredVoice: input.preferredVoice
}),
...(input.preferredLanguage !== undefined && {
  preferredLanguage: input.preferredLanguage
}),
...(input.ageDescription !== undefined && {
  ageDescription: input.ageDescription
}),
...(input.negativeVisualConstraints !== undefined && {
  negativeVisualConstraints: input.negativeVisualConstraints
}),
createdAt: input.createdAt ?? timestamp,
updatedAt: timestamp

};
}

export function validateCharacterRecord(character) {
validateBaseRecord(character, “character”);

requireString(character.name, “character.name”);
requireObject(character.visualIdentity, “character.visualIdentity”);
requireObject(character.personality, “character.personality”);

requireArray(
character.referenceAssets,
“character.referenceAssets”
);

return true;
}

// SCENE

export function createSceneRecord(input = {}) {
const timestamp = now();

return {
id: input.id ?? makeId(“scene”),
schemaVersion: ENGINE_SCHEMA_VERSION,
projectId: input.projectId,
sequence: input.sequence ?? 1,
description: input.description ?? “”,
characterIds: input.characterIds ?? [],
environment: input.environment ?? {},
shots: input.shots ?? [],
estimatedDurationSeconds:
input.estimatedDurationSeconds ?? 10,
status: input.status ?? “planned”,
createdAt: timestamp,
updatedAt: timestamp
};
}

export function validateSceneRecord(scene) {
validateBaseRecord(scene, “scene”);

requireString(scene.projectId, “scene.projectId”);

if (
!Number.isInteger(scene.sequence) ||
scene.sequence < 1
) {
throw new TypeError(
“scene.sequence: должен быть положительным целым числом”
);
}

requireString(scene.description, “scene.description”);
requireArray(scene.characterIds, “scene.characterIds”);
requireObject(scene.environment, “scene.environment”);
requireArray(scene.shots, “scene.shots”);

requirePositiveNumber(
scene.estimatedDurationSeconds,
“scene.estimatedDurationSeconds”
);

requireStatus(
scene.status,
SCENE_STATUSES,
“scene.status”
);

return true;
}

// PRODUCTION TASK

export function createProductionTask(input = {}) {
const timestamp = now();

return {
id: input.id ?? makeId(“task”),
schemaVersion: ENGINE_SCHEMA_VERSION,
projectId: input.projectId,
type: input.type,
status: input.status ?? “pending”,
attempts: input.attempts ?? 0,
progress: input.progress ?? 0,
createdAt: timestamp,
updatedAt: timestamp,
…(input.sceneId !== undefined && {
sceneId: input.sceneId
}),
…(input.input !== undefined && {
input: input.input
}),
…(input.output !== undefined && {
output: input.output
}),
…(input.error !== undefined && {
error: input.error
})
};
}

export function validateProductionTask(task) {
validateBaseRecord(task, “task”);

requireString(task.projectId, “task.projectId”);
requireString(task.type, “task.type”);

requireStatus(
task.status,
TASK_STATUSES,
“task.status”
);

if (!Number.isInteger(task.attempts) || task.attempts < 0) {
throw new TypeError(
“task.attempts: должно быть целым числом не меньше нуля”
);
}

if (
typeof task.progress !== “number” ||
!Number.isFinite(task.progress) ||
task.progress < 0 ||
task.progress > 100
) {
throw new TypeError(
“task.progress: должно быть числом от 0 до 100”
);
}

return true;
}

// NORMALIZED ENGINE ERROR

export function normalizeEngineError(error, component = “engine”) {
const source = error instanceof Error
? error
: new Error(String(error));

return {
code: source.code ?? “ENGINE_ERROR”,
message: source.message,
component,
retryable: source.retryable ?? false,
details: source.details ?? null,
timestamp: now()
};
}
