
import test from "node:test";
import assert from "node:assert/strict";

import {
  STORY_REASONING_VERSION,
  StoryReasoningError,
  reasonAboutStory
} from "../core/story-reasoning.js";

function makeInput() {
  return {
    story: [
      "Однажды Кузьма нашёл яблоко во дворе.",
      "Петрович испугался и спрятался за сараем.",
      "Кузьма решил помочь Петровичу, поэтому подошёл к нему.",
      "В итоге друзья вместе съели яблоко."
    ].join(" "),
    language: "ru",
    characters: [
      { id: "kuzma", name: "Кузьма" },
      { id: "petrovich", name: "Петрович" }
    ]
  };
}

test("экспортирует API анализатора", () => {
  assert.equal(STORY_REASONING_VERSION, "1.0");
  assert.equal(typeof reasonAboutStory, "function");
  assert.equal(typeof StoryReasoningError, "function");
});

test("разбивает историю на события", () => {
  const result = reasonAboutStory(makeInput());

  assert.equal(result.source.unitCount, 4);
  assert.equal(result.events.length, 4);
  assert.equal(result.analysis.eventCount, 4);
  assert.equal(result.events[0].id, "event_1");
  assert.equal(result.events[3].sequence, 4);
});

test("распознаёт упомянутых персонажей", () => {
  const result = reasonAboutStory(makeInput());

  assert.deepEqual(
    result.events[0].characterIds,
    ["kuzma"]
  );

  assert.deepEqual(
    result.events[1].characterIds,
    ["petrovich"]
  );

  assert.deepEqual(
    result.analysis.identifiedCharacters,
    ["kuzma", "petrovich"]
  );
});

test("распознаёт действия персонажей", () => {
  const result = reasonAboutStory({
    story: "Кузьма бежит по двору. Петрович сидит на лавке.",
    characters: [
      { id: "kuzma", name: "Кузьма" },
      { id: "petrovich", name: "Петрович" }
    ]
  });

  assert.equal(result.events[0].action, "running");
  assert.equal(result.events[1].action, "sitting");
});

test("распознаёт эмоции", () => {
  const result = reasonAboutStory({
    story: "Кузьма радуется. Петрович испугался.",
    characters: [
      { id: "kuzma", name: "Кузьма" },
      { id: "petrovich", name: "Петрович" }
    ]
  });

  assert.equal(result.events[0].emotion, "happy");
  assert.equal(result.events[1].emotion, "afraid");
});

test("распознаёт намерения", () => {
  const result = reasonAboutStory({
    story: "Кузьма хочет украсть яблоко.",
    characters: [
      { id: "kuzma", name: "Кузьма" }
    ]
  });

  assert.equal(result.events[0].intent, "steal");
  assert.equal(
    result.analysis.detectedIntents[0].intent,
    "steal"
  );
});

test("определяет сюжетные роли и временные маркеры", () => {
  const result = reasonAboutStory({
    story: [
      "Однажды Кузьма вышел во двор.",
      "Но вдруг он услышал шум.",
      "Затем появился Петрович.",
      "В итоге друзья помирились."
    ].join(" "),
    characters: [
      { id: "kuzma", name: "Кузьма" },
      { id: "petrovich", name: "Петрович" }
    ]
  });

  assert.equal(result.events[0].narrativeRole, "opening");
  assert.equal(result.events[1].narrativeRole, "conflict");
  assert.equal(result.events[2].temporalMarkers.includes("after"), true);
  assert.equal(result.events[3].narrativeRole, "resolution");
});

test("создаёт сводки персонажей и связи событий", () => {
  const result = reasonAboutStory(makeInput());

  const kuzma = result.characters.find(
    character => character.characterId === "kuzma"
  );

  assert.ok(kuzma);
  assert.ok(kuzma.eventIds.length > 0);
  assert.ok(kuzma.intentions.includes("help"));

  assert.ok(
    result.relationships.some(
      relationship => relationship.type === "sequence"
    )
  );

  assert.ok(
    result.relationships.some(
      relationship => relationship.type === "possible_cause"
    )
  );
});

test("отмечает события, требующие более глубокого анализа", () => {
  const result = reasonAboutStory({
    story: "Наступило тихое утро.",
    characters: []
  });

  assert.equal(
    result.events[0].importance,
    "needs_interpretation"
  );

  assert.equal(
    result.analysis.needsDeeperInterpretation,
    true
  );

  assert.deepEqual(result.analysis.unresolvedEvents, ["event_1"]);
});

test("отклоняет пустую и некорректную историю", () => {
  for (const story of ["", "   ", null, 123]) {
    assert.throws(
      () => reasonAboutStory({ story }),
      StoryReasoningError
    );
  }

  assert.throws(
    () => reasonAboutStory(null),
    StoryReasoningError
  );

  assert.throws(
    () => reasonAboutStory({ story: "x".repeat(30001) }),
    StoryReasoningError
  );
});

test("проверяет список персонажей и уникальность ID", () => {
  assert.throws(
    () => reasonAboutStory({
      story: "Сюжет.",
      characters: {}
    }),
    StoryReasoningError
  );

  assert.throws(
    () => reasonAboutStory({
      story: "Сюжет.",
      characters: [
        { id: "hero", name: "Кузьма" },
        { id: "hero", name: "Петрович" }
      ]
    }),
    /Duplicate character ID/
  );

  assert.throws(
    () => reasonAboutStory({
      story: "Сюжет.",
      characters: [{ id: "", name: "Кузьма" }]
    }),
    StoryReasoningError
  );
});
