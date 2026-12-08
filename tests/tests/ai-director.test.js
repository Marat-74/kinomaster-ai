
import test from "node:test";
import assert from "node:assert/strict";

import {
  createDirectorRequest,
  validateDirectorRequest,
  validateDirectorDraft,
  createDirectorPlan,
  runDirector,
  DirectorValidationError
} from "../core/ai-director.js";

import { createCharacter } from "../core/engine-contracts.js";

const petrovich = createCharacter({
  name: "Петрович",
  visualIdentity: {
    appearanceDescription: "Крепкий мужчина средних лет",
    bodyType: "Крепкое телосложение",
    faceDescription: "Круглое лицо, густые усы",
    clothing: ["клетчатая рубашка", "тёмные брюки"],
    colors: ["коричневый", "тёмный"],
    distinctiveFeatures: ["густые усы"],
    visualStyle: "семейный 3D мультфильм"
  },
  personality: {
    characterDescription: "Добродушный, хитрый",
    behavior: "Любит шутить и поесть",
    speakingStyle: "Разговорный",
    emotionalTraits: ["добрый", "хитрый"]
  }
});

const kuzma = createCharacter({
  name: "Кузьма",
  visualIdentity: {
    appearanceDescription: "Белый антропоморфный гусёнок",
    bodyType: "Небольшой",
    faceDescription: "Гусиный клюв",
    clothing: ["коричневый жилет", "клетчатая кепка"],
    colors: ["белый", "коричневый"],
    distinctiveFeatures: ["клетчатая кепка"],
    visualStyle: "семейный 3D мультфильм"
  }
});

const request = createDirectorRequest({
  projectId: "project_test_1",
  originalPrompt:
    "Петрович сидит на лавочке и ест пирожок. Кузьма пытается украсть второй пирожок. Петрович замечает его, сердится, а Кузьма убегает.",
  language: "ru",
  characters: [
    {
      character: petrovich,
      origin: "photo_human",
      referenceAssetIds: ["petrovich_stylized_reference"]
    },
    {
      character: kuzma,
      origin: "text_created",
      referenceAssetIds: ["kuzma_reference"]
    }
  ],
  preferences: {
    visualStyle: "семейный 3D мультфильм",
    aspectRatio: "9:16",
    targetDurationSeconds: 60
  }
});

const draft = {
  title: "Пирожок для Кузьмы",
  summary: "Кузьма пытается украсть пирожок у Петровича, но попадается.",
  scenes: [
    {
      description: "Петрович отдыхает на лавочке и ест пирожок.",
      location: "Двор у дома",
      participatingCharacterIds: [petrovich.id, kuzma.id],
      estimatedDurationSeconds: 10,
      environment: {
        timeOfDay: "день",
        atmosphere: "спокойная деревенская обстановка"
      },
      actions: [
        {
          characterId: petrovich.id,
          description: "Сидит на лавочке и ест пирожок",
          startTime: 0,
          durationSeconds: 8,
          intensity: 0.3,
          interactionTargets: []
        }
      ],
      dialogue: [
        {
          characterId: petrovich.id,
          text: "Вот это пирожок!",
          emotion: "happy"
        }
      ],
      emotionalContext: {
        petrovich: "довольный",
        kuzma: "любопытный"
      },
      shots: [
        {
          shotDescription: "Общий план двора и лавочки",
          camera: {
            framing: "общий план",
            angle: "на уровне глаз",
            movement: "плавное приближение",
            focus: "Петрович и лавочка",
            composition: "персонаж в центре кадра"
          },
          durationSeconds: 5,
          visualPrompt: "Петрович сидит на лавочке с пирожком"
        }
      ]
    }
  ]
};

test("request preserves the original story and selected characters", () => {
  assert.equal(validateDirectorRequest(request).valid, true);
  assert.equal(request.originalPrompt.includes("Кузьма"), true);
  assert.deepEqual(request.selectedCharacterIds, [petrovich.id, kuzma.id]);
});

test("photo-derived human character receives identity preservation policy", () => {
  const profile = request.characters.find(
    (item) => item.character.id === petrovich.id
  );

  assert.equal(profile.origin, "photo_human");
  assert.equal(profile.identityPolicy, "preserve_stylized_character");
  assert.equal(
    profile.stylizationStage,
    "character_creation_and_stylization"
  );
  assert.deepEqual(
    profile.referenceAssetIds,
    ["petrovich_stylized_reference"]
  );
});

test("valid director draft passes validation", () => {
  assert.equal(validateDirectorDraft(draft, request).valid, true);
});

test("plan creates engine scenes and screenplay", () => {
  const plan = createDirectorPlan({ request, draft });

  assert.equal(plan.status, "planned");
  assert.equal(plan.originalPrompt, request.originalPrompt);
  assert.equal(plan.projectId, "project_test_1");
  assert.equal(plan.scenes.length, 1);
  assert.equal(plan.screenplay.scenes.length, 1);

  const scene = plan.scenes[0];

  assert.equal(scene.projectId, "project_test_1");
  assert.deepEqual(scene.characterIds, [petrovich.id, kuzma.id]);
  assert.equal(scene.shots.length, 1);
  assert.equal(scene.shots[0].camera.movement, "плавное приближение");
});

test("visual prompt carries stable character identity", () => {
  const plan = createDirectorPlan({ request, draft });
  const prompt = plan.scenes[0].shots[0].visualPrompt;

  assert.ok(prompt.includes("густые усы"));
  assert.ok(prompt.includes("клетчатая рубашка"));
  assert.ok(prompt.includes("preserve"));
  assert.ok(prompt.includes("source photograph"));
});

test("unselected characters are rejected", () => {
  const broken = structuredClone(draft);
  broken.scenes[0].participatingCharacterIds.push("unknown_character");

  assert.equal(validateDirectorDraft(broken, request).valid, false);
  assert.throws(
    () => createDirectorPlan({ request, draft: broken }),
    DirectorValidationError
  );
});

test("incomplete camera instructions are rejected", () => {
  const broken = structuredClone(draft);
  delete broken.scenes[0].shots[0].camera.focus;

  assert.equal(validateDirectorDraft(broken, request).valid, false);
});

test("empty scene list is rejected", () => {
  const broken = { ...draft, scenes: [] };
  assert.equal(validateDirectorDraft(broken, request).valid, false);
});

test("dialogue from an unselected character is rejected", () => {
  const broken = structuredClone(draft);
  broken.scenes[0].dialogue.push({
    characterId: "unknown_character",
    text: "Привет!"
  });

  assert.equal(validateDirectorDraft(broken, request).valid, false);
});

test("planner adapter is called with a detached request", async () => {
  let received;

  const result = await runDirector(request, {
    planner: async (input) => {
      received = input;
      return structuredClone(draft);
    }
  });

  assert.notEqual(received, request);
  assert.equal(result.scenes.length, 1);
  assert.equal(result.originalPrompt, request.originalPrompt);
});

test("missing AI provider is reported honestly", async () => {
  await assert.rejects(
    () => runDirector(request),
    (error) =>
      error instanceof DirectorValidationError &&
      error.code === "DIRECTOR_PLANNER_NOT_CONFIGURED"
  );
});

test("invalid request is rejected", () => {
  const broken = {
    ...request,
    selectedCharacterIds: ["unknown_character"]
  };

  assert.equal(validateDirectorRequest(broken).valid, false);
});
