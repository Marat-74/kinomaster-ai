import test from "node:test";
import assert from "node:assert/strict";

import {
  extractCharacterReferenceAssets,
  stripCharacterReferenceAssets,
  summarizeCharacterReferenceAssets
} from "../core/character-reference-assets.js";
import { StoryJobDurableObject } from "../core/story-job-object.js";

const IMAGE = "data:image/jpeg;base64,aGVsbG8=";

function input(overrides = {}) {
  return {
    story: "Петрович ест пирожок.",
    selectedCharacterIds: ["petrovich"],
    characters: [{
      id: "petrovich",
      name: "Петрович",
      visualIdentity: { appearanceDescription: "Крепкий мужчина с усами." },
      referenceAssets: [{ assetId: "primary", mediaType: "image/jpeg", dataUrl: IMAGE }]
    }],
    ...overrides
  };
}

test("extracts selected character images into a separate private payload", () => {
  const refs = extractCharacterReferenceAssets(input());
  assert.equal(refs.length, 1);
  assert.equal(refs[0].characterId, "petrovich");
  assert.equal(refs[0].assets[0].mimeType, "image/jpeg");
  assert.equal(refs[0].assets[0].byteLength, 5);
  assert.equal(refs[0].assets[0].dataUrl, IMAGE);
});

test("rejects selected characters without an actual reference image", () => {
  const value = input();
  value.characters[0].referenceAssets = [];
  assert.throws(() => extractCharacterReferenceAssets(value), /нет эталонного изображения/i);
});

test("rejects invalid image data URLs", () => {
  const value = input();
  value.characters[0].referenceAssets[0].dataUrl = "https://example.com/image.jpg";
  assert.throws(() => extractCharacterReferenceAssets(value), /PNG, JPEG или WEBP/i);
});

test("strips image bytes before story interpretation and exposes metadata only", () => {
  const value = input();
  const refs = extractCharacterReferenceAssets(value);
  const textOnly = stripCharacterReferenceAssets(value);
  const summary = summarizeCharacterReferenceAssets(refs);

  assert.equal(textOnly.characters[0].referenceAssets, undefined);
  assert.equal(JSON.stringify(textOnly).includes(IMAGE), false);
  assert.equal(JSON.stringify(summary).includes(IMAGE), false);
  assert.equal(summary[0].assets[0].byteLength, 5);
});

test("Durable Object stores reference images separately and hides them from job status", async () => {
  const values = new Map();
  const ctx = {
    storage: {
      get: async key => values.get(key),
      put: async (key, value) => values.set(key, value),
      setAlarm: async () => {}
    }
  };
  const durableObject = new StoryJobDurableObject(ctx, {});
  const started = await durableObject.fetch(new Request("https://internal/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jobId: "job-1", input: input() })
  }));
  const startData = await started.json();

  assert.equal(startData.ok, true);
  assert.equal(values.get("job").input.characters[0].referenceAssets, undefined);
  assert.equal(values.get("characterReferences")[0].assets[0].dataUrl, IMAGE);

  const status = await durableObject.fetch(new Request("https://internal/status"));
  const statusData = await status.json();
  assert.equal(statusData.ok, true);
  assert.equal(statusData.job.characterReferenceSummary[0].characterId, "petrovich");
  assert.equal(JSON.stringify(statusData).includes(IMAGE), false);

  const refsResponse = await durableObject.fetch(new Request("https://internal/references"));
  const refsData = await refsResponse.json();
  assert.equal(refsData.references[0].assets[0].dataUrl, IMAGE);
});
