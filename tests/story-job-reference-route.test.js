import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const IMAGE = "data:image/jpeg;base64,aGVsbG8=";

function payload() {
  return {
    story: "Петрович ест пирожок.",
    selectedCharacterIds: ["petrovich"],
    characters: [{
      id: "petrovich",
      name: "Петрович",
      visualIdentity: { appearanceDescription: "Крепкий мужчина с усами." },
      referenceAssets: [{ assetId: "primary", mediaType: "image/jpeg", dataUrl: IMAGE }]
    }]
  };
}

function mockEnv(onStart) {
  return {
    KINOMASTER_ACCESS_KEY: "test-secret",
    STORY_JOBS: {
      idFromName: id => id,
      get: () => ({
        fetch: async (_url, init) => {
          if (init?.method === "POST") onStart(JSON.parse(init.body));
          return new Response(JSON.stringify({ ok: true, status: "queued" }), { status: 202 });
        }
      })
    }
  };
}

test("protected story route forwards validated character references to Durable Object", async () => {
  let stored;
  const response = await worker.fetch(new Request("https://preview.example/api/story/jobs", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-KinoMaster-Key": "test-secret"
    },
    body: JSON.stringify(payload())
  }), mockEnv(value => { stored = value; }));

  const data = await response.json();
  assert.equal(response.status, 202);
  assert.equal(data.ok, true);
  assert.equal(stored.input.characters[0].referenceAssets[0].dataUrl, IMAGE);
});

test("story route rejects missing reference images before creating a Durable Object job", async () => {
  let called = false;
  const body = payload();
  body.characters[0].referenceAssets = [];
  const response = await worker.fetch(new Request("https://preview.example/api/story/jobs", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-KinoMaster-Key": "test-secret"
    },
    body: JSON.stringify(body)
  }), mockEnv(() => { called = true; }));

  const data = await response.json();
  assert.equal(response.status, 400);
  assert.match(data.error, /эталонного изображения/i);
  assert.equal(called, false);
});

test("story route rejects requests without the KinoMaster access key", async () => {
  let called = false;
  const response = await worker.fetch(new Request("https://preview.example/api/story/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload())
  }), mockEnv(() => { called = true; }));

  assert.equal(response.status, 401);
  assert.equal(called, false);
});
