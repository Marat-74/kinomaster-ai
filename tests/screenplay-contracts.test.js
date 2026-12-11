
import test from "node:test";
import assert from "node:assert/strict";

import {
  SCREENPLAY_SCHEMA_VERSION,
  BEAT_TYPES,
  EMOTIONS,
  ScreenplayValidationError,
  validateScreenplay,
  assertScreenplay,
  createScreenplay,
  createSceneRecord,
  createBeat,
  createContinuityRecord
} from "../core/screenplay-contracts.js";

function makeValidScreenplay() {
  const beat = createBeat({
    sequence: 1,
    type: "dialogue",
    description: "Кузьма рассказывает о пирожках",
    characterIds: ["kuzma"],
    dialogue: [
      {
        characterId: "kuzma",
        text: "Я нашёл пирожки!",
        emotion: "happy",
        delivery: "радостно"
      }
    ],
    emotion: "happy"
  });

  const scene = createSceneRecord({
    sequence: 1,
    title: "Утро на ферме",
    description: "Кузьма находит пирожки во дворе",
    characterIds: ["kuzma"],
    durationSeconds: 8,
    beats: [beat],
    environment: {
      location: "ферма",
      timeOfDay: "утро"
    },
    continuity: [
      createContinuityRecord({
        type: "character_position",
        description: "Кузьма стоит возле дома",
        characterId: "kuzma",
        value: "возле дома"
      })
    ]
  });

  return createScreenplay({
    projectId: "project_1",
    title: "Пирожки Кузьмы",
    language: "ru",
    logline: "Кузьма находит пирожки и радуется.",
    characterIds: ["kuzma"],
    scenes: [scene],
    targetDurationSeconds: 8
  });
}

test("экспортирует версию схемы и допустимые значения", () => {
  assert.equal(SCREENPLAY_SCHEMA_VERSION, "1.0");
  assert.ok(BEAT_TYPES.includes("action"));
  assert.ok(BEAT_TYPES.includes("dialogue"));
  assert.ok(EMOTIONS.includes("happy"));
  assert.ok(EMOTIONS.includes("afraid"));
});

test("создаёт корректный сценарий", () => {
  const screenplay = makeValidScreenplay();

  assert.equal(validateScreenplay(screenplay).valid, true);
  assert.equal(screenplay.schemaVersion, SCREENPLAY_SCHEMA_VERSION);
  assert.equal(screenplay.title, "Пирожки Кузьмы");
  assert.equal(screenplay.language, "ru");
  assert.equal(screenplay.scenes.length, 1);
  assert.equal(screenplay.scenes[0].beats.length, 1);
});

test("создаёт уникальные идентификаторы", () => {
  const first = makeValidScreenplay();
  const second = makeValidScreenplay();

  assert.notEqual(first.id, second.id);
  assert.notEqual(first.scenes[0].id, second.scenes[0].id);
  assert.notEqual(
    first.scenes[0].beats[0].id,
    second.scenes[0].beats[0].id
  );
});

test("создаёт сценарий с русским языком по умолчанию", () => {
  const screenplay = createScreenplay({
    projectId: "project_2",
    title: "Новая история",
    logline: "Короткое описание истории."
  });

  assert.equal(screenplay.language, "ru");
  assert.deepEqual(screenplay.characterIds, []);
  assert.deepEqual(screenplay.scenes, []);
});

test("создаёт сцену с окружением и сюжетными beats", () => {
  const scene = createSceneRecord({
    sequence: 1,
    title: "Двор",
    description: "Герои встречаются во дворе",
    durationSeconds: 5,
    characterIds: ["petrovich"],
    environment: { location: "двор" }
  });

  assert.ok(scene.id);
  assert.equal(scene.sequence, 1);
  assert.equal(scene.environment.location, "двор");
  assert.deepEqual(scene.beats, []);
});

test("создаёт сюжетный beat с действием и эмоцией", () => {
  const beat = createBeat({
    sequence: 1,
    type: "action",
    description: "Кузьма бежит к дому",
    characterIds: ["kuzma"],
    action: "running",
    emotion: "happy",
    durationSeconds: 3
  });

  assert.ok(beat.id);
  assert.equal(beat.type, "action");
  assert.equal(beat.action, "running");
  assert.equal(beat.emotion, "happy");
  assert.equal(beat.durationSeconds, 3);
});

test("создаёт запись непрерывности между сценами", () => {
  const record = createContinuityRecord({
    type: "character_appearance",
    description: "Одежда Кузьмы не меняется",
    characterId: "kuzma",
    value: "коричневый жилет и клетчатая кепка"
  });

  assert.equal(record.type, "character_appearance");
  assert.equal(record.characterId, "kuzma");
  assert.match(record.value, /жилет/);
});

test("отклоняет сценарий без обязательных полей", () => {
  const result = validateScreenplay({
    id: "bad",
    schemaVersion: SCREENPLAY_SCHEMA_VERSION
  });

  assert.equal(result.valid, false);
  assert.ok(result.errors.length > 0);

  assert.throws(
    () => assertScreenplay({
      id: "bad",
      schemaVersion: SCREENPLAY_SCHEMA_VERSION
    }),
    ScreenplayValidationError
  );
});

test("отклоняет неподдерживаемый тип сюжетного beat", () => {
  const screenplay = makeValidScreenplay();
  screenplay.scenes[0].beats[0].type = "unknown";

  const result = validateScreenplay(screenplay);

  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("type")));
});

test("отклоняет неподдерживаемую эмоцию", () => {
  const screenplay = makeValidScreenplay();
  screenplay.scenes[0].beats[0].emotion = "super_happy";

  const result = validateScreenplay(screenplay);

  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("emotion")));
});

test("проверяет обязательные поля реплики", () => {
  const screenplay = makeValidScreenplay();

  screenplay.scenes[0].beats[0].dialogue = [
    {
      characterId: "",
      text: ""
    }
  ];

  const result = validateScreenplay(screenplay);

  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("characterId")));
  assert.ok(result.errors.some(error => error.includes("text")));
});

test("отклоняет повторяющиеся идентификаторы сцен", () => {
  const screenplay = makeValidScreenplay();
  const secondScene = structuredClone(screenplay.scenes[0]);

  secondScene.sequence = 2;
  screenplay.scenes.push(secondScene);

  const result = validateScreenplay(screenplay);

  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("duplicated")));
});

test("проверяет положительную длительность сцены", () => {
  const screenplay = makeValidScreenplay();
  screenplay.scenes[0].durationSeconds = 0;

  const result = validateScreenplay(screenplay);

  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("durationSeconds")));
});

test("отклоняет циклические ссылки", () => {
  const screenplay = makeValidScreenplay();
  screenplay.metadata.self = screenplay;

  const result = validateScreenplay(screenplay);

  assert.equal(result.valid, false);
  assert.ok(result.errors.some(error => error.includes("circular")));
});

test("не изменяет исходные данные при создании сценария", () => {
  const input = {
    projectId: "project_3",
    title: "Проверка копирования",
    logline: "Проверяем независимость данных.",
    characterIds: ["kuzma"],
    scenes: []
  };

  const screenplay = createScreenplay(input);

  screenplay.characterIds.push("petrovich");

  assert.deepEqual(input.characterIds, ["kuzma"]);
});
