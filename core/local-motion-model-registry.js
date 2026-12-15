export const LOCAL_MOTION_REGISTRY_VERSION = "1.0.0";

export const LOCAL_MOTION_MODEL_STATUSES = Object.freeze([
  "research_only", "evaluation", "production_candidate", "production_approved", "blocked"
]);

export const LICENSE_DECISIONS = Object.freeze([
  "allowed", "not_allowed", "review_required"
]);

export class LocalMotionRegistryError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "LocalMotionRegistryError";
    this.code = "LOCAL_MOTION_REGISTRY_ERROR";
    this.component = "local-motion-model-registry";
    this.retryable = false;
    this.details = details;
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function isText(value) { return typeof value === "string" && value.trim().length > 0; }

export function validateLocalMotionModel(manifest) {
  if (!isObject(manifest)) return { valid: false, errors: ["manifest must be an object"] };
  const errors = [];
  for (const field of ["id", "name", "version", "execution"]) {
    if (!isText(manifest[field])) errors.push(`${field} must be a non-empty string`);
  }
  if (manifest.execution !== "local") errors.push('execution must be "local"');
  if (!LOCAL_MOTION_MODEL_STATUSES.includes(manifest.status)) {
    errors.push(`status must be one of: ${LOCAL_MOTION_MODEL_STATUSES.join(", ")}`);
  }
  if (!Array.isArray(manifest.bodyTypes) || manifest.bodyTypes.length === 0
      || !manifest.bodyTypes.every(isText)) {
    errors.push("bodyTypes must be a non-empty array of body family names");
  }
  if (!Array.isArray(manifest.inputModes) || !manifest.inputModes.every(isText)) {
    errors.push("inputModes must be an array of non-empty strings");
  }
  if (!Array.isArray(manifest.outputFormats) || !manifest.outputFormats.every(isText)) {
    errors.push("outputFormats must be an array of non-empty strings");
  }
  if (typeof manifest.runtimeNetworkRequired !== "boolean") {
    errors.push("runtimeNetworkRequired must be boolean");
  }
  if (!Array.isArray(manifest.externalServices)
      || !manifest.externalServices.every(isText)) {
    errors.push("externalServices must be an array of non-empty strings");
  }
  if (!isObject(manifest.license)) {
    errors.push("license must be an object");
  } else {
    for (const field of ["code", "weights"]) {
      if (!isText(manifest.license[field])) errors.push(`license.${field} must be non-empty`);
    }
    if (!LICENSE_DECISIONS.includes(manifest.license.commercialUse)) {
      errors.push(`license.commercialUse must be one of: ${LICENSE_DECISIONS.join(", ")}`);
    }
    if (!LICENSE_DECISIONS.includes(manifest.license.redistribution)) {
      errors.push(`license.redistribution must be one of: ${LICENSE_DECISIONS.join(", ")}`);
    }
    if (typeof manifest.license.reviewed !== "boolean") {
      errors.push("license.reviewed must be boolean");
    }
    if (manifest.license.reviewed && !isText(manifest.license.evidence)) {
      errors.push("reviewed license requires evidence");
    }
  }
  if (manifest.status === "production_approved") {
    if (manifest.execution !== "local") errors.push("production model must run locally");
    if (manifest.runtimeNetworkRequired !== false) errors.push("production model must not require network at runtime");
    if (!Array.isArray(manifest.externalServices) || manifest.externalServices.length !== 0) errors.push("production model must not require external services");
    if (manifest.license?.commercialUse !== "allowed") errors.push("production model requires commercial-use approval");
    if (manifest.license?.redistribution !== "allowed") errors.push("production model requires redistribution approval");
    if (manifest.license?.reviewed !== true) errors.push("production model requires a completed license review");
  }
  return { valid: errors.length === 0, errors };
}

export function assertLocalMotionModel(manifest) {
  const result = validateLocalMotionModel(manifest);
  if (!result.valid) throw new LocalMotionRegistryError("Invalid local motion model manifest", result);
  return manifest;
}

export const LOCAL_MOTION_MODEL_CATALOG = Object.freeze([
  Object.freeze({
    id: "wan2.2-ti2v-5b",
    name: "Wan 2.2 TI2V-5B",
    version: "2.2",
    status: "evaluation",
    execution: "local",
    bodyTypes: ["humanoid", "bird", "quadruped", "stylized_character", "object"],
    inputModes: ["image", "text_and_image"],
    outputFormats: ["mp4"],
    runtimeNetworkRequired: false,
    externalServices: [],
    license: {
      code: "Apache-2.0",
      weights: "Apache-2.0",
      commercialUse: "allowed",
      redistribution: "allowed",
      reviewed: true,
      evidence: "Official Wan-AI/Wan2.2-TI2V-5B model card declares Apache-2.0; official Wan-Video/Wan2.2 repository documents local text-image-to-video inference."
    },
    notes: "Primary open local image-to-video candidate for the first moving KinoMaster scenes. Official 720p recipe lists a single GPU with at least 24 GB VRAM; evaluate on the user's actual hardware and test character identity consistency before production approval."
  }),
  Object.freeze({
    id: "nvidia-kimodo-soma-rp-v1.2",
    name: "NVIDIA Kimodo SOMA RP v1.2",
    version: "1.2",
    status: "evaluation",
    execution: "local",
    bodyTypes: ["humanoid", "robot"],
    inputModes: ["text", "kinematic_constraints"],
    outputFormats: ["skeleton_motion"],
    runtimeNetworkRequired: false,
    externalServices: [],
    license: {
      code: "Apache-2.0",
      weights: "NVIDIA Open Model License",
      commercialUse: "review_required",
      redistribution: "review_required",
      reviewed: false,
      evidence: ""
    },
    notes: "Human/robot motion only. Validate text encoder terms, skeleton mapping and local hardware before approval."
  }),
  Object.freeze({
    id: "unimate-uniml3d",
    name: "UniMate / UniML3D",
    version: "research-release",
    status: "research_only",
    execution: "local",
    bodyTypes: ["humanoid", "quadruped", "bird", "aquatic", "insectoid", "serpentine", "articulated_object"],
    inputModes: ["text", "skeleton"],
    outputFormats: ["skeleton_motion"],
    runtimeNetworkRequired: false,
    externalServices: [],
    license: {
      code: "MIT",
      weights: "CC BY-NC 4.0",
      commercialUse: "not_allowed",
      redistribution: "review_required",
      reviewed: true,
      evidence: "Published model card identifies the released checkpoints as non-commercial."
    },
    notes: "Broad body-family research candidate. Do not use its released checkpoints in a commercial product."
  }),
  Object.freeze({
    id: "kirin-animal-motion",
    name: "Kirin animal motion",
    version: "research-release",
    status: "evaluation",
    execution: "local",
    bodyTypes: ["quadruped"],
    inputModes: ["text", "image", "text_and_image"],
    outputFormats: ["skeleton_motion", "animated_mesh"],
    runtimeNetworkRequired: false,
    externalServices: ["RODIN API for the documented mesh-animation route"],
    license: {
      code: "MIT",
      weights: "MIT model card; dependency and checkpoint terms require separate review",
      commercialUse: "review_required",
      redistribution: "review_required",
      reviewed: false,
      evidence: ""
    },
    notes: "Quadruped-only research candidate. Isolate local motion generation from its documented external mesh-animation step before any integration."
  })
]);

export function listLocalMotionModels(options = {}) {
  const { bodyType, includeResearch = false } = options;
  return LOCAL_MOTION_MODEL_CATALOG.filter(model => {
    if (bodyType && !model.bodyTypes.includes(bodyType)) return false;
    if (includeResearch) return model.status !== "blocked";
    return model.status === "production_approved";
  });
}

export function selectProductionMotionModel(bodyType) {
  if (!isText(bodyType)) {
    throw new LocalMotionRegistryError("bodyType must be a non-empty string");
  }
  const matches = listLocalMotionModels({ bodyType });
  return matches[0] ?? null;
}
