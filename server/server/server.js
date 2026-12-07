
import http from "node:http";

const PORT = Number(process.env.PORT || 3000);
const ACCESS_KEY = process.env.KINOMASTER_ACCESS_KEY;
const SYNTX_TOKEN = process.env.SYNTX_TOKEN;
const AGNES_API_KEY = process.env.AGNES_API_KEY;
const AGNES_MODEL = "agnes-video-2.5-flash";
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "*";
const SYNTX_API = "https://api.syntx.ai";

const AGNES_BASES = [
  "https://apihub.agnes-ai.com",
  "https://apihub.agnes-ai.cn"
];

function send(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": FRONTEND_ORIGIN,
    "Access-Control-Allow-Headers": "Content-Type, X-KinoMaster-Key, X-Kino-Key",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
  });

  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";

    req.on("data", chunk => {
      body += chunk;

      if (body.length > 15 * 1024 * 1024) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });

    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });

    req.on("error", reject);
  });
}

function authorized(req) {
  const supplied =
    req.headers["x-kinomaster-key"] ||
    req.headers["x-kino-key"] ||
    "";

  return Boolean(ACCESS_KEY && supplied === ACCESS_KEY);
}

async function parseResponse(response) {
  const text = await response.text();

  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text.slice(0, 1000) };
  }

  return {
    ok: response.ok,
    status: response.status,
    data,
    headers: {
      cfRay: response.headers.get("cf-ray"),
      cfMitigated: response.headers.get("cf-mitigated"),
      server: response.headers.get("server")
    }
  };
}

async function fetchAgnes(path, options = {}) {
  let lastError;

  for (const base of AGNES_BASES) {
    try {
      return await fetch(base + path, {
        ...options,
        signal: AbortSignal.timeout(120000)
      });
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("Не удалось связаться с Agnes");
}

async function syntxRequest(path, options = {}) {
  if (!SYNTX_TOKEN) {
    throw new Error("SYNTX_TOKEN is not configured");
  }

  const response = await fetch(`${SYNTX_API}${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${SYNTX_TOKEN}`,
      ...(options.body ? {
        "Content-Type": "application/json"
      } : {}),
      ...options.headers
    },
    signal: AbortSignal.timeout(120000)
  });

  const result = await parseResponse(response);

  if (!result.ok) {
    const error = new Error(
      result.data?.message ||
      result.data?.detail ||
      `SYNTX API error: ${result.status}`
    );

    error.status = result.status;
    error.details = result.data;
    throw error;
  }

  return result.data;
}

async function createAgnesVideo(body) {
  if (!AGNES_API_KEY) {
    const error = new Error("На Render не настроен AGNES_API_KEY");
    error.status = 503;
    throw error;
  }

  const prompt = String(body.prompt || "").trim();
  const referenceImage = String(
    body.reference_image_data_url || ""
  ).trim();

  if (!prompt) {
    const error = new Error("Не задан сюжет видео");
    error.status = 400;
    throw error;
  }

  if (prompt.length > 4000) {
    const error = new Error("Описание видео слишком длинное");
    error.status = 400;
    throw error;
  }

  if (!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(referenceImage)) {
    const error = new Error("Нужна эталонная картинка PNG, JPG или WEBP");
    error.status = 400;
    throw error;
  }

  if (referenceImage.length > 11 * 1024 * 1024) {
    const error = new Error("Эталонная картинка слишком большая");
    error.status = 413;
    throw error;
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
      Authorization: `Bearer ${AGNES_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(agnesBody)
  });

  const result = await parseResponse(response);

  if (!result.ok) {
    console.error("Agnes create error:", {
      status: result.status,
      details: result.data,
      headers: result.headers
    });

    const error = new Error(
      result.data?.error ||
      result.data?.message ||
      "Agnes не приняла задание"
    );

    error.status = result.status === 1015 ? 429 : result.status;
    error.details = result.data;
    throw error;
  }

  const data = result.data;
  const videoId = data.video_id || data.id || data.task_id;

  if (!videoId) {
    const error = new Error("Agnes не вернула номер задания");
    error.status = 502;
    error.details = data;
    throw error;
  }

  return {
    ok: true,
    provider: "agnes",
    model: AGNES_MODEL,
    video_id: videoId,
    status: data.status || "queued"
  };
}

async function getAgnesVideoStatus(videoId) {
  if (!AGNES_API_KEY) {
    const error = new Error("На Render не настроен AGNES_API_KEY");
    error.status = 503;
    throw error;
  }

  const statusUrl = new URL("/agnesapi", AGNES_BASES[0]);
  statusUrl.searchParams.set("video_id", videoId);
  statusUrl.searchParams.set("model_name", AGNES_MODEL);

  const response = await fetchAgnes(
    statusUrl.pathname + statusUrl.search,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${AGNES_API_KEY}`
      }
    }
  );

  const result = await parseResponse(response);

  if (!result.ok) {
    console.error("Agnes status error:", {
      status: result.status,
      details: result.data,
      headers: result.headers
    });

    const error = new Error(
      result.data?.error ||
      result.data?.message ||
      "Не удалось проверить задание Agnes"
    );

    error.status = 502;
    error.details = result.data;
    throw error;
  }

  const data = result.data;

  return {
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
  };
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": FRONTEND_ORIGIN,
      "Access-Control-Allow-Headers": "Content-Type, X-KinoMaster-Key, X-Kino-Key",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
    });

    return res.end();
  }

  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === "GET" && url.pathname === "/health") {
    return send(res, 200, {
      status: "ok",
      service: "Kinomaster Server",
      syntx_configured: Boolean(SYNTX_TOKEN),
      agnes_configured: Boolean(AGNES_API_KEY),
      access_key_configured: Boolean(ACCESS_KEY)
    });
  }

  if (!authorized(req)) {
    return send(res, 401, { error: "Unauthorized" });
  }

  try {
    // НОВАЯ ГЕНЕРАЦИЯ ВИДЕО ЧЕРЕЗ AGNES ИЗ RENDER

    if (req.method === "POST" && url.pathname === "/api/video/create") {
      const body = await readBody(req);
      const result = await createAgnesVideo(body);
      return send(res, 200, result);
    }

    // ПРОВЕРКА ГОТОВНОСТИ ВИДЕО AGNES

    if (req.method === "GET" && url.pathname === "/api/video/status") {
      const videoId = url.searchParams.get("video_id");

      // Если передан video_id — это новая генерация Agnes.
      if (videoId) {
        const result = await getAgnesVideoStatus(videoId);
        return send(res, 200, result);
      }

      // Старый режим SYNTX оставлен без изменений.
      const chatId = String(
        url.searchParams.get("chat_id") || ""
      ).trim();

      if (!chatId) {
        return send(res, 400, {
          error: "chat_id or video_id is required"
        });
      }

      const encodedChatId = encodeURIComponent(chatId);

      const [messages, progress] = await Promise.all([
        syntxRequest(`/api/v1/chats/${encodedChatId}/messages`),
        syntxRequest(`/api/v1/chats/${encodedChatId}/inprogress`)
      ]);

      return send(res, 200, {
        chat_id: chatId,
        messages,
        progress
      });
    }

    // СТАРАЯ ВИДЕОГЕНЕРАЦИЯ SYNTX — СОХРАНЕНА

    if (req.method === "POST" && url.pathname === "/api/video/start") {
      const body = await readBody(req);

      const prompt = String(body.prompt || "").trim();
      const chatId = String(body.chat_id || "").trim();
      const aiName = String(body.ai_name || "").trim();

      if (!prompt || !chatId || !aiName) {
        return send(res, 400, {
          error: "Required fields: prompt, chat_id, ai_name"
        });
      }

      const result = await syntxRequest(
        `/api/v1/video/generate?ai_name=${encodeURIComponent(aiName)}`,
        {
          method: "POST",
          body: JSON.stringify({
            chat_id: chatId,
            prompt,
            settings: body.settings || {},
            file_urls: body.file_urls || [],
            audio_url: body.audio_url || undefined
          })
        }
      );

      return send(res, 200, {
        status: "submitted",
        result
      });
    }

    // СТАРАЯ ГЕНЕРАЦИЯ ИЗОБРАЖЕНИЙ SYNTX — СОХРАНЕНА

    if (req.method === "POST" && url.pathname === "/api/character/image") {
      const body = await readBody(req);

      const prompt = String(body.prompt || "").trim();
      const aiName = String(body.ai_name || "").trim();
      const title = String(body.title || "Kinomaster character").trim();

      if (!prompt || !aiName) {
        return send(res, 400, {
          error: "Required fields: prompt, ai_name"
        });
      }

      const chat = await syntxRequest("/api/v1/chats", {
        method: "POST",
        body: JSON.stringify({ title })
      });

      const chatUuid =
        chat?.uuid ||
        chat?.chat_uuid ||
        chat?.data?.uuid ||
        chat?.result?.uuid;

      if (!chatUuid) {
        return send(res, 502, {
          error: "SYNTX did not return chat UUID",
          details: chat
        });
      }

      const settings = {
        ...(body.settings || {}),
        n: 1
      };

      if (body.model_type) settings.model_type = body.model_type;
      if (body.resolution) settings.resolution = body.resolution;
      if (body.quality) settings.quality = body.quality;

      const result = await syntxRequest(
        `/api/v1/design/generate?ai_name=${encodeURIComponent(aiName)}`,
        {
          method: "POST",
          body: JSON.stringify({
            chat_uuid: chatUuid,
            prompt,
            settings
          })
        }
      );

      return send(res, 200, {
        status: "submitted",
        chat_uuid: chatUuid,
        result
      });
    }

    // СТАРАЯ ПРОВЕРКА ИЗОБРАЖЕНИЙ SYNTX — СОХРАНЕНА

    if (
      req.method === "GET" &&
      url.pathname === "/api/character/image/status"
    ) {
      const chatId = String(
        url.searchParams.get("chat_id") || ""
      ).trim();

      if (!chatId) {
        return send(res, 400, {
          error: "chat_id is required"
        });
      }

      const encodedChatId = encodeURIComponent(chatId);

      const [messages, progress] = await Promise.all([
        syntxRequest(`/api/v1/chats/${encodedChatId}/messages`),
        syntxRequest(`/api/v1/chats/${encodedChatId}/inprogress`)
      ]);

      return send(res, 200, {
        chat_id: chatId,
        messages,
        progress
      });
    }

    return send(res, 404, { error: "Not found" });

  } catch (error) {
    const status = Number(error.status) || 500;
    let details = error.details ?? null;

    if (typeof details === "string") {
      details = details.slice(0, 5000);
    }

    console.error("KinoMaster request error:", {
      message: error.message || "Server error",
      status,
      details
    });

    return send(res, status, {
      ok: false,
      error: error.message || "Server error",
      details
    });
  }
});

server.listen(PORT, () => {
  console.log(`Kinomaster Server listening on port ${PORT}`);
});


