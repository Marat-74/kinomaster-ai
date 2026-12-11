import test from "node:test";
import assert from "node:assert/strict";

import { createCharacter } from "../core/engine-contracts.js";

import {
  NARRATIVE_REASONING_VERSION,
  NarrativeReasoningError,
  buildNarrativeReasoningPrompt,
  validateNarrativeReasoning,
  reasonAboutNarrative
} from "../core/narrative-reasoning.js";

function makeCharacters() {
  const petrovich = createCharacter({
    name: "Петрович",
    visualIdentity: {
      appearanceDescription: "Крепкий мужчина с густыми усами",
      bodyType: "Крепкий",
      faceDescription: "Круглое лицо",
      clothing: ["клетчатая рубашка", "тёмные брюки"],
      colors: ["коричневый", "тёмный"],
      distinctiveFeatures: ["густые усы"],
      visualStyle: "мультяшный 3D"
    },
    personality: {
      characterDescription: "Добрый, хитрый мужчина",
      behavior: "Любит шутить и пирожки",
      speakingStyle: "Разговорный",
      emotionalTraits: ["добродушный", "хитрый"]
    }
  });

  const kuzma = createCharacter({
    name: "Кузьма",
    visualIdentity: {
      appearanceDescription: "Белый антропоморфный гусь",
      bodyType: "Плотный",
      faceDescription: "Оранжевый клюв",
      clothing: ["клетчатая кепка", "коричневый жилет"],
      colors: ["белый", "коричневый"],
      distinctiveFeatures: ["оранжевый клюв"],
      visualStyle: "мультяшный 3D"
    },
    personality: {
      characterDescription: "Озорной гусь",
      behavior: "Любит пирожки и приключения",
      speakingStyle: "Весёлый",
      emotionalTraits: ["любопытный", "хитрый"]
    }
  });

  return [petrovich, kuzma];
}

function makeInput() {
  const characters = makeCharacters();

  return {
    story: [
      "Петрович сидит на лавочке и ест пирожок.",
      "Кузьма подкрадывается к нему.",
      "Кузьма пытается стащить второй пирожок.",
      "Петрович замечает Кузьму и сердито оборачивается.",
      "Кузьма пугается и убегает."
    ].join(" "),

    language: "ru",
    characters
  };
}

function makeAnalysis(input) {
  const [petrovich, kuzma] = input.characters;

  return {
    premise: "Кузьма пытается украсть пирожок у Петровича.",
    centralQuestion: "Удастся ли Кузьме забрать пирожок?",

    protagonistIds: [kuzma.id],

    characterGoals: [
      {
        characterId: kuzma.id,
        goal: "Забрать второй пирожок",
        motivation: "Кузьма хочет полакомиться.",
        motivationConfidence: "inferred",
        evidence: "Кузьма пытается стащить второй пирожок."
      },
      {
        characterId: petrovich.id,
        goal: "Сохранить свой пирожок",
        motivation: "Он ест пирожок и замечает попытку Кузьмы.",
        motivationConfidence: "inferred",
        evidence: "Петрович замечает Кузьму и сердито оборачивается."
      }
    ],

    conflict: {
      description: "Кузьма пытается забрать пирожок Петровича.",
      participants: [petrovich.id, kuzma.id],
      stakes: "Кузьма может быть замечен.",
      evidence: "Кузьма пытается стащить второй пирожок.",
      confidence: "explicit"
    },

    events: [
      {
        id: "event-1",
        order: 1,
        evidence: "Петрович сидит на лавочке и ест пирожок.",
        actorCharacterId: petrovich.id,
        action: "Петрович сидит и ест пирожок.",
        targetCharacterIds: [],
        intention: null,
        intentionConfidence: "unknown",
        emotion: null,
        consequence: null
      },
      {
        id: "event-2",
        order: 2,
        evidence: "Кузьма подкрадывается к нему.",
        actorCharacterId: kuzma.id,
        action: "Кузьма подкрадывается к Петровичу.",
        targetCharacterIds: [petrovich.id],
        intention: "Незаметно приблизиться к пирожку.",
        intentionConfidence: "inferred",
        emotion: "хитрость",
        consequence: null
      },
      {
        id: "event-3",
        order: 3,
        evidence: "Кузьма пытается стащить второй пирожок.",
        actorCharacterId: kuzma.id,
        action: "Кузьма пытается стащить пирожок.",
        targetCharacterIds: [],
        intention: "Забрать пирожок.",
        intentionConfidence: "explicit",
        emotion: null,
        consequence: null
      },
      {
        id: "event-4",
        order: 4,
        evidence: "Петрович замечает Кузьму и сердито оборачивается.",
        actorCharacterId: petrovich.id,
        action: "Петрович замечает Кузьму и оборачивается.",
        targetCharacterIds: [kuzma.id],
        intention: null,
        intentionConfidence: "unknown",
        emotion: "гнев",
        consequence: "Кузьма пугается."
      },
      {
        id: "event-5",
        order: 5,
        evidence: "Кузьма пугается и убегает.",
        actorCharacterId: kuzma.id,
        action: "Кузьма пугается и убегает.",
        targetCharacterIds: [petrovich.id],
        intention: "Избежать столкновения с Петровичем.",
        intentionConfidence: "inferred",
        emotion: "страх",
        consequence: "Кузьма покидает место действия."
      }
    ],

    causalLinks: [
      {
        fromEventId: "event-3",
        toEventId: "event-4",
        explanation: "Попытка кражи приводит к тому, что Петрович замечает Кузьму.",
        evidence: "Петрович замечает Кузьму и сердито оборачивается.",
        confidence: "inferred"
      },
      {
        fromEventId: "event-4",
        toEventId: "event-5",
        explanation: "Кузьма пугается после реакции Петровича и убегает.",
        evidence: "Кузьма пугается и убегает.",
        confidence: "explicit"
      }
    ],

    characterArcs: [
      {
        characterId: kuzma.id,
        initialState: "Кузьма подкрадывается к Петровичу.",
        finalState: "Кузьма убегает.",
        change: "Переходит от хитрой попытки к испугу."
      },
      {
        characterId: petrovich.id,
        initialState: "Петрович спокойно ест пирожок.",
        finalState: "Петрович сердито оборачивается.",
        change: "Переходит от спокойствия к раздражению."
      }
    ],

    ambiguities: [
      {
        question: "Удалось ли Кузьме прикоснуться ко второму пирожку?",
        evidence: "Кузьма пытается стащить второй пирожок.",
        impact: "Неизвестно, успел ли Кузьма забрать пирожок.",
        resolution: "unresolved"
      }
    ],

    ending: {
      description: "Кузьма пугается и убегает.",
      consequence: "Попытка забрать пирожок заканчивается бегством."
    },

    interpretationNotes: [
      "Мотив Кузьмы предполагается по его попытке стащить пирожок.",
      "Исход истории не сообщает, успел ли Кузьма забрать пирожок."
    ]
  };
}

test("exports the narrative reasoning API", () => {
  assert.equal(NARRATIVE_REASONING_VERSION, "1.0");
  assert.equal(typeof NarrativeReasoningError, "function");
  assert.equal(typeof buildNarrativeReasoningPrompt, "function");
  assert.equal(typeof validateNarrativeReasoning, "function");
  assert.equal(typeof reasonAboutNarrative, "function");
});

test("builds a complete narrative reasoning prompt", () => {
  const input = makeInput();
  const prompt = buildNarrativeReasoningPrompt(input);

  assert.equal(prompt.version, "1.0");
  assert.match(prompt.system, /причинно-следственные связи/);

  const user = JSON.parse(prompt.user);

  assert.equal(user.story, input.story);
  assert.equal(user.characters.length, 2);
  assert.ok(prompt.responseFormat.characterGoals);
  assert.ok(prompt.responseFormat.causalLinks);
  assert.ok(prompt.responseFormat.ambiguities);
});

test("validates a complete narrative analysis", () => {
  const input = makeInput();
  const analysis = makeAnalysis(input);

  const result = validateNarrativeReasoning(analysis, input);

  assert.equal(result.valid, true);
  assert.equal(result.eventCount, 5);
  assert.equal(result.causalLinkCount, 2);
  assert.equal(result.unresolvedAmbiguityCount, 1);
});

test("rejects invented evidence", () => {
  const input = makeInput();
  const analysis = makeAnalysis(input);

  analysis.events[0].evidence = "Петрович пошёл домой.";

  assert.throws(
    () => validateNarrativeReasoning(analysis, input),
    NarrativeReasoningError
  );
});

test("rejects unknown character IDs", () => {
  const input = makeInput();
  const analysis = makeAnalysis(input);

  analysis.events[0].actorCharacterId = "unknown-character";

  assert.throws(
    () => validateNarrativeReasoning(analysis, input),
    NarrativeReasoningError
  );
});

test("rejects duplicate event IDs", () => {
  const input = makeInput();
  const analysis = makeAnalysis(input);

  analysis.events[1].id = analysis.events[0].id;

  assert.throws(
    () => validateNarrativeReasoning(analysis, input),
    NarrativeReasoningError
  );
});

test("rejects causal links to missing events", () => {
  const input = makeInput();
  const analysis = makeAnalysis(input);

  analysis.causalLinks[0].toEventId = "missing-event";

  assert.throws(
    () => validateNarrativeReasoning(analysis, input),
    NarrativeReasoningError
  );
});

test("rejects unsupported confidence values", () => {
  const input = makeInput();
  const analysis = makeAnalysis(input);

  analysis.characterGoals[0].motivationConfidence = "certain";

  assert.throws(
    () => validateNarrativeReasoning(analysis, input),
    NarrativeReasoningError
  );
});

test("rejects an unknown motivation presented as a fact", () => {
  const input = makeInput();
  const analysis = makeAnalysis(input);

  analysis.characterGoals[0].motivationConfidence = "unknown";

  assert.throws(
    () => validateNarrativeReasoning(analysis, input),
    NarrativeReasoningError
  );
});

test("uses the injected interpreter and validates its response", async () => {
  const input = makeInput();
  let receivedPrompt = null;

  const result = await reasonAboutNarrative(
    input,
    async prompt => {
      receivedPrompt = prompt;
      return makeAnalysis(input);
    }
  );

  assert.ok(receivedPrompt);
  assert.match(receivedPrompt.system, /аналитик драматургии/);
  assert.equal(result.validation.valid, true);
  assert.equal(result.analysis.events.length, 5);
});

test("accepts JSON returned by the interpreter", async () => {
  const input = makeInput();

  const result = await reasonAboutNarrative(
    input,
    async () => JSON.stringify(makeAnalysis(input))
  );

  assert.equal(result.validation.valid, true);
});

test("rejects malformed JSON", async () => {
  const input = makeInput();

  await assert.rejects(
    () => reasonAboutNarrative(
      input,
      async () => "{broken json"
    ),
    NarrativeReasoningError
  );
});

test("rejects missing interpreter", async () => {
  await assert.rejects(
    () => reasonAboutNarrative(makeInput()),
    NarrativeReasoningError
  );
});

test("rejects empty and oversized stories", () => {
  assert.throws(
    () => buildNarrativeReasoningPrompt({
      story: "   ",
      characters: []
    }),
    NarrativeReasoningError
  );

  assert.throws(
    () => buildNarrativeReasoningPrompt({
      story: "x".repeat(20001),
      characters: []
    }),
    NarrativeReasoningError
  );
});
