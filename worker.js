
// Story generation uses a provider-neutral adapter; Cloudflare remains the configured default.
import { directStoryWithSemanticAnalysis } from "./core/story-analysis-pipeline.js";
import { planScreenplayProduction } from "./core/screenplay-production-planner.js";
import { createStoryInterpreterProviderFromEnv } from "./core/story-interpreter-provider.js";
import { buildSemanticBenchmarkPrompt } from "./core/semantic-benchmark-prompt.js";
import { validateSemanticEvents } from "./core/semantic-event-contracts.js";
import { StoryJobDurableObject } from "./core/story-job-object.js";
import { extractCharacterReferenceAssets } from "./core/character-reference-assets.js";
import {
  buildVisualQcPrompt,
  normalizeVisualQcResult
} from "./core/visual-quality-control.js";

export { StoryJobDurableObject };

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...headers
    }
  });
}

function imageToBase64(image) {
  // Workers AI FLUX.2 Klein returns result.image as an already encoded
  // Base64 string. Do not pass that string to Uint8Array: it becomes empty.
  if (typeof image === "string") {
    const base64 = image.trim();
    if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      throw new Error("Модель вернула некорректное Base64-изображение");
    }
    return base64;
  }

  const bytes = image instanceof Uint8Array
    ? image
    : new Uint8Array(image);
  if (!bytes.length) {
    throw new Error("Модель вернула пустое изображение");
  }

  let binary = "";
  const chunkSize = 0x8000;

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }

  return btoa(binary);
}

function checkAccess(request, env) {
  const expectedKey = typeof env?.KINOMASTER_ACCESS_KEY === "string"
    ? env.KINOMASTER_ACCESS_KEY.trim()
    : "";
  if (!expectedKey) {
    return {
      ok: false,
      response: json({ error: "Ключ доступа KinoMaster не настроен" }, 503)
    };
  }

  const suppliedKey = request.headers.get("X-KinoMaster-Key") || "";
  if (!suppliedKey || suppliedKey !== expectedKey) {
    return {
      ok: false,
      response: json({ error: "Требуется действительный ключ доступа KinoMaster" }, 401)
    };
  }

  return { ok: true };
}

const DEFAULT_STORY_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

function getStoryProvider(env) {
  return env.STORY_AI_PROVIDER || "cloudflare-workers-ai";
}

function getStoryModel(env) {
  return env.STORY_AI_MODEL || DEFAULT_STORY_MODEL;
}

function normalizeSemanticSourceText(value) {
  return String(value ?? "")
    .normalize("NFC")
    .toLocaleLowerCase("ru")
    .replace(/ё/gu, "е")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

function extractOriginalSemanticSentences(story) {
  const fragments = String(story).match(
    /[^.!?…]+[.!?…]+(?:[»”"']+)?|[^.!?…]+$/gu
  ) || [];
  const sentences = [];

  for (const fragment of fragments) {
    const part = fragment.trim();
    const isDialogueAttribution = /^—\s*(?:сказал[аи]?|спросил[аи]?|ответил[аи]?|добавил[аи]?|заметил[аи]?|улыбнул[аи]?|рассмеял(?:ся|ась)|прошептал[аи]?|крикнул[аи]?|пояснил[аи]?)(?=\s|[.!?…]|$)/iu.test(part);
    if (isDialogueAttribution && sentences.length > 0) {
      sentences[sentences.length - 1] += ` ${part}`;
    } else {
      sentences.push(part);
    }
  }

  return sentences;
}

function validateSemanticSourceCoverage(story, semanticEvents) {
  const sourceSentences = new Set(
    extractOriginalSemanticSentences(story)
      .map(normalizeSemanticSourceText)
      .filter(Boolean)
  );
  for (const event of semanticEvents) {
    const source = normalizeSemanticSourceText(event.sourceText);
    if (!source || !sourceSentences.has(source)) {
      throw new Error(`Semantic event ${event.id} must cite a complete original sentence.`);
    }
  }
}

function isStoryProviderConfigured(env) {
  const provider = getStoryProvider(env);
  if (provider === "cloudflare-workers-ai") {
    return Boolean(env.AI && typeof env.AI.run === "function");
  }
  if (provider === "openai-compatible") {
    return Boolean(
      typeof env.STORY_AI_BASE_URL === "string" && env.STORY_AI_BASE_URL.trim()
      && typeof env.STORY_AI_MODEL === "string" && env.STORY_AI_MODEL.trim()
    );
  }
  return false;
}
const MODEL = "@cf/black-forest-labs/flux-1-schnell";
const IMG2IMG_MODEL = "@cf/black-forest-labs/flux-2-klein-9b";
const DEFAULT_VISUAL_QC_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-KinoMaster-Key"
        }
      });
    }

    // Проверка состояния Worker.
    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        status: "ok",
        service: "KinoMaster AI",
        image_generation: Boolean(env.AI),
        visual_quality_control: Boolean(env.AI),
        visual_quality_control_model: env.KEYFRAME_QC_MODEL || DEFAULT_VISUAL_QC_MODEL,
        story_generation: isStoryProviderConfigured(env),
        story_provider: getStoryProvider(env),
        story_model: getStoryModel(env),
        story_fallback_available: Boolean(env.GEMINI_API_KEY),
        story_fallback_provider: env.GEMINI_API_KEY ? "google-gemini" : null,
        story_fallback_model: env.GEMINI_API_KEY
          ? (env.GEMINI_STORY_MODEL || "gemini-3.5-flash-lite")
          : null,
        video_generation: Boolean(env.MOTION_ENGINE_URL && env.MOTION_ENGINE_KEY),
        motion_engine: "self-hosted-wan-2.2-ti2v-5b",
        motion_engine_configured: Boolean(env.MOTION_ENGINE_URL && env.MOTION_ENGINE_KEY),
        external_video_provider: null,
        access_protection: Boolean(env.KINOMASTER_ACCESS_KEY),
        semantic_story_analysis: true,
        semantic_analysis_version: "2.1",
        production_planning: true,
        production_planner: "screenplay-production-planner@1.0"
      });
    }

    // Защита видеомаршрутов ключом KinoMaster.
    if (
      url.pathname === "/api/video/create" ||
      url.pathname === "/api/video/status" ||
      url.pathname === "/api/image/generate" ||
      url.pathname === "/api/image/inspect" ||
      url.pathname === "/api/story/direct" ||
      url.pathname === "/api/story/semantic" ||
      url.pathname === "/api/story/jobs" ||
      url.pathname.startsWith("/api/story/jobs/")
    ) {
      const access = checkAccess(request, env);
      if (!access.ok) return access.response;
    }

    // Фоновая подготовка сценария. Задание сохраняется в Durable Object.
    if (url.pathname === "/api/story/jobs") {
      if (request.method !== "POST") {
        return json({ error: "Разрешён только POST" }, 405);
      }
      if (!env.STORY_JOBS) {
        return json({ error: "Не настроено фоновое хранилище STORY_JOBS" }, 503);
      }

      let body;
      try {
        const rawBody = await request.text();
        if (rawBody.length > 12 * 1024 * 1024) return json({ error: "Запрос с персонажами превышает лимит 12 МБ" }, 413);
        body = JSON.parse(rawBody);
      } catch {
        return json({ error: "Некорректный JSON запроса" }, 400);
      }

      const story = typeof body?.story === "string" ? body.story.trim() : "";
      if (!story) return json({ error: "Не задан сюжет мультфильма" }, 400);
      if (story.length > 20000) return json({ error: "Сюжет слишком длинный (максимум 20 000 символов)" }, 413);
      if (!Array.isArray(body.characters) || body.characters.length === 0) {
        return json({ error: "Передайте персонажей из библиотеки KinoMaster" }, 400);
      }
      if (body.characters.length > 30) {
        return json({ error: "За один запрос можно передать не более 30 персонажей" }, 400);
      }

      try {
        extractCharacterReferenceAssets(body);
      } catch (error) {
        return json({
          error: error.message || "Некорректные эталонные изображения персонажей",
          component: error.component || "character-reference-assets"
        }, 400);
      }

      const jobId = crypto.randomUUID();
      const id = env.STORY_JOBS.idFromName(jobId);
      const stub = env.STORY_JOBS.get(id);
      const started = await stub.fetch("https://story-job.internal/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, input: { ...body, story } })
      });
      const result = await started.json();
      if (!started.ok || !result.ok) {
        return json({ error: result.error || "Не удалось поставить сценарий в фоновую обработку" }, started.status || 502);
      }
      return json({ ok: true, jobId, status: result.status || "queued" }, 202);
    }

    const storyShotReferencesMatch = url.pathname.match(
      /^\/api\/story\/jobs\/([a-f0-9-]{36})\/shot-references$/i
    );
    if (storyShotReferencesMatch && request.method === "POST") {
      if (!env.STORY_JOBS) {
        return json({ error: "Не настроено фоновое хранилище STORY_JOBS" }, 503);
      }
      const payload = await request.json().catch(() => null);
      if (!payload || !Array.isArray(payload.characterIds) || typeof payload.shotId !== "string") {
        return json({ error: "Некорректный запрос привязки референсов к кадру" }, 400);
      }
      const jobId = storyShotReferencesMatch[1];
      const id = env.STORY_JOBS.idFromName(jobId);
      const stub = env.STORY_JOBS.get(id);
      const response = await stub.fetch("https://story-job.internal/resolve-shot-references", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      return json(data, response.status);
    }

    const storyJobMatch = url.pathname.match(/^\/api\/story\/jobs\/([a-f0-9-]{36})$/i);
    if (storyJobMatch && request.method === "GET") {
      if (!env.STORY_JOBS) {
        return json({ error: "Не настроено фоновое хранилище STORY_JOBS" }, 503);
      }
      const jobId = storyJobMatch[1];
      const id = env.STORY_JOBS.idFromName(jobId);
      const stub = env.STORY_JOBS.get(id);
      const statusResponse = await stub.fetch("https://story-job.internal/status");
      const statusData = await statusResponse.json();
      return json(statusData, statusResponse.status);
    }

    // ИИ-РЕЖИССЁР: СЮЖЕТ -> СТРУКТУРИРОВАННЫЙ СЦЕНАРИЙ
    if (url.pathname === "/api/story/semantic") {
      if (request.method !== "POST") {
        return json({ error: "Разрешён только POST" }, 405);
      }

      if (!isStoryProviderConfigured(env)) {
        return json({ error: "Не настроен поставщик ИИ для семантического анализа", provider: getStoryProvider(env) }, 503);
      }

      let body;
      try {
        const rawBody = await request.text();
        if (rawBody.length > 30000) return json({ error: "Запрос слишком большой" }, 413);
        body = JSON.parse(rawBody);
      } catch {
        return json({ error: "Некорректный JSON запроса" }, 400);
      }

      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return json({ error: "Тело запроса должно быть объектом" }, 400);
      }

      const story = typeof body.story === "string" ? body.story.trim() : "";
      const context = typeof body.context === "string" ? body.context.trim() : "";
      if (!story) return json({ error: "Не задан исходный текст для анализа" }, 400);
      if (story.length > 20000) return json({ error: "Исходный текст слишком длинный (максимум 20 000 символов)" }, 413);
      if (context.length > 5000) return json({ error: "Контекст слишком длинный (максимум 5 000 символов)" }, 413);

      try {
        const prompt = buildSemanticBenchmarkPrompt({
          story,
          language: body.language || "ru",
          context
        });
        const storyInterpreter = createStoryInterpreterProviderFromEnv(env);
        const rawResult = await storyInterpreter.interpret(prompt);
        let interpretation = rawResult;

        if (typeof interpretation === "string") {
          try {
            interpretation = JSON.parse(interpretation);
          } catch {
            throw new Error("ИИ вернул некорректный JSON семантического анализа.");
          }
        }

        const semanticEvents = validateSemanticEvents(interpretation?.semanticEvents);
        validateSemanticSourceCoverage(story, semanticEvents);

        return json({
          ok: true,
          provider: storyInterpreter.lastUsedProvider || storyInterpreter.provider,
          model: storyInterpreter.lastUsedModel || storyInterpreter.model,
          semanticEvents
        });
      } catch (error) {
        return json({
          error: "Не удалось выполнить семантический анализ исходного текста",
          details: String(error?.details?.cause || error?.message || error),
          provider: getStoryProvider(env),
          model: getStoryModel(env)
        }, 502);
      }
    }

    if (url.pathname === "/api/story/direct") {
      if (request.method !== "POST") {
        return json({ error: "Разрешён только POST" }, 405);
      }

      if (!isStoryProviderConfigured(env)) {
        return json({ error: "Не настроен поставщик ИИ для сценариев", provider: getStoryProvider(env) }, 503);
      }

      try {
        const rawBody = await request.text();

        if (rawBody.length > 120000) {
          return json({ error: "Запрос слишком большой" }, 413);
        }

        let body;
        try {
          body = JSON.parse(rawBody);
        } catch {
          return json({ error: "Некорректный JSON запроса" }, 400);
        }

        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return json({ error: "Тело запроса должно быть объектом" }, 400);
        }

        const story = typeof body.story === "string"
          ? body.story.trim()
          : "";

        if (!story) {
          return json({ error: "Не задан сюжет мультфильма" }, 400);
        }

        if (story.length > 20000) {
          return json({ error: "Сюжет слишком длинный (максимум 20 000 символов)" }, 413);
        }

        if (!Array.isArray(body.characters) || body.characters.length === 0) {
          return json({ error: "Передайте персонажей из библиотеки KinoMaster" }, 400);
        }

        if (body.characters.length > 30) {
          return json({ error: "За один запрос можно передать не более 30 персонажей" }, 400);
        }

        const storyInterpreter = createStoryInterpreterProviderFromEnv(env);

        const result = await directStoryWithSemanticAnalysis(
          {
            story,
            language: body.language || "ru",
            targetDurationSeconds: body.targetDurationSeconds,
            characters: body.characters,
            selectedCharacterIds: body.selectedCharacterIds,
            visualStyle: body.visualStyle,
            aspectRatio: body.aspectRatio,
            productionPreferences: body.productionPreferences
          },
          storyInterpreter.interpret
        );

        const selectedCharacterIds =
          Array.isArray(body.selectedCharacterIds) && body.selectedCharacterIds.length
            ? body.selectedCharacterIds.map(String)
            : body.characters.map(character => String(character.id));

        const productionPlan = planScreenplayProduction({
          projectId: result.project.id,
          selectedCharacterIds,
          screenplay: result.screenplay
        });

        return json({
          ok: true,
          provider: storyInterpreter.lastUsedProvider || storyInterpreter.provider,
          model: storyInterpreter.lastUsedModel || storyInterpreter.model,
          primary_provider: storyInterpreter.provider,
          fallback_available: Boolean(storyInterpreter.fallbackProvider),
          project: result.project,
          screenplay: result.screenplay,
          semanticAnalysis: result.semanticAnalysis,
          semanticEvents: result.semanticEvents || [],
          productionPlan,
          productionReady: true,
          mediaGenerationStarted: false,
          directorNotes: [
            ...(result.directorNotes || []),
            ...productionPlan.productionNotes,
            "Сценарий автоматически преобразован в производственные сцены и кадры.",
            "Для каждого кадра подготовлено описание визуальной задачи.",
            "Генерация изображений, видео и звука не запускалась."
          ]
        });

      } catch (error) {
        const message = String(error?.message || error);
        const isInputError =
          /must be|invalid|missing|unknown character|too long|non-empty|array/i.test(message);

        const underlyingCause =
          error?.details?.cause ||
          error?.cause?.message ||
          message;

        return json({
          error: "ИИ-режиссёр не смог подготовить производственный план",
          details: String(underlyingCause),
          component: error?.component || error?.name || "story-director",
          provider: getStoryProvider(env),
          model: getStoryModel(env)
        }, isInputError ? 400 : 502);
      }
    }

    // ГЕНЕРАЦИЯ ИЗОБРАЖЕНИЙ
    if (url.pathname === "/api/image/generate") {
      if (request.method !== "POST") {
        return json({ error: "Разрешён только POST" }, 405);
      }

      if (!env.AI) {
        return json({ error: "Не подключена модель Workers AI" }, 500);
      }

      try {
        const body = await request.json();
        const prompt = String(body.prompt || "").trim();
        const legacyReference = String(body.reference_image_data_url || "").trim();
        const referenceImages = Array.isArray(body.reference_images)
          ? body.reference_images
          : (legacyReference ? [{ data_url: legacyReference }] : []);

        if (!prompt) {
          return json({ error: "Не задано описание кадра" }, 400);
        }

        if (prompt.length > 2048) {
          return json({ error: "Описание слишком длинное" }, 400);
        }

        if (referenceImages.length > 4) {
          return json({ error: "Для одного кадра модель принимает не более 4 фотографий персонажей" }, 400);
        }

        let result;
        let usedModel = MODEL;

        if (referenceImages.length) {
          const form = new FormData();
          form.append("prompt", prompt);
          for (let index = 0; index < referenceImages.length; index += 1) {
            const item = referenceImages[index];
            const dataUrl = typeof item === "string"
              ? item
              : String(item?.data_url || "").trim();
            const match = dataUrl.match(
              /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/
            );
            if (!match) {
              return json({
                error: `Эталон персонажа №${index + 1} должен быть изображением PNG, JPG или WEBP`
              }, 400);
            }

            const binary = atob(match[2]);
            if (binary.length > 1_500_000) {
              return json({ error: `Фотография персонажа №${index + 1} превышает лимит 1,5 МБ` }, 413);
            }
            const imageBytes = Uint8Array.from(
              binary,
              char => char.charCodeAt(0)
            );
            const extension = match[1] === "image/jpeg"
              ? "jpg"
              : match[1] === "image/webp" ? "webp" : "png";
            form.append(
              `input_image_${index}`,
              new Blob([imageBytes], { type: match[1] }),
              `character-reference-${index + 1}.${extension}`
            );
          }
          form.append("width", "1024");
          form.append("height", "1024");

          const multipartRequest = new Response(form);

          result = await env.AI.run(IMG2IMG_MODEL, {
            multipart: {
              body: multipartRequest.body,
              contentType: multipartRequest.headers.get("content-type")
            }
          });

          usedModel = IMG2IMG_MODEL;
        } else {
          result = await env.AI.run(MODEL, {
            prompt,
            steps: 8
          });
        }

        if (!result || !result.image) {
          return json({ error: "Модель не вернула изображение" }, 502);
        }

        const outputBase64 = imageToBase64(result.image);

        return json({
          ok: true,
          provider: "cloudflare",
          model: usedModel,
          used_reference: referenceImages.length > 0,
          reference_count: referenceImages.length,
          image_data_url: `data:image/jpeg;base64,${outputBase64}`
        });

      } catch (error) {
        return json({
          error: "Ошибка генерации изображения",
          details: String(error.message || error)
        }, 500);
      }
    }

    // ВИЗУАЛЬНЫЙ КОНТРОЛЬ КАЧЕСТВА КЛЮЧЕВОГО КАДРА.
    if (url.pathname === "/api/image/inspect") {
      if (request.method !== "POST") return json({ error: "Разрешён только POST" }, 405);
      if (!env.AI || typeof env.AI.run !== "function") {
        return json({ error: "Не подключена модель Workers AI для визуальной проверки" }, 503);
      }

      try {
        const rawBody = await request.text();
        if (rawBody.length > 12 * 1024 * 1024) {
          return json({ error: "Изображение для проверки превышает лимит 12 МБ" }, 413);
        }
        const body = JSON.parse(rawBody);
        const imageDataUrl = String(body.image_data_url || "").trim();
        if (!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl)) {
          return json({ error: "Для визуальной проверки требуется изображение PNG, JPG или WEBP" }, 400);
        }
        if (imageDataUrl.length > 11 * 1024 * 1024) {
          return json({ error: "Изображение для проверки слишком большое" }, 413);
        }

        const model = String(env.KEYFRAME_QC_MODEL || DEFAULT_VISUAL_QC_MODEL).trim();
        const prompt = buildVisualQcPrompt({
          scene: body.scene || {},
          shot: body.shot || {}
        });
        const response = await env.AI.run(model, {
          messages: [{
            role: "user",
            content: prompt
          }],
          image: imageDataUrl
        });

        const rawAnswer = typeof response === "string"
          ? response
          : response?.response || response?.result || response?.description || "";
        const qc = normalizeVisualQcResult(rawAnswer, { model });

        return json({
          ok: true,
          provider: "cloudflare-workers-ai",
          model,
          qc
        });
      } catch (error) {
        return json({
          error: "Не удалось выполнить визуальную проверку кадра",
          details: String(error?.message || error),
          component: "visual-quality-control",
          retryable: false
        }, 502);
      }
    }

    // СОБСТВЕННЫЙ ДВИЖОК ДВИЖЕНИЯ: self-hosted Wan 2.2, без внешнего видеопровайдера.
    if (url.pathname === "/api/video/create") {
      if (request.method !== "POST") return json({ error: "Разрешён только POST" }, 405);
      if (!env.MOTION_ENGINE_URL || !env.MOTION_ENGINE_KEY) {
        return json({
          error: "Собственный GPU-движок ещё не подключён",
          details: "Нужно развернуть self-hosted Wan 2.2 worker и задать MOTION_ENGINE_URL и MOTION_ENGINE_KEY. Внешние видеосервисы не используются."
        }, 503);
      }

      try {
        const body = await request.json();
        const prompt = String(body.prompt || "").trim();
        const referenceImage = String(body.reference_image_data_url || "").trim();
        if (!prompt) return json({ error: "Не задано описание движения" }, 400);
        if (prompt.length > 4000) return json({ error: "Описание движения слишком длинное" }, 400);
        if (!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(referenceImage)) {
          return json({ error: "Эталон должен быть изображением PNG, JPG или WEBP" }, 400);
        }
        if (referenceImage.length > 11 * 1024 * 1024) {
          return json({ error: "Эталонная картинка слишком большая" }, 413);
        }

        const engineUrl = new URL("/v1/jobs", env.MOTION_ENGINE_URL);
        const response = await fetch(engineUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-KinoMaster-Engine-Key": env.MOTION_ENGINE_KEY
          },
          body: JSON.stringify({
            prompt,
            reference_image_data_url: referenceImage,
            width: 480,
            height: 864,
            num_frames: 121
          })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.job_id) {
          return json({
            error: "Собственный движок не принял задание",
            details: data.detail || data.error || "Неизвестная ошибка GPU worker"
          }, response.status || 502);
        }
        return json({
          ok: true,
          provider: "kinomaster-self-hosted",
          model: "Wan 2.2 TI2V-5B",
          video_id: data.job_id,
          status: data.status || "queued"
        }, 202);
      } catch (error) {
        return json({
          error: "Не удалось связаться с собственным GPU-движком",
          details: String(error.message || error)
        }, 502);
      }
    }

    if (url.pathname === "/api/video/status") {
      if (request.method !== "GET") return json({ error: "Разрешён только GET" }, 405);
      if (!env.MOTION_ENGINE_URL || !env.MOTION_ENGINE_KEY) {
        return json({ error: "Собственный GPU-движок ещё не подключён" }, 503);
      }
      const videoId = url.searchParams.get("video_id");
      if (!videoId || !/^[a-f0-9-]{36}$/i.test(videoId)) {
        return json({ error: "Некорректный video_id" }, 400);
      }
      try {
        const engineUrl = new URL("/v1/jobs/" + encodeURIComponent(videoId), env.MOTION_ENGINE_URL);
        const response = await fetch(engineUrl, {
          headers: { "X-KinoMaster-Engine-Key": env.MOTION_ENGINE_KEY }
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          return json({ error: "Не удалось проверить задание собственного движка", details: data.detail || data.error }, response.status);
        }
        const ready = data.status === "ready";
        return json({
          ok: true,
          video_id: videoId,
          status: ready ? "completed" : data.status,
          progress: ready ? 100 : null,
          video_url: ready ? (new URL("/api/video/file?video_id=" + encodeURIComponent(videoId), url.origin)).toString() : null,
          error: data.error || null
        });
      } catch (error) {
        return json({ error: "Ошибка проверки задания собственного движка", details: String(error.message || error) }, 502);
      }
    }

    if (url.pathname === "/api/video/file") {
      if (request.method !== "GET") return json({ error: "Разрешён только GET" }, 405);
      if (!env.MOTION_ENGINE_URL || !env.MOTION_ENGINE_KEY) {
        return json({ error: "Собственный GPU-движок ещё не подключён" }, 503);
      }
      const videoId = url.searchParams.get("video_id");
      if (!videoId || !/^[a-f0-9-]{36}$/i.test(videoId)) {
        return json({ error: "Некорректный video_id" }, 400);
      }
      try {
        const engineUrl = new URL("/v1/jobs/" + encodeURIComponent(videoId) + "/video", env.MOTION_ENGINE_URL);
        const response = await fetch(engineUrl, {
          headers: { "X-KinoMaster-Engine-Key": env.MOTION_ENGINE_KEY }
        });
        if (!response.ok) {
          const details = await response.text();
          return json({ error: "Собственный движок пока не отдаёт готовое видео", details: details.slice(0, 800) }, response.status);
        }
        return new Response(response.body, {
          status: 200,
          headers: {
            "Content-Type": "video/mp4",
            "Cache-Control": "private, no-store",
            "Content-Disposition": 'inline; filename="kinomaster-scene.mp4"',
            "Access-Control-Allow-Origin": "*"
          }
        });
      } catch (error) {
        return json({ error: "Не удалось получить видео с собственного движка", details: String(error.message || error) }, 502);
      }
    }

    return json({ error: "Маршрут не найден" }, 404);
  }
};
