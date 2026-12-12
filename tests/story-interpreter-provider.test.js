import test from "node:test";
import assert from "node:assert/strict";

import {
  createStoryInterpreterProvider,
  createStoryInterpreterProviderFromEnv,
  StoryInterpreterProviderError
} from "../core/story-interpreter-provider.js";

test("Cloudflare remains the default story AI provider", async () => {
  let requestedModel;

  const provider = createStoryInterpreterProvider({
    binding: {
      run: async model => {
        requestedModel = model;
        return { response: '{"ok":true}' };
      }
    }
  });

  assert.equal(provider.provider, "cloudflare-workers-ai");
  assert.equal(provider.model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
  assert.equal(
    await provider.interpret({ system: "system", user: "user" }),
    '{"ok":true}'
  );
  assert.equal(requestedModel, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
});

test("environment defaults to Cloudflare without changing existing settings", () => {
  const provider = createStoryInterpreterProviderFromEnv({
    AI: { run: async () => ({ response: "{}" }) }
  });

  assert.equal(provider.provider, "cloudflare-workers-ai");
});

test("environment can select an OpenAI-compatible self-hosted model", async () => {
  let capturedUrl;
  let capturedBody;
  let capturedAuthorization;

  const provider = createStoryInterpreterProvider({
    provider: "openai-compatible",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "qwen3:8b",
    apiKey: "",
    fetchImpl: async (url, options) => {
      capturedUrl = url;
      capturedBody = JSON.parse(options.body);
      capturedAuthorization = options.headers.Authorization;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: '{"title":"Локальная модель"}' } }]
        })
      };
    }
  });

  assert.equal(provider.provider, "openai-compatible");
  assert.equal(provider.model, "qwen3:8b");
  assert.equal(
    await provider.interpret({ system: "system", user: "user" }),
    '{"title":"Локальная модель"}'
  );
  assert.equal(capturedUrl, "http://127.0.0.1:11434/v1/chat/completions");
  assert.equal(capturedBody.model, "qwen3:8b");
  assert.equal(capturedAuthorization, undefined);
});

test("environment selects an explicitly configured compatible provider", () => {
  const provider = createStoryInterpreterProviderFromEnv({
    STORY_AI_PROVIDER: "openai-compatible",
    STORY_AI_BASE_URL: "https://models.example/v1",
    STORY_AI_API_KEY: "server-secret",
    STORY_AI_MODEL: "qwen3:8b"
  });

  assert.equal(provider.provider, "openai-compatible");
  assert.equal(provider.model, "qwen3:8b");
});

test("rejects unknown providers", () => {
  assert.throws(
    () => createStoryInterpreterProvider({ provider: "unknown" }),
    StoryInterpreterProviderError
  );
});
