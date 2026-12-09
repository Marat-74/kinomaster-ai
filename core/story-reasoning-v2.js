import test from "node:test";
import assert from "node:assert/strict";

import {
  STORY_REASONING_VERSION,
  StoryReasoningError,
  reasonAboutStory
} from "../core/story-reasoning-v2.js";

const characters = [
  { id: "petrovich", name: "Петрович" },
  { id: "kuzma", name: "Кузьма" }
];

test("экспортирует API версии 2.0", () => {
  assert.equal(STORY_REASONING_VERSION, "2.0");
  assert.equal(typeof reasonAboutStory, "function");
  assert.equal(typeof StoryReasoningError, "function");
});

test("разбивает сюжет на отдельные события", () => {
  const result = reasonAboutStory({
    story: "Петрович сидит на лавке. Кузьма бежит к нему.",
    characters
  });

  assert.equal(result.events.length, 2);
  assert.equal(result.analysis.eventCount, 2);
  assert.equal(result.events[0].id, "event_1");
  assert.equal(result.events[1].id, "event_2");
});

test("распознаёт действия персонажей", () => {
  const result = reasonAboutStory({
    story: "Кузьма бежит по двору. Петрович сидит на лавке.",
    characters
  });

  assert.equal(result.events[0].action, "running");
  assert.equal(result.events[1].action, "sitting");
});

test("распознаёт имена персонажей и исполнителя действия", () => {
  const result = reasonAboutStory({
    story: "Кузьма бежит по двору. Петрович сидит на лавке.",
    characters
  });

  assert.equal(result.events[0].actorCharacterId, "kuzma");
  assert.equal(result.events[1].actorCharacterId, "petrovich");
});

test("распознаёт эмоции и намерения", () => {
  const result = reasonAboutStory({
    story: "Петрович сердито смотрит на Кузьму. Кузьма хочет украсть пирожок.",
    characters
  });

  assert.equal(result.events[0].emotion, "angry");
  assert.equal(result.events[1].intent, "steal");
});

test("создаёт сводки персонажей и связи событий", () => {
  const result = reasonAboutStory({
    story: "Кузьма бежит по двору. Петрович оборачивается.",
    characters
  });

  assert.ok(result.characters.some(item => item.characterId === "kuzma"));
  assert.ok(result.relationships.some(item => item.type === "sequence"));
  assert.ok(result.relationships.some(item => item.type === "performs"));
});

test("помечает неоднозначные местоимения для дополнительного анализа", () => {
  const result = reasonAboutStory({
    story: "Петрович увидел Кузьму. Он обернулся.",
    characters
  });

  assert.equal(result.analysis.needsDeeperInterpretation, true);
  assert.ok(Array.isArray(result.analysis.ambiguousPronouns));
});

test("отклоняет пустую и некорректную историю", () => {
  for (const story of ["", "   ", null, 123]) {
    assert.throws(() => reasonAboutStory({ story }), StoryReasoningError);
  }

  assert.throws(() => reasonAboutStory(null), StoryReasoningError);
});

test("отклоняет повторяющиеся ID персонажей", () => {
  assert.throws(() => reasonAboutStory({
    story: "Кузьма бежит.",
    characters: [
      { id: "hero", name: "Кузьма" },
      { id: "hero", name: "Петрович" }
    ]
  }), /Duplicate character ID/);
});

