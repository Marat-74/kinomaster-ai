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

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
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
    if (!isObject(reference) || typeof reference.referenceImageDataUrl !== "string"
        || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(reference.referenceImageDataUrl)) {
      throw new Error("Character library adapter did not return a valid composed scene reference image");
    }

    await context.updateProgress?.(25, { stage: "generating_keyframe" });

    const promptParts = [shot.visualPrompt];
    if (typeof reference.identityPrompt === "string" && reference.identityPrompt.trim()) {
      promptParts.push(
        "Сохранить идентичность персонажей строго по библиотечным референсам:",
        reference.identityPrompt.trim()
      );
    }
    promptParts.push(
      "Это эталонный кадр для последующей видеогенерации.",
      "Не менять внешность, одежду, пропорции и отличительные признаки персонажей."
    );

    const keyframe = await adapters.generateKeyframe({
      prompt: promptParts.join("\n"),
      referenceImageDataUrl: reference.referenceImageDataUrl,
      scene,
      shot,
      signal
    });

    throwIfAborted(signal);
    if (!isObject(keyframe) || typeof keyframe.imageDataUrl !== "string"
        || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(keyframe.imageDataUrl)) {
      throw new Error("Image adapter did not return a valid keyframe image");
    }

    await context.updateProgress?.(65, { stage: "submitting_wan_video_job" });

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
      video: {
        videoId: videoJob.videoId,
        status: videoJob.status ?? "queued",
        provider: videoJob.provider ?? "kinomaster-self-hosted",
        model: videoJob.model ?? "Wan 2.2 TI2V-5B"
      }
    };
  };
}
