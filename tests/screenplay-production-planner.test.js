
import test from "node:test";
import assert from "node:assert/strict";

import {
  validateScene
} from "../core/engine-contracts.js";

import {
  SCREENPLAY_PRODUCTION_PLANNER_VERSION,
  ScreenplayProductionPlannerError,
  planScreenplayProduction
} from "../core/screenplay-production-planner.js";

function makeInput() {
  return {
    projectId: "project_test_001",

    selectedCharacterIds: [
      "petrovich",
      "kuzma"
    ],

    screenplay: {
      title: "Второй пирожок",

      characterIds: [
        "petrovich",
        "kuzma"
      ],

      scenes: [
        {
          title: "Пирожки на лавочке",
          description:
            "Петрович ест пирожок, а Кузьма пытается стащить второй.",

          characterIds: [
            "petrovich",
            "kuzma"
          ],

          durationSeconds: 20,

          environment: {
            location: "двор",
            timeOfDay: "день"
          },

          beats: [
            {
              id: "beat_001",
              description:
                "Петрович спокойно ест пирожок.",
              action:
                "Петрович откусывает пирожок.",
              characterIds: ["petrovich"],
              durationSeconds: 8,
              emotion: "спокойствие",
              camera: {
                framing: "medium",
                angle: "eye_level"
              },
              dialogue: []
            },
            {
              id: "beat_002",
              description:
                "Кузьма подкрадывается к Петровичу.",
              action:
                "Кузьма тянется ко второму пирожку.",
              characterIds: ["kuzma", "petrovich"],
              durationSeconds: 12,
              emotion: "хитрость",
              camera: {
                framing: "wide",
                movement: "tracking"
              },
              dialogue: []
            }
          ]
        }
      ]
    }
  };
}

test("exports the screenplay production planner API", () => {
  assert.equal(
    SCREENPLAY_PRODUCTION_PLANNER_VERSION,
    "1.0"
  );

  assert.equal(
    typeof ScreenplayProductionPlannerError,
    "function"
  );

  assert.equal(
    typeof planScreenplayProduction,
    "function"
  );
});

test("converts screenplay scenes and beats into engine scenes and shots", () => {
  const result = planScreenplayProduction(makeInput());

  assert.equal(result.projectId, "project_test_001");
  assert.equal(result.scenes.length, 1);
  assert.equal(result.scenes[0].shots.length, 2);

  assert.equal(result.summary.sceneCount, 1);
  assert.equal(result.summary.shotCount, 2);
  assert.equal(result.summary.totalDurationSeconds, 20);

  assert.equal(
    result.scenes[0].shots[0].sourceBeatId,
    "beat_001"
  );

  assert.equal(
    result.scenes[0].shots[1].sourceBeatId,
    "beat_002"
  );
});

test("creates scenes that pass engine contracts", () => {
  const result = planScreenplayProduction(makeInput());

  for (const scene of result.scenes) {
    assert.equal(validateScene(scene).valid, true);
  }
});

test("preserves selected character identities", () => {
  const input = makeInput();
  const result = planScreenplayProduction(input);

  assert.deepEqual(
    result.selectedCharacterIds,
    input.selectedCharacterIds
  );

  assert.deepEqual(
    result.scenes[0].characterIds,
    input.screenplay.scenes[0].characterIds
  );
});

test("rejects characters not selected for the project", () => {
  const input = makeInput();

  input.screenplay.characterIds.push("unknown_character");

  assert.throws(
    () => planScreenplayProduction(input),
    ScreenplayProductionPlannerError
  );
});

test("rejects a scene without beats", () => {
  const input = makeInput();

  input.screenplay.scenes[0].beats = [];

  assert.throws(
    () => planScreenplayProduction(input),
    ScreenplayProductionPlannerError
  );
});

test("rejects a beat that references a character outside its scene", () => {
  const input = makeInput();

  input.screenplay.scenes[0].beats[0].characterIds = [
    "unknown_character"
  ];

  assert.throws(
    () => planScreenplayProduction(input),
    ScreenplayProductionPlannerError
  );
});

test("rejects a beat without a description or action", () => {
  const input = makeInput();

  input.screenplay.scenes[0].beats[0].description = "";
  input.screenplay.scenes[0].beats[0].action = "";

  assert.throws(
    () => planScreenplayProduction(input),
    ScreenplayProductionPlannerError
  );
});

test("rejects non-positive shot durations", () => {
  const input = makeInput();

  input.screenplay.scenes[0].beats[0].durationSeconds = 0;

  assert.throws(
    () => planScreenplayProduction(input),
    ScreenplayProductionPlannerError
  );
});

test("fills missing camera settings with safe defaults", () => {
  const input = makeInput();

  delete input.screenplay.scenes[0].beats[0].camera;

  const result = planScreenplayProduction(input);
  const camera = result.scenes[0].shots[0].camera;

  assert.equal(camera.framing, "medium");
  assert.equal(camera.angle, "eye_level");
  assert.equal(camera.movement, "static");
  assert.equal(camera.focus, "main_action");
  assert.equal(
    camera.composition,
    "balanced_composition"
  );
});

test("does not claim to generate media", () => {
  const result = planScreenplayProduction(makeInput());

  assert.ok(
    result.productionNotes.some(note =>
      note.includes("не запускалась")
    )
  );
});


test("uses a beat-specific environment in the production shot", () => {
  const input = makeInput();
  input.screenplay.scenes[0].beats[0].environment = {
    location: "В сарае",
    timeOfDay: "день"
  };
  const result = planScreenplayProduction(input);
  const shot = result.scenes[0].shots[0];
  assert.deepEqual(shot.environment, { location: "В сарае", timeOfDay: "день" });
  assert.match(shot.visualPrompt, /"location":"В сарае"/u);
});
