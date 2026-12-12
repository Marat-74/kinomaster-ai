import {
  createStoryInterpreter
} from "./story-interpreter.js";

import {
  createWorkersAIStoryInterpreter
} from "./workers-ai-story-interpreter.js";

export const STORY_INTERPRETER_PROVIDER_VERSION = "1.1";

export class StoryInterpreterProviderError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "StoryInterpreterProviderError";
    this.code = "STORY_INTERPRETER_PROVIDER_ERROR";
    this.component = "story-interpreter-provider";
    this.details = details;
  }
}

function isCloudflareDailyQuotaError(error) {
  const details = error?.details || {};
  const message = [
    error?.message,
    details.cause,
    details.message,
    typeof details.error === "string" ? details.error : ""
  ].filter(Boolean).join(" ").toLowerCase();

  return /4006/.test(message)
    || /daily free allocation/.test(message)
    || /free allocation.{0,80}neurons/.test(message)
    || /used up.{0,80}neurons/.test(message)
    || /daily.{0,40}quota.{0,40}(exhausted|exceeded)/.test(message);
}

function createPrimaryProvider(config = {}) {
  const model = config.model || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  return {
    provider: "cloudflare-workers-ai",
    model,
    interpret: createWorkersAIStoryInterpreter({
      binding: config.binding,
      model
    })
  };
}

function createGeminiFallback(config = {}) {
  if (typeof config.apiKey !== "string" || !config.apiKey.trim()) {
    return null;
  }

  const model = config.fallbackModel || "gemini-3.5-flash-lite";
  return {
    provider: "google-gemini",
    model,
    interpret: createStoryInterpreter({
      baseUrl: config.fallbackBaseUrl || "https://generativelanguage.googleapis.com/v1beta/openai",
      model,
      apiKey: config.apiKey,
      fetchImpl: config.fetchImpl,
      timeoutMs: config.timeoutMs || 120000
    })
  };
}

/**
 * Selects an implementation while keeping the director provider-neutral.
 * When a Gemini API key is configured, Cloudflare daily-neuron exhaustion
 * switches the current job to Gemini for all remaining interpretation attempts.
 */
export function createStoryInterpreterProvider(config = {}) {
  const provider = config.provider || "cloudflare-workers-ai";

  if (provider === "cloudflare-workers-ai") {
    const primary = createPrimaryProvider(config);
    const fallback = createGeminiFallback(config);
    let primaryDailyQuotaExhausted = false;
    let lastUsedProvider = primary.provider;
    let lastUsedModel = primary.model;

    const interpret = async prompt => {
      if (primaryDailyQuotaExhausted && fallback) {
        const result = await fallback.interpret(prompt);
        lastUsedProvider = fallback.provider;
        lastUsedModel = fallback.model;
        return result;
      }

      try {
        const result = await primary.interpret(prompt);
        lastUsedProvider = primary.provider;
        lastUsedModel = primary.model;
        return result;
      } catch (error) {
        if (!fallback || !isCloudflareDailyQuotaError(error)) {
          throw error;
        }

        primaryDailyQuotaExhausted = true;

        try {
          const result = await fallback.interpret(prompt);
          lastUsedProvider = fallback.provider;
          lastUsedModel = fallback.model;
          return result;
        } catch (fallbackError) {
          throw new StoryInterpreterProviderError(
            "Cloudflare Workers AI daily free allocation is exhausted and the Gemini fallback also failed",
            {
              primaryProvider: primary.provider,
              primaryModel: primary.model,
              primaryCause: error?.details?.cause || error?.message || String(error),
              fallbackProvider: fallback.provider,
              fallbackModel: fallback.model,
              fallbackCause: fallbackError?.details?.cause || fallbackError?.message || String(fallbackError)
            }
          );
        }
      }
    };

    return {
      provider: primary.provider,
      model: primary.model,
      fallbackProvider: fallback?.provider || null,
      fallbackModel: fallback?.model || null,
      get lastUsedProvider() { return lastUsedProvider; },
      get lastUsedModel() { return lastUsedModel; },
      interpret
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
 * Provider selection and credentials are server-side only.
 * Cloudflare remains primary; Gemini is an optional free-tier fallback.
 */
export function createStoryInterpreterProviderFromEnv(env = {}) {
  const provider = env.STORY_AI_PROVIDER || "cloudflare-workers-ai";

  if (provider === "cloudflare-workers-ai") {
    return createStoryInterpreterProvider({
      provider,
      binding: env.AI,
      model: env.STORY_AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      apiKey: env.GEMINI_API_KEY,
      fallbackModel: env.GEMINI_STORY_MODEL || "gemini-3.5-flash-lite",
      fallbackBaseUrl: env.GEMINI_STORY_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai",
      timeoutMs: 120000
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
