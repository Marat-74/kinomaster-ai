
import test from "node:test";
import assert from "node:assert/strict";

import {
  STORY_INTERPRETER_VERSION,
  StoryInterpreterError,
  createStoryInterpreter
} from "../core/story-interpreter.js";

function fakeResponse(data, options = {}) {
  return {
    ok: options.ok ?? true,
    status: options.status ?? 200,
    async json() {
      if (options.invalidJson) throw new Error("invalid json");
      return data;
    }
  };
}

function validPrompt() {
  return {
    system: "Ты — ИИ-режиссёр. Верни JSON.",
    user: "{\"story\":\"Петрович встречает Кузьму\"}"
  };
}

test("exports the story interpreter API", () => {
  assert.equal(STORY_INTERPRETER_VERSION, "1.0");
  assert.equal(typeof StoryInterpreterError, "function");
  assert.equal(typeof createStoryInterpreter, "function");
});

test("creates an interpreter without making a network request", () => {
  let called = false;

  const interpreter = createStoryInterpreter({
    model: "test-model",
    fetchImpl: async () => {
      called = true;
      return fakeResponse({});
    }
  });

  assert.equal(typeof interpreter, "function");
  assert.equal(called, false);
});

test("sends system and user messages to the compatible endpoint", async () => {
  let request;

  const interpreter = createStoryInterpreter({
    baseUrl: "https://example.test/v1/",
    model: "test-model",
    apiKey: "test-secret",
    fetchImpl: async (url, options) => {
      request = { url, options };
      return fakeResponse({
        choices: [{ message: { content: "{\"ok\":true}" } }]
      });
    }
  });

  const result = await interpreter(validPrompt());

  assert.equal(result, "{\"ok\":true}");
  assert.equal(
    request.url,
    "https://example.test/v1/chat/completions"
  );
  assert.equal(request.options.method, "POST");
  assert.equal(
    request.options.headers.Authorization,
    "Bearer test-secret"
  );

  const body = JSON.parse(request.options.body);

  assert.equal(body.model, "test-model");
  assert.deepEqual(body.messages, [
    { role: "system", content: validPrompt().system },
    { role: "user", content: validPrompt().user }
  ]);
  assert.deepEqual(
    body.response_format,
    { type: "json_object" }
  );
});

test("supports responses without an API key", async () => {
  let requestHeaders;

  const interpreter = createStoryInterpreter({
    model: "local-model",
    fetchImpl: async (_url, options) => {
      requestHeaders = options.headers;

      return fakeResponse({
        choices: [{ message: { content: "{\"local\":true}" } }]
      });
    }
  });

  assert.equal(
    await interpreter(validPrompt()),
    "{\"local\":true}"
  );

  assert.equal(requestHeaders.Authorization, undefined);
});

test("extracts text from array-form message content", async () => {
  const interpreter = createStoryInterpreter({
    model: "test-model",
    fetchImpl: async () => fakeResponse({
      choices: [{
        message: {
          content: [
            { type: "text", text: "{\"scene\":" },
            { type: "text", text: "1}" }
          ]
        }
      }]
    })
  });

  assert.equal(
    await interpreter(validPrompt()),
    "{\"scene\":\n1}"
  );
});

test("rejects invalid configuration", () => {
  assert.throws(
    () => createStoryInterpreter({ model: " " }),
    StoryInterpreterError
  );

  assert.throws(
    () => createStoryInterpreter({
      model: "test-model",
      baseUrl: "file:///tmp/model"
    }),
    StoryInterpreterError
  );

  assert.throws(
    () => createStoryInterpreter({
      model: "test-model",
      timeoutMs: 0
    }),
    StoryInterpreterError
  );

  assert.throws(
    () => createStoryInterpreter({
      model: "test-model",
      headers: []
    }),
    StoryInterpreterError
  );
});

test("rejects an invalid prompt before making a request", async () => {
  let called = false;

  const interpreter = createStoryInterpreter({
    model: "test-model",
    fetchImpl: async () => {
      called = true;
      return fakeResponse({});
    }
  });

  await assert.rejects(
    () => interpreter({ system: "system only" }),
    StoryInterpreterError
  );

  assert.equal(called, false);
});

test("reports HTTP errors and marks temporary failures retryable", async () => {
  const interpreter = createStoryInterpreter({
    model: "test-model",
    fetchImpl: async () => fakeResponse({}, {
      ok: false,
      status: 429
    })
  });

  await assert.rejects(
    () => interpreter(validPrompt()),
    error =>
      error instanceof StoryInterpreterError &&
      error.retryable === true &&
      /429/.test(error.message)
  );
});

test("reports invalid JSON from the endpoint", async () => {
  const interpreter = createStoryInterpreter({
    model: "test-model",
    fetchImpl: async () => fakeResponse({}, {
      invalidJson: true
    })
  });

  await assert.rejects(
    () => interpreter(validPrompt()),
    error =>
      error instanceof StoryInterpreterError &&
      /invalid JSON/.test(error.message)
  );
});

test("rejects an empty model response", async () => {
  const interpreter = createStoryInterpreter({
    model: "test-model",
    fetchImpl: async () => fakeResponse({
      choices: [{ message: { content: "" } }]
    })
  });

  await assert.rejects(
    () => interpreter(validPrompt()),
    error =>
      error instanceof StoryInterpreterError &&
      /empty/.test(error.message)
  );
});

test("does not expose connection details in network errors", async () => {
  const interpreter = createStoryInterpreter({
    model: "test-model",
    fetchImpl: async () => {
      throw new Error("private endpoint detail");
    }
  });

  await assert.rejects(
    () => interpreter(validPrompt()),
    error =>
      error instanceof StoryInterpreterError &&
      /Could not connect/.test(error.message) &&
      !error.message.includes("private endpoint detail") &&
      error.retryable === true
  );
});
