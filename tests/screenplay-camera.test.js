
import test from "node:test";
import assert from "node:assert/strict";

import {
  createBeat,
  createScreenplay,
  validateScreenplay
} from "../core/screenplay-contracts.js";

const camera = {
  framing: "средний план",
  angle: "на уровне глаз",
  movement: "плавное приближение",
  focus: "Петрович и Кузьма",
  composition: "оба персонажа в кадре"
};

function makeBeat(overrides = {}) {
  return createBeat({
    sequence: 1,
    type: "action",
    description: "Петрович ест пирожок, Кузьма подкрадывается.",
    characterIds: ["petrovich", "kuzma"],
    dialogue: [],
    durationSeconds: 5,
    camera,
    ...overrides
  });
}

function makeScreenplay(beat) {
  return createScreenplay({
    projectId: "petrovich-kuzma-test",
    title: "Второй пирожок",
    language: "ru",
    logline: "Кузьма пытается украсть пирожок.",
    characterIds: ["petrovich", "kuzma"],
    scenes: [{
      id: "scene_1",
      sequence: 1,
      title: "У лавочки",
      description: "Петрович ест пирожок.",
      characterIds: ["petrovich", "kuzma"],
      durationSeconds: 5,
      beats: [beat],
      environment: {
        location: "двор",
        timeOfDay: "день"
      },
      continuity: []
    }]
  });
}

test("createBeat preserves all camera directions", () => {
  const beat = makeBeat();

  assert.deepEqual(beat.camera, camera);
});

test("camera data is copied and detached from the input", () => {
  const original = structuredClone(camera);
  const beat = makeBeat();

  beat.camera.movement = "изменённое движение";

  assert.deepEqual(camera, original);
  assert.notDeepEqual(beat.camera, camera);
});

test("screenplay validation accepts camera directions", () => {
  const screenplay = makeScreenplay(makeBeat());
  const result = validateScreenplay(screenplay);

  assert.equal(result.valid, true);
  assert.deepEqual(
    screenplay.scenes[0].beats[0].camera,
    camera
  );
});

test("screenplay validation accepts beats without camera", () => {
  const beat = makeBeat();
  delete beat.camera;

  const screenplay = makeScreenplay(beat);
  const result = validateScreenplay(screenplay);

  assert.equal(result.valid, true);
});

test("screenplay validation rejects invalid camera fields", () => {
  const beat = makeBeat({
    camera: {
      framing: 123,
      angle: "на уровне глаз"
    }
  });

  const screenplay = makeScreenplay(beat);
  const result = validateScreenplay(screenplay);

  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(error =>
      error.includes("camera.framing must be a string")
    )
  );
});

test("camera supports all five production directions", () => {
  const beat = makeBeat();

  for (const field of [
    "framing",
    "angle",
    "movement",
    "focus",
    "composition"
  ]) {
    assert.equal(typeof beat.camera[field], "string");
    assert.ok(beat.camera[field].length > 0);
  }
});
