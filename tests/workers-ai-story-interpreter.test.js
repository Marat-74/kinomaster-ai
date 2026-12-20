import test from "node:test";
import assert from "node:assert/strict";

import {
  createWorkersAIStoryInterpreter,
  WorkersAIStoryInterpreterError
} from "../core/workers-ai-story-interpreter.js";

test("sends director prompts through the native Workers AI binding", async () => {
  let capturedModel;
  let capturedInput;

  const interpreter = createWorkersAIStoryInterpreter({
    binding: {
      run: async (model, input) => {
        capturedModel = model;
        capturedInput = input;

        return {
          response: JSON.stringify({
            title: "Проверка режиссёра",
            scenes: []
          })
        };
      }
    }
  });

  const result = await interpreter({
    system: "Ты ИИ-режиссёр. Верни JSON.",
    user: "Петрович встречает Кузьму.",
    responseFormat: { title: "Screenplay", scenes: [{ title: "Scene" }] }
  });

  assert.equal(capturedModel, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
  assert.deepEqual(capturedInput.response_format, {
    type: "json_schema",
    json_schema: { type: "object", properties: { title: { type: "string" }, scenes: { type: "array", items: { type: "object", properties: { title: { type: "string" } }, required: ["title"] } } }, required: ["title", "scenes"] }
  });
  assert.deepEqual(capturedInput.messages, [
    {
      role: "system",
      content: "Ты ИИ-режиссёр. Верни JSON."
    },
    {
      role: "user",
      content: "Петрович встречает Кузьму."
    }
  ]);
  assert.equal(capturedInput.max_completion_tokens, 3072);
  assert.deepEqual(JSON.parse(result), {
    title: "Проверка режиссёра",
    scenes: []
  });
});

test("serializes an object returned by JSON Mode", async () => {
  const interpreter = createWorkersAIStoryInterpreter({
    binding: {
      run: async () => ({
        response: {
          title: "Сценарий в JSON",
          scenes: []
        }
      })
    }
  });

  assert.deepEqual(
    JSON.parse(await interpreter({ system: "system", user: "user", responseFormat: { title: "Output", ok: true } })),
    { title: "Сценарий в JSON", scenes: [] }
  );
});

test("supports an explicitly selected Workers AI model", async () => {
  let capturedModel;

  const interpreter = createWorkersAIStoryInterpreter({
    model: "@cf/meta/llama-3.2-3b-instruct",
    binding: {
      run: async model => {
        capturedModel = model;
        return {
          choices: [
            {
              message: {
                content: "{\"ok\":true}"
              }
            }
          ]
        };
      }
    }
  });

  assert.equal(
    await interpreter({
      system: "system",
      user: "user",
      responseFormat: { title: "Output", ok: true }
    }),
    "{\"ok\":true}"
  );

  assert.equal(capturedModel, "@cf/meta/llama-3.2-3b-instruct");
});

test("rejects a missing binding before inference", () => {
  assert.throws(
    () => createWorkersAIStoryInterpreter(),
    WorkersAIStoryInterpreterError
  );
});

test("reports an empty model response", async () => {
  const interpreter = createWorkersAIStoryInterpreter({
    binding: {
      run: async () => ({ success: true })
    }
  });

  await assert.rejects(
    interpreter({ system: "system", user: "user", responseFormat: { title: "Output", ok: true } }),
    WorkersAIStoryInterpreterError
  );
});


test("rejects oversized prompts before calling Workers AI", async () => {
  let called = false;
  const interpreter = createWorkersAIStoryInterpreter({
    binding: {
      run: async () => {
        called = true;
        return { response: "{}" };
      }
    }
  });

  await assert.rejects(
    interpreter({
      system: "с".repeat(42002),
      user: "сюжет",
      responseFormat: { title: "Output" }
    }),
    error => error instanceof WorkersAIStoryInterpreterError
      && error.retryable === false
      && /context window/.test(error.message)
  );

  assert.equal(called, false);
});

test("builds a strict JSON schema for semantic event roles and modality", async () => {
  let schema;
  const interpreter = createWorkersAIStoryInterpreter({
    binding: {
      run: async (_model, input) => {
        schema = input.response_format;
        return { response: "{}" };
      }
    }
  });
  const event = {
    id: "EVT-001",
    sourceText: "Исходный фрагмент",
    actor: null,
    actionConcept: "transfer.give",
    patient: null,
    recipient: null,
    source: null,
    destination: null,
    instrument: null,
    manner: null,
    negation: false,
    embeddedNegation: false,
    modality: "completed",
    temporalOrder: 1,
    unresolvedReferences: []
  };
  await interpreter({
    system: "Верни JSON",
    user: "Петрович дал Кузьме пирожок.",
    responseFormat: { storyAnalysis: { semanticEvents: [event] } }
  });

  const eventSchema = schema.json_schema.properties.storyAnalysis.properties.semanticEvents.items;
  assert.deepEqual(eventSchema.properties.actor.type, ["string", "null"]);
  assert.match(eventSchema.properties.actionConcept.pattern, /a-z0-9_/);
  assert.ok(eventSchema.properties.modality.enum.includes("request"));
  assert.ok(eventSchema.required.includes("embeddedNegation"));
  assert.ok(eventSchema.required.includes("unresolvedReferences"));
});

test("accepts a complete prompt within the raised input budget", async () => {
  let called = false;
  const interpreter = createWorkersAIStoryInterpreter({
    binding: {
      run: async () => {
        called = true;
        return { response: "{}" };
      }
    }
  });

  await interpreter({
    system: "с".repeat(38000),
    user: "полный сюжет",
    responseFormat: { title: "Output" }
  });

  assert.equal(called, true);
});


test("does not count the structured-output schema as conversational context", async () => {
  let called = false;
  const interpreter = createWorkersAIStoryInterpreter({
    binding: {
      run: async (_model, input) => {
        called = true;
        assert.ok(input.response_format.json_schema.properties.field_249);
        return { response: "{}" };
      }
    }
  });

  const properties = Object.fromEntries(
    Array.from({ length: 250 }, (_, index) => [
      `field_${String(index).padStart(3, "0")}`,
      `Output field description ${index}`
    ])
  );

  await interpreter({
    system: "с".repeat(30000),
    user: "короткий сюжет",
    responseFormat: properties
  });

  assert.equal(called, true);
});
