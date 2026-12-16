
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

test("экспортирует API версии 2.1", () => {
  assert.equal(STORY_REASONING_VERSION, "2.1");
  assert.equal(typeof reasonAboutStory, "function");
  assert.equal(typeof StoryReasoningError, "function");
});

test("разбивает сюжет на события и определяет исполнителей", () => {
  const result = reasonAboutStory({
    text: "Петрович сидит на лавке. Кузьма бежит к нему.",
    characters
  });

  assert.equal(result.version, "2.1");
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
    text: "Петрович сердито смотрит на Кузьму. Кузьма крадёт пирожок.",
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

test("определяет исполнителя по грамматическому субъекту, даже если упомянут второй персонаж", () => {
  const result = reasonAboutStory({
    text: "Петрович замечает Кузьму.",
    characters
  });

  assert.deepEqual(result.events[0].characterIds, ["petrovich", "kuzma"]);
  assert.equal(result.events[0].actorCharacterId, "petrovich");
  assert.equal(result.events[0].actorAmbiguous, false);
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


test("resolves actors, action chains and object references in the KinoMaster Preview regression story", async () => {
  const { reasonAboutStory } = await import("../core/story-reasoning-v2.js");
  const story = "Петрович позвал Кузьму во двор и попросил принести корзину из сарая. Кузьма сказал, что сначала покормит кур, а потом принесёт её. Петрович рассердился и ответил, что кур уже покормили. Тогда Кузьма побежал в сарай, взял корзину и отдал её Петровичу. Но тот обнаружил, что корзина пустая, и спросил, куда делись яблоки. Кузьма признался, что отнёс их соседу, потому что тот вчера угостил его пирожками.";
  const characters = [
    { id: "petrovich", name: "Петрович", aliases: [] },
    { id: "kuzma", name: "Кузьма", aliases: [] }
  ];
  const result = reasonAboutStory({ text: story, language: "ru", characters });
  const events = result.events;
  assert.equal(events[1].action, "speaking");
  assert.equal(events[3].action, "running");
  assert.equal(events[5].action, "confessing");
  assert.equal(events[0].actorCharacterId, "petrovich");
  assert.ok(events[0].actions.includes("requesting"));
  assert.equal(events[1].actorCharacterId, "kuzma");
  assert.ok(events[1].actions.includes("feeding"));
  assert.ok(events[1].resolvedReferences.some(ref => ref.pronoun === "её" && ref.referent === "корзина"));
  assert.equal(events[2].actorCharacterId, "petrovich");
  assert.ok(events[2].actions.includes("anger"));
  assert.equal(events[3].actorCharacterId, "kuzma");
  assert.ok(events[3].actions.includes("running"));
  assert.ok(events[3].actions.includes("taking_object"));
  assert.ok(events[3].actions.includes("giving_object"));
  assert.equal(events[4].actorCharacterId, "petrovich");
  assert.ok(events[4].actions.includes("discovering"));
  assert.ok(events[4].actions.includes("asking"));
  assert.equal(events[5].actorCharacterId, "kuzma");
  assert.ok(events[5].actions.includes("confessing"));
  assert.ok(events[5].actions.includes("carrying_object"));
  assert.ok(events[5].resolvedReferences.some(ref => ref.pronoun === "их" && ref.referent === "яблоки"));
  assert.ok(events[5].resolvedReferences.some(ref => ref.pronoun === "тот" && ref.referent === "сосед"));
  assert.ok(events[5].resolvedReferences.some(ref => ref.pronoun === "его" && ref.referent === "Кузьма"));

  const petrovichSummary = result.characters.find(character => character.id === "petrovich");
  const kuzmaSummary = result.characters.find(character => character.id === "kuzma");
  assert.ok(petrovichSummary.actions.includes("requesting"));
  assert.ok(petrovichSummary.actions.includes("anger"));
  assert.ok(!petrovichSummary.actions.includes("feeding"));
  assert.ok(!petrovichSummary.actions.includes("running"));
  assert.ok(kuzmaSummary.actions.includes("running"));
  assert.ok(kuzmaSummary.actions.includes("taking_object"));
  assert.ok(kuzmaSummary.actions.includes("giving_object"));
  assert.ok(!kuzmaSummary.actions.includes("feeding"));
  assert.ok(kuzmaSummary.intentions.includes("feeding"));
  assert.ok(kuzmaSummary.intentions.includes("carrying_object"));
  assert.deepEqual(result.analysis.unresolvedEvents, []);
});


test("separates reported intentions and passive facts from the speaker's own actions", async () => {
  const { reasonAboutStory } = await import("../core/story-reasoning-v2.js");
  const story = "Петрович позвал Кузьму во двор и попросил принести корзину из сарая. Кузьма сказал, что сначала покормит кур, а потом принесёт её. Петрович рассердился и ответил, что кур уже покормили. Тогда Кузьма побежал в сарай, взял корзину и отдал её Петровичу. Но тот обнаружил, что корзина пустая, и спросил, куда делись яблоки. Кузьма признался, что отнёс их соседу, потому что тот вчера угостил его пирожками.";
  const result = reasonAboutStory({ text: story, language: "ru", characters: [
    { id: "petrovich", name: "Петрович", aliases: [] },
    { id: "kuzma", name: "Кузьма", aliases: [] }
  ]});
  const events = result.events;
  assert.ok(events[1].embeddedPropositions.some(p => p.actions.includes("feeding") && p.modality === "intention"));
  assert.ok(events[1].embeddedPropositions.some(p => p.actions.includes("carrying_object") && p.modality === "intention"));
  assert.ok(events[2].embeddedPropositions.some(p => p.actions.includes("feeding") && p.actorCharacterId === null));
  assert.deepEqual(events[3].actionSequence.map(item => item.action).filter(action =>
    ["running", "taking_object", "giving_object"].includes(action)
  ), ["running", "taking_object", "giving_object"]);
  assert.ok(events[3].spatialReferences.includes("сарай"));
  assert.ok(events[5].embeddedPropositions.some(p => p.actorName === "сосед" && p.actions.includes("treating")));
});
