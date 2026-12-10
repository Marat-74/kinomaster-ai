
export const STORY_INTERPRETER_VERSION = "1.0";

export class StoryInterpreterError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "StoryInterpreterError";
    this.code = "STORY_INTERPRETER_ERROR";
    this.component = "story-interpreter";
    this.retryable = details.retryable ?? false;
    this.details = details;
  }
}

function requireText(value, name) {
  if (typeof value !== "string" || !value.trim()) {
    throw new StoryInterpreterError(
      `${name} must be non-empty text`
    );
  }
}

function normalizeBaseUrl(value) {
  const baseUrl = value.replace(/\/+$/, "");

  let parsed;

  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new StoryInterpreterError(
      "baseUrl must be a valid HTTP or HTTPS URL"
    );
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new StoryInterpreterError(
      "Only HTTP and HTTPS endpoints are supported"
    );
  }

  if (parsed.search || parsed.hash) {
    throw new StoryInterpreterError(
      "baseUrl must not contain a query or fragment"
    );
  }

  return baseUrl;
}

function extractContent(data) {
  const content = data?.choices?.[0]?.message?.content;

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

  throw new StoryInterpreterError(
    "The model returned an empty or unsupported response"
  );
}

/**
 * Creates a provider-neutral interpreter for
 * OpenAI-compatible chat completion endpoints.
 *
 * No network request is made until the returned
 * interpreter function is called.
 *
 * apiKey should be supplied through server-side
 * environment configuration, never stored in source code.
 */
export function createStoryInterpreter(options = {}) {
  const {
    baseUrl = "https://api.openai.com/v1",
    model,
    apiKey,
    fetchImpl = globalThis.fetch,
    timeoutMs = 120000,
    headers = {}
  } = options;

  requireText(baseUrl, "baseUrl");
  requireText(model, "model");

  if (apiKey !== undefined && typeof apiKey !== "string") {
    throw new StoryInterpreterError(
      "apiKey must be a string when provided"
    );
  }

  if (typeof fetchImpl !== "function") {
    throw new StoryInterpreterError(
      "A compatible fetch implementation is required"
    );
  }

  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new StoryInterpreterError(
      "timeoutMs must be a positive integer"
    );
  }

  if (
    headers === null ||
    typeof headers !== "object" ||
    Array.isArray(headers)
  ) {
    throw new StoryInterpreterError(
      "headers must be an object"
    );
  }

  const endpoint =
    `${normalizeBaseUrl(baseUrl)}/chat/completions`;

  return async function interpretStory(prompt = {}) {
    requireText(prompt.system, "prompt.system");
    requireText(prompt.user, "prompt.user");

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      timeoutMs
    );

    const requestHeaders = {
      "Content-Type": "application/json",
      ...headers
    };

    if (apiKey?.trim()) {
      requestHeaders.Authorization = `Bearer ${apiKey}`;
    }

    const body = {
      model,
      messages: [
        {
          role: "system",
          content: prompt.system
        },
        {
          role: "user",
          content: prompt.user
        }
      ],
      response_format: {
        type: "json_object"
      }
    };

    try {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: requestHeaders,
        body: JSON.stringify(body),
        signal: controller.signal
      });

      if (!response.ok) {
        const retryable =
          response.status === 408 ||
          response.status === 429 ||
          response.status >= 500;

        throw new StoryInterpreterError(
          `Language model request failed with HTTP ${response.status}`,
          {
            status: response.status,
            retryable
          }
        );
      }

      let data;

      try {
        data = await response.json();
      } catch {
        throw new StoryInterpreterError(
          "The model endpoint returned invalid JSON"
        );
      }

      return extractContent(data);
    } catch (error) {
      if (error instanceof StoryInterpreterError) {
        throw error;
      }

      if (controller.signal.aborted) {
        throw new StoryInterpreterError(
          "Language model request timed out",
          { retryable: true }
        );
      }

      throw new StoryInterpreterError(
        "Could not connect to the language model endpoint",
        { retryable: true }
      );
    } finally {
      clearTimeout(timeout);
    }
  };
}
