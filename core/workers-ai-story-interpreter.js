export const WORKERS_AI_STORY_INTERPRETER_VERSION = "1.0";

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

/**
 * Creates a provider adapter for the native Cloudflare Workers AI binding.
 *
 * The binding is supplied by the Worker runtime as env.AI.
 * No API key or external account secret is needed in application code.
 *
 * No inference request is made until the returned interpreter is called.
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
        response_format: prompt.responseFormat || { type: "json_object" },
        max_completion_tokens: 8192,
        temperature: 0.7,
        reasoning_effort: "low"
      });
    } catch (error) {
      throw new WorkersAIStoryInterpreterError(
        "Cloudflare Workers AI request failed",
        {
          retryable: true,
          cause: error instanceof Error ? error.message : String(error)
        }
      );
    }

    if (result?.success === false) {
      throw new WorkersAIStoryInterpreterError(
        "Cloudflare Workers AI reported an unsuccessful inference",
        { retryable: true, result }
      );
    }

    return extractContent(result);
  };
}
