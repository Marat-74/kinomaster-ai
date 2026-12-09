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

test("разбивает сюжет на события и определяет исполнителей", () => {
  const result = reasonAboutStory({
    text: "Петрович сидит на лавке. Кузьма бежит к нему.",
    characters
  });

  assert.equal(result.version, "2.0");
  assert.equal(result.events.length, 2);
  assert.equal(result.analysis.eventCount, 2);
  assert.equal(result.events[0].id, "event-1");
  assert.equal(result.events[1].id, "event-2");
  assert.equal(result.events[0].action, "sitting");
  assert.equal(result.events[1].action, "running");
  assert.equal(result.events[0].actorCharacterId, "petrovich");
  assert.equal(result.events[1].actorCharacterId, "kuzma");
});

test("распознаёт эмоции, действия и намерения", () => {
  const result = reasonAboutStory({
    text: "Петрович сердито смотрит на Кузьму. Кузьма пытается украсть пирожок.",
    characters
  });

  assert.equal(result.events[0].action, "looking");
  assert.equal(result.events[0].emotion, "angry");
  assert.ok(result.events[1].intents.includes("steal"));
  assert.equal(result.events[1].action, "taking_object");
  assert.ok(result.analysis.detectedEmotions.includes("angry"));
  assert.ok(result.analysis.detectedIntents.includes("steal"));
});

test("распознаёт альтернативные имена персонажей", () => {
  const result = reasonAboutStory({
    text: "Петя сидит на лавке.",
    characters: [
      { id: "petrovich", name: "Петрович", aliases: ["Петя"] }
    ]
  });

  assert.deepEqual(result.events[0].characterIds, ["petrovich"]);
  assert.equal(result.events[0].actorCharacterId, "petrovich");
});

test("не угадывает исполнителя, если в событии два персонажа", () => {
  const result = reasonAboutStory({
    text: "Петрович замечает Кузьму.",
    characters
  });

  assert.equal(result.events[0].actorCharacterId, null);
  assert.equal(result.events[0].actorAmbiguous, true);
  assert.equal(result.analysis.needsDeeperInterpretation, true);
});

test("создаёт связь последовательности событий по временному маркеру", () => {
  const result = reasonAboutStory({
    text: "Кузьма бежит по двору. Петрович оборачивается после этого.",
    characters
  });

  assert.equal(result.events.length, 2);
  assert.ok(result.events[1].temporalMarkers.includes("after"));
  assert.ok(result.relationships.some(
    item => item.fromEventId === "event-1" &&
      item.toEventId === "event-2" &&
      item.type === "after"
  ));
});

test("отмечает местоимение без установленного персонажа", () => {
  const result = reasonAboutStory({
    text: "Он обернулся.",
    characters
  });

  assert.equal(result.events[0].hasUnresolvedPronoun, true);
  assert.equal(result.analysis.needsDeeperInterpretation, true);
  assert.ok(result.analysis.unresolvedEvents.includes("event-1"));
});

test("отклоняет некорректный вход и пустой текст", () => {
  for (const input of [null, [], "сюжет"]) {
    assert.throws(() => reasonAboutStory(input), StoryReasoningError);
  }

  for (const text of ["", "   ", null, 123]) {
    assert.throws(
      () => reasonAboutStory({ text }),
      StoryReasoningError
    );
  }

  assert.throws(
    () => reasonAboutStory({ text: "Кузьма бежит.", characters: "Кузьма" }),
    StoryReasoningError
  );
});

test("отклоняет персонажа без имени и некорректные псевдонимы", () => {
  assert.throws(
    () => reasonAboutStory({
      text: "Кузьма бежит.",
      characters: [{ id: "kuzma" }]
    }),
    StoryReasoningError
  );

  assert.throws(
    () => reasonAboutStory({
      text: "Кузьма бежит.",
      characters: [{ id: "kuzma", name: "Кузьма", aliases: "Кузь" }]
    }),
    StoryReasoningError
  );
});

test("отклоняет повторяющиеся ID персонажей", () => {
  assert.throws(
    () => reasonAboutStory({
      text: "Кузьма бежит.",
      characters: [
        { id: "hero", name: "Кузьма" },
        { id: "hero", name: "Петрович" }
      ]
    }),
    /Character IDs must be unique/
  );
});

