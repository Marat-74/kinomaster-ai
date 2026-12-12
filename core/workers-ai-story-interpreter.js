export const WORKERS_AI_STORY_INTERPRETER_VERSION = "1.2";

export class WorkersAIStoryInterpreterError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "WorkersAIStoryInterpreterError";
    this.code = "WORKERS_AI_STORY_INTERPRETER_ERROR";
    this.component = "workers-ai-story-interpreter";
    this.retryable = details.retryable ?? false;
    this.details = details;
  }
}

function requireText(value, name) {
  if (typeof value !== "string" || !value.trim()) {
    throw new WorkersAIStoryInterpreterError(
      `${name} must be non-empty text`
    );
  }
}

function extractContent(result) {
  const content =
    result?.choices?.[0]?.message?.content ??
    result?.response ??
    result?.output_text;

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

  throw new WorkersAIStoryInterpreterError(
    "Workers AI returned an empty or unsupported response"
  );
}

function getErrorMessage(error) {
  if (error instanceof Error && error.message) return error.message;

  if (typeof error === "string") return error;

  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

/**
 * Creates a provider adapter for the native Cloudflare Workers AI binding.
 * The binding is supplied by the Worker runtime as env.AI.
 */
export function createWorkersAIStoryInterpreter(options = {}) {
  const {
    binding,
    model = "@cf/qwen/qwen3.8-27b"
  } = options;

  if (!binding || typeof binding.run !== "function") {
    throw new WorkersAIStoryInterpreterError(
      "A valid Cloudflare Workers AI binding is required"
    );
  }

  requireText(model, "model");

  return async function interpretStory(prompt = {}) {
    requireText(prompt.system, "prompt.system");
    requireText(prompt.user, "prompt.user");

    let result;

    try {
      result = await binding.run(model, {
        messages: [
          { role: "system", content: prompt.system },
          { role: "user", content: prompt.user }
        ],
        // The director's responseFormat is an example object, not JSON Schema.
        // JSON-object mode avoids the structured-schema timeout seen with this model.
        response_format: { type: "json_object" },
        // Keep the response bounded so screenplay generation finishes reliably.
        max_completion_tokens: 4096,
        temperature: 0.7,
        // Medium avoids a known timeout pattern observed with low reasoning effort.
        reasoning_effort: "medium"
      });
    } catch (error) {
      const cause = getErrorMessage(error);
      throw new WorkersAIStoryInterpreterError(
        `Cloudflare Workers AI request failed: ${cause}`,
        {
          retryable: true,
          cause
        }
      );
    }

    if (result?.success === false) {
      const cause = getErrorMessage(result.error || result);
      throw new WorkersAIStoryInterpreterError(
        `Cloudflare Workers AI reported an unsuccessful inference: ${cause}`,
        { retryable: true, cause }
      );
    }

    return extractContent(result);
  };
}
