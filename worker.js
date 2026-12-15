import { directStoryWithSemanticAnalysis } from "./core/story-analysis-pipeline.js";
import { createWorkersAIStoryInterpreter } from "./core/workers-ai-story-interpreter.js";
import { planScreenplayProduction } from "./core/screenplay-production-planner.js";

const STORY_MODEL = "@cf/qwen/qwen3.8-27b";
const MODEL = "@cf/black-forest-labs/flux-1-schnell";
const IMG2IMG_MODEL = "@cf/black-forest-labs/flux-2-klein-9b";

const AGNES_MODEL = "agnes-video-2.5-flash";

// Основной и резервный адреса Agnes.
// Резервный используется только при сетевой ошибке.
const AGNES_BASES = [
  "https://apihub.agnes-ai.com",
  "https://apihub.agnes-ai.cn"
];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-KinoMaster-Key"
    }
  });
}

function imageToBase64(image) {
  if (typeof image === "string") return image;

  const bytes = image instanceof Uint8Array
    ? image
    : new Uint8Array(image);

  let binary = "";
  const chunkSize = 0x8000;

  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }

  return btoa(binary);
}

// Сравнение ключей без обычного раннего выхода по символам.
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;

  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);

  for (let i = 0; i < length; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }

  return diff === 0;
}

function checkAccess(request, env) {
  if (!env.KINOMASTER_ACCESS_KEY) {
    return {
      ok: false,
      response: json({
        error: "На Worker не настроен секрет KINOMASTER_ACCESS_KEY"
      }, 503)
    };
  }

  const suppliedKey = request.headers.get("X-KinoMaster-Key") || "";

  if (!safeEqual(suppliedKey, env.KINOMASTER_ACCESS_KEY)) {
    return {
      ok: false,
      response: json({
        error: "Неверный ключ доступа к KinoMaster"
      }, 401)
    };
  }

  return { ok: true };
}

// Резервный адрес пробуется только если fetch завершился сетевой ошибкой.
// HTTP-ошибки, включая 429 и video_queue_full, не повторяются на другом адресе.
async function fetchAgnes(path, options) {
  let lastError;

  for (const base of AGNES_BASES) {
    try {
      return await fetch(base + path, options);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("Не удалось связаться с Agnes");
}

async function readAgnesResponse(response) {
  const text = await response.text();

  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text.slice(0, 1000) };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: data.error || data.message || "Ошибка Agnes API"
    };
  }

  return { ok: true, data };
}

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
        story_generation: Boolean(env.AI),
        story_model: STORY_MODEL,
        video_generation: Boolean(env.AGNES_API_KEY),
        access_protection: Boolean(env.KINOMASTER_ACCESS_KEY),
        agnes_model: AGNES_MODEL,
        agnes_backup_route: true,
        production_planning: true,
        production_planner: "screenplay-production-planner@1.0"
      });
    }

    // Защита видеомаршрутов и ИИ-режиссёра ключом KinoMaster.
    if (
      url.pathname === "/api/video/create" ||
      url.pathname === "/api/video/status" ||
      url.pathname === "/api/story/direct"
    ) {
      const access = checkAccess(request, env);
      if (!access.ok) return access.response;
    }

    // ИИ-РЕЖИССЁР: СЮЖЕТ -> СЦЕНАРИЙ -> ПРОИЗВОДСТВЕННЫЕ КАДРЫ
    if (url.pathname === "/api/story/direct") {
      if (request.method !== "POST") {
        return json({ error: "Разрешён только POST" }, 405);
      }

      if (!env.AI || typeof env.AI.run !== "function") {
        return json({ error: "Не подключена модель Workers AI" }, 503);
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

        const interpreter = createWorkersAIStoryInterpreter({
          binding: env.AI,
          model: STORY_MODEL
        });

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
          interpreter
        );

        const selectedCharacterIds =
          Array.isArray(body.selectedCharacterIds) && body.selectedCharacterIds.length
            ? body.selectedCharacterIds.map(String)
            : body.characters.map(character => String(character.id));

        // Превращаем сценарные beats в валидированные кадры,
        // пригодные для передачи визуальным генераторам.
        const productionPlan = planScreenplayProduction({
          projectId: result.project.id,
          selectedCharacterIds,
          screenplay: result.screenplay
        });

        return json({
          ok: true,
          provider: "cloudflare-workers-ai",
          model: STORY_MODEL,
          project: result.project,
          screenplay: result.screenplay,
          semanticAnalysis: result.semanticAnalysis,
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

        return json({
          error: "ИИ-режиссёр не смог подготовить производственный план",
          details: message,
          component: error?.component || error?.name || "story-director"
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
        const referenceDataUrl = String(
          body.reference_image_data_url || ""
        ).trim();

        if (!prompt) {
          return json({ error: "Не задано описание персонажа" }, 400);
        }

        if (prompt.length > 2048) {
          return json({ error: "Описание слишком длинное" }, 400);
        }

        let result;
        let usedModel = MODEL;

        if (referenceDataUrl) {
          const match = referenceDataUrl.match(
            /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/
          );

          if (!match) {
            return json({
              error: "Образец должен быть PNG, JPG или WEBP"
            }, 400);
          }

          const binary = atob(match[2]);

          if (binary.length > 8 * 1024 * 1024) {
            return json({ error: "Изображение больше 8 МБ" }, 413);
          }

          const imageBytes = Uint8Array.from(
            binary,
            char => char.charCodeAt(0)
          );

          const form = new FormData();
          form.append("prompt", prompt);
          form.append(
            "input_image_0",
            new Blob([imageBytes], { type: match[1] }),
            "reference-image"
          );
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
          used_reference: Boolean(referenceDataUrl),
          image_data_url: `data:image/jpeg;base64,${outputBase64}`
        });

      } catch (error) {
        return json({
          error: "Ошибка генерации изображения",
          details: String(error.message || error)
        }, 500);
      }
    }

    // СОЗДАНИЕ ВИДЕО В AGNES
    if (url.pathname === "/api/video/create") {
      if (request.method !== "POST") {
        return json({ error: "Разрешён только POST" }, 405);
      }

      if (!env.AGNES_API_KEY) {
        return json({ error: "Секрет AGNES_API_KEY не найден" }, 500);
      }

      try {
        const body = await request.json();

        const prompt = String(body.prompt || "").trim();
        const referenceImage = String(
          body.reference_image_data_url || ""
        ).trim();

        if (!prompt) {
          return json({ error: "Не задан сюжет видео" }, 400);
        }

        if (prompt.length > 4000) {
          return json({ error: "Описание видео слишком длинное" }, 400);
        }

        if (!referenceImage) {
          return json({
            error: "Для этого режима нужна эталонная картинка персонажа"
          }, 400);
        }

        const imageMatch = referenceImage.match(
          /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/
        );

        if (!imageMatch) {
          return json({
            error: "Эталон должен быть изображением PNG, JPG или WEBP"
          }, 400);
        }

        if (referenceImage.length > 11 * 1024 * 1024) {
          return json({ error: "Эталонная картинка слишком большая" }, 413);
        }

        const agnesBody = {
          model: AGNES_MODEL,
          prompt,
          mode: "keyframe",
          first_frame: referenceImage,
          seconds: "5",
          size: "720P",
          n: 1
        };

        const response = await fetchAgnes("/v1/videos", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${env.AGNES_API_KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(agnesBody)
        });

        const result = await readAgnesResponse(response);

        if (!result.ok) {
          return json({
            error: "Agnes не приняла задание",
            provider_status: result.status,
            details: result.error
          }, result.status);
        }

        const data = result.data;
        const videoId = data.video_id || data.id || data.task_id;

        if (!videoId) {
          return json({
            error: "Agnes не вернула номер задания",
            details: data
          }, 502);
        }

        return json({
          ok: true,
          provider: "agnes",
          model: AGNES_MODEL,
          video_id: videoId,
          status: data.status || "queued",
          message: "Задание отправлено в Agnes"
        });

      } catch (error) {
        return json({
          error: "Не удалось отправить видео в Agnes",
          details: String(error.message || error)
        }, 502);
      }
    }

    // ПРОВЕРКА ГОТОВНОСТИ ВИДЕО
    if (url.pathname === "/api/video/status") {
      if (request.method !== "GET") {
        return json({ error: "Разрешён только GET" }, 405);
      }

      if (!env.AGNES_API_KEY) {
        return json({ error: "Секрет AGNES_API_KEY не найден" }, 500);
      }

      const videoId = url.searchParams.get("video_id");

      if (!videoId) {
        return json({ error: "Не указан video_id" }, 400);
      }

      try {
        const statusUrl = new URL("/agnesapi", AGNES_BASES[0]);
        statusUrl.searchParams.set("video_id", videoId);
        statusUrl.searchParams.set("model_name", AGNES_MODEL);

        const response = await fetchAgnes(
          statusUrl.pathname + statusUrl.search,
          {
            method: "GET",
            headers: {
              "Authorization": `Bearer ${env.AGNES_API_KEY}`
            }
          }
        );

        const result = await readAgnesResponse(response);

        if (!result.ok) {
          return json({
            error: "Не удалось проверить задание Agnes",
            provider_status: result.status,
            details: result.error
          }, 502);
        }

        const data = result.data;

        return json({
          ok: true,
          video_id: videoId,
          status: data.status || "unknown",
          progress: data.progress ?? null,
          video_url:
            data.url ||
            data.video_url ||
            data.metadata?.url ||
            null,
          error: data.error || data.message || null
        });

      } catch (error) {
        return json({
          error: "Ошибка проверки видео",
          details: String(error.message || error)
        }, 502);
      }
    }

    return json({ error: "Маршрут не найден" }, 404);
  }
};
