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
    await provider.interpret({ system: "system", user: "user", responseFormat: { title: "Test screenplay" } }),
    '{"ok":true}'
  );
  assert.equal(requestedModel, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
  assert.equal(provider.lastUsedProvider, "cloudflare-workers-ai");
});

test("environment defaults to Cloudflare without changing existing settings", () => {
  const provider = createStoryInterpreterProviderFromEnv({
    AI: { run: async () => ({ response: "{}" }) }
  });

  assert.equal(provider.provider, "cloudflare-workers-ai");
  assert.equal(provider.fallbackProvider, null);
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
    await provider.interpret({ system: "system", user: "user", responseFormat: { title: "Test screenplay" } }),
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

test("uses Gemini only when Cloudflare reports its daily neuron allocation is exhausted", async () => {
  let cloudflareCalls = 0;
  let geminiCalls = 0;
  let capturedUrl;
  let capturedAuthorization;

  const provider = createStoryInterpreterProvider({
    binding: {
      run: async () => {
        cloudflareCalls += 1;
        throw new Error("4006: you have used up your daily free allocation of 10,000 neurons");
      }
    },
    apiKey: "test-gemini-secret",
    fallbackModel: "gemini-3.5-flash-lite",
    fetchImpl: async (url, options) => {
      geminiCalls += 1;
      capturedUrl = url;
      capturedAuthorization = options.headers.Authorization;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: '{"title":"Резервный сценарий"}' } }]
        })
      };
    }
  });

  const prompt = { system: "Return JSON", user: "Write a scene", responseFormat: { title: "Test screenplay" } };
  assert.equal(await provider.interpret(prompt), '{"title":"Резервный сценарий"}');
  assert.equal(await provider.interpret(prompt), '{"title":"Резервный сценарий"}');

  assert.equal(cloudflareCalls, 1, "do not keep calling Cloudflare after its daily quota is exhausted");
  assert.equal(geminiCalls, 2);
  assert.equal(capturedUrl, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
  assert.equal(capturedAuthorization, "Bearer test-gemini-secret");
  assert.equal(provider.lastUsedProvider, "google-gemini");
  assert.equal(provider.lastUsedModel, "gemini-3.5-flash-lite");
});

test("does not switch to Gemini for unrelated Cloudflare errors", async () => {
  let geminiCalls = 0;

  const provider = createStoryInterpreterProvider({
    binding: {
      run: async () => {
        throw new Error("temporary internal model error");
      }
    },
    apiKey: "test-gemini-secret",
    fetchImpl: async () => {
      geminiCalls += 1;
      throw new Error("Gemini must not be called");
    }
  });

  await assert.rejects(
    provider.interpret({ system: "system", user: "user", responseFormat: { title: "Test screenplay" } }),
    /Cloudflare Workers AI structured-output request failed/
  );
  assert.equal(geminiCalls, 0);
});

test("keeps Cloudflare as the only provider when no Gemini key is configured", async () => {
  const provider = createStoryInterpreterProvider({
    binding: {
      run: async () => {
        throw new Error("4006: daily free allocation exhausted");
      }
    }
  });

  assert.equal(provider.fallbackProvider, null);
  await assert.rejects(
    provider.interpret({ system: "system", user: "user", responseFormat: { title: "Test screenplay" } }),
    /4006/
  );
});

test("reports both provider errors without exposing credentials when Gemini fallback fails", async () => {
  const provider = createStoryInterpreterProvider({
    binding: {
      run: async () => {
        throw new Error("4006: daily free allocation exhausted");
      }
    },
    apiKey: "do-not-leak-this-key",
    fetchImpl: async () => ({
      ok: false,
      status: 429,
      json: async () => ({ error: { message: "Gemini quota exhausted" } })
    })
  });

  await assert.rejects(
    provider.interpret({ system: "system", user: "user", responseFormat: { title: "Test screenplay" } }),
    error => {
      assert.ok(error instanceof StoryInterpreterProviderError);
      assert.match(error.message, /Gemini fallback also failed/);
      assert.doesNotMatch(JSON.stringify(error.details), /do-not-leak-this-key/);
      return true;
    }
  );
});

test("rejects unknown providers", () => {
  assert.throws(
    () => createStoryInterpreterProvider({ provider: "unknown" }),
    StoryInterpreterProviderError
  );
});
