
import test from "node:test";
import assert from "node:assert/strict";

import {
  createCharacter,
  validateScene
} from "../core/engine-contracts.js";

import {
  createCompleteProduction,
  CompleteProductionPipelineError
} from "../core/complete-production-pipeline.js";

function makeCharacter() {
  return createCharacter({
    id: "petrovich",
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
      characterDescription: "Добрый и немного хитрый мужчина",
      behavior: "Любит шутить и пирожки",
      speakingStyle: "Разговорный",
      emotionalTraits: ["добродушный", "весёлый"]
    }
  });
}

function makeInput() {
  const character = makeCharacter();

  return {
    story: [
      "Петрович замечает, что пирожок упал на землю.",
      "Петрович поднимает пирожок и улыбается."
    ].join(" "),

    language: "ru",
    targetDurationSeconds: 8,
    visualStyle: "мультяшный 3D",
    aspectRatio: "9:16",

    characters: [character],
    selectedCharacterIds: [character.id]
  };
}

function makeNarrativeAnalysis(input) {
  const characterId = input.characters[0].id;

  return {
    premise: "Петрович замечает упавший пирожок и поднимает его.",
    centralQuestion: "Что сделает Петрович с упавшим пирожком?",

    protagonistIds: [characterId],

    characterGoals: [
      {
        characterId,
        goal: "Поднять упавший пирожок",
        motivation: "Петрович хочет вернуть пирожок.",
        motivationConfidence: "inferred",
        evidence: "Петрович замечает, что пирожок упал на землю."
      }
    ],

    conflict: {
      description: "Пирожок оказывается на земле.",
      participants: [characterId],
      stakes: "Пирожок может остаться на земле.",
      evidence: "Петрович замечает, что пирожок упал на землю.",
      confidence: "explicit"
    },

    events: [
      {
        id: "event_001",
        order: 1,
        evidence: "Петрович замечает, что пирожок упал на землю.",
        actorCharacterId: characterId,
        action: "Петрович замечает упавший пирожок.",
        targetCharacterIds: [],
        intention: null,
        intentionConfidence: "unknown",
        emotion: "удивление",
        consequence: null
      },
      {
        id: "event_002",
        order: 2,
        evidence: "Петрович поднимает пирожок и улыбается.",
        actorCharacterId: characterId,
        action: "Петрович поднимает пирожок и улыбается.",
        targetCharacterIds: [],
        intention: "Поднять пирожок.",
        intentionConfidence: "explicit",
        emotion: "радость",
        consequence: "Пирожок снова у Петровича."
      }
    ],

    causalLinks: [
      {
        fromEventId: "event_001",
        toEventId: "event_002",
        explanation: "После того как Петрович замечает упавший пирожок, он поднимает его.",
        evidence: "Петрович поднимает пирожок и улыбается.",
        confidence: "inferred"
      }
    ],

    characterArcs: [
      {
        characterId,
        initialState: "Петрович замечает упавший пирожок.",
        finalState: "Петрович поднимает пирожок и улыбается.",
        change: "Пирожок возвращается к Петровичу."
      }
    ],

    ambiguities: [],

    ending: {
      description: "Петрович поднимает пирожок и улыбается.",
      consequence: "Пирожок снова у Петровича."
    },

    interpretationNotes: [
      "Мотив Петровича интерпретируется по его действиям."
    ]
  };
}

function makeDirectorInterpretation(input) {
  const characterId = input.characters[0].id;

  return {
    title: "Упавший пирожок",
    logline: "Петрович замечает упавший пирожок, поднимает его и улыбается.",

    storyAnalysis: {
      premise: "Петрович возвращает упавший пирожок.",
      protagonistIds: [characterId],

      goals: [
        {
          characterId,
          goal: "Поднять пирожок",
          motivation: "Пирожок упал на землю."
        }
      ],

      conflict: "Пирожок оказался на земле.",
      turningPoints: [
        "Петрович замечает упавший пирожок.",
        "Петрович поднимает пирожок."
      ],
      ending: "Петрович поднимает пирожок и улыбается."
    },

    scenes: [
      {
        title: "Упавший пирожок",
        description: "Петрович замечает упавший пирожок, поднимает его и улыбается.",

        characterIds: [characterId],
        durationSeconds: 8,

        environment: {
          location: "двор",
          timeOfDay: "день",
          atmosphere: "спокойная комическая сцена",
          visualDetails: ["земля", "двор"]
        },

        beats: [
          {
            type: "action",
            description: "Петрович замечает пирожок на земле.",
            action: "Петрович смотрит на упавший пирожок.",
            characterIds: [characterId],
            emotion: "surprised",
            durationSeconds: 3,
            dialogue: [],
            camera: {
              framing: "medium",
              angle: "eye_level",
              movement: "slow_dolly",
              focus: "main_action",
              composition: "balanced_composition"
            }
          },
          {
            type: "action",
            description: "Петрович поднимает пирожок и улыбается.",
            action: "Петрович наклоняется, поднимает пирожок и улыбается.",
            characterIds: [characterId],
            emotion: "happy",
            durationSeconds: 5,
            dialogue: [],
            camera: {
              framing: "medium",
              angle: "eye_level",
              movement: "tracking",
              focus: "main_action",
              composition: "balanced_composition"
            }
          }
        ]
      }
    ]
  };
}

function makeInterpreters(input, calls) {
  return {
    narrativeInterpreter: async prompt => {
      calls.push("narrative");

      const user = JSON.parse(prompt.user);

      assert.equal(user.story, input.story);
      assert.ok(user.preliminaryAnalysis);

      return makeNarrativeAnalysis(input);
    },

    directorInterpreter: async prompt => {
      calls.push("director");

      const user = JSON.parse(prompt.user);

      assert.ok(user.semanticAnalysis);
      assert.ok(user.narrativeReasoning);
      assert.equal(
        user.narrativeReasoning.analysis.events.length,
        2
      );

      return makeDirectorInterpretation(input);
    }
  };
}

test("runs the complete production pipeline from story to production shots", async () => {
  const input = makeInput();
  const calls = [];

  const result = await createCompleteProduction(
    input,
    makeInterpreters(input, calls)
  );

  // Проверяем последовательность работы двух интерпретаторов.
  assert.deepEqual(calls, [
    "narrative",
    "director"
  ]);

  // Проверяем создание проекта и сценария.
  assert.ok(result.projectId);
  assert.equal(
    result.narrativeProduction.project.id,
    result.projectId
  );

  assert.ok(result.narrativeProduction.screenplay);
  assert.equal(
    result.narrativeProduction.screenplay.projectId,
    result.projectId
  );

  // Проверяем результаты глубокого анализа.
  assert.equal(
    result.narrativeProduction.narrativeValidation.valid,
    true
  );

  assert.equal(
    result.narrativeProduction.narrativeAnalysis.events.length,
    2
  );

  // Проверяем производственный план.
  assert.equal(result.productionPlan.projectId, result.projectId);
  assert.equal(result.summary.sceneCount, 1);
  assert.equal(result.summary.shotCount, 2);
  assert.equal(result.summary.totalDurationSeconds, 8);

  // Проверяем сохранение выбранных персонажей.
  assert.deepEqual(
    result.productionPlan.selectedCharacterIds,
    input.selectedCharacterIds
  );

  // Проверяем созданную производственную сцену.
  const scene = result.productionPlan.scenes[0];

  assert.deepEqual(
    scene.characterIds,
    input.selectedCharacterIds
  );

  assert.equal(validateScene(scene).valid, true);

  // Проверяем, что два сценарных действия стали двумя кадрами.
  assert.equal(scene.shots.length, 2);

  assert.equal(
    scene.shots[0].sourceBeatId,
    result.narrativeProduction.screenplay.scenes[0].beats[0].id
  );

  assert.equal(
    scene.shots[1].sourceBeatId,
    result.narrativeProduction.screenplay.scenes[0].beats[1].id
  );

  assert.match(
    scene.shots[0].shotDescription,
    /замечает пирожок/
  );

  assert.match(
    scene.shots[1].shotDescription,
    /поднимает пирожок/
  );

  // Проверяем, что планирование не выдаётся за генерацию видео.
  assert.ok(
    result.productionNotes.some(note =>
      note.includes("не запускалась")
    )
  );
});

test("rejects a director response that references an unknown character", async () => {
  const input = makeInput();
  const calls = [];

  const interpreters = makeInterpreters(input, calls);

  interpreters.directorInterpreter = async () => {
    calls.push("director");

    const result = makeDirectorInterpretation(input);

    result.scenes[0].characterIds = [
      "unknown_character"
    ];

    return result;
  };

  await assert.rejects(
    () => createCompleteProduction(input, interpreters),

    error =>
      error instanceof CompleteProductionPipelineError
      && error.details.stage === "narrative-production"
  );

  assert.deepEqual(calls, [
    "narrative",
    "director"
  ]);
});

test("does not start production planning when narrative analysis fails", async () => {
  const input = makeInput();
  const calls = [];

  const interpreters = makeInterpreters(input, calls);

  interpreters.narrativeInterpreter = async () => {
    calls.push("narrative");

    throw new Error("Integration test failure");
  };

  await assert.rejects(
    () => createCompleteProduction(input, interpreters),

    error =>
      error instanceof CompleteProductionPipelineError
      && error.details.stage === "narrative-production"
  );

  assert.deepEqual(calls, [
    "narrative"
  ]);
});
