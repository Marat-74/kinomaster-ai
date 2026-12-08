
import test from "node:test";
import assert from "node:assert/strict";

import { createCharacter } from "../core/engine-contracts.js";
import {
  DIRECTOR_PLAN_VERSION,
  createDirectorPlan
} from "../core/ai-director.js";

function makeCharacter(name) {
  return createCharacter({
    name,
    visualIdentity: {
      appearanceDescription: "антропоморфный персонаж",
      bodyType: "среднего телосложения",
      faceDescription: "выразительное лицо",
      clothing: ["коричневый жилет"],
      colors: ["белый", "коричневый"],
      distinctiveFeatures: ["клетчатая кепка"],
      visualStyle: "мультфильм 3D"
    },
    personality: {
      characterDescription: "озорной герой",
      behavior: "любит шутить",
      speakingStyle: "говорит живо",
      emotionalTraits: ["любопытный"]
    }
  });
}

const kuzma = () => makeCharacter("Кузьма");
const petrovich = () => makeCharacter("Петрович");

test("создаёт план проекта, сцены и кадры", () => {
  const plan = createDirectorPlan({
    title: "Пирожки Кузьмы",
    story: "Кузьма бежит по двору. Петрович улыбается и говорит: «Пирожки готовы!»",
    characters: [kuzma(), petrovich()],
    targetDurationSeconds: 10
  });

  assert.equal(plan.version, DIRECTOR_PLAN_VERSION);
  assert.equal(plan.project.title, "Пирожки Кузьмы");
  assert.equal(plan.project.status, "planning");
  assert.equal(plan.screenplay.beats.length, 2);
  assert.equal(plan.scenes.length, 2);
  assert.equal(plan.scenes[0].shots.length, 1);
  assert.equal(plan.scenes[1].shots.length, 1);
  assert.equal(plan.scenes[0].status, "planned");
  assert.equal(plan.scenes[0].shots[0].camera.movement, "tracking");
  assert.equal(plan.scenes[1].shots[0].camera.composition, "dialogue");

  assert.equal(
    plan.scenes.reduce(
      (sum, scene) => sum + scene.estimatedDurationSeconds, 0
    ),
    10
  );
});

test("распознаёт действия и эмоции", () => {
  const plan = createDirectorPlan({
    story: "Кузьма бежит по двору. Петрович улыбается. Кузьма испугался.",
    characters: [kuzma(), petrovich()]
  });

  assert.deepEqual(
    plan.screenplay.beats.map(beat => beat.action),
    ["running", "general_action", "general_action"]
  );

  assert.deepEqual(
    plan.screenplay.beats.map(beat => beat.emotion),
    ["neutral", "happy", "afraid"]
  );
});

test("выбирает упомянутого персонажа", () => {
  const plan = createDirectorPlan({
    story: "Кузьма бежит по двору.",
    characters: [kuzma(), petrovich()]
  });

  assert.deepEqual(
    plan.scenes[0].characterIds,
    [plan.project.characterIds[0]]
  );

  assert.match(plan.scenes[0].shots[0].visualPrompt, /Кузьма/);
  assert.match(plan.scenes[0].shots[0].visualPrompt, /клетчатая кепка/);
});

test("использует всех персонажей, если никто не назван", () => {
  const plan = createDirectorPlan({
    story: "На ферме наступило тихое утро.",
    characters: [kuzma(), petrovich()]
  });

  assert.equal(plan.scenes[0].characterIds.length, 2);
  assert.match(plan.scenes[0].shots[0].visualPrompt, /Кузьма/);
  assert.match(plan.scenes[0].shots[0].visualPrompt, /Петрович/);
});

test("работает без списка персонажей и длительности", () => {
  const plan = createDirectorPlan({
    story: "На ферме начинается новый день."
  });

  assert.equal(plan.project.language, "ru");
  assert.deepEqual(plan.project.characterIds, []);
  assert.equal(plan.scenes[0].estimatedDurationSeconds, 4);
  assert.equal(plan.scenes[0].shots[0].durationSeconds, 4);
});

test("создаёт название из первого предложения", () => {
  const plan = createDirectorPlan({
    story: "Кузьма нашёл пирожок. Петрович его заметил."
  });

  assert.equal(plan.project.title, "Кузьма нашёл пирожок.");
  assert.equal(
    plan.screenplay.logline,
    "Кузьма нашёл пирожок. … Петрович его заметил."
  );
});

test("отклоняет пустой или некорректный сюжет", () => {
  for (const story of ["", "   ", null, 123]) {
    assert.throws(() => createDirectorPlan({ story }), TypeError);
  }

  assert.throws(() => createDirectorPlan(null), TypeError);
  assert.throws(() => createDirectorPlan([]), TypeError);

  assert.throws(
    () => createDirectorPlan({ story: "x".repeat(20001) }),
    RangeError
  );
});

test("отклоняет некорректных персонажей и длительность", () => {
  assert.throws(() => createDirectorPlan({
    story: "Сюжет.",
    characters: {}
  }), TypeError);

  assert.throws(() => createDirectorPlan({
    story: "Сюжет.",
    characters: [{ name: "Неполный персонаж" }]
  }));

  for (const targetDurationSeconds of [0, -1, NaN, Infinity]) {
    assert.throws(() => createDirectorPlan({
      story: "Одна сцена.",
      targetDurationSeconds
    }), TypeError);
  }
});

test("не запускает внешнюю генерацию", () => {
  const plan = createDirectorPlan({
    story: "Кузьма сидит у дома."
  });

  assert.ok(
    plan.directorNotes.some(note => note.includes("не запускалась"))
  );

  assert.ok(
    plan.scenes.every(scene => scene.status === "planned")
  );
});
