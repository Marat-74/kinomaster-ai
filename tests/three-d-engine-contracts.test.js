import test from "node:test";
import assert from "node:assert/strict";
import {
  THREE_D_SCHEMA_VERSION, create3DCharacterAsset, validate3DCharacterAsset,
  createMotionRequest, validateMotionRequest, createMotionClip,
  create3DScene, validate3DScene, createRenderJob, validateRenderJob,
  ThreeDEngineValidationError
} from "../core/three-d-engine-contracts.js";

const character = (extra = {}) => create3DCharacterAsset({
  characterId: "char_goose", name: "Кузьма", bodyType: "bird",
  modelFormat: "glb", assetUri: "file:///assets/kuzma.glb",
  identity: { appearance: "белый гусь, коричневая кепка" },
  provenance: { origin: "user_upload", license: "user_owned" },
  ...extra
});

test("3D character asset stores a volumetric bird identity", () => {
  const asset = character();
  assert.equal(asset.schemaVersion, THREE_D_SCHEMA_VERSION);
  assert.equal(asset.dimension, 3);
  assert.equal(asset.bodyType, "bird");
  assert.equal(asset.riggingStatus, "unrigged");
  assert.equal(validate3DCharacterAsset(asset).valid, true);
});

test("2D puppet assets are rejected", () => {
  const result = validate3DCharacterAsset({ ...character(), dimension: 2 });
  assert.equal(result.valid, false);
  assert.match(result.errors.join(" "), /2D puppet/);
});

test("ready rig requires a real skeleton and valid joint parents", () => {
  const valid = character({
    riggingStatus: "ready",
    skeleton: { profileId: "bird_v1", joints: [
      { name: "root" }, { name: "body", parent: "root" }, { name: "left_wing", parent: "body" }
    ] }
  });
  assert.equal(validate3DCharacterAsset(valid).valid, true);
  assert.throws(() => character({ riggingStatus: "ready" }), ThreeDEngineValidationError);
  assert.throws(() => character({
    riggingStatus: "ready",
    skeleton: { profileId: "bird_v1", joints: [{ name: "wing", parent: "missing" }] }
  }), ThreeDEngineValidationError);
});

test("motion request is semantic and body-type aware", () => {
  const request = createMotionRequest({
    characterAssetId: "char_goose", bodyType: "bird",
    action: "гусь делает несколько шагов, поворачивает голову и машет крыльями",
    durationSeconds: 4, actorIds: ["char_goose"],
    constraints: { mustPreserve: ["beak identity", "wing anatomy"], avoid: ["human arms"] }
  });
  assert.equal(validateMotionRequest(request).valid, true);
  assert.equal(request.bodyType, "bird");
  assert.throws(() => createMotionRequest({
    characterAssetId: "c1", bodyType: "bird", action: "walk", durationSeconds: 0,
    constraints: {}
  }), ThreeDEngineValidationError);
});

test("motion clip metadata is checked against duration and frame rate", () => {
  const clip = createMotionClip({
    characterAssetId: "c1", skeletonProfileId: "bird_v1",
    assetUri: "file:///motions/walk.glb", durationSeconds: 2,
    fps: 24, frameCount: 48, status: "ready"
  });
  assert.equal(clip.frameCount, 48);
  assert.throws(() => createMotionClip({
    characterAssetId: "c1", skeletonProfileId: "bird_v1",
    assetUri: "file:///motions/bad.glb", durationSeconds: 2,
    fps: 24, frameCount: 5, status: "ready"
  }), ThreeDEngineValidationError);
});

test("scene keeps character actions separate from character dialogue", () => {
  const scene = create3DScene({
    projectId: "project_1", sceneDescription: "Утренний двор",
    characterAssetIds: ["petrovich_3d", "kuzma_3d"],
    shots: [{
      id: "shot_1", description: "Общий план двора", camera: "wide",
      durationSeconds: 5,
      actions: [
        { characterAssetId: "petrovich_3d", action: "выходит во двор", emotion: "neutral" },
        { characterAssetId: "kuzma_3d", action: "стоит возле лавочки", emotion: "curious" }
      ],
      dialogue: [
        { speakerCharacterId: "petrovich_3d", text: "Кузьма, ты опять здесь?" }
      ]
    }]
  });
  assert.equal(validate3DScene(scene).valid, true);
  assert.throws(() => create3DScene({
    projectId: "p1", sceneDescription: "Двор", characterAssetIds: [],
    shots: [{
      id: "s1", description: "План", camera: "wide", durationSeconds: 2,
      actions: [], dialogue: [{ speakerCharacterId: "narrator", text: "Однажды утром", narrator: true }]
    }]
  }), ThreeDEngineValidationError);
});

test("render jobs are local and default to vertical 3D output", () => {
  const job = createRenderJob({ sceneId: "scene_1" });
  assert.equal(validateRenderJob(job).valid, true);
  assert.equal(job.execution, "local");
  assert.equal(job.renderer, "blender");
  assert.equal(job.output.width, 1080);
  assert.equal(job.output.height, 1920);
  assert.throws(() => createRenderJob({ sceneId: "s1", execution: "cloud" }), ThreeDEngineValidationError);
  assert.throws(() => createRenderJob({ sceneId: "s1", renderer: "remote_video_api" }), ThreeDEngineValidationError);
});
