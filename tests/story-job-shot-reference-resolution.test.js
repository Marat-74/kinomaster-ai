import test from "node:test";
import assert from "node:assert/strict";
import { StoryJobDurableObject } from "../core/story-job-object.js";

const IMAGE = "data:image/png;base64,aGVsbG8=";

test("Durable Object resolves only the requested shot characters from persisted references", async () => {
  const values = new Map([
    ["characterReferences", [
      { characterId: "hero-a", characterName: "Герой А", assets: [{ assetId: "primary", dataUrl: IMAGE }] },
      { characterId: "hero-b", characterName: "Герой Б", assets: [{ assetId: "primary", dataUrl: IMAGE }] }
    ]]
  ]);
  const ctx = {
    storage: {
      get: async key => values.get(key),
      put: async (key, value) => values.set(key, value),
      setAlarm: async () => {}
    }
  };
  const durableObject = new StoryJobDurableObject(ctx, {});
  const response = await durableObject.fetch(new Request("https://story-job.internal/resolve-shot-references", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ shotId: "shot-2", characterIds: ["hero-b"] })
  }));
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(data.referenceImages.map(item => item.characterId), ["hero-b"]);
  assert.equal(data.referenceImages[0].dataUrl, IMAGE);
});

test("Durable Object refuses to substitute a missing character reference", async () => {
  const ctx = {
    storage: { get: async key => key === "characterReferences" ? [
      { characterId: "hero-a", characterName: "Герой А", assets: [{ dataUrl: IMAGE }] }
    ] : undefined }
  };
  const durableObject = new StoryJobDurableObject(ctx, {});
  const response = await durableObject.fetch(new Request("https://story-job.internal/resolve-shot-references", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ shotId: "shot-2", characterIds: ["hero-missing"] })
  }));
  const data = await response.json();

  assert.equal(response.status, 400);
  assert.match(data.error, /отсутствует сохранённый референс/);
});
