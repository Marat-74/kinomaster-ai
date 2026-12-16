import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

function makeEvent(sourceText) {
  return {
    id: "EVT-001",
    sourceText,
    actor: "Петрович",
    actionConcept: "speech.request",
    patient: "содержание: не шуметь",
    recipient: "Кузьма",
    source: null,
    destination: null,
    instrument: null,
    manner: null,
    negation: false,
    embeddedNegation: true,
    modality: "request",
    temporalOrder: 1,
    unresolvedReferences: []
  };
}

function makeRequest(story, key = "test-key") {
  return new Request("https://kinomaster.test/api/story/semantic", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { "X-KinoMaster-Key": key } : {})
    },
    body: JSON.stringify({ story, language: "ru" })
  });
}

test("semantic-only route requires the KinoMaster access key", async () => {
  const response = await worker.fetch(
    makeRequest("Петрович попросил Кузьму не шуметь.", ""),
    {
      KINOMASTER_ACCESS_KEY: "test-key",
      AI: { run: async () => { throw new Error("model must not run"); } }
    }
  );

  assert.equal(response.status, 401);
});

test("semantic-only route returns validated events without requiring character profiles", async () => {
  const story = "Петрович попросил Кузьму не шуметь.";
  let capturedModel;
  let capturedInput;

  const response = await worker.fetch(makeRequest(story), {
    KINOMASTER_ACCESS_KEY: "test-key",
    AI: {
      run: async (model, input) => {
        capturedModel = model;
        capturedInput = input;
        return { response: JSON.stringify({ semanticEvents: [makeEvent(story)] }) };
      }
    }
  });

  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.ok, true);
  assert.equal(payload.provider, "cloudflare-workers-ai");
  assert.equal(payload.semanticEvents.length, 1);
  assert.equal(payload.semanticEvents[0].embeddedNegation, true);
  assert.equal(capturedModel, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
  assert.equal(capturedInput.messages.length, 2);
  assert.match(capturedInput.messages[0].content, /semanticRelationRegistry/);
  assert.deepEqual(Object.keys(JSON.parse(capturedInput.messages[1].content)), ["language", "story"]);
  assert.deepEqual(Object.keys(capturedInput.response_format.json_schema.properties), ["semanticEvents"]);
  const eventsSchema = capturedInput.response_format.json_schema.properties.semanticEvents;
  const eventSchema = eventsSchema.items;
  assert.equal(eventsSchema.minItems, 1);
  assert.equal(eventsSchema.maxItems, 200);
  assert.deepEqual(eventSchema.properties.actor.type, ["string", "null"]);
  assert.equal(eventSchema.properties.temporalOrder.type, "integer");
  assert.equal(eventSchema.properties.temporalOrder.minimum, 1);
  assert.equal(eventSchema.properties.unresolvedReferences.items.type, "string");
});

test("semantic-only route accepts a complete dialogue sentence with an em-dash attribution", async () => {
  const story = "— Кузьма, что ты там прячешь? — спросил Петрович.";
  const response = await worker.fetch(makeRequest(story), {
    KINOMASTER_ACCESS_KEY: "test-key",
    AI: {
      run: async () => ({
        response: JSON.stringify({
          semanticEvents: [makeEvent(story)]
        })
      })
    }
  });

  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.ok, true);
});

test("semantic-only route rejects events not grounded in the submitted story", async () => {
  const story = "Петрович попросил Кузьму не шуметь.";
  const response = await worker.fetch(makeRequest(story), {
    KINOMASTER_ACCESS_KEY: "test-key",
    AI: {
      run: async () => ({
        response: JSON.stringify({
          semanticEvents: [makeEvent("Кузьма украл золотую корону.")]
        })
      })
    }
  });

  const payload = await response.json();
  assert.equal(response.status, 502);
  assert.match(payload.details, /complete original sentence/);
});

test("semantic-only route rejects malformed request bodies", async () => {
  const response = await worker.fetch(
    new Request("https://kinomaster.test/api/story/semantic", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-KinoMaster-Key": "test-key"
      },
      body: JSON.stringify({ story: " " })
    }),
    { KINOMASTER_ACCESS_KEY: "test-key", AI: { run: async () => ({}) } }
  );

  assert.equal(response.status, 400);
});

test("semantic-only route rejects a partial sentence as event sourceText", async () => {
  const story = "Петрович попросил Кузьму не шуметь.";
  const response = await worker.fetch(makeRequest(story), {
    KINOMASTER_ACCESS_KEY: "test-key",
    AI: {
      run: async () => ({
        response: JSON.stringify({
          semanticEvents: [makeEvent("Петрович попросил")]
        })
      })
    }
  });

  const payload = await response.json();
  assert.equal(response.status, 502);
  assert.match(payload.details, /complete original sentence/);
});
