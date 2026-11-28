const MODEL = "@cf/black-forest-labs/flux-1-schnell";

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
        model: MODEL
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

      if (!prompt) {
        return json({ error: "Не задано описание персонажа" }, 400);
      }

      if (prompt.length > 2048) {
        return json({ error: "Описание слишком длинное: максимум 2048 символов" }, 400);
      }

      const result = await env.AI.run(MODEL, {
        prompt,
        steps: 8
      });

      if (!result || !result.image) {
        return json({ error: "Модель не вернула изображение" }, 502);
      }

      return json({
        ok: true,
        provider: "cloudflare",
        model: MODEL,
        image_data_url: `data:image/jpeg;base64,${result.image}`
      });

    } catch (error) {
      return json({
        error: "Ошибка генерации изображения",
        details: String(error.message || error)
      }, 500);
    }
  }
};
