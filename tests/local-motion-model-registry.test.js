import test from "node:test";
import assert from "node:assert/strict";
import {
  LOCAL_MOTION_MODEL_CATALOG, validateLocalMotionModel,
  assertLocalMotionModel, listLocalMotionModels,
  selectProductionMotionModel, LocalMotionRegistryError
} from "../core/local-motion-model-registry.js";

test("all built-in research manifests are structurally valid", () => {
  for (const manifest of LOCAL_MOTION_MODEL_CATALOG) {
    assert.equal(validateLocalMotionModel(manifest).valid, true, manifest.id);
  }
});

test("Wan 2.2 TI2V-5B is listed as an open local evaluation candidate, not production-approved", () => {
  const wan = LOCAL_MOTION_MODEL_CATALOG.find(x => x.id === "wan2.2-ti2v-5b");
  assert.ok(wan);
  assert.equal(validateLocalMotionModel(wan).valid, true);
  assert.equal(wan.status, "evaluation");
  assert.equal(wan.execution, "local");
  assert.equal(wan.license.code, "Apache-2.0");
  assert.equal(wan.license.commercialUse, "allowed");
  assert.equal(selectProductionMotionModel("bird"), null);
  assert.ok(listLocalMotionModels({ bodyType: "bird", includeResearch: true }).some(x => x.id === "wan2.2-ti2v-5b"));
});

test("production selection never chooses a research or unreviewed model", () => {
  assert.equal(selectProductionMotionModel("humanoid"), null);
  assert.equal(selectProductionMotionModel("bird"), null);
  assert.equal(selectProductionMotionModel("quadruped"), null);
  assert.deepEqual(listLocalMotionModels(), []);
});

test("research listing is body-family aware", () => {
  assert.deepEqual(
    listLocalMotionModels({ bodyType: "bird", includeResearch: true }).map(x => x.id),
    ["wan2.2-ti2v-5b", "unimate-uniml3d"]
  );
  assert.deepEqual(
    listLocalMotionModels({ bodyType: "quadruped", includeResearch: true }).map(x => x.id),
    ["wan2.2-ti2v-5b", "unimate-uniml3d", "kirin-animal-motion"]
  );
});

test("non-commercial checkpoints cannot be approved for production", () => {
  const unimate = LOCAL_MOTION_MODEL_CATALOG.find(x => x.id === "unimate-uniml3d");
  const invalid = {
    ...unimate,
    status: "production_approved",
    license: { ...unimate.license, reviewed: true, commercialUse: "not_allowed" }
  };
  assert.equal(validateLocalMotionModel(invalid).valid, false);
  assert.throws(() => assertLocalMotionModel(invalid), LocalMotionRegistryError);
});

test("production approval requires local offline execution and reviewed licenses", () => {
  const base = {
    id: "test-model", name: "Test", version: "1", status: "production_approved",
    execution: "local", bodyTypes: ["humanoid"], inputModes: ["text"],
    outputFormats: ["skeleton_motion"], runtimeNetworkRequired: false,
    externalServices: [],
    license: {
      code: "Apache-2.0", weights: "Apache-2.0",
      commercialUse: "allowed", redistribution: "allowed",
      reviewed: true, evidence: "Verified model card and license text"
    }
  };
  assert.equal(validateLocalMotionModel(base).valid, true);
  assert.equal(validateLocalMotionModel({ ...base, runtimeNetworkRequired: true }).valid, false);
  assert.equal(validateLocalMotionModel({ ...base, externalServices: ["remote-renderer"] }).valid, false);
  assert.equal(validateLocalMotionModel({
    ...base, license: { ...base.license, reviewed: false }
  }).valid, false);
});

test("cloud-only models and unknown license decisions are rejected", () => {
  const base = {
    id: "bad", name: "Bad", version: "1", status: "evaluation",
    execution: "cloud", bodyTypes: ["humanoid"], inputModes: ["text"],
    outputFormats: ["video"], runtimeNetworkRequired: true, externalServices: [],
    license: {
      code: "unknown", weights: "unknown", commercialUse: "unknown",
      redistribution: "review_required", reviewed: false, evidence: ""
    }
  };
  assert.equal(validateLocalMotionModel(base).valid, false);
});

test("invalid selector input fails clearly", () => {
  assert.throws(() => selectProductionMotionModel(""), LocalMotionRegistryError);
});
