const MODEL = "@cf/black-forest-labs/flux-1-schnell";
const IMG2IMG_MODEL = "@cf/black-forest-labs/flux-2-klein-9b";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-KinoMaster-Key"
    }
  });
}

function imageToBase64(image) {
  if (typeof image === "string") return image;
  const bytes = image instanceof Uint8Array ? image : new Uint8Array(image);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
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

    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        status: "ok",
        service: "KinoMaster AI Image Worker",
        provider: "Cloudflare Workers AI",
        model: MODEL,
        reference_model: IMG2IMG_MODEL
      });
    }

    if (url.pathname !== "/api/image/generate") {
      return json({ error: "Маршрут не найден" }, 404);
    }

    if (request.method !== "POST") {
      return json({ error: "Разрешён только POST" }, 405);
    }

    if (!env.KINOMASTER_ACCESS_KEY) {
      return json({ error: "Секретный ключ Worker не настроен" }, 500);
    }

    const suppliedKey = request.headers.get("X-KinoMaster-Key");
    if (suppliedKey !== env.KINOMASTER_ACCESS_KEY) {
      return json({ error: "Неверный ключ доступа" }, 401);
    }

    if (!env.AI) {
      return json({ error: "Не подключена модель Workers AI" }, 500);
    }

    try {
      const body = await request.json();
      const prompt = String(body.prompt || "").trim();
      const referenceDataUrl = String(body.reference_image_data_url || "").trim();

      if (!prompt) {
        return json({ error: "Не задано описание персонажа или действие" }, 400);
      }
      if (prompt.length > 2048) {
        return json({ error: "Описание слишком длинное: максимум 2048 символов" }, 400);
      }

      let result;
      let usedModel = MODEL;

      if (referenceDataUrl) {
        const match = referenceDataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
        if (!match) {
          return json({ error: "Образец должен быть изображением PNG, JPG или WEBP" }, 400);
        }

        const mimeType = match[1];
        const binary = atob(match[2]);
        if (binary.length > 8 * 1024 * 1024) {
          return json({ error: "Изображение-образец слишком большое: максимум 8 МБ" }, 413);
        }

        const imageBytes = Uint8Array.from(binary, char => char.charCodeAt(0));
        const form = new FormData();
        form.append("prompt", prompt);
        form.append("input_image_0", new Blob([imageBytes], { type: mimeType }), "reference-image");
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
};
