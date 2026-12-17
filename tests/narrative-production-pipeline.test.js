import test from "node:test";
import assert from "node:assert/strict";

import { createCharacter } from "../core/engine-contracts.js";
import { createStoryInterpreterProvider } from "../core/story-interpreter-provider.js";

import {
  NARRATIVE_PRODUCTION_PIPELINE_VERSION,
  NarrativeProductionPipelineError,
  createNarrativeProduction
} from "../core/narrative-production-pipeline.js";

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
    targetDurationSeconds: 30,
    visualStyle: "мультяшный 3D",
    aspectRatio: "9:16",
    characters,
    selectedCharacterIds: characters.map(character => character.id)
  };
}

function makeNarrativeAnalysis(input) {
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
        goal: "Сохранить пирожок",
        motivation: "Петрович замечает попытку Кузьмы.",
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
        explanation: "Попытка кражи приводит к реакции Петровича.",
        evidence: "Петрович замечает Кузьму и сердито оборачивается.",
        confidence: "inferred"
      },
      {
        fromEventId: "event-4",
        toEventId: "event-5",
        explanation: "Кузьма пугается после реакции Петровича.",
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
      "Неизвестно, успел ли Кузьма забрать пирожок."
    ]
  };
}

function makeDirectorInterpretation(input) {
  const [petrovich, kuzma] = input.characters;

  return {
    title: "Второй пирожок",
    logline: "Кузьма пытается украсть пирожок у Петровича.",

    storyAnalysis: {
      premise: "Комическая история о попытке стащить угощение.",
      protagonistIds: [kuzma.id],

      goals: [
        {
          characterId: kuzma.id,
          goal: "Забрать второй пирожок",
          motivation: "Кузьма хочет полакомиться."
        }
      ],

      conflict: "Кузьма пытается забрать пирожок.",
      turningPoints: [
        "Петрович замечает Кузьму.",
        "Кузьма убегает."
      ],
      ending: "Кузьма убегает от Петровича."
    },

    scenes: [
      {
        title: "Пирожки на лавочке",
        description: "Петрович ест пирожок, а Кузьма подкрадывается.",

        characterIds: [petrovich.id, kuzma.id],
        durationSeconds: 30,

        environment: {
          location: "двор",
          timeOfDay: "день",
          atmosphere: "комическая",
          visualDetails: ["лавочка во дворе"]
        },

        beats: [
          {
            type: "action",
            description: "Петрович ест пирожок, Кузьма подкрадывается.",
            characterIds: [petrovich.id, kuzma.id],
            action: "Кузьма пытается незаметно забрать второй пирожок.",
            emotion: "curious",
            durationSeconds: 10,
            dialogue: [],
            camera: {
              framing: "medium",
              angle: "eye_level",
              movement: "tracking",
              focus: "main_action",
              composition: "balanced_composition"
            }
          },
          {
            type: "reaction",
            description: "Петрович замечает Кузьму, и тот убегает.",
            characterIds: [petrovich.id, kuzma.id],
            action: "Петрович сердито оборачивается, Кузьма убегает.",
            emotion: "surprised",
            durationSeconds: 10,
            dialogue: [],
            camera: {
              framing: "wide",
              angle: "eye_level",
              movement: "pan",
              focus: "main_action",
              composition: "balanced_composition"
            }
          }
        ],

        continuity: [
          {
            type: "object_state",
            description: "Второй пирожок остаётся у Петровича.",
            value: "остаётся на лавочке"
          }
        ],

        transition: {
          type: "end",
          description: "Завершение комической сцены."
        }
      }
    ]
  };
}

test("exports the narrative production pipeline API", () => {
  assert.equal(NARRATIVE_PRODUCTION_PIPELINE_VERSION, "1.0");
  assert.equal(typeof NarrativeProductionPipelineError, "function");
  assert.equal(typeof createNarrativeProduction, "function");
});

test("runs deep reasoning before directing", async () => {
  const input = makeInput();
  const calls = [];

  const result = await createNarrativeProduction(input, {
    narrativeInterpreter: async prompt => {
      calls.push("narrative");

      const user = JSON.parse(prompt.user);

      assert.ok(user.preliminaryAnalysis);
      assert.equal(user.story, input.story);

      return makeNarrativeAnalysis(input);
    },

    directorInterpreter: async prompt => {
      calls.push("director");

      const user = JSON.parse(prompt.user);

      assert.ok(user.semanticAnalysis);
      assert.ok(user.narrativeReasoning);
      assert.equal(
        user.narrativeReasoning.analysis.events.length,
        5
      );

      assert.ok(user.narrativeReasoning.analysis.premise);
      assert.ok(user.narrativeReasoning.analysis.conflict);
      assert.equal(
        Object.hasOwn(user.narrativeReasoning.analysis.events[0], "evidence"),
        false
      );
      assert.ok(
        user.narrativeReasoning.analysis.events.every(
          event => (event.action || "").length <= 180
        )
      );

      assert.match(
        prompt.system,
        /ГЛУБОКИЙ ДРАМАТУРГИЧЕСКИЙ АНАЛИЗ/
      );

      return makeDirectorInterpretation(input);
    }
  });

  assert.deepEqual(calls, ["narrative", "director"]);

  assert.equal(result.productionPipelineVersion, "1.0");
  assert.equal(result.narrativeReasoningVersion, "1.0");
  assert.equal(result.narrativeValidation.valid, true);
  assert.equal(result.narrativeAnalysis.events.length, 5);
  assert.equal(result.screenplay.scenes.length, 1);
});

test("preserves the selected character identities", async () => {
  const input = makeInput();

  const result = await createNarrativeProduction(input, {
    narrativeInterpreter: async () => makeNarrativeAnalysis(input),

    directorInterpreter: async () =>
      makeDirectorInterpretation(input)
  });

  assert.deepEqual(
    result.screenplay.characterIds,
    input.selectedCharacterIds
  );
});

test("rejects a missing narrative interpreter", async () => {
  await assert.rejects(
    () => createNarrativeProduction(makeInput(), {
      directorInterpreter: async () => ({})
    }),
    NarrativeProductionPipelineError
  );
});

test("rejects a missing director interpreter", async () => {
  await assert.rejects(
    () => createNarrativeProduction(makeInput(), {
      narrativeInterpreter: async () => ({})
    }),
    NarrativeProductionPipelineError
  );
});

test("wraps a failed narrative interpreter", async () => {
  await assert.rejects(
    () => createNarrativeProduction(makeInput(), {
      narrativeInterpreter: async () => {
        throw new Error("Narrative test failure");
      },
      directorInterpreter: async () => ({})
    }),
    error =>
      error instanceof NarrativeProductionPipelineError
      && /Deep narrative reasoning failed/.test(error.message)
  );
});

test("wraps an invalid director response", async () => {
  const input = makeInput();

  await assert.rejects(
    () => createNarrativeProduction(input, {
      narrativeInterpreter: async () =>
        makeNarrativeAnalysis(input),

      directorInterpreter: async () => ({
        invalid: true
      })
    }),
    NarrativeProductionPipelineError
  );
});


test("passes compact narrative context through the Cloudflare Workers AI provider boundary", async () => {
  const input = makeInput();
  let cloudflareModel;
  let cloudflareRequest;

  const provider = createStoryInterpreterProvider({
    binding: {
      run: async (model, request) => {
        cloudflareModel = model;
        cloudflareRequest = request;
        return {
          response: JSON.stringify(makeDirectorInterpretation(input))
        };
      }
    }
  });

  const oversizedAnalysis = makeNarrativeAnalysis(input);
  oversizedAnalysis.events[0].evidence = "подробное доказательство ".repeat(300);
  oversizedAnalysis.events[0].action = "очень длинное действие ".repeat(100);

  const result = await createNarrativeProduction(input, {
    narrativeInterpreter: async () => oversizedAnalysis,
    directorInterpreter: prompt => provider.interpret(prompt)
  });

  assert.equal(provider.provider, "cloudflare-workers-ai");
  assert.equal(cloudflareModel, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
  assert.ok(cloudflareRequest);
  assert.deepEqual(cloudflareRequest.messages.map(message => message.role), [
    "system",
    "user"
  ]);
  assert.match(cloudflareRequest.messages[0].content, /ГЛУБОКИЙ ДРАМАТУРГИЧЕСКИЙ АНАЛИЗ/);
  assert.ok(cloudflareRequest.messages[1].content.length < 24000);

  const sentUser = JSON.parse(cloudflareRequest.messages[1].content);
  assert.ok(sentUser.semanticAnalysis);
  assert.ok(sentUser.narrativeReasoning.analysis.premise);
  assert.ok(sentUser.narrativeReasoning.analysis.conflict);
  assert.ok(sentUser.narrativeReasoning.analysis.events.length > 0);
  assert.ok(
    sentUser.narrativeReasoning.analysis.events.every(event =>
      (event.action || "").length <= 180
    )
  );
  assert.equal(
    Object.hasOwn(sentUser.narrativeReasoning.analysis.events[0], "evidence"),
    false
  );
  assert.equal(cloudflareRequest.max_completion_tokens, 3072);
  assert.equal(cloudflareRequest.response_format.type, "json_schema");
  assert.equal(result.screenplay.scenes.length, 1);
});
