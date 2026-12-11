import test from "node:test";
import assert from "node:assert/strict";

import * as engine from "../core/engine-contracts.js";

const {
  ENGINE_SCHEMA_VERSION, PROJECT_STATUSES, SCENE_STATUSES, TASK_STATUSES,
  EngineValidationError, createProject, validateProject, assertProject,
  createCharacter, updateCharacter, validateCharacter, assertCharacter,
  createShot, validateShot, assertShot, createScene, validateScene, assertScene,
  createProductionTask, validateProductionTask, assertProductionTask,
  normalizeEngineError
} = engine;

const shotInput = { sequence: 1, shotDescription: "Общий план", durationSeconds: 3, visualPrompt: "Двор" };
const sceneInput = { projectId: "project_1", sequence: 1, description: "Двор", estimatedDurationSeconds: 5 };

const project = () => createProject({ title: "Гусь-беглец" });
const character = () => createCharacter({ name: "Кузьма" });
const scene = (extra = {}) => createScene({ ...sceneInput, ...extra });
const task = () => createProductionTask({ projectId: "project_1", type: "video" });

const records = [
  ["project", project, validateProject, assertProject],
  ["character", character, validateCharacter, assertCharacter],
  ["scene", scene, validateScene, assertScene],
  ["task", task, validateProductionTask, assertProductionTask]
];

test("version and statuses match the documents", () => {
  assert.equal(ENGINE_SCHEMA_VERSION, "1.0");
  assert.deepEqual(Object.values(PROJECT_STATUSES),
    ["draft", "planning", "ready", "generating", "editing", "completed", "failed", "cancelled"]);
  assert.deepEqual(Object.values(SCENE_STATUSES),
    ["planned", "queued", "generating", "generated", "reviewing", "approved", "failed", "cancelled"]);
  assert.deepEqual(Object.values(TASK_STATUSES),
    ["pending", "queued", "processing", "completed", "failed", "cancelled"]);
});

test("minimal records are valid, unique and JSON-compatible", () => {
  for (const [name, create, validate, assertRecord] of records) {
    const record = create();
    assert.deepEqual(validate(record), { valid: true, errors: [] }, name);
    assert.equal(assertRecord(record), record);
    assert.equal(record.schemaVersion, ENGINE_SCHEMA_VERSION);
    assert.equal(record.createdAt, record.updatedAt);
    assert.notEqual(record.id, create().id);
    assert.deepEqual(JSON.parse(JSON.stringify(record)), record);
  }
  assert.equal(project().status, "draft");
  assert.equal(scene().status, "planned");
  assert.equal(task().status, "pending");
});

test("partial character sections are completed with defaults", () => {
  const record = createCharacter({
    name: "Петрович",
    visualIdentity: { clothing: ["кепка"], bodyType: undefined },
    personality: { behavior: "ворчит" }
  });
  assert.deepEqual(record.visualIdentity.clothing, ["кепка"]);
  assert.equal(record.visualIdentity.bodyType, "");
  assert.equal(record.personality.behavior, "ворчит");
  assert.deepEqual(record.personality.emotionalTraits, []);
});

test("character identity and voice persist across updates", () => {
  const first = createCharacter({
    name: "Петрович",
    preferredVoice: "voice_1",
    visualIdentity: { clothing: ["кепка"], faceDescription: "усы" }
  });
  const second = updateCharacter(first, { visualIdentity: { clothing: ["тулуп"] } });
  assert.equal(second.id, first.id);
  assert.equal(second.createdAt, first.createdAt);
  assert.equal(second.preferredVoice, "voice_1");
  assert.equal(second.visualIdentity.faceDescription, "усы");
  assert.deepEqual(first.visualIdentity.clothing, ["кепка"]);
  assert.throws(() => updateCharacter(first, { id: "other" }), EngineValidationError);
});

test("input is copied, not shared", () => {
  const characterIds = ["c1"];
  const record = createProject({ title: "a", characterIds });
  characterIds.push("c2");
  assert.deepEqual(record.characterIds, ["c1"]);
});

test("missing or wrong fields are rejected", () => {
  for (const create of [createProject, createCharacter, createShot, createScene, createProductionTask]) {
    assert.throws(() => create(), EngineValidationError);
    assert.throws(() => create(null), EngineValidationError);
  }
  for (const [name, create, validate, assertRecord] of records) {
    for (const broken of [{ id: "" }, { schemaVersion: "2.0" }]) {
      assert.equal(validate({ ...create(), ...broken }).valid, false, name);
      assert.throws(() => assertRecord({ ...create(), ...broken }), EngineValidationError);
    }
    assert.equal(validate(null).valid, false);
  }
  assert.throws(() => createProject({ title: "a", status: "unknown" }), EngineValidationError);
  assert.throws(() => createCharacter({ name: "a", personality: "злой" }), EngineValidationError);
  assert.throws(() => scene({ status: "completed" }), EngineValidationError);
});

test("bad timestamps are rejected", () => {
  const bad = ["2026-02-30T00:00:00Z", "2026-12-08", "2026-12-08T10:00:00+05:00", "вчера", 0];
  for (const createdAt of bad) {
    for (const [name, create, validate] of records) {
      assert.equal(validate({ ...create(), createdAt }).valid, false, `${name} ${createdAt}`);
    }
  }
  assert.throws(() => createProject({
    title: "a", createdAt: "2026-12-08T10:00:00Z", updatedAt: "2026-12-07T10:00:00Z"
  }), EngineValidationError);
});

test("scene timestamps are optional for stored records", () => {
  const { createdAt, updatedAt, ...stored } = scene();
  assert.equal(validateScene(stored).valid, true);
});

test("duplicate IDs are rejected", () => {
  assert.throws(() => createProject({ title: "a", characterIds: ["c", "c"] }), EngineValidationError);
  assert.throws(() => scene({ characterIds: ["c", "c"] }), EngineValidationError);
  assert.throws(() => scene({ shots: [{ ...shotInput, id: "s" }, { ...shotInput, id: "s" }] }),
    EngineValidationError);
});

test("shots are completed and linked to their scene", () => {
  const record = scene({ shots: [shotInput] });
  assert.equal(record.shots[0].sceneId, record.id);
  assert.equal(record.shots[0].camera.movement, "");
  assert.equal(assertShot(record.shots[0]), record.shots[0]);
  const custom = createShot({ ...shotInput, sceneId: "s", camera: { movement: "crane" } });
  assert.equal(validateShot(custom).valid, true);
});

test("invalid shots are rejected", () => {
  const broken = [
    { sceneId: "other" }, { durationSeconds: 0 }, { visualPrompt: "" },
    { camera: "pan" }, { camera: { angle: 5 } }, { sequence: 1.5 }
  ];
  for (const change of broken) {
    assert.throws(() => scene({ shots: [{ ...shotInput, ...change }] }), EngineValidationError);
  }
  assert.throws(() => scene({ shots: [null] }), EngineValidationError);
  assert.equal(validateScene({ ...scene(), shots: new Array(1) }).valid, false);
});

test("cycles and unsupported types are rejected", () => {
  const cycle = {};
  cycle.self = cycle;
  const unsupported = [cycle, () => 1, 1n, Symbol("x"), NaN, Infinity, new Date(), new Map(), [undefined]];
  for (const value of unsupported) {
    assert.throws(() => createProject({ title: "a", production: { value } }), EngineValidationError);
    assert.throws(() => scene({ environment: { value } }), EngineValidationError);
  }
  const shared = { a: 1 };
  assert.doesNotThrow(() => createProject({ title: "a", audio: [shared, shared] }));
});

test("errors are normalized", () => {
  const keys = ["code", "message", "component", "retryable", "details", "timestamp"];
  for (const value of [null, undefined, "text", 5, new Error("boom"), {}]) {
    const result = normalizeEngineError(value);
    assert.deepEqual(Object.keys(result), keys);
    assert.doesNotThrow(() => JSON.stringify(result));
  }
  const result = normalizeEngineError(new Error("boom"), { component: "video", retryable: true });
  assert.equal(result.message, "boom");
  assert.equal(result.component, "video");
  assert.equal(result.retryable, true);
});

test("secrets are removed from messages and details", () => {
  const secret = "SECRETVALUE123456";
  const messages = [
    `Bearer ${secret}`, `Authorization: Token ${secret}`, `Cookie: session=${secret}`,
    `https://x.test/a?api_key=${secret}`, `https://user:${secret}@x.test/`,
    `client_secret=${secret}`, `{"password":"${secret}"}`, `sk-${secret}`,
    `eyJhbGci.${secret}.sig`, `-----BEGIN PRIVATE KEY-----\n${secret}\n-----END PRIVATE KEY-----`
  ];
  for (const message of messages) {
    assert.ok(!normalizeEngineError(message).message.includes(secret), message);
  }
  const details = { apiKey: secret, key: secret, nested: [{ access_token: secret, note: `token=${secret}` }] };
  details.self = details;
  details.cause = new Error(`password=${secret}`);
  const result = normalizeEngineError({ message: "fail", details });
  assert.ok(!JSON.stringify(result).includes(secret));
  assert.equal(result.details.self, "[Circular]");
});
