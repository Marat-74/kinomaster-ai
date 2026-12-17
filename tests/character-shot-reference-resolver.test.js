import test from "node:test";
import assert from "node:assert/strict";
import { createCharacterShotReferenceResolver } from "../core/character-shot-reference-resolver.js";

const imageA = "data:image/png;base64,aGVsbG8=";
const imageB = "data:image/jpeg;base64,d29ybGQ=";

function savedReferences() {
  return [
    { characterId: "hero-1", characterName: "Первый герой", assets: [{ assetId: "primary", dataUrl: imageA }] },
    { characterId: "hero-2", characterName: "Второй герой", assets: [{ assetId: "primary", dataUrl: imageB }] },
    { characterId: "hero-3", characterName: "Третий герой", assets: [{ assetId: "primary", dataUrl: imageA }] }
  ];
}

test("resolves only the exact saved images referenced by each shot", async () => {
  const resolve = createCharacterShotReferenceResolver(savedReferences());
  const first = await resolve({ characterIds: ["hero-2"], shot: { id: "shot-1" } });
  const group = await resolve({ characterIds: ["hero-1", "hero-3"], shot: { id: "shot-2" } });

  assert.deepEqual(first.referenceImages.map(item => item.characterId), ["hero-2"]);
  assert.equal(first.referenceImages[0].dataUrl, imageB);
  assert.deepEqual(group.referenceImages.map(item => item.characterId), ["hero-1", "hero-3"]);
  assert.match(group.identityPrompt, /Первый герой/);
  assert.match(group.identityPrompt, /Третий герой/);
});

test("does not substitute a different character when a shot reference is missing", async () => {
  const resolve = createCharacterShotReferenceResolver(savedReferences());
  await assert.rejects(
    resolve({ characterIds: ["not-in-library"], shot: { id: "shot-missing" } }),
    /отсутствует сохранённый референс/
  );
});

test("rejects a shot with more than four characters instead of silently dropping references", async () => {
  const resolve = createCharacterShotReferenceResolver([
    ...savedReferences(),
    { characterId: "hero-4", characterName: "Четвёртый", assets: [{ dataUrl: imageA }] },
    { characterId: "hero-5", characterName: "Пятый", assets: [{ dataUrl: imageA }] }
  ]);
  await assert.rejects(
    resolve({ characterIds: ["hero-1", "hero-2", "hero-3", "hero-4", "hero-5"], shot: { id: "shot-many" } }),
    /не более 4/
  );
});

test("does not invent a reference for a shot without character IDs", async () => {
  const resolve = createCharacterShotReferenceResolver(savedReferences());
  await assert.rejects(
    resolve({ characterIds: [], shot: { id: "shot-empty" } }),
    /нельзя подставлять случайный референс/
  );
});
