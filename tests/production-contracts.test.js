
import test from "node:test";
import assert from "node:assert/strict";

import * as contracts from "../core/production-contracts.js";

const {
  PRODUCTION_TASK_STATUSES,
  PROVIDER_JOB_STATUSES,
  ProductionContractError,
  createProductionTaskRecord,
  validateProductionTaskRecord,
  createTaskDependency,
  validateTaskDependency,
  createProviderJob,
  validateProviderJob,
  createMediaAsset,
  validateMediaAsset,
  createAudioAsset,
  validateAudioAsset,
  createQualityReport,
  validateQualityReport,
  createExportRecord,
  validateExport,
  createBudgetApproval,
  validateBudgetApproval,
  createProductionEvent,
  validateProductionEvent,
  validateDependencyGraph
} = contracts;

test("production task receives safe defaults", () => {
  const task = createProductionTaskRecord({
    projectId: "project_1",
    type: "generate_scene",
    idempotencyKey: "scene_1_video_v1"
  });

  assert.equal(task.status, PRODUCTION_TASK_STATUSES.PENDING);
  assert.deepEqual(task.dependencyIds, []);
  assert.equal(task.attempts, 0);
  assert.equal(task.maxAttempts, 3);
  assert.equal(task.progress, 0);
  assert.equal(validateProductionTaskRecord(task).valid, true);
  assert.deepEqual(JSON.parse(JSON.stringify(task)), task);
});

test("production task rejects invalid progress and missing idempotency key", () => {
  assert.throws(
    () => createProductionTaskRecord({
      projectId: "p1",
      type: "video"
    }),
    ProductionContractError
  );

  const task = createProductionTaskRecord({
    projectId: "p1",
    type: "video",
    idempotencyKey: "video_1"
  });

  assert.equal(
    validateProductionTaskRecord({
      ...task,
      progress: 101
    }).valid,
    false
  );
});

test("dependency records reject self-dependency", () => {
  assert.throws(
    () => createTaskDependency({
      projectId: "p1",
      taskId: "task_1",
      dependsOnTaskId: "task_1"
    }),
    ProductionContractError
  );

  const dependency = createTaskDependency({
    projectId: "p1",
    taskId: "task_2",
    dependsOnTaskId: "task_1"
  });

  assert.equal(validateTaskDependency(dependency).valid, true);
});

test("dependency graph accepts a valid sequence", () => {
  const result = validateDependencyGraph(
    [{ id: "a" }, { id: "b" }, { id: "c" }],
    [
      { taskId: "b", dependsOnTaskId: "a" },
      { taskId: "c", dependsOnTaskId: "b" }
    ]
  );

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test("dependency graph rejects cycles and unknown tasks", () => {
  const cycle = validateDependencyGraph(
    [{ id: "a" }, { id: "b" }],
    [
      { taskId: "a", dependsOnTaskId: "b" },
      { taskId: "b", dependsOnTaskId: "a" }
    ]
  );

  assert.equal(cycle.valid, false);
  assert.ok(cycle.errors.some(error => error.includes("cycle")));

  const unknown = validateDependencyGraph(
    [{ id: "a" }],
    [{ taskId: "a", dependsOnTaskId: "missing" }]
  );

  assert.equal(unknown.valid, false);
});

test("provider job is separate from internal task status", () => {
  const task = createProductionTaskRecord({
    projectId: "p1",
    type: "generate_video",
    idempotencyKey: "shot_1_video"
  });

  const providerJob = createProviderJob({
    projectId: "p1",
    taskId: task.id,
    providerId: "test-provider",
    operation: "video-generation",
    providerJobId: "external-123",
    status: PROVIDER_JOB_STATUSES.QUEUED
  });

  assert.equal(task.status, PRODUCTION_TASK_STATUSES.PENDING);
  assert.equal(providerJob.status, PROVIDER_JOB_STATUSES.QUEUED);
  assert.equal(validateProviderJob(providerJob).valid, true);
});

test("media asset preserves provenance and license metadata", () => {
  const asset = createMediaAsset({
    projectId: "p1",
    type: "video",
    storageKey: "projects/p1/scenes/scene1.mp4",
    mimeType: "video/mp4",
    sizeBytes: 1024,
    durationSeconds: 5,
    provenance: {
      source: "generated",
      taskId: "task_1"
    },
    license: {
      status: "to_be_verified"
    }
  });

  assert.equal(validateMediaAsset(asset).valid, true);
  assert.equal(asset.provenance.source, "generated");
});

test("audio asset validates dialogue and audio metadata", () => {
  const audio = createAudioAsset({
    projectId: "p1",
    storageKey: "projects/p1/audio/dialogue.wav",
    audioType: "dialogue",
    durationSeconds: 3,
    sampleRate: 48000,
    channels: 2,
    characterId: "petrovich",
    dialogueText: "Где мой пирожок?"
  });

  assert.equal(validateAudioAsset(audio).valid, true);
});

test("quality report validates checks and score", () => {
  const report = createQualityReport({
    projectId: "p1",
    subjectId: "shot_1",
    subjectType: "shot",
    status: "passed",
    score: 95,
    checks: [
      { name: "identity_consistency", passed: true },
      { name: "visual_artifacts", passed: true }
    ]
  });

  assert.equal(validateQualityReport(report).valid, true);
});

test("export requires a storage key when completed", () => {
  const pending = createExportRecord({
    projectId: "p1",
    format: "mp4"
  });

  assert.equal(validateExport(pending).valid, true);

  assert.equal(
    validateExport({
      ...pending,
      status: "completed"
    }).valid,
    false
  );

  const completed = createExportRecord({
    projectId: "p1",
    format: "mp4",
    status: "completed",
    storageKey: "projects/p1/final.mp4"
  });

  assert.equal(validateExport(completed).valid, true);
});

test("budget approval starts pending and requires an explicit decision", () => {
  const approval = createBudgetApproval({
    projectId: "p1",
    currency: "USD",
    purpose: "video generation",
    estimatedAmount: 2.5
  });

  assert.equal(approval.decision, "pending");
  assert.equal(validateBudgetApproval(approval).valid, true);

  assert.equal(
    validateBudgetApproval({
      ...approval,
      decision: "approved"
    }).valid,
    false
  );

  const approved = createBudgetApproval({
    projectId: "p1",
    currency: "USD",
    purpose: "video generation",
    estimatedAmount: 2.5,
    approvedAmount: 2.5,
    decision: "approved",
    decidedAt: new Date().toISOString()
  });

  assert.equal(validateBudgetApproval(approved).valid, true);
});

test("production event records an audit event", () => {
  const event = createProductionEvent({
    projectId: "p1",
    eventType: "created",
    entityId: "task_1",
    payload: {
      source: "production-orchestrator"
    }
  });

  assert.equal(validateProductionEvent(event).valid, true);
});

test("records reject circular and non-JSON data", () => {
  const circular = {};
  circular.self = circular;

  assert.throws(
    () => createProductionTaskRecord({
      projectId: "p1",
      type: "video",
      idempotencyKey: "video_1",
      metadata: circular
    }),
    ProductionContractError
  );

  assert.throws(
    () => createMediaAsset({
      projectId: "p1",
      type: "image",
      storageKey: "image.png",
      metadata: { invalid: undefined }
    }),
    ProductionContractError
  );
});
