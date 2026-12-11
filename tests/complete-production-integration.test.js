
import test from "node:test";
import assert from "node:assert/strict";

import {
  createCharacter,
  validateScene
} from "../core/engine-contracts.js";

import {
  createCompleteProduction
} from "../core/complete-production-pipeline.js";

const PETROVICH_ID = "petrovich";
const KUZMA_ID = "kuzma";

const STORY = [
  "Петрович поставил корзину с пирожками на скамейку во дворе и отвернулся за самоваром.",
  "Кузьма, белый гусёнок в коричневой кепке и заплатанном жилете, заметил корзину и потянулся к пирожку.",
  "Петрович услышал шорох, обернулся и строго сказал: «Кузьма, это для гостей!»",
  "Кузьма испугался, отступил, но корзина качнулась и один пирожок упал на траву.",
  "Петрович поднял пирожок, разделил его пополам и протянул Кузьме.",
  "Кузьма обрадовался, а Петрович рассмеялся: теперь они вместе ждут гостей."
].join(" ");

function makeCharacters() {
  const petrovich = createCharacter({
    id: PETROVICH_ID,
    name: "Петрович",

    visualIdentity: {
      appearanceDescription: "Крепкий мужчина 55 лет",
      bodyType: "Крепкий, плотный",
      faceDescription: "Круглое лицо, густые усы",
      clothing: ["клетчатая рубашка", "тёмные брюки", "домашние тапочки"],
      colors: ["коричневый", "тёмный"],
      distinctiveFeatures: ["густые усы", "слегка растрёпанные волосы"],
      visualStyle: "мультяшный 3D"
    },

    personality: {
      characterDescription: "Добрый, немного хитрый мужчина",
      behavior: "Любит шутить, вкусно поесть и угощать гостей",
      speakingStyle: "Разговорный, добродушный",
      emotionalTraits: ["добродушный", "весёлый", "заботливый"]
    }
  });

  const kuzma = createCharacter({
    id: KUZMA_ID,
    name: "Кузьма",

    visualIdentity: {
      appearanceDescription: "Белый антропоморфный гусёнок",
      bodyType: "Небольшой, округлый",
      faceDescription: "Гусиная мордочка, выразительные глаза",
      clothing: ["коричневая клетчатая кепка", "коричневый заплатанный жилет"],
      colors: ["белый", "коричневый"],
      distinctiveFeatures: ["клетчатая кепка", "заплатанный жилет"],
      visualStyle: "мультяшный 3D"
    },

    personality: {
      characterDescription: "Озорной гусёнок",
      behavior: "Любит пирожки, любопытничает и иногда хитрит",
      speakingStyle: "Живой, эмоциональный",
      emotionalTraits: ["озорной", "любопытный", "добродушный"]
    }
  });

  return [petrovich, kuzma];
}

function makeNarrativeAnalysis() {
  return {
    premise: "Петрович готовит пирожки для гостей, а Кузьма не может удержаться от соблазна попробовать угощение.",

    centralQuestion: "Как Петрович поступит с Кузьмой, который потянулся к пирожкам?",

    protagonistIds: [PETROVICH_ID, KUZMA_ID],

    characterGoals: [
      {
        characterId: PETROVICH_ID,
        goal: "Сохранить пирожки для гостей и затем поделиться угощением.",
        motivation: "Петрович готовит угощение для гостей.",
        motivationConfidence: "explicit",
        evidence: "Кузьма, это для гостей!"
      },
      {
        characterId: KUZMA_ID,
        goal: "Попробовать пирожок.",
        motivation: "Кузьма любит пирожки и хочет добраться до угощения.",
        motivationConfidence: "inferred",
        evidence: "потянулся к пирожку."
      }
    ],

    conflict: {
      description: "Кузьма хочет попробовать пирожок, который Петрович приготовил для гостей.",
      participants: [PETROVICH_ID, KUZMA_ID],
      stakes: "Может возникнуть ссора, а угощение для гостей окажется на земле.",
      evidence: "Кузьма, это для гостей!",
      confidence: "explicit"
    },

    events: [
      {
        id: "event_001",
        order: 1,
        evidence: "Петрович поставил корзину с пирожками на скамейку во дворе и отвернулся за самоваром.",
        actorCharacterId: PETROVICH_ID,
        action: "Петрович оставляет корзину с пирожками на скамейке и отходит за самоваром.",
        targetCharacterIds: [],
        intention: "Подготовить угощение для гостей.",
        intentionConfidence: "inferred",
        emotion: "спокойствие",
        consequence: "Корзина с пирожками остаётся на скамейке."
      },
      {
        id: "event_002",
        order: 2,
        evidence: "Кузьма, белый гусёнок в коричневой кепке и заплатанном жилете, заметил корзину и потянулся к пирожку.",
        actorCharacterId: KUZMA_ID,
        action: "Кузьма замечает корзину и тянется к пирожку.",
        targetCharacterIds: [],
        intention: "Попробовать пирожок.",
        intentionConfidence: "inferred",
        emotion: "любопытство",
        consequence: "Возникает шорох, который слышит Петрович."
      },
      {
        id: "event_003",
        order: 3,
        evidence: "Петрович услышал шорох, обернулся и строго сказал: «Кузьма, это для гостей!»",
        actorCharacterId: PETROVICH_ID,
        action: "Петрович оборачивается и предупреждает Кузьму.",
        targetCharacterIds: [KUZMA_ID],
        intention: "Остановить Кузьму и сохранить пирожки для гостей.",
        intentionConfidence: "explicit",
        emotion: "строгость",
        consequence: "Кузьма пугается и отступает."
      },
      {
        id: "event_004",
        order: 4,
        evidence: "Кузьма испугался, отступил, но корзина качнулась и один пирожок упал на траву.",
        actorCharacterId: KUZMA_ID,
        action: "Кузьма отступает; корзина качается, пирожок падает на траву.",
        targetCharacterIds: [],
        intention: null,
        intentionConfidence: "unknown",
        emotion: "испуг",
        consequence: "Один пирожок оказывается на траве."
      },
      {
        id: "event_005",
        order: 5,
        evidence: "Петрович поднял пирожок, разделил его пополам и протянул Кузьме.",
        actorCharacterId: PETROVICH_ID,
        action: "Петрович поднимает пирожок, делит его и предлагает половину Кузьме.",
        targetCharacterIds: [KUZMA_ID],
        intention: "Поделиться угощением.",
        intentionConfidence: "inferred",
        emotion: "доброта",
        consequence: "Петрович угощает Кузьму."
      },
      {
        id: "event_006",
        order: 6,
        evidence: "Кузьма обрадовался, а Петрович рассмеялся: теперь они вместе ждут гостей.",
        actorCharacterId: KUZMA_ID,
        action: "Кузьма радуется, а Петрович смеётся; они вместе ждут гостей.",
        targetCharacterIds: [PETROVICH_ID],
        intention: null,
        intentionConfidence: "unknown",
        emotion: "радость",
        consequence: "Конфликт разрешается, герои вместе ждут гостей."
      }
    ],

    causalLinks: [
      {
        fromEventId: "event_001",
        toEventId: "event_002",
        explanation: "Оставленная на скамейке корзина привлекает внимание Кузьмы.",
        evidence: "заметил корзину и потянулся к пирожку.",
        confidence: "inferred"
      },
      {
        fromEventId: "event_002",
        toEventId: "event_003",
        explanation: "Шорох, возникший во время попытки Кузьмы добраться до пирожка, заставляет Петровича обернуться.",
        evidence: "Петрович услышал шорох, обернулся",
        confidence: "explicit"
      },
      {
        fromEventId: "event_003",
        toEventId: "event_004",
        explanation: "После предупреждения Кузьма пугается и отступает; затем корзина качается.",
        evidence: "Кузьма испугался, отступил, но корзина качнулась",
        confidence: "explicit"
      },
      {
        fromEventId: "event_004",
        toEventId: "event_005",
        explanation: "Упавший пирожок Петрович поднимает и делит пополам.",
        evidence: "Петрович поднял пирожок, разделил его пополам",
        confidence: "explicit"
      },
      {
        fromEventId: "event_005",
        toEventId: "event_006",
        explanation: "Петрович делится пирожком, после чего Кузьма радуется и герои мирятся.",
        evidence: "Кузьма обрадовался",
        confidence: "inferred"
      }
    ],

    characterArcs: [
      {
        characterId: PETROVICH_ID,
        initialState: "Петрович занят подготовкой угощения для гостей.",
        finalState: "Петрович делится пирожком с Кузьмой и смеётся.",
        change: "От строгого предупреждения переходит к доброму жесту."
      },
      {
        characterId: KUZMA_ID,
        initialState: "Кузьма хочет тайком попробовать пирожок.",
        finalState: "Кузьма радуется угощению и ждёт гостей вместе с Петровичем.",
        change: "От озорного желания взять пирожок переходит к радости от совместного угощения."
      }
    ],

    ambiguities: [
      {
        question: "Почему именно качнулась корзина?",
        evidence: "корзина качнулась",
        impact: "Нельзя уверенно утверждать, что Кузьма намеренно опрокинул корзину.",
        resolution: "unresolved"
      }
    ],

    ending: {
      description: "Петрович делится пирожком с Кузьмой, и они вместе ждут гостей.",
      consequence: "Конфликт разрешается добрым поступком."
    },

    interpretationNotes: [
      "Нельзя утверждать, что Кузьма намеренно опрокинул корзину: исходная история этого не объясняет.",
      "Мотив Петровича делиться угощением интерпретируется по его поступку."
    ]
  };
}

function camera(framing, movement, focus = "main_action") {
  return {
    framing,
    angle: "eye_level",
    movement,
    focus,
    composition: "balanced_composition"
  };
}

function makeDirectorInterpretation() {
  return {
    title: "Пирожки для гостей",
    logline: "Озорной Кузьма тянется к пирожкам Петровича, но неожиданная неприятность заканчивается дружеским угощением.",

    storyAnalysis: {
      premise: "Петрович готовит пирожки для гостей, а Кузьма хочет попробовать один.",
      protagonistIds: [PETROVICH_ID, KUZMA_ID],

      goals: [
        {
          characterId: PETROVICH_ID,
          goal: "Сохранить угощение для гостей.",
          motivation: "Петрович приготовил пирожки для гостей."
        },
        {
          characterId: KUZMA_ID,
          goal: "Попробовать пирожок.",
          motivation: "Кузьма любит пирожки."
        }
      ],

      conflict: "Кузьма тянется к пирожку, который Петрович оставил для гостей.",
      turningPoints: [
        "Кузьма замечает корзину.",
        "Петрович предупреждает Кузьму.",
        "Пирожок падает на траву.",
        "Петрович делится пирожком."
      ],
      ending: "Герои мирятся и вместе ждут гостей."
    },

    scenes: [
      {
        title: "Корзина на скамейке",
        description: "Петрович оставляет корзину с пирожками, а Кузьма замечает угощение и тянется к нему.",
        characterIds: [PETROVICH_ID, KUZMA_ID],
        durationSeconds: 5,

        environment: {
          location: "двор возле дома",
          timeOfDay: "день",
          atmosphere: "спокойная комическая атмосфера",
          visualDetails: ["деревянная скамейка", "корзина с пирожками", "двор"]
        },

        beats: [
          {
            type: "action",
            description: "Петрович ставит корзину с пирожками на скамейку и отходит за самоваром.",
            action: "Петрович аккуратно ставит корзину на скамейку и отворачивается.",
            characterIds: [PETROVICH_ID],
            emotion: "neutral",
            durationSeconds: 2,
            dialogue: [],
            camera: camera("medium", "slow_dolly")
          },
          {
            type: "action",
            description: "Кузьма замечает корзину и осторожно тянется к пирожку.",
            action: "Кузьма наклоняется к корзине и протягивает крыло к пирожку.",
            characterIds: [KUZMA_ID],
            emotion: "curious",
            durationSeconds: 3,
            dialogue: [],
            camera: camera("close_up", "slow_push_in", "character_action")
          }
        ]
      },

      {
        title: "Предупреждение и упавший пирожок",
        description: "Петрович замечает попытку Кузьмы и предупреждает его; корзина качается, и пирожок падает на траву.",
        characterIds: [PETROVICH_ID, KUZMA_ID],
        durationSeconds: 6,

        environment: {
          location: "тот же двор возле скамейки",
          timeOfDay: "день",
          atmosphere: "короткое комическое напряжение",
          visualDetails: ["та же скамейка", "та же корзина", "трава"]
        },

        beats: [
          {
            type: "dialogue",
            description: "Петрович оборачивается и строго предупреждает Кузьму.",
            action: "Петрович поворачивается к Кузьме и смотрит на него строго.",
            characterIds: [PETROVICH_ID, KUZMA_ID],
            emotion: "angry",
            durationSeconds: 3,
            dialogue: [
              {
                characterId: PETROVICH_ID,
                text: "Кузьма, это для гостей!",
                emotion: "angry",
                delivery: "строго, но без крика"
              }
            ],
            camera: camera("medium", "tracking", "character_reaction")
          },
          {
            type: "action",
            description: "Кузьма отступает, корзина качается, и один пирожок падает на траву.",
            action: "Кузьма испуганно отступает; корзина качается, пирожок падает на траву.",
            characterIds: [PETROVICH_ID, KUZMA_ID],
            emotion: "surprised",
            durationSeconds: 3,
            dialogue: [],
            camera: camera("wide", "tilt", "falling_object")
          }
        ]
      },

      {
        title: "Дружеское угощение",
        description: "Петрович поднимает пирожок, делит его с Кузьмой, и герои вместе ждут гостей.",
        characterIds: [PETROVICH_ID, KUZMA_ID],
        durationSeconds: 5,

        environment: {
          location: "тот же двор возле скамейки",
          timeOfDay: "день",
          atmosphere: "тёплая, дружеская и весёлая атмосфера",
          visualDetails: ["та же скамейка", "корзина с оставшимися пирожками", "трава"]
        },

        beats: [
          {
            type: "action",
            description: "Петрович поднимает упавший пирожок и делит его пополам.",
            action: "Петрович наклоняется, поднимает пирожок и аккуратно делит его на две части.",
            characterIds: [PETROVICH_ID],
            emotion: "happy",
            durationSeconds: 2,
            dialogue: [],
            camera: camera("medium", "slow_dolly")
          },
          {
            type: "action",
            description: "Петрович протягивает половину Кузьме; Кузьма радуется, а Петрович смеётся.",
            action: "Петрович угощает Кузьму, Кузьма радуется, и они остаются вместе ждать гостей.",
            characterIds: [PETROVICH_ID, KUZMA_ID],
            emotion: "happy",
            durationSeconds: 3,
            dialogue: [],
            camera: camera("wide", "slow_pull_back", "both_characters")
          }
        ]
      }
    ]
  };
}

function makeInterpreters(calls) {
  return {
    narrativeInterpreter: async prompt => {
      calls.push("narrative");

      const user = JSON.parse(prompt.user);

      assert.equal(user.story, STORY);
      assert.ok(user.preliminaryAnalysis);
      assert.equal(user.characters.length, 2);

      return makeNarrativeAnalysis();
    },

    directorInterpreter: async prompt => {
      calls.push("director");

      const user = JSON.parse(prompt.user);

      assert.ok(user.semanticAnalysis);
      assert.ok(user.narrativeReasoning);
      assert.equal(
        user.narrativeReasoning.analysis.events.length,
        6
      );
      assert.equal(
        user.narrativeReasoning.validation.unresolvedAmbiguityCount,
        1
      );

      return makeDirectorInterpretation();
    }
  };
}

test("runs a complex multi-scene story through the complete production pipeline", async () => {
  const characters = makeCharacters();
  const calls = [];

  const input = {
    story: STORY,
    language: "ru",
    targetDurationSeconds: 16,
    visualStyle: "мультяшный 3D",
    aspectRatio: "9:16",
    characters,
    selectedCharacterIds: [PETROVICH_ID, KUZMA_ID]
  };

  const result = await createCompleteProduction(
    input,
    makeInterpreters(calls)
  );

  // 1. Проверяем порядок этапов.
  assert.deepEqual(calls, ["narrative", "director"]);

  // 2. Проверяем проект и сценарий.
  assert.ok(result.projectId);
  assert.equal(result.narrativeProduction.project.id, result.projectId);
  assert.equal(result.narrativeProduction.screenplay.projectId, result.projectId);

  const screenplay = result.narrativeProduction.screenplay;

  assert.equal(screenplay.scenes.length, 3);
  assert.deepEqual(
    screenplay.characterIds,
    [PETROVICH_ID, KUZMA_ID]
  );

  // 3. Проверяем глубокий анализ истории.
  assert.equal(
    result.narrativeProduction.narrativeValidation.valid,
    true
  );

  assert.equal(
    result.narrativeProduction.narrativeAnalysis.events.length,
    6
  );

  assert.equal(
    result.narrativeProduction.narrativeValidation.causalLinkCount,
    5
  );

  assert.equal(
    result.narrativeProduction.narrativeValidation.unresolvedAmbiguityCount,
    1
  );

  // 4. Проверяем производственный план.
  const plan = result.productionPlan;

  assert.equal(plan.projectId, result.projectId);
  assert.equal(plan.scenes.length, 3);
  assert.equal(plan.summary.sceneCount, 3);
  assert.equal(plan.summary.shotCount, 6);
  assert.equal(plan.summary.totalDurationSeconds, 16);

  assert.deepEqual(
    plan.selectedCharacterIds,
    [PETROVICH_ID, KUZMA_ID]
  );

  // 5. Проверяем участников, порядок и валидность каждой сцены.
  for (let index = 0; index < plan.scenes.length; index += 1) {
    const scene = plan.scenes[index];

    assert.equal(scene.sequence, index + 1);
    assert.equal(validateScene(scene).valid, true);
    assert.ok(scene.shots.length > 0);

    for (const id of scene.characterIds) {
      assert.ok(
        input.selectedCharacterIds.includes(id),
        `Scene ${index + 1} contains an unselected character: ${id}`
      );
    }

    for (const shot of scene.shots) {
      assert.ok(shot.shotDescription);
      assert.ok(shot.visualPrompt.includes("Сохранять утверждённый внешний вид"));
      assert.ok(shot.sourceBeatId);
      assert.ok(shot.durationSeconds > 0);
    }
  }

  // 6. Проверяем, что оба персонажа сохранены во всех трёх сценах.
  for (const scene of plan.scenes) {
    assert.ok(scene.characterIds.includes(PETROVICH_ID));
    assert.ok(scene.characterIds.includes(KUZMA_ID));
  }

  // 7. Проверяем, что реплика Петровича дошла до производственного кадра.
  const dialogueShot = plan.scenes[1].shots[0];

  assert.equal(dialogueShot.dialogue.length, 1);
  assert.equal(
    dialogueShot.dialogue[0].characterId,
    PETROVICH_ID
  );
  assert.equal(
    dialogueShot.dialogue[0].text,
    "Кузьма, это для гостей!"
  );

  // 8. Проверяем эмоции и постановку камеры.
  assert.equal(plan.scenes[0].shots[1].emotion, "curious");
  assert.equal(plan.scenes[1].shots[0].emotion, "angry");
  assert.equal(plan.scenes[2].shots[1].emotion, "happy");

  assert.equal(
    plan.scenes[2].shots[1].camera.movement,
    "slow_pull_back"
  );

  // 9. Проверяем связь кадров с исходными сценарными beats.
  for (let sceneIndex = 0; sceneIndex < 3; sceneIndex += 1) {
    const sourceBeats = screenplay.scenes[sceneIndex].beats;
    const plannedShots = plan.scenes[sceneIndex].shots;

    assert.equal(plannedShots.length, sourceBeats.length);

    for (let beatIndex = 0; beatIndex < sourceBeats.length; beatIndex += 1) {
      assert.equal(
        plannedShots[beatIndex].sourceBeatId,
        sourceBeats[beatIndex].id
      );
    }
  }

  // 10. Убеждаемся, что планирование не выдаётся за генерацию мультфильма.
  assert.ok(
    result.productionNotes.some(note => note.includes("не запускалась"))
  );
});


