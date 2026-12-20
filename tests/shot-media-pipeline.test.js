import test from "node:test";
import assert from "node:assert/strict";

import {
  createShotMediaTaskHandler,
  enqueueProductionPlan,
  SHOT_MEDIA_TASK_TYPE
} from "../core/shot-media-pipeline.js";

import {
  createProductionTaskManager
} from "../core/production-task-manager.js";

const IMAGE = "data:image/png;base64,aGVsbG8=";

function plan() {
  return {
    projectId: "project_demo",
    selectedCharacterIds: ["petrovich", "kuzma"],
    scenes: [{
      id: "scene_1",
      characterIds: ["petrovich", "kuzma"],
      shots: [{
        id: "shot_1",
        characterIds: ["petrovich", "kuzma"],
        visualPrompt: "Петрович ест пирожок, Кузьма тянется ко второму.",
        camera: { movement: "tracking" },
        emotion: "хитрость"
      }]
    }]
  };
}

test("enqueues one idempotent media task per planned shot", async () => {
  const manager = createProductionTaskManager({ handler: async () => ({ ok: true }) });
  const first = await enqueueProductionPlan(manager, plan());
  const second = await enqueueProductionPlan(manager, plan());

  assert.equal(first.length, 1);
  assert.equal(first[0].type, SHOT_MEDIA_TASK_TYPE);
  assert.equal(first[0].payload.shot.id, "shot_1");
  assert.equal(second[0].id, first[0].id);
  assert.equal((await manager.list()).length, 1);
});

test("rejects a shot that references a character outside the selected library set", async () => {
  const invalid = plan();
  invalid.scenes[0].shots[0].characterIds.push("unknown");

  const manager = createProductionTaskManager({ handler: async () => null });
  await assert.rejects(enqueueProductionPlan(manager, invalid), /unselected character/i);
});

test("runs reference -> keyframe -> Wan in order and preserves character IDs", async () => {
  const calls = [];
  const handler = createShotMediaTaskHandler({
    resolveShotReference: async input => {
      calls.push(["reference", input.characterIds]);
      return { referenceImageDataUrl: IMAGE, identityPrompt: "Канонические образы из библиотеки." };
    },
    generateKeyframe: async input => {
      calls.push(["image", input.prompt, input.referenceImages]);
      return { imageDataUrl: IMAGE, provider: "mock-image", model: "mock-model" };
    },
    inspectKeyframe: async input => {
      calls.push(["qc", input.shot.id]);
      return { status: "approved", confidence: 0.96, issues: [], summary: "Кадр соответствует заданию." };
    },
    createVideoJob: async input => {
      calls.push(["video", input.referenceImageDataUrl, input.prompt]);
      return { videoId: "wan-job-123", status: "queued" };
    }
  });

  const result = await handler({
    projectId: "project_demo",
    payload: {
      pipelineVersion: "1.0.0",
      selectedCharacterIds: ["petrovich", "kuzma"],
      scene: plan().scenes[0],
      shot: plan().scenes[0].shots[0]
    }
  }, { updateProgress: async () => {} });

  assert.deepEqual(calls.map(call => call[0]), ["reference", "image", "qc", "video"]);
  assert.deepEqual(calls[0][1], ["petrovich", "kuzma"]);
  assert.match(calls[1][1], /Канонические образы/);
  assert.equal(calls[1][2][0].dataUrl, IMAGE);
  assert.equal(calls[2][1], "shot_1");
  assert.equal(calls[3][1], IMAGE);
  assert.equal(result.qc.status, "approved");
  assert.equal(result.video.videoId, "wan-job-123");
  assert.deepEqual(result.characterIds, ["petrovich", "kuzma"]);
});

test("compacts oversized screenplay prompts before sending them to image generation", async () => {
  let sentPrompt = "";
  const longShot = {
    ...plan().scenes[0].shots[0],
    visualPrompt: "Подробное описание сцены. ".repeat(180),
    action: "Петрович находит Кузьму за занавеской и протягивает ему кусочек пирога."
  };
  const handler = createShotMediaTaskHandler({
    resolveShotReference: async () => ({
      referenceImageDataUrl: IMAGE,
      identityPrompt: "Петрович и Кузьма из библиотеки."
    }),
    generateKeyframe: async input => {
      sentPrompt = input.prompt;
      return { imageDataUrl: IMAGE };
    },
    inspectKeyframe: async () => ({ status: "approved", confidence: 0.95, issues: [] }),
    createVideoJob: async () => ({ videoId: "wan-compact-test" })
  });

  await handler({
    projectId: "project_demo",
    payload: {
      pipelineVersion: "1.0.0",
      selectedCharacterIds: ["petrovich", "kuzma"],
      scene: {
        ...plan().scenes[0],
        title: "Пропавший пирог",
        description: "Действие продолжается во дворе у дома."
      },
      shot: {
        ...longShot,
        environment: { location: "Во дворе", visualDetails: ["лавочка", "забор"] },
        continuityContext: {
          location: "Во дворе",
          prompt: "Предыдущий кадр: герои находятся рядом с лавочкой."
        }
      }
    }
  });

  assert.ok(sentPrompt.length <= 2048);
  assert.match(sentPrompt, /Петрович находит Кузьму/);
  assert.match(sentPrompt, /Петрович и Кузьма из библиотеки/);
  assert.match(sentPrompt, /ЗАКРЕПЛЁННОЕ МЕСТО ДЕЙСТВИЯ: Во дворе/);
  assert.match(sentPrompt, /лавочка/);
  assert.match(sentPrompt, /Непрерывность предыдущего действия/);
});

test("does not submit video if keyframe generation fails", async () => {
  let videoCalls = 0;
  const handler = createShotMediaTaskHandler({
    resolveShotReference: async () => ({ referenceImageDataUrl: IMAGE }),
    generateKeyframe: async () => { throw new Error("mock image failure"); },
    createVideoJob: async () => { videoCalls += 1; return { videoId: "never" }; }
  });

  await assert.rejects(handler({
    projectId: "project_demo",
    payload: {
      pipelineVersion: "1.0.0",
      selectedCharacterIds: ["petrovich", "kuzma"],
      scene: plan().scenes[0],
      shot: plan().scenes[0].shots[0]
    }
  }), /mock image failure/);

  assert.equal(videoCalls, 0);
});

test("stops between stages when the task is cancelled", async () => {
  const controller = new AbortController();
  let videoCalls = 0;
  const handler = createShotMediaTaskHandler({
    resolveShotReference: async () => ({ referenceImageDataUrl: IMAGE }),
    generateKeyframe: async () => {
      controller.abort();
      return { imageDataUrl: IMAGE };
    },
    createVideoJob: async () => { videoCalls += 1; return { videoId: "never" }; }
  });

  await assert.rejects(handler({
    projectId: "project_demo",
    payload: {
      pipelineVersion: "1.0.0",
      selectedCharacterIds: ["petrovich", "kuzma"],
      scene: plan().scenes[0],
      shot: plan().scenes[0].shots[0]
    }
  }, { signal: controller.signal }), { name: "AbortError" });

  assert.equal(videoCalls, 0);
});

test("Worker adapters call the existing image and video routes with the reference frame", async () => {
  const requests = [];
  const adapters = (await import("../core/shot-media-pipeline.js")).createWorkerMediaAdapters({
    baseUrl: "https://preview.example/",
    resolveShotReference: async () => ({ referenceImageDataUrl: IMAGE }),
    fetchImpl: async (url, init) => {
      requests.push({ url: String(url), body: JSON.parse(init.body) });
      if (String(url).endsWith("/api/image/generate")) {
        return { ok: true, status: 200, json: async () => ({ ok: true, image_data_url: IMAGE, model: "mock-image" }) };
      }
      if (String(url).endsWith("/api/image/inspect")) {
        return { ok: true, status: 200, json: async () => ({
          ok: true,
          qc: { status: "approved", confidence: 0.96, issues: [] }
        }) };
      }
      return { ok: true, status: 202, json: async () => ({ ok: true, video_id: "wan-job-456", status: "queued" }) };
    }
  });

  const image = await adapters.generateKeyframe({
    prompt: "test frame",
    referenceImageDataUrl: IMAGE
  });
  const qc = await adapters.inspectKeyframe({
    imageDataUrl: image.imageDataUrl,
    scene: { id: "scene_1" },
    shot: { id: "shot_1" }
  });
  const video = await adapters.createVideoJob({
    prompt: "test movement",
    referenceImageDataUrl: image.imageDataUrl
  });

  assert.equal(requests[0].url, "https://preview.example/api/image/generate");
  assert.equal(requests[0].body.reference_images[0].data_url, IMAGE);
  assert.equal(requests[1].url, "https://preview.example/api/image/inspect");
  assert.equal(requests[1].body.image_data_url, IMAGE);
  assert.equal(qc.status, "approved");
  assert.equal(requests[2].url, "https://preview.example/api/video/create");
  assert.equal(requests[2].body.reference_image_data_url, IMAGE);
  assert.equal(video.videoId, "wan-job-456");
});

test("worker adapter retrieves the exact saved references from the Durable Object per shot", async () => {
  const requests = [];
  const adapters = (await import("../core/shot-media-pipeline.js")).createWorkerMediaAdapters({
    baseUrl: "https://preview.example",
    jobId: "123e4567-e89b-12d3-a456-426614174000",
    getHeaders: () => ({ "X-KinoMaster-Key": "test-key" }),
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body);
      requests.push({ url: String(url), body });
      if (String(url).includes("/shot-references")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            referenceImages: [{ characterId: "hero-2", characterName: "Герой 2", dataUrl: IMAGE }],
            identityPrompt: "Сохранить героя 2."
          })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, image_data_url: IMAGE, model: "mock-flux" })
      };
    }
  });

  const reference = await adapters.resolveShotReference({
    characterIds: ["hero-2"],
    shot: { id: "shot-7" }
  });
  const keyframe = await adapters.generateKeyframe({
    prompt: "Кадр",
    referenceImages: reference.referenceImages
  });

  assert.match(requests[0].url, /\/api\/story\/jobs\/123e4567-e89b-12d3-a456-426614174000\/shot-references$/);
  assert.deepEqual(requests[0].body, { characterIds: ["hero-2"], shotId: "shot-7" });
  assert.equal(requests[1].body.reference_images[0].character_id, "hero-2");
  assert.equal(requests[1].body.reference_images[0].data_url, IMAGE);
  assert.equal(keyframe.imageDataUrl, IMAGE);
});


test("blocks video generation when visual QC rejects the keyframe", async () => {
  let videoCalls = 0;
  const handler = createShotMediaTaskHandler({
    resolveShotReference: async () => ({ referenceImageDataUrl: IMAGE }),
    generateKeyframe: async () => ({ imageDataUrl: IMAGE }),
    inspectKeyframe: async () => ({
      status: "rejected",
      confidence: 0.98,
      summary: "Нарушена поза.",
      issues: [{ code: "POSE_MISMATCH", severity: "error", message: "Виден весь гусь, хотя должны быть видны только лапы." }]
    }),
    createVideoJob: async () => { videoCalls += 1; return { videoId: "must-not-run" }; }
  });
  const result = await handler({
    projectId: "project_demo",
    payload: {
      pipelineVersion: "1.0.0",
      selectedCharacterIds: ["petrovich", "kuzma"],
      scene: plan().scenes[0],
      shot: plan().scenes[0].shots[0]
    }
  });
  assert.equal(result.qc.status, "rejected");
  assert.equal(result.video.status, "blocked_by_visual_qc");
  assert.equal(result.video.videoId, null);
  assert.equal(videoCalls, 0);
});

test("blocks video generation when visual QC is missing or uncertain", async () => {
  let videoCalls = 0;
  const handler = createShotMediaTaskHandler({
    resolveShotReference: async () => ({ referenceImageDataUrl: IMAGE }),
    generateKeyframe: async () => ({ imageDataUrl: IMAGE }),
    inspectKeyframe: async () => ({ status: "uncertain", confidence: 0.61, issues: [] }),
    createVideoJob: async () => { videoCalls += 1; return { videoId: "must-not-run" }; }
  });
  const result = await handler({
    projectId: "project_demo",
    payload: {
      pipelineVersion: "1.0.0",
      selectedCharacterIds: ["petrovich", "kuzma"],
      scene: plan().scenes[0],
      shot: plan().scenes[0].shots[0]
    }
  });
  assert.equal(result.qc.status, "uncertain");
  assert.equal(result.video.status, "blocked_by_visual_qc");
  assert.equal(videoCalls, 0);
});

test("does not bypass QC when no visual inspector is configured", async () => {
  let videoCalls = 0;
  const handler = createShotMediaTaskHandler({
    resolveShotReference: async () => ({ referenceImageDataUrl: IMAGE }),
    generateKeyframe: async () => ({ imageDataUrl: IMAGE }),
    createVideoJob: async () => { videoCalls += 1; return { videoId: "must-not-run" }; }
  });
  const result = await handler({
    projectId: "project_demo",
    payload: {
      pipelineVersion: "1.0.0",
      selectedCharacterIds: ["petrovich", "kuzma"],
      scene: plan().scenes[0],
      shot: plan().scenes[0].shots[0]
    }
  });
  assert.equal(result.qc.status, "uncertain");
  assert.equal(result.video.status, "blocked_by_visual_qc");
  assert.equal(videoCalls, 0);
});


test("repairs only the failed shot and submits video after a later approval", async () => {
  const prompts = [];
  let inspections = 0;
  let videoCalls = 0;
  const handler = createShotMediaTaskHandler({
    resolveShotReference: async () => ({ referenceImageDataUrl: IMAGE }),
    generateKeyframe: async input => {
      prompts.push(input.prompt);
      return { imageDataUrl: IMAGE, assetId: `candidate-${prompts.length}` };
    },
    inspectKeyframe: async () => {
      inspections += 1;
      return inspections === 1
        ? { status: "rejected", confidence: 0.96, summary: "Нарушена видимость.",
            issues: [{ code: "BODY_VISIBLE", severity: "error", message: "Виден корпус, должны быть видны только лапы." }] }
        : { status: "approved", confidence: 0.94, summary: "Кадр исправлен.", issues: [] };
    },
    createVideoJob: async () => { videoCalls += 1; return { videoId: "repaired-video" }; }
  });
  const result = await handler({
    projectId: "project_demo",
    payload: {
      pipelineVersion: "1.0.0",
      selectedCharacterIds: ["petrovich", "kuzma"],
      scene: plan().scenes[0],
      shot: plan().scenes[0].shots[0]
    }
  });

  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /Виден корпус/u);
  assert.match(prompts[1], /не переделывай соседние кадры/i);
  assert.equal(inspections, 2);
  assert.equal(videoCalls, 1);
  assert.equal(result.qc.status, "approved");
  assert.equal(result.keyframe.assetId, "candidate-2");
  assert.equal(result.repair.attempts, 1);
  assert.deepEqual(result.repair.history.map(item => item.status), ["rejected", "approved"]);
});

test("stops after two targeted repairs and leaves the shot blocked for review", async () => {
  let imageCalls = 0;
  let videoCalls = 0;
  const handler = createShotMediaTaskHandler({
    resolveShotReference: async () => ({ referenceImageDataUrl: IMAGE }),
    generateKeyframe: async () => ({ imageDataUrl: IMAGE, assetId: `candidate-${++imageCalls}` }),
    inspectKeyframe: async () => ({
      status: "rejected", confidence: 0.97, summary: "Персонаж показан неверно.",
      issues: [{ code: "IDENTITY_MISMATCH", severity: "error", message: "Нарушена внешность персонажа." }]
    }),
    createVideoJob: async () => { videoCalls += 1; return { videoId: "must-not-run" }; }
  });
  const result = await handler({
    projectId: "project_demo",
    payload: {
      pipelineVersion: "1.0.0",
      selectedCharacterIds: ["petrovich", "kuzma"],
      scene: plan().scenes[0],
      shot: plan().scenes[0].shots[0]
    }
  });

  assert.equal(imageCalls, 3);
  assert.equal(result.repair.attempts, 2);
  assert.equal(result.repair.history.length, 3);
  assert.equal(result.video.status, "blocked_by_visual_qc");
  assert.equal(videoCalls, 0);
});

test("does not waste image generations when the visual inspector is unavailable", async () => {
  let imageCalls = 0;
  const handler = createShotMediaTaskHandler({
    resolveShotReference: async () => ({ referenceImageDataUrl: IMAGE }),
    generateKeyframe: async () => { imageCalls += 1; return { imageDataUrl: IMAGE }; },
    inspectKeyframe: async () => ({ status: "uncertain", confidence: null,
      issues: [{ code: "VISUAL_QC_FAILED", severity: "warning", message: "Vision unavailable." }] }),
    createVideoJob: async () => ({ videoId: "must-not-run" })
  });
  const result = await handler({
    projectId: "project_demo",
    payload: {
      pipelineVersion: "1.0.0",
      selectedCharacterIds: ["petrovich", "kuzma"],
      scene: plan().scenes[0],
      shot: plan().scenes[0].shots[0]
    }
  });
  assert.equal(imageCalls, 1);
  assert.equal(result.repair.attempts, 0);
  assert.equal(result.video.status, "blocked_by_visual_qc");
});
