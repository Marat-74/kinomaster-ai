
import test from "node:test";
import assert from "node:assert/strict";

import { reasonAboutStory } from "../core/story-reasoning-v2.js";

const characters = [
  { id: "petrovich", name: "Петрович" },
  { id: "kuzma", name: "Кузьма" }
];

const story = [
  "Петрович сидит на лавочке и ест пирожок.",
  "Кузьма подкрадывается к нему.",
  "Кузьма пытается стащить второй пирожок.",
  "Петрович замечает Кузьму и сердито оборачивается.",
  "Кузьма пугается и убегает."
].join(" ");

function analyze() {
  return reasonAboutStory({ text: story, characters });
}

test("контрольная сцена разбивается на пять событий", () => {
  const result = analyze();
  assert.equal(result.events.length, 5);
});

test("Петрович распознаётся в первом событии", () => {
  const result = analyze();
  assert.ok(result.events[0].characterIds.includes("petrovich"));
});

test("Кузьма распознаётся во втором событии", () => {
  const result = analyze();
  assert.ok(result.events[1].characterIds.includes("kuzma"));
});

test("анализатор замечает оба действия Петровича: сидит и ест", () => {
  const result = analyze();
  const first = result.events[0];

  assert.ok(Array.isArray(first.actions));
  assert.ok(first.actions.includes("sitting"));
  assert.ok(first.actions.includes("eating"));
});

test("анализатор связывает местоимение «к нему» с Петровичем", () => {
  const result = analyze();
  const second = result.events[1];

  assert.equal(second.targetCharacterId, "petrovich");
});

test("анализатор определяет попытку кражи пирожка", () => {
  const result = analyze();
  const third = result.events[2];

  assert.equal(third.actorCharacterId, "kuzma");
  assert.ok(third.intents.includes("steal"));
});

test("анализатор замечает сердитость и оборачивание Петровича", () => {
  const result = analyze();
  const fourth = result.events[3];

  assert.ok(fourth.actions.includes("turning"));
  assert.equal(fourth.emotion, "angry");
});

test("анализатор определяет испуг Кузьмы", () => {
  const result = analyze();
  const fifth = result.events[4];

  assert.equal(fifth.actorCharacterId, "kuzma");
  assert.equal(fifth.emotion, "afraid");
});

test("анализатор сохраняет последовательность событий", () => {
  const result = analyze();

  assert.deepEqual(
    result.events.map(event => event.id),
    ["event-1", "event-2", "event-3", "event-4", "event-5"]
  );
});
