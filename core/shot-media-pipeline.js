/**
 * Shot media pipeline orchestration.
 *
 * This module connects validated screenplay shots to the existing image and
 * Wan image-to-video routes. Character lookup/reference preparation and HTTP
 * calls are injected so the pipeline can be tested without provider calls.
 *
 * resolveShotReference({ characterIds, shot, scene, signal }) must resolve
 * every ID from the character library and return one scene reference image:
 * { referenceImageDataUrl, identityPrompt? }. The returned image must be
 * composed/prepared from the library's real reference assets, not invented
 * character descriptions. The current image/video API accepts one reference
 * image per shot.
 */

export const SHOT_MEDIA_TASK_TYPE = "shot_media_pipeline";
export const SHOT_MEDIA_PIPELINE_VERSION = "1.0.0";

import { buildVisualRepairPrompt, shouldRetryVisualQc } from "./visual-shot-repair.js";

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function buildCompactKeyframePrompt({ scene, shot, identityPrompt = "" }) {
  const clean = value => String(value ?? "").replace(/\\s+/gu, " ").trim();
  const action = clean(shot.action || shot.shotDescription || shot.visualPrompt);
  const title = clean(scene.title);
  const emotion = clean(shot.emotion);
  const framing = clean(shot.camera?.framing);
  const identity = clean(identityPrompt).slice(0, 420);
  const fixed = "Сохранить внешность, одежду и пропорции героев по приложенным эталонным фото.";
  const compose = text => [
    title ? `Сцена: ${title}.` : "",
    `Действие: ${text}.`,
    emotion ? `Эмоция: ${emotion}.` : "",
    framing ? `План: ${framing}.` : "",
    identity ? `Персонажи: ${identity}` : "",
    fixed
  ].filter(Boolean).join("\\n");
  let prompt = compose(action);
  if (prompt.length > 2048) {
    const overhead = compose("").length;
    const limit = Math.max(250, 2048 - overhead - 1);
    prompt = compose(action.slice(0, limit).trimEnd() + "…");
  }
  return prompt.slice(0, 2048);
}

function requireFunction(value, name) {
  if (typeof value !== "function") {
    throw new TypeError(`${name} must be a function`);
  }
}

function requireText(value, name) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(`${name} must be non-empty text`);
  }
}

function throwIfAborted(signal) {
  if (signal?.aborted) {
    const error = new Error("Shot media pipeline was cancelled");
    error.name = "AbortError";
    error.code = "ABORTED";
    error.retryable = false;
    throw error;
  }
}

function makeKey(projectId, sceneId, shotId) {
  return [projectId, sceneId, shotId].map(value =>
    encodeURIComponent(String(value))
  ).join(":");
}

/**
 * Enqueue one idempotent media task per planned shot.
 * The manager owns execution, retries, cancellation and status history.
 */
export async function enqueueProductionPlan(taskManager, plan, options = {}) {
  requireFunction(taskManager?.enqueueMany, "taskManager.enqueueMany");

  if (!isObject(plan) || !Array.isArray(plan.scenes) || !plan.scenes.length) {
    throw new TypeError("plan must contain at least one scene");
  }
  requireText(plan.projectId, "plan.projectId");

  const selectedIds = Array.isArray(plan.selectedCharacterIds)
    ? [...plan.selectedCharacterIds]
    : [];

  if (!selectedIds.length || selectedIds.some(id => typeof id !== "string" || !id.trim())) {
    throw new TypeError("plan.selectedCharacterIds must contain character IDs");
  }

  const selected = new Set(selectedIds);
  const inputs = [];

  for (const scene of plan.scenes) {
    if (!isObject(scene) || !Array.isArray(scene.shots) || !scene.shots.length) {
      throw new TypeError("Every planned scene must contain shots");
    }
    requireText(scene.id, "scene.id");

    for (const shot of scene.shots) {
      if (!isObject(shot)) throw new TypeError("Every shot must be an object");
      requireText(shot.id, "shot.id");
      requireText(shot.visualPrompt, "shot.visualPrompt");
      if (!Array.isArray(shot.characterIds)) {
        throw new TypeError(`shot ${shot.id} must contain characterIds`);
      }
      for (const characterId of shot.characterIds) {
        if (!selected.has(characterId)) {
          throw new Error(`Shot ${shot.id} references an unselected character: ${characterId}`);
        }
      }

      const key = makeKey(plan.projectId, scene.id, shot.id);
      inputs.push({
        id: `media_${key}`,
        projectId: plan.projectId,
        type: SHOT_MEDIA_TASK_TYPE,
        idempotencyKey: key,
        dependencyIds: [],
        maxAttempts: options.maxAttempts ?? 3,
        payload: {
          pipelineVersion: SHOT_MEDIA_PIPELINE_VERSION,
          selectedCharacterIds: selectedIds,
          scene,
          shot
        },
        config: {
          imageProvider: options.imageProvider ?? "kinomaster-image-adapter",
          motionProvider: options.motionProvider ?? "kinomaster-wan-adapter"
        }
      });
    }
  }

  return taskManager.enqueueMany(inputs);
}

/**
 * Create a task-manager handler that performs one shot:
 * library refs -> keyframe -> Wan image-to-video job.
 */
export function createShotMediaTaskHandler(adapters) {
  requireFunction(adapters?.resolveShotReference, "adapters.resolveShotReference");
  requireFunction(adapters?.generateKeyframe, "adapters.generateKeyframe");
  requireFunction(adapters?.createVideoJob, "adapters.createVideoJob");

  return async (task, context = {}) => {
    const payload = task?.payload;
    if (!isObject(payload) || payload.pipelineVersion !== SHOT_MEDIA_PIPELINE_VERSION) {
      throw new Error("Unsupported or missing shot media task payload");
    }

    const { scene, shot, selectedCharacterIds } = payload;
    if (!isObject(scene) || !isObject(shot)) {
      throw new Error("Shot media task is missing its scene or shot");
    }
    requireText(scene.id, "scene.id");
    requireText(shot.id, "shot.id");
    requireText(shot.visualPrompt, "shot.visualPrompt");

    const characterIds = Array.isArray(shot.characterIds) ? shot.characterIds : [];
    const selected = new Set(selectedCharacterIds ?? []);
    if (characterIds.some(id => !selected.has(id))) {
      throw new Error("Shot contains a character that was not selected for this project");
    }

    const signal = context.signal;
    throwIfAborted(signal);
    await context.updateProgress?.(5, { stage: "resolving_character_references" });

    const reference = await adapters.resolveShotReference({
      characterIds: [...characterIds],
      selectedCharacterIds: [...(selectedCharacterIds ?? [])],
      scene,
      shot,
      signal
    });

    throwIfAborted(signal);
    const referenceImages = Array.isArray(reference?.referenceImages)
      ? reference.referenceImages
      : (typeof reference?.referenceImageDataUrl === "string"
        ? [{ dataUrl: reference.referenceImageDataUrl }]
        : []);
    if (
      referenceImages.length < 1
      || referenceImages.length > 4
      || referenceImages.some(item =>
        !isObject(item)
        || typeof item.dataUrl !== "string"
        || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(item.dataUrl)
      )
    ) {
      throw new Error("Character library adapter did not return 1-4 valid saved character reference images");
    }

    const maxVisualRepairAttempts = Math.min(2, Math.max(0,
      Number.isInteger(adapters.maxVisualRepairAttempts) ? adapters.maxVisualRepairAttempts : 2
    ));
    const qcHistory = [];
    let repairAttempts = 0;
    let keyframe;
    let qc;
    let generationPrompt = keyframePrompt;

    for (let attempt = 0; attempt <= maxVisualRepairAttempts; attempt += 1) {
      throwIfAborted(signal);
      await context.updateProgress?.(attempt === 0 ? 25 : 35 + attempt * 10, {
        stage: attempt === 0 ? "generating_keyframe" : "repairing_keyframe",
        attempt: attempt + 1,
        maxAttempts: maxVisualRepairAttempts + 1
      });

      keyframe = await adapters.generateKeyframe({
        prompt: generationPrompt,
        referenceImages,
        scene,
        shot,
        revision: attempt + 1,
        repairAttempt: attempt,
        previousQc: attempt > 0 ? qc : null,
        signal
      });

      throwIfAborted(signal);
      if (!isObject(keyframe) || typeof keyframe.imageDataUrl !== "string"
          || !/^data:image\\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(keyframe.imageDataUrl)) {
        throw new Error("Image adapter did not return a valid keyframe image");
      }

      await context.updateProgress?.(65, {
        stage: "visual_quality_control",
        attempt: attempt + 1
      });

      if (typeof adapters.inspectKeyframe !== "function") {
        qc = {
          version: "1.0",
          status: "uncertain",
          confidence: null,
          summary: "Визуальный контролёр не подключён.",
          issues: [{
            code: "VISUAL_QC_UNAVAILABLE",
            severity: "warning",
            message: "Кадр не передан в видеодвижок: требуется проверка изображения."
          }]
        };
      } else {
        try {
          qc = await adapters.inspectKeyframe({
            imageDataUrl: keyframe.imageDataUrl,
            scene,
            shot,
            signal
          });
        } catch (error) {
          qc = {
            version: "1.0",
            status: "uncertain",
            confidence: null,
            summary: "Не удалось выполнить визуальную проверку.",
            issues: [{
              code: "VISUAL_QC_FAILED",
              severity: "warning",
              message: String(error?.message || error).slice(0, 300)
            }]
          };
        }
      }

      throwIfAborted(signal);
      const qcApproved = qc?.status === "approved"
        && Number.isFinite(qc.confidence)
        && qc.confidence >= 0.8
        && (!Array.isArray(qc.issues) || qc.issues.length === 0);

      qcHistory.push({
        attempt: attempt + 1,
        status: qc?.status || "uncertain",
        confidence: Number.isFinite(qc?.confidence) ? qc.confidence : null,
        summary: String(qc?.summary || "").slice(0, 300),
        issues: Array.isArray(qc?.issues) ? qc.issues.slice(0, 8) : []
      });

      if (qcApproved) break;
      if (attempt >= maxVisualRepairAttempts || !shouldRetryVisualQc(qc)) break;

      repairAttempts += 1;
      generationPrompt = buildVisualRepairPrompt({
        basePrompt: keyframePrompt,
        qc,
        attempt: repairAttempts,
        maxAttempts: maxVisualRepairAttempts
      });
    }

    const qcApproved = qc?.status === "approved"
      && Number.isFinite(qc.confidence)
      && qc.confidence >= 0.8
      && (!Array.isArray(qc.issues) || qc.issues.length === 0);

This module connects validated screenplay shots to the existing image and
 * Wan image-to-video routes. Character lookup/reference preparation and HTTP
 * calls are injected so the pipeline can be tested without provider calls.
 *
 * resolveShotReference({ characterIds, shot, scene, signal }) must resolve
 * every ID from the character library and return one scene reference image:
 * { referenceImageDataUrl, identityPrompt? }. The returned image must be
 * composed/prepared from the library's real reference assets, not invented
 * character descriptions. The current image/video API accepts one reference
 * image per shot.
 */

export const SHOT_MEDIA_TASK_TYPE = "shot_media_pipeline";
export const SHOT_MEDIA_PIPELINE_VERSION = "1.0.0";

import { buildVisualRepairPrompt, shouldRetryVisualQc } from "./visual-shot-repair.js";

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function buildCompactKeyframePrompt({ scene, shot, identityPrompt = "" }) {
  const clean = value => String(value ?? "").replace(/\\s+/gu, " ").trim();
  const action = clean(shot.action || shot.shotDescription || shot.visualPrompt);
  const title = clean(scene.title);
  const emotion = clean(shot.emotion);
  const framing = clean(shot.camera?.framing);
  const identity = clean(identityPrompt).slice(0, 420);
  const fixed = "Сохранить внешность, одежду и пропорции героев по приложенным эталонным фото.";
  const compose = text => [
    title ? `Сцена: ${title}.` : "",
    `Действие: ${text}.`,
    emotion ? `Эмоция: ${emotion}.` : "",
    framing ? `План: ${framing}.` : "",
    identity ? `Персонажи: ${identity}` : "",
    fixed
  ].filter(Boolean).join("\\n");
  let prompt = compose(action);
  if (prompt.length > 2048) {
    const overhead = compose("").length;
    const limit = Math.max(250, 2048 - overhead - 1);
    prompt = compose(action.slice(0, limit).trimEnd() + "…");
  }
  return prompt.slice(0, 2048);
}

function requireFunction(value, name) {
  if (typeof value !== "function") {
    throw new TypeError(`${name} must be a function`);
  }
}

function requireText(value, name) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(`${name} must be non-empty text`);
  }
}

function throwIfAborted(signal) {
  if (signal?.aborted) {
    const error = new Error("Shot media pipeline was cancelled");
    error.name = "AbortError";
    error.code = "ABORTED";
    error.retryable = false;
    throw error;
  }
}

function makeKey(projectId, sceneId, shotId) {
  return [projectId, sceneId, shotId].map(value =>
    encodeURIComponent(String(value))
  ).join(":");
}

/**
 * Enqueue one idempotent media task per planned shot.
 * The manager owns execution, retries, cancellation and status history.
 */
export async function enqueueProductionPlan(taskManager, plan, options = {}) {
  requireFunction(taskManager?.enqueueMany, "taskManager.enqueueMany");

  if (!isObject(plan) || !Array.isArray(plan.scenes) || !plan.scenes.length) {
    throw new TypeError("plan must contain at least one scene");
  }
  requireText(plan.projectId, "plan.projectId");

  const selectedIds = Array.isArray(plan.selectedCharacterIds)
    ? [...plan.selectedCharacterIds]
    : [];

  if (!selectedIds.length || selectedIds.some(id => typeof id !== "string" || !id.trim())) {
    throw new TypeError("plan.selectedCharacterIds must contain character IDs");
  }

  const selected = new Set(selectedIds);
  const inputs = [];

  for (const scene of plan.scenes) {
    if (!isObject(scene) || !Array.isArray(scene.shots) || !scene.shots.length) {
      throw new TypeError("Every planned scene must contain shots");
    }
    requireText(scene.id, "scene.id");

    for (const shot of scene.shots) {
      if (!isObject(shot)) throw new TypeError("Every shot must be an object");
      requireText(shot.id, "shot.id");
      requireText(shot.visualPrompt, "shot.visualPrompt");
      if (!Array.isArray(shot.characterIds)) {
        throw new TypeError(`shot ${shot.id} must contain characterIds`);
      }
      for (const characterId of shot.characterIds) {
        if (!selected.has(characterId)) {
          throw new Error(`Shot ${shot.id} references an unselected character: ${characterId}`);
        }
      }

      const key = makeKey(plan.projectId, scene.id, shot.id);
      inputs.push({
        id: `media_${key}`,
        projectId: plan.projectId,
        type: SHOT_MEDIA_TASK_TYPE,
        idempotencyKey: key,
        dependencyIds: [],
        maxAttempts: options.maxAttempts ?? 3,
        payload: {
          pipelineVersion: SHOT_MEDIA_PIPELINE_VERSION,
          selectedCharacterIds: selectedIds,
          scene,
          shot
        },
        config: {
          imageProvider: options.imageProvider ?? "kinomaster-image-adapter",
          motionProvider: options.motionProvider ?? "kinomaster-wan-adapter"
        }
      });
    }
  }

  return taskManager.enqueueMany(inputs);
}

/**
 * Create a task-manager handler that performs one shot:
 * library refs -> keyframe -> Wan image-to-video job.
 */
export function createShotMediaTaskHandler(adapters) {
  requireFunction(adapters?.resolveShotReference, "adapters.resolveShotReference");
  requireFunction(adapters?.generateKeyframe, "adapters.generateKeyframe");
  requireFunction(adapters?.createVideoJob, "adapters.createVideoJob");

  return async (task, context = {}) => {
    const payload = task?.payload;
    if (!isObject(payload) || payload.pipelineVersion !== SHOT_MEDIA_PIPELINE_VERSION) {
      throw new Error("Unsupported or missing shot media task payload");
    }

    const { scene, shot, selectedCharacterIds } = payload;
    if (!isObject(scene) || !isObject(shot)) {
      throw new Error("Shot media task is missing its scene or shot");
    }
    requireText(scene.id, "scene.id");
    requireText(shot.id, "shot.id");
    requireText(shot.visualPrompt, "shot.visualPrompt");

    const characterIds = Array.isArray(shot.characterIds) ? shot.characterIds : [];
    const selected = new Set(selectedCharacterIds ?? []);
    if (characterIds.some(id => !selected.has(id))) {
      throw new Error("Shot contains a character that was not selected for this project");
    }

    const signal = context.signal;
    throwIfAborted(signal);
    await context.updateProgress?.(5, { stage: "resolving_character_references" });

    const reference = await adapters.resolveShotReference({
      characterIds: [...characterIds],
      selectedCharacterIds: [...(selectedCharacterIds ?? [])],
      scene,
      shot,
      signal
    });

    throwIfAborted(signal);
    const referenceImages = Array.isArray(reference?.referenceImages)
      ? reference.referenceImages
      : (typeof reference?.referenceImageDataUrl === "string"
        ? [{ dataUrl: reference.referenceImageDataUrl }]
        : []);
    if (
      referenceImages.length < 1
      || referenceImages.length > 4
      || referenceImages.some(item =>
        !isObject(item)
        || typeof item.dataUrl !== "string"
        || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(item.dataUrl)
      )
    ) {
      throw new Error("Character library adapter did not return 1-4 valid saved character reference images");
    }

    await context.updateProgress?.(25, { stage: "generating_keyframe" });

    const keyframePrompt = buildCompactKeyframePrompt({
      scene,
      shot,
      identityPrompt: reference.identityPrompt
    });

    const keyframe = await adapters.generateKeyframe({
      prompt: keyframePrompt,
      referenceImages,
      scene,
      shot,
      signal
    });

    throwIfAborted(signal);
    if (!isObject(keyframe) || typeof keyframe.imageDataUrl !== "string"
        || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(keyframe.imageDataUrl)) {
      throw new Error("Image adapter did not return a valid keyframe image");
    }

    await context.updateProgress?.(65, { stage: "visual_quality_control" });

    // A missing or uncertain visual inspection must never pass a frame to motion.
    let qc;
    if (typeof adapters.inspectKeyframe !== "function") {
      qc = {
        version: "1.0",
        status: "uncertain",
        confidence: null,
        summary: "Визуальный контролёр не подключён.",
        issues: [{
          code: "VISUAL_QC_UNAVAILABLE",
          severity: "warning",
          message: "Кадр не передан в видеодвижок: требуется проверка изображения."
        }]
      };
    } else {
      try {
        qc = await adapters.inspectKeyframe({
          imageDataUrl: keyframe.imageDataUrl,
          scene,
          shot,
          signal
        });
      } catch (error) {
        qc = {
          version: "1.0",
          status: "uncertain",
          confidence: null,
          summary: "Не удалось выполнить визуальную проверку.",
          issues: [{
            code: "VISUAL_QC_FAILED",
            severity: "warning",
            message: String(error?.message || error).slice(0, 300)
          }]
        };
      }
    }

    throwIfAborted(signal);
    const qcApproved = qc?.status === "approved"
      && Number.isFinite(qc.confidence)
      && qc.confidence >= 0.8
      && (!Array.isArray(qc.issues) || qc.issues.length === 0);

    if (!qcApproved) {
      await context.updateProgress?.(100, {
        stage: "visual_review_required",
        qcStatus: qc?.status || "uncertain"
      });
      return {
        pipelineVersion: SHOT_MEDIA_PIPELINE_VERSION,
        projectId: task.projectId,
        sceneId: scene.id,
        shotId: shot.id,
        characterIds,
        keyframe: {
          provider: keyframe.provider ?? null,
          model: keyframe.model ?? null,
          assetId: keyframe.assetId ?? null
        },
        qc: {
          ...qc,
          status: qc?.status || "uncertain"
        },
        repair: { attempts: repairAttempts, maxAttempts: maxVisualRepairAttempts, history: qcHistory },
        video: {
          videoId: null,
          status: "blocked_by_visual_qc",
          provider: "kinomaster-self-hosted",
          model: "Wan 2.2 TI2V-5B"
        }
      };
    }

    await context.updateProgress?.(75, { stage: "submitting_wan_video_job" });

    const movementPrompt = [
      shot.visualPrompt,
      `Движение камеры: ${shot.camera?.movement || "static"}.`,
      `Эмоция: ${shot.emotion || "соответствует действию сцены"}.`,
      "Сохранить внешность и одежду персонажей как в эталонном кадре.",
      "Анимировать только описанное действие; не добавлять новых событий."
    ].join("\n");

    const videoJob = await adapters.createVideoJob({
      prompt: movementPrompt,
      referenceImageDataUrl: keyframe.imageDataUrl,
      scene,
      shot,
      signal
    });

    throwIfAborted(signal);
    if (!isObject(videoJob) || typeof videoJob.videoId !== "string" || !videoJob.videoId.trim()) {
      throw new Error("Wan adapter did not return a video job ID");
    }

    await context.updateProgress?.(90, {
      stage: "wan_job_submitted",
      videoId: videoJob.videoId
    });

    return {
      pipelineVersion: SHOT_MEDIA_PIPELINE_VERSION,
      projectId: task.projectId,
      sceneId: scene.id,
      shotId: shot.id,
      characterIds,
      keyframe: {
        provider: keyframe.provider ?? null,
        model: keyframe.model ?? null,
        assetId: keyframe.assetId ?? null
      },
      qc,
      repair: { attempts: repairAttempts, maxAttempts: maxVisualRepairAttempts, history: qcHistory },
      video: {
        videoId: videoJob.videoId,
        status: videoJob.status ?? "queued",
        provider: videoJob.provider ?? "kinomaster-self-hosted",
        model: videoJob.model ?? "Wan 2.2 TI2V-5B"
      }
    };
  };
}

/**
 * HTTP adapters for the existing KinoMaster Worker routes.
 * A jobId resolves references from Durable Object storage; tests may inject a resolver.
 */
export function createWorkerMediaAdapters(options = {}) {
  const baseUrl = String(options.baseUrl ?? "").replace(/\/+$/, "");
  requireText(baseUrl, "options.baseUrl");
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  requireFunction(fetchImpl, "options.fetchImpl");

  async function postJson(path, body, signal) {
    const response = await fetchImpl(new URL(path, baseUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(typeof options.getHeaders === "function" ? options.getHeaders() : {})
      },
      body: JSON.stringify(body),
      signal
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(
        data.details || data.error || `KinoMaster Worker request failed: HTTP ${response.status}`
      );
      error.status = response.status;
      error.component = path.includes("/image/") ? "image-generation" : path.includes("/shot-references") ? "character-shot-reference-resolver" : "wan-video-submission";
      error.retryable = [408, 425, 429, 502, 503, 504].includes(response.status);
      throw error;
    }
    return data;
  }

  const resolveShotReference = options.resolveShotReference
    ?? (options.jobId
      ? async ({ characterIds, shot, signal }) => {
          const data = await postJson(
            `/api/story/jobs/${encodeURIComponent(options.jobId)}/shot-references`,
            { characterIds, shotId: shot.id },
            signal
          );
          if (data.ok !== true || !Array.isArray(data.referenceImages)) {
            throw new Error(data.error || "Durable Object не вернул референсы кадра");
          }
          return {
            referenceImages: data.referenceImages,
            identityPrompt: data.identityPrompt || ""
          };
        }
      : null);
  requireFunction(resolveShotReference, "options.resolveShotReference or options.jobId");

  return {
    resolveShotReference,

    async generateKeyframe({ prompt, referenceImages, referenceImageDataUrl, signal }) {
      const images = Array.isArray(referenceImages) && referenceImages.length
        ? referenceImages
        : (referenceImageDataUrl ? [{ dataUrl: referenceImageDataUrl }] : []);
      const data = await postJson("/api/image/generate", {
        prompt,
        reference_images: images.map(item => ({
          character_id: item.characterId ?? null,
          character_name: item.characterName ?? null,
          data_url: item.dataUrl
        }))
      }, signal);

      if (data.ok !== true || typeof data.image_data_url !== "string") {
        throw new Error(data.error || "KinoMaster image route returned no image");
      }

      return {
        imageDataUrl: data.image_data_url,
        provider: data.provider ?? "cloudflare",
        model: data.model ?? null
      };
    },

    async inspectKeyframe({ imageDataUrl, scene, shot, signal }) {
      const data = await postJson("/api/image/inspect", {
        image_data_url: imageDataUrl,
        scene,
        shot
      }, signal);
      if (data.ok !== true || !data.qc || typeof data.qc.status !== "string") {
        throw new Error(data.error || "KinoMaster visual QC returned no structured result");
      }
      return data.qc;
    },

    async createVideoJob({ prompt, referenceImageDataUrl, signal }) {
      const data = await postJson("/api/video/create", {
        prompt,
        reference_image_data_url: referenceImageDataUrl
      }, signal);

      if (data.ok !== true || typeof data.video_id !== "string") {
        throw new Error(data.error || "KinoMaster video route returned no job ID");
      }

      return {
        videoId: data.video_id,
        status: data.status ?? "queued",
        provider: data.provider ?? "kinomaster-self-hosted",
        model: data.model ?? "Wan 2.2 TI2V-5B"
      };
    }
  };
}
