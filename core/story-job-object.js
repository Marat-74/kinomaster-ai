import { directStoryWithSemanticAnalysis } from "./story-analysis-pipeline.js";
import { planScreenplayProduction } from "./screenplay-production-planner.js";
import { createStoryInterpreterProviderFromEnv } from "./story-interpreter-provider.js";
import { createCharacterShotReferenceResolver } from "./character-shot-reference-resolver.js";
import {
  extractCharacterReferenceAssets,
  stripCharacterReferenceAssets,
  summarizeCharacterReferenceAssets
} from "./character-reference-assets.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

export class StoryJobDurableObject {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/start") {
      const payload = await request.json();
      const existing = await this.ctx.storage.get("job");
      if (existing) {
        return json({
          ok: true,
          jobId: existing.id,
          status: existing.status
        });
      }

      if (!payload || typeof payload.jobId !== "string" || !payload.input) {
        return json({ ok: false, error: "Некорректные данные задания" }, 400);
      }

      let characterReferences;
      try {
        characterReferences = extractCharacterReferenceAssets(payload.input);
      } catch (error) {
        return json({ ok: false, error: error.message || "Некорректные эталонные изображения" }, 400);
      }

      const characterReferenceSummary = summarizeCharacterReferenceAssets(characterReferences);
      const now = new Date().toISOString();
      const job = {
        id: payload.jobId,
        status: "queued",
        createdAt: now,
        updatedAt: now,
        input: stripCharacterReferenceAssets(payload.input),
        characterReferenceSummary
      };

      // Store binary image data separately from the director's text payload.
      await this.ctx.storage.put("characterReferences", characterReferences);
      await this.ctx.storage.put("job", job);
      await this.ctx.storage.setAlarm(Date.now() + 100);
      return json({ ok: true, jobId: job.id, status: job.status }, 202);
    }

    if (request.method === "POST" && url.pathname === "/resolve-shot-references") {
      const payload = await request.json().catch(() => null);
      const references = await this.ctx.storage.get("characterReferences");
      if (!references) return json({ ok: false, error: "Эталонные изображения не найдены" }, 404);
      if (!payload || !Array.isArray(payload.characterIds) || typeof payload.shotId !== "string") {
        return json({ ok: false, error: "Нужно передать ID кадра и список ID персонажей" }, 400);
      }
      try {
        const resolve = createCharacterShotReferenceResolver(references);
        const resolved = await resolve({
          characterIds: payload.characterIds.map(String),
          shot: { id: payload.shotId }
        });
        return json({ ok: true, ...resolved });
      } catch (error) {
        return json({
          ok: false,
          error: error.message || "Не удалось связать кадр с фотографиями персонажей",
          component: error.component || "character-shot-reference-resolver"
        }, 400);
      }
    }

    if (request.method === "GET" && url.pathname === "/references") {
      const references = await this.ctx.storage.get("characterReferences");
      if (!references) return json({ ok: false, error: "Эталонные изображения не найдены" }, 404);
      return json({ ok: true, references });
    }

    if (request.method === "GET" && url.pathname === "/status") {
      const job = await this.ctx.storage.get("job");
      if (!job) return json({ ok: false, error: "Задание не найдено" }, 404);

      return json({
        ok: true,
        job: {
          id: job.id,
          status: job.status,
          createdAt: job.createdAt,
          updatedAt: job.updatedAt,
          result: job.result || null,
          error: job.error || null,
          model: job.model || null,
          provider: job.provider || null,
          characterReferenceSummary: job.characterReferenceSummary || null
        }
      });
    }

    return json({ ok: false, error: "Маршрут задания не найден" }, 404);
  }

  async alarm() {
    const job = await this.ctx.storage.get("job");
    if (!job || !["queued", "running"].includes(job.status)) return;

    const started = {
      ...job,
      status: "running",
      updatedAt: new Date().toISOString()
    };
    await this.ctx.storage.put("job", started);

    try {
      const provider = createStoryInterpreterProviderFromEnv(this.env);
      const result = await directStoryWithSemanticAnalysis(started.input, provider.interpret);
      const selectedCharacterIds =
        Array.isArray(started.input.selectedCharacterIds) && started.input.selectedCharacterIds.length
          ? started.input.selectedCharacterIds.map(String)
          : started.input.characters.map(character => String(character.id));
      const productionPlan = planScreenplayProduction({
        projectId: result.project.id,
        selectedCharacterIds,
        screenplay: result.screenplay
      });

      await this.ctx.storage.put("job", {
        id: started.id,
        status: "completed",
        createdAt: started.createdAt,
        updatedAt: new Date().toISOString(),
        model: provider.lastUsedModel || provider.model,
        provider: provider.lastUsedProvider || provider.provider,
        result: {
          sourceStory: String(started.input.story || ""),
          projectSettings: {
            language: started.input.language || "ru",
            targetDurationSeconds: started.input.targetDurationSeconds || null,
            selectedCharacterIds,
            visualStyle: started.input.visualStyle || null,
            aspectRatio: started.input.aspectRatio || null,
            productionPreferences: started.input.productionPreferences || {}
          },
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
        }
      });
    } catch (error) {
      const details = error?.details || {};
      await this.ctx.storage.put("job", {
        id: started.id,
        status: "failed",
        createdAt: started.createdAt,
        updatedAt: new Date().toISOString(),
        error: {
          message: String(error?.message || error),
          details: details.cause || details.rawPreview || null,
          component: error?.component || error?.name || "story-director"
        }
      });
    }
  }
}
