import {
  createStoryInterpreter
} from "./story-interpreter.js";

import {
  createWorkersAIStoryInterpreter
} from "./workers-ai-story-interpreter.js";

export const STORY_INTERPRETER_PROVIDER_VERSION = "1.0";

export class StoryInterpreterProviderError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "StoryInterpreterProviderError";
    this.code = "STORY_INTERPRETER_PROVIDER_ERROR";
    this.component = "story-interpreter-provider";
    this.details = details;
  }
}

/**
 * Selects an implementation while keeping the director provider-neutral.
 * Cloudflare remains the default. The OpenAI-compatible adapter can target
 * Ollama, vLLM, or another compatible inference server.
 */
export function createStoryInterpreterProvider(config = {}) {
  const provider = config.provider || "cloudflare-workers-ai";

  if (provider === "cloudflare-workers-ai") {
    const model = config.model || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
    return {
      provider,
      model,
      interpret: createWorkersAIStoryInterpreter({
        binding: config.binding,
        model
      })
    };
  }

  if (provider === "openai-compatible") {
    return {
      provider,
      model: config.model,
      interpret: createStoryInterpreter({
        baseUrl: config.baseUrl,
        model: config.model,
        apiKey: config.apiKey,
        fetchImpl: config.fetchImpl,
        timeoutMs: config.timeoutMs || 120000
      })
    };
  }

  throw new StoryInterpreterProviderError(
    `Unsupported story AI provider: ${provider}`,
    { provider }
  );
}

/**
 * Provider selection is server-side only.
 * Cloudflare is selected automatically unless STORY_AI_PROVIDER is set.
 */
export function createStoryInterpreterProviderFromEnv(env = {}) {
  const provider = env.STORY_AI_PROVIDER || "cloudflare-workers-ai";

  if (provider === "cloudflare-workers-ai") {
    return createStoryInterpreterProvider({
      provider,
      binding: env.AI,
      model: env.STORY_AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
    });
  }

  if (provider === "openai-compatible") {
    return createStoryInterpreterProvider({
      provider,
      baseUrl: env.STORY_AI_BASE_URL,
      apiKey: env.STORY_AI_API_KEY,
      model: env.STORY_AI_MODEL
    });
  }

  throw new StoryInterpreterProviderError(
    `Unsupported STORY_AI_PROVIDER: ${provider}`,
    { provider }
  );
}
