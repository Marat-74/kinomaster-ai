
import test from "node:test";
import assert from "node:assert/strict";

import {
  StoryDirectorError,
  buildDirectorPrompt,
  createStructuredScreenplay
} from "../core/story-director.js";

function makeInput() {
  return {
    story:
      "Петрович сидит на лавочке и ест пирожок. " +
      "Кузьма подкрадывается и пытается стащить второй. " +
      "Петрович замечает его и сердито оборачивается. " +
      "Кузьма убегает.",
    language: "ru",
    targetDurationSeconds: 30,
    characters: [
      {
        id: "petrovich",
        name: "Петрович",
        visualIdentity: {
          appearanceDescription: "Крепкий мужчина с густыми усами",
          faceDescription: "Круглое лицо, густые усы",
          clothing: ["клетчатая рубашка", "тёмные брюки"],
          distinctiveFeatures: ["густые усы"]
        },
        personality: {
          characterDescription: "Добрый, хитроватый мужчина",
          behavior: "Любит пирожки и шутки",
          speakingStyle: "Разговорный"
        }
      },
      {
        id: "kuzma",
        name: "Кузьма",
        visualIdentity: {
          appearanceDescription: "Белый антропоморфный гусёнок",
          clothing: ["коричневый жилет", "клетчатая кепка"],
          distinctiveFeatures: ["оранжевый клюв"]
        },
        personality: {
          characterDescription: "Озорной гусёнок",
          behavior: "Любит пирожки",
          speakingStyle: "Весёлый"
        }
      }
    ]
  };
}

function makeInterpretation() {
  return {
    title: "Второй пирожок",
    logline: "Кузьма пытается стащить пирожок у Петровича.",

    storyAnalysis: {
      premise: "Комическая история о пирожке.",
      protagonistIds: ["kuzma"],
      goals: [
        {
          characterId: "kuzma",
          goal: "Забрать второй пирожок",
          motivation: "Кузьма хочет полакомиться."
        }
      ],
      conflict: "Петрович замечает попытку Кузьмы.",
      turningPoints: [
        "Петрович замечает Кузьму.",
        "Кузьма убегает."
      ],
      ending: "Кузьма убегает от Петровича."
    },

    scenes: [
      {
        title: "Пирожки на лавочке",
        description:
          "Петрович ест пирожок, а Кузьма подкрадывается.",

        characterIds: ["petrovich", "kuzma"],
        durationSeconds: 15,

        environment: {
          location: "двор",
          timeOfDay: "день",
          atmosphere: "комическая"
        },

        beats: [
          {
            type: "action",
            description:
              "Петрович сидит на лавочке и ест пирожок. Кузьма осторожно подкрадывается.",

            characterIds: ["petrovich", "kuzma"],
            action:
              "Кузьма пытается незаметно забрать второй пирожок.",
            emotion: "curious",
            durationSeconds: 7,

            dialogue: [],

            environment: {
              objects: ["лавочка", "два пирожка"]
            },

            camera: {
              framing: "wide",
              angle: "eye_level",
              movement: "tracking",
              focus: "kuzma",
              composition: "petrovich_left_kuzma_right"
            }
          },

          {
            type: "reaction",
            description:
              "Петрович замечает Кузьму и сердито оборачивается. Кузьма убегает.",

            characterIds: ["petrovich", "kuzma"],
            action:
              "Петрович резко оборачивается, Кузьма убегает.",
            emotion: "angry",
            durationSeconds: 8,

            dialogue: [
              {
                characterId: "petrovich",
                text: "А ну, стоять!",
                emotion: "angry",
                delivery: "сердито"
              }
            ],

            camera: {
              framing: "medium_close_up",
              angle: "eye_level",
              movement: "pan",
              focus: "petrovich",
              composition: "face_emphasis"
            }
          }
        ],

        continuity: [
          {
            type: "object_state",
            description: "Второй пирожок остаётся на лавочке.",
            value: "лежит на лавочке"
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

function createResult(interpretation = makeInterpretation()) {
  return createStructuredScreenplay(makeInput(), interpretation);
}

test("preserves all five camera fields in screenplay beats", () => {
  const result = createResult();
  const beats = result.screenplay.scenes[0].beats;

  assert.deepEqual(beats[0].camera, {
    framing: "wide",
    angle: "eye_level",
    movement: "tracking",
    focus: "kuzma",
    composition: "petrovich_left_kuzma_right"
  });

  assert.deepEqual(beats[1].camera, {
    framing: "medium_close_up",
    angle: "eye_level",
    movement: "pan",
    focus: "petrovich",
    composition: "face_emphasis"
  });
});

test("uses default camera values when camera is missing", () => {
  const interpretation = makeInterpretation();

  delete interpretation.scenes[0].beats[0].camera;

  const result = createResult(interpretation);
  const camera = result.screenplay.scenes[0].beats[0].camera;

  assert.deepEqual(camera, {
    framing: "medium",
    angle: "eye_level",
    movement: "static",
    focus: "main_action",
    composition: "balanced_composition"
  });
});

test("fills only missing camera fields with defaults", () => {
  const interpretation = makeInterpretation();

  interpretation.scenes[0].beats[0].camera = {
    framing: "close_up",
    movement: "dolly",
    focus: "petrovich"
  };

  const result = createResult(interpretation);
  const camera = result.screenplay.scenes[0].beats[0].camera;

  assert.deepEqual(camera, {
    framing: "close_up",
    angle: "eye_level",
    movement: "dolly",
    focus: "petrovich",
    composition: "balanced_composition"
  });
});

test("preserves actions, emotions, duration and environment", () => {
  const result = createResult();
  const beat = result.screenplay.scenes[0].beats[0];

  assert.equal(
    beat.action,
    "Кузьма пытается незаметно забрать второй пирожок."
  );

  assert.equal(beat.emotion, "curious");
  assert.equal(beat.durationSeconds, 7);

  assert.deepEqual(beat.environment, {
    objects: ["лавочка", "два пирожка"]
  });
});

test("preserves dialogue and speaker identity", () => {
  const result = createResult();
  const beat = result.screenplay.scenes[0].beats[1];

  assert.equal(beat.dialogue.length, 1);
  assert.equal(beat.dialogue[0].characterId, "petrovich");
  assert.equal(beat.dialogue[0].text, "А ну, стоять!");
  assert.equal(beat.dialogue[0].emotion, "angry");
  assert.equal(beat.dialogue[0].delivery, "сердито");
});

test("preserves scene continuity and transition", () => {
  const result = createResult();
  const scene = result.screenplay.scenes[0];

  assert.equal(scene.continuity.length, 1);
  assert.equal(
    scene.continuity[0].value,
    "лежит на лавочке"
  );

  assert.deepEqual(scene.transition, {
    type: "end",
    description: "Завершение комической сцены."
  });
});

test("rejects a camera value that is not an object", () => {
  const interpretation = makeInterpretation();

  interpretation.scenes[0].beats[0].camera = "wide";

  assert.throws(
    () => createResult(interpretation),
    error =>
      error instanceof StoryDirectorError
      && /camera must be an object/.test(error.message)
  );
});

test("rejects invalid camera field types", () => {
  const interpretation = makeInterpretation();

  interpretation.scenes[0].beats[0].camera.framing = 123;

  assert.throws(
    () => createResult(interpretation),
    error =>
      error instanceof StoryDirectorError
      && /camera.framing must be a string/.test(error.message)
  );
});

test("rejects unknown character IDs", () => {
  const interpretation = makeInterpretation();

  interpretation.scenes[0].beats[0].characterIds.push(
    "unknown_character"
  );

  assert.throws(
    () => createResult(interpretation),
    error =>
      error instanceof StoryDirectorError
      && /unknown character ID/.test(error.message)
  );
});

test("director prompt requires complete camera instructions", () => {
  const prompt = buildDirectorPrompt(makeInput());

  assert.match(prompt.system, /framing, angle, movement, focus, composition/);
  assert.match(prompt.system, /постановку камеры/);

  const camera = prompt.responseFormat.scenes[0].beats[0].camera;

  assert.deepEqual(
    Object.keys(camera),
    ["framing", "angle", "movement", "focus", "composition"]
  );
});
