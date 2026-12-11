
import test from "node:test";
import assert from "node:assert/strict";

import {
  createScreenplay,
  createSceneRecord,
  createBeat
} from "../core/screenplay-contracts.js";

import {
  planScreenplayShots,
  ShotPlannerError
} from "../core/screenplay-shot-planner.js";

import {
  validateScene
} from "../core/engine-contracts.js";

function makeScreenplay() {
  const characters = ["petrovich", "kuzma"];

  const beats = [
    createBeat({
      sequence: 1,
      type: "action",
      description: "Петрович сидит на лавочке и ест пирожок.",
      action: "Ест пирожок",
      characterIds: ["petrovich"],
      emotion: "happy",
      durationSeconds: 3,
      camera: {
        framing: "medium shot",
        angle: "eye level",
        movement: "slow push in",
        focus: "Petrovich",
        composition: "character centered"
      },
      dialogue: []
    }),

    createBeat({
      sequence: 2,
      type: "reaction",
      description: "Кузьма подкрадывается к пирожку.",
      action: "Пытается украсть пирожок",
      characterIds: ["kuzma", "petrovich"],
      emotion: "curious",
      dialogue: [
        {
          characterId: "kuzma",
          text: "Никто не видит?"
        }
      ]
    })
  ];

  const scene = createSceneRecord({
    sequence: 1,
    title: "Пирожки на лавочке",
    description: "Петрович отдыхает в саду, а Кузьма хочет стащить пирожок.",
    characterIds: characters,
    durationSeconds: 8,
    beats,
    environment: {
      location: "garden",
      time: "day",
      weather: "sunny"
    },
    continuity: []
  });

  return createScreenplay({
    projectId: "project_test",
    title: "Пирожки",
    language: "ru",
    logline: "Кузьма пытается украсть пирожок у Петровича.",
    characterIds: characters,
    scenes: [scene]
  });
}

test("creates production scenes and shots from screenplay", () => {
  const result = planScreenplayShots(makeScreenplay());

  assert.equal(result.scenes.length, 1);
  assert.equal(result.scenes[0].shots.length, 2);
  assert.equal(result.summary.sceneCount, 1);
  assert.equal(result.summary.shotCount, 2);
});

test("production scenes pass engine contract validation", () => {
  const result = planScreenplayShots(makeScreenplay());

  for (const scene of result.scenes) {
    const validation = validateScene(scene);

    assert.equal(
      validation.valid,
      true,
      validation.errors.join("; ")
    );
  }
});

test("preserves all five camera fields", () => {
  const result = planScreenplayShots(makeScreenplay());
  const camera = result.scenes[0].shots[0].camera;

  assert.deepEqual(camera, {
    framing: "medium shot",
    angle: "eye level",
    movement: "slow push in",
    focus: "Petrovich",
    composition: "character centered"
  });
});

test("fills missing camera settings with defaults", () => {
  const result = planScreenplayShots(makeScreenplay());
  const camera = result.scenes[0].shots[1].camera;

  assert.equal(typeof camera.framing, "string");
  assert.equal(typeof camera.angle, "string");
  assert.equal(typeof camera.movement, "string");
  assert.equal(typeof camera.focus, "string");
  assert.equal(typeof camera.composition, "string");
});

test("preserves dialogue, emotion and character IDs", () => {
  const result = planScreenplayShots(makeScreenplay());
  const shot = result.scenes[0].shots[1];

  assert.deepEqual(shot.characterIds, [
    "kuzma",
    "petrovich"
  ]);

  assert.equal(shot.emotion, "curious");
  assert.equal(shot.dialogue.length, 1);
  assert.equal(shot.dialogue[0].characterId, "kuzma");
  assert.equal(shot.dialogue[0].text, "Никто не видит?");
});

test("preserves source scene and beat references", () => {
  const screenplay = makeScreenplay();
  const result = planScreenplayShots(screenplay);

  assert.equal(
    result.scenes[0].sourceScreenplaySceneId,
    screenplay.scenes[0].id
  );

  assert.equal(
    result.scenes[0].shots[0].sourceBeatId,
    screenplay.scenes[0].beats[0].id
  );
});

test("uses explicit beat duration and distributes remaining duration", () => {
  const result = planScreenplayShots(makeScreenplay());
  const shots = result.scenes[0].shots;

  assert.equal(shots[0].durationSeconds, 3);
  assert.equal(shots[1].durationSeconds, 5);
  assert.equal(result.summary.estimatedDurationSeconds, 8);
});

test("creates a valid production scene with no beats", () => {
  const screenplay = createScreenplay({
    projectId: "project_empty",
    title: "Пустая сцена",
    language: "ru",
    logline: "Сцена без отдельных действий.",
    characterIds: [],
    scenes: [
      createSceneRecord({
        sequence: 1,
        title: "Пейзаж",
        description: "Сад без персонажей.",
        characterIds: [],
        durationSeconds: 5,
        beats: [],
        environment: { location: "garden" },
        continuity: []
      })
    ]
  });

  const result = planScreenplayShots(screenplay);

  assert.equal(result.scenes.length, 1);
  assert.equal(result.scenes[0].shots.length, 0);
  assert.equal(
    validateScene(result.scenes[0]).valid,
    true
  );
});

test("allows overriding project ID", () => {
  const result = planScreenplayShots(
    makeScreenplay(),
    { projectId: "project_override" }
  );

  assert.equal(result.projectId, "project_override");
  assert.equal(
    result.scenes[0].projectId,
    "project_override"
  );
});

test("rejects invalid screenplay", () => {
  assert.throws(
    () => planScreenplayShots({}),
    ShotPlannerError
  );
});

test("rejects invalid options", () => {
  assert.throws(
    () => planScreenplayShots(makeScreenplay(), null),
    ShotPlannerError
  );
});
