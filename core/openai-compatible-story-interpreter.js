export const OPENAI_COMPATIBLE_STORY_INTERPRETER_VERSION = "1.0";

export class OpenAICompatibleStoryInterpreterError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "OpenAICompatibleStoryInterpreterError";
    this.code = "OPENAI_COMPATIBLE_STORY_INTERPRETER_ERROR";
    this.component = "openai-compatible-story-interpreter";
    this.retryable = details.retryable ?? false;
    this.details = details;
  }
}

function requireText(value, name) {
  if (typeof value !== "string" || !value.trim()) {
    throw new OpenAICompatibleStoryInterpreterError(
      `${name} must be non-empty text`
    );
  }
}

function extractContent(data) {
  const content =
    data?.choices?.[0]?.message?.content ??
    data?.output_text ??
    data?.response;

  if (typeof content === "string" && content.trim()) {
    return content.trim();
  }

  if (Array.isArray(content)) {
    const text = content
      .filter(item => item?.type === "text")
      .map(item => item.text)
      .filter(value => typeof value === "string")
      .join("\n")
      .trim();

    if (text) return text;
  }

  throw new OpenAICompatibleStoryInterpreterError(
    "The model returned an empty or unsupported response"
  );
}

/**
 * Adapter for OpenAI-compatible inference servers, including local
 * Ollama and self-hosted vLLM endpoints.
 *
 * baseUrl must point to the API prefix, usually ending in /v1.
 * Example: http://127.0.0.1:11434/v1
 *
 * The adapter makes no request until the returned interpreter is called.
 */
export function createOpenAICompatibleStoryInterpreter(options = {}) {
  const {
    baseUrl,
    apiKey,
    model,
    fetchImpl = globalThis.fetch
  } = options;

  requireText(baseUrl, "baseUrl");
  requireText(model, "model");

  if (typeof fetchImpl !== "function") {
    throw new OpenAICompatibleStoryInterpreterError(
      "A fetch implementation is required"
    );
  }

  let endpoint;
  try {
    const parsed = new URL(baseUrl);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error("Unsupported protocol");
    }
    endpoint = `${parsed.toString().replace(/\/+$/, "")}/chat/completions`;
  } catch {
    throw new OpenAICompatibleStoryInterpreterError(
      "baseUrl must be a valid HTTP or HTTPS API URL"
    );
  }

  return async function interpretStory(prompt = {}) {
    requireText(prompt.system, "prompt.system");
    requireText(prompt.user, "prompt.user");

    const headers = {
      "Content-Type": "application/json"
    };

    if (typeof apiKey === "string" && apiKey.trim()) {
      headers.Authorization = `Bearer ${apiKey.trim()}`;
    }

    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: prompt.system },
            { role: "user", content: prompt.user }
          ],
          response_format: prompt.responseFormat || { type: "json_object" },
          max_tokens: 8192,
          temperature: 0.7,
          stream: false
        })
      });
    } catch (error) {
      throw new OpenAICompatibleStoryInterpreterError(
        "The OpenAI-compatible model request failed",
        {
          retryable: true,
          cause: error instanceof Error ? error.message : String(error)
        }
      );
    }

    let data;
    const responseText = await response.text();

    try {
      data = responseText ? JSON.parse(responseText) : {};
    } catch {
      data = {};
    }

    if (!response.ok) {
      throw new OpenAICompatibleStoryInterpreterError(
        `The model server returned HTTP ${response.status}`,
        {
          retryable: response.status === 408
            || response.status === 429
            || response.status >= 500,
          status: response.status,
          message: String(data.error?.message || data.error || data.message || "")
            .slice(0, 1000)
        }
      );
    }

    return extractContent(data);
  };
}
