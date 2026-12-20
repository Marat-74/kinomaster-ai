
import test from "node:test";
import assert from "node:assert/strict";

import { createCharacter } from "../core/engine-contracts.js";
import { analyzeStoryMeaning } from "../core/story-semantic-analyzer.js";

import {
  LIBRARY_DRIVEN_DIRECTOR_VERSION,
  LibraryDrivenDirectorError,
  buildLibraryDrivenDirectorPrompt,
  directLibraryStory
} from "../core/library-driven-director.js";

function makePetrovich() {
  return createCharacter({
    name: "Петрович",
    visualIdentity: {
      appearanceDescription: "Крепкий мужчина с густыми усами",
      bodyType: "Крепкий",
      faceDescription: "Круглое лицо, густые усы",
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
    },
    preferredVoice: "male_russian",
    preferredLanguage: "ru",
    negativeVisualConstraints: ["не менять усы"],
    promptProfile: {
      visualPrompt: "Сохранять внешность Петровича",
      motionPrompt: "Естественные движения человека",
      voicePrompt: "Мужской русский голос"
    }
  });
}

function makeKuzma() {
  return createCharacter({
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
    },
    preferredVoice: "young_male_russian",
    preferredLanguage: "ru"
  });
}

function makeInput() {
  const petrovich = makePetrovich();
  const kuzma = makeKuzma();

  return {
    story:
      "Петрович сидит на лавочке и ест пирожок. " +
      "Кузьма подкрадывается и пытается стащить второй. " +
      "Петрович замечает Кузьму и сердито оборачивается. " +
      "Кузьма убегает.",

    language: "ru",
    targetDurationSeconds: 30,
    visualStyle: "мультяшный 3D",
    aspectRatio: "9:16",

    characters: [petrovich, kuzma],

    selectedCharacterIds: [
      petrovich.id,
      kuzma.id
    ],

    productionPreferences: {
      voiceLanguage: "ru"
    }
  };
}

function makeInterpretation(input) {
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
          "Петрович ест пирожок, а Кузьма подкрадывается к нему.",

        characterIds: [petrovich.id, kuzma.id],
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

            characterIds: [petrovich.id, kuzma.id],
            action: "Кузьма пытается незаметно забрать второй пирожок.",
            emotion: "curious",
            durationSeconds: 7,
            dialogue: []
          },
          {
            type: "reaction",
            description:
              "Петрович замечает Кузьму и сердито оборачивается. Кузьма убегает.",

            characterIds: [petrovich.id, kuzma.id],
            action: "Петрович оборачивается, Кузьма убегает.",
            emotion: "surprised",
            durationSeconds: 8,
            dialogue: []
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

test("exports the library-driven director API", () => {
  assert.equal(LIBRARY_DRIVEN_DIRECTOR_VERSION, "1.9");
  assert.equal(typeof LibraryDrivenDirectorError, "function");
  assert.equal(typeof buildLibraryDrivenDirectorPrompt, "function");
  assert.equal(typeof directLibraryStory, "function");
});

test("passes the complete story and selected character passports", () => {
  const input = makeInput();
  const prompt = buildLibraryDrivenDirectorPrompt(input);

  assert.match(prompt.user, /Петрович сидит на лавочке/);
  assert.match(prompt.user, /густыми усами/);
  assert.match(prompt.user, /коричневый жилет/);
  assert.match(prompt.user, /male_russian/);
  assert.match(prompt.user, /young_male_russian/);
  assert.match(prompt.user, /Сохранять внешность Петровича/);

  assert.deepEqual(
    prompt.bundle.selectedCharacterIds,
    input.selectedCharacterIds
  );
});

test("keeps visual reference assets in the production bundle but out of model context", () => {
  const input = makeInput();
  input.characters[0].additionalReferences = [
    { url: "https://private.example/reference-photo.jpg", label: "reference photo" }
  ];
  input.characters[0].referenceAssets = [
    { assetUrl: "https://private.example/asset.bin", assetData: "binary-placeholder" }
  ];

  const prompt = buildLibraryDrivenDirectorPrompt(input);
  const payload = JSON.parse(prompt.user);

  assert.match(prompt.user, /густыми усами/);
  assert.ok(payload.characterContext.identityRules.length > 0);
  assert.equal(payload.characterContext.characters[0].name, "Петрович");
  assert.doesNotMatch(prompt.user, /private\.example|reference-photo|asset\.bin|binary-placeholder/);
  assert.equal(prompt.bundle.characterContext.characters[0].additionalReferences.length, 1);
  assert.equal(prompt.bundle.characterContext.characters[0].referenceAssets.length, 1);
});

test("passes only explicitly selected characters", () => {
  const input = makeInput();

  input.selectedCharacterIds = [
    input.characters[1].id
  ];

  const prompt = buildLibraryDrivenDirectorPrompt(input);

  assert.equal(
    prompt.bundle.characterContext.characters.length,
    1
  );

  assert.equal(
    prompt.bundle.characterContext.characters[0].name,
    "Кузьма"
  );

  assert.doesNotMatch(
    prompt.user,
    /густыми усами/
  );
});

test("adds contextual Russian language intelligence without closing the vocabulary", () => {
  const input = makeInput();
  input.story = "Кузьма решил дать дёру, но Петрович заметил его. «Ну ты даёшь!» — крикнул Петрович.";
  const prompt = buildLibraryDrivenDirectorPrompt(input);

  assert.ok(prompt.languageContext);
  assert.equal(prompt.languageContext.language, "ru");
  assert.ok(prompt.languageContext.contextualExpressions.some(item => item.id === "departure_run_01"));
  assert.ok(prompt.languageContext.contextualExpressions.some(item => item.id === "reaction_surprise_01"));
  assert.match(prompt.system, /незнакомые слова композиционно и контекстно/);
  assert.match(prompt.user, /languageContext/);
});

test("includes universal directing requirements", () => {
  const prompt = buildLibraryDrivenDirectorPrompt(makeInput());

  assert.match(prompt.system, /действующего персонажа/);
  assert.match(prompt.system, /причины событий/);
  assert.match(prompt.system, /которых нет среди выбранных ID/);
  assert.match(prompt.system, /костей, суставов/);
});

test("uses the story itself as the Russian event source without a duplicate checklist", () => {
  const prompt = buildLibraryDrivenDirectorPrompt(makeInput());
  const payload = JSON.parse(prompt.user);
  assert.equal(payload.sourceEventChecklist, undefined);
  assert.match(payload.story, /Петрович сидит на лавочке/);
  assert.match(prompt.system, /полный реестр исходных событий/);
  assert.match(prompt.system, /каждое событие в конкретный beat/);
  assert.match(prompt.system, /Финальную сцену разбирай особенно внимательно/);
});

test("retries when small actions and visual details are missing", async () => {
  const input = makeInput();
  input.story = "Петрович сидит на лавочке и ест пирожок. Кузьма прячется за большой бочкой. Петрович обнаруживает тайник за мешком. Кузьма моргает и прячет пирожок за спину.";
  let calls = 0;

  const result = await directLibraryStory(input, async () => {
    calls++;
    const interpretation = makeInterpretation(input);
    if (calls > 1) {
      const restored = "Кузьма прячется за большой бочкой. Петрович обнаруживает тайник за мешком. Кузьма моргает и прячет пирожок за спину.";
      interpretation.scenes[0].description += " " + restored;
      interpretation.scenes[0].beats[0].description += " " + restored;
      interpretation.scenes[0].beats[0].action += " " + restored;
    }
    return interpretation;
  });

  assert.equal(calls, 2);
  assert.match(result.screenplay.scenes[0].description, /большой бочкой/);
  assert.match(result.screenplay.scenes[0].description, /тайник за мешком/);
  assert.match(result.screenplay.scenes[0].description, /моргает и прячет пирожок за спину/);
  assert.ok(result.directorNotes.some(note => note.includes("повторную генерацию")));
});

test("provides an ordered semantic source map to the director", () => {
  const input = makeInput();
  input.story = "Кузьма пугается, хватает пирожок и убегает.";
  const prompt = buildLibraryDrivenDirectorPrompt(input);
  const payload = JSON.parse(prompt.user);
  const events = prompt.sourceSemanticAnalysis.events;

  assert.equal(payload.sourceSemanticAnalysis, undefined);

  assert.ok(events.length >= 3);
  assert.ok(events.some(event => event.actions.some(action => action.id === "emotion.fear")));
  assert.ok(events.some(event => event.actions.some(action => action.id === "transfer.take")));
  assert.ok(events.some(event => event.actions.some(action => action.id === "movement.depart")));
  assert.match(prompt.system, /антонимом/);
  assert.match(prompt.system, /отрицания/);
});

test("directLibraryStory sends the bundle to the interpreter", async () => {
  const input = makeInput();
  let received;

  const result = await directLibraryStory(
    input,
    async prompt => {
      received = prompt;
      return makeInterpretation(input);
    }
  );

  assert.ok(received.user.includes("Петрович"));
  assert.ok(received.user.includes("Кузьма"));

  assert.equal(result.screenplay.scenes.length, 1);

  assert.deepEqual(
    result.screenplay.characterIds,
    input.selectedCharacterIds
  );

  assert.ok(
    result.directorNotes.some(
      note => note.includes("Полные паспорта")
    )
  );
});

test("accepts JSON returned by the interpreter", async () => {
  const input = makeInput();

  const result = await directLibraryStory(
    input,
    async () => JSON.stringify(makeInterpretation(input))
  );

  assert.equal(
    result.screenplay.title,
    "Второй пирожок"
  );
});

test("rejects unknown characters in the screenplay", async () => {
  const input = makeInput();

  await assert.rejects(
    () => directLibraryStory(
      input,
      async () => {
        const interpretation = makeInterpretation(input);

        interpretation.scenes[0].characterIds.push(
          "unknown_character"
        );

        return interpretation;
      }
    ),

    error =>
      error instanceof LibraryDrivenDirectorError
      && /valid screenplay/.test(error.message)
  );
});

test("rejects malformed JSON from the interpreter", async () => {
  await assert.rejects(
    () => directLibraryStory(
      makeInput(),
      async () => "{broken json"
    ),

    error =>
      error instanceof LibraryDrivenDirectorError
      && /valid screenplay/.test(error.message)
  );
});


test("retries once when screenplay validation fails, then accepts the corrected JSON", async () => {
  const input = makeInput();
  let calls = 0;

  const result = await directLibraryStory(input, async () => {
    calls++;
    if (calls === 1) {
      const invalid = makeInterpretation(input);
      invalid.scenes[0].characterIds.push("unknown_character");
      return invalid;
    }
    return makeInterpretation(input);
  });

  assert.equal(calls, 2);
  assert.ok(result.directorNotes.some(note => note.includes("повторную генерацию")));
});

test("preserves a one-word visual reaction through the source-text fallback", async () => {
  const input = makeInput();
  input.story = "Кузьма чихает.";
  const result = await directLibraryStory(input, async () => makeInterpretation(input));
  assert.ok(result.screenplay.scenes.some(scene =>
    scene.beats.some(beat => /Кузьма чихает/u.test(beat.description || beat.action || ""))
  ));
  assert.ok(result.directorNotes.some(note => note.includes("резервный сценарий непосредственно по исходному тексту")));
});

test("rejects missing interpreter", async () => {
  await assert.rejects(
    () => directLibraryStory(makeInput()),

    LibraryDrivenDirectorError
  );
});

test("rejects a character selected outside the library", () => {
  const input = makeInput();

  input.selectedCharacterIds = ["missing_character"];

  assert.throws(
    () => buildLibraryDrivenDirectorPrompt(input)
  );
});

test("does not modify original character records", () => {
  const input = makeInput();
  const originalName = input.characters[0].name;
  const originalClothing = [
    ...input.characters[0].visualIdentity.clothing
  ];

  buildLibraryDrivenDirectorPrompt(input);

  assert.equal(input.characters[0].name, originalName);

  assert.deepEqual(
    input.characters[0].visualIdentity.clothing,
    originalClothing
  );
});



test("preserves character acting, Russian dialogue and camera direction in the screenplay", async () => {
  const input = makeInput();
  const [petrovich, kuzma] = input.characters;
  const interpretation = makeInterpretation(input);

  interpretation.scenes[0].beats[0].dialogue = [
    {
      characterId: petrovich.id,
      text: "Кузьма, я всё вижу!",
      emotion: "angry",
      delivery: "строго, но по-доброму"
    }
  ];
  interpretation.scenes[0].beats[0].camera = {
    framing: "close_up",
    angle: "eye_level",
    movement: "static",
    focus: "petrovich",
    composition: "Петрович и его реакция в центре кадра"
  };

  interpretation.scenes[0].beats[1].dialogue = [
    {
      characterId: kuzma.id,
      text: "Я только посмотреть хотел!",
      emotion: "surprised",
      delivery: "быстро и испуганно"
    }
  ];
  interpretation.scenes[0].beats[1].camera = {
    framing: "medium",
    angle: "eye_level",
    movement: "tracking",
    focus: "kuzma",
    composition: "Кузьма убегает вправо, Петрович остаётся на заднем плане"
  };

  const result = await directLibraryStory(
    input,
    async () => interpretation
  );

  const beats = result.screenplay.scenes[0].beats;

  assert.deepEqual(
    result.screenplay.characterIds,
    [petrovich.id, kuzma.id]
  );
  assert.equal(beats[0].dialogue[0].characterId, petrovich.id);
  assert.equal(beats[0].dialogue[0].text, "Кузьма, я всё вижу!");
  assert.equal(beats[0].camera.framing, "close_up");
  assert.equal(beats[0].camera.focus, "petrovich");
  assert.equal(beats[1].dialogue[0].characterId, kuzma.id);
  assert.equal(beats[1].dialogue[0].text, "Я только посмотреть хотел!");
  assert.equal(beats[1].camera.movement, "tracking");
  assert.equal(beats[1].camera.focus, "kuzma");
});


test("resolves the actor after a subordinate absence clause instead of assigning the mentioned absent character", async () => {
  const input = makeInput();
  input.story = [
    "Из-за угла дома появляется Кузьма.",
    "Он замечает пирог на столе, останавливается и оглядывается по сторонам.",
    "Убедившись, что Петровича рядом нет, Кузьма хитро улыбается."
  ].join(" ");
  const interpretation = makeInterpretation(input);
  const [petrovich, kuzma] = input.characters;
  interpretation.scenes[0].beats = [
    {
      type: "action",
      description: "Из-за угла дома появляется Кузьма.",
      action: "Кузьма появляется",
      characterIds: [kuzma.id],
      durationSeconds: 4,
      dialogue: []
    },
    {
      type: "action",
      description: "Он замечает пирог на столе, останавливается и оглядывается по сторонам.",
      action: "Он замечает пирог на столе, останавливается и оглядывается по сторонам.",
      characterIds: [kuzma.id],
      durationSeconds: 4,
      dialogue: []
    },
    {
      type: "action",
      description: "Убедившись, что Петровича рядом нет, Кузьма хитро улыбается.",
      action: "Убедившись, что Петровича рядом нет, Кузьма хитро улыбается.",
      characterIds: [petrovich.id],
      durationSeconds: 4,
      dialogue: []
    }
  ];
  const result = await directLibraryStory(input, async () => interpretation);
  const smile = result.screenplay.scenes.flatMap(scene => scene.beats)
    .find(beat => /Кузьма хитро улыбается/u.test(beat.description || beat.action || ""));
  assert.ok(smile);
  assert.deepEqual(smile.characterIds, [kuzma.id]);
});

test("uses the source title, fixes empty dialogue beats, and enforces the requested runtime", async () => {
  const input = makeInput();
  input.story = "Название: Гусь-беглец\n\nПетрович замечает Кузьму. Кузьма убегает.";
  input.targetDurationSeconds = 60;
  const interpretation = makeInterpretation(input);
  interpretation.title = "Gus'-беглец";
  interpretation.scenes[0].durationSeconds = 15;
  interpretation.scenes[0].beats[0].type = "dialogue";
  interpretation.scenes[0].beats[0].dialogue = [];
  interpretation.scenes[0].beats[1].camera = {
    framing: "medium",
    angle: "eye_level",
    movement: "static",
    focus: "main_action",
    composition: "balanced_composition"
  };

  const result = await directLibraryStory(input, async () => interpretation);
  const scene = result.screenplay.scenes[0];
  const sceneDuration = result.screenplay.scenes.reduce((sum, item) => sum + item.durationSeconds, 0);
  const beatDuration = scene.beats.reduce((sum, beat) => sum + beat.durationSeconds, 0);

  assert.equal(result.project.title, "Гусь-беглец");
  assert.equal(result.screenplay.title, "Гусь-беглец");
  assert.equal(result.screenplay.targetDurationSeconds, 60);
  assert.equal(sceneDuration, 60);
  assert.equal(beatDuration, 60);
  assert.equal(scene.beats[0].type, "action");
  assert.equal(scene.beats[1].camera.movement, "tracking");
});

test("asks the model to restore source events omitted from the first screenplay", async () => {
  const input = makeInput();
  input.story = "Петрович сидит на лавочке. Кузьма прячется за большой бочкой. Петрович обнаруживает тайник за мешком.";
  let calls = 0;

  const result = await directLibraryStory(input, async () => {
    calls++;
    const interpretation = makeInterpretation(input);
    if (calls > 1) {
      interpretation.scenes[0].description += " Кузьма прячется за большой бочкой. Петрович обнаруживает тайник за мешком.";
      interpretation.scenes[0].beats[0].description += " Кузьма прячется за большой бочкой. Петрович обнаруживает тайник за мешком.";
      interpretation.scenes[0].beats[0].action += " Кузьма прячется за большой бочкой. Петрович обнаруживает тайник за мешком.";
    }
    return interpretation;
  });

  assert.equal(calls, 2);
  assert.ok(result.directorNotes.some(note => note.includes("повторную генерацию")));
  assert.match(result.screenplay.scenes[0].description, /тайник за мешком/);
});


test("maps English source events to a Russian screenplay without comparing translated words", async () => {
  const input = makeInput();
  input.story = "Petrovich sits on a wooden bench and eats a pie. Another pie is lying beside him. Kuzma sneaks toward the bench and tries to steal the second pie.";
  const prompt = buildLibraryDrivenDirectorPrompt(input);
  const payload = JSON.parse(prompt.user);

  assert.deepEqual(
    payload.sourceEventChecklist.map(event => event.id),
    ["SRC-001", "SRC-002", "SRC-003"]
  );
  assert.match(prompt.system, /Исходный сюжет написан на английском/);
  assert.ok(prompt.responseFormat.scenes[0].beats[0].sourceEventIds);

  const interpretation = makeInterpretation(input);
  interpretation.scenes[0].beats[0].description += " Рядом на лавочке лежит второй пирожок.";
  interpretation.scenes[0].beats[0].sourceEventIds = [
    "SRC-001",
    "SRC-002",
    "SRC-003"
  ];

  let result;
  try {
    result = await directLibraryStory(input, async () => interpretation);
  } catch (error) {
    assert.fail(error?.details?.cause || error.message);
  }
  assert.equal(result.screenplay.scenes.length, 1);
  assert.ok(result.directorNotes.some(note => note.includes("Проверено покрытие ключевых событий")));
});

test("separates English production constraints from cross-language story events", () => {
  const input = makeInput();
  input.story = [
    "Petrovich is sitting on a wooden bench in the village yard, eating a pie.",
    "Another pie is lying beside him.",
    "Kuzma, a mischievous white goose wearing a brown checkered cap and a patched brown vest, quietly sneaks toward the bench.",
    "He notices the second pie and tries to steal it without being seen.",
    "Petrovich suddenly notices Kuzma and turns toward him with an angry expression.",
    "He shouts at the goose.",
    "Kuzma gets frightened, grabs the pie, and runs away.",
    "Petrovich watches him disappear, shaking his head in disbelief.",
    "The scene should be funny and expressive, with clear character emotions, natural whole-body movements, and consistent character appearance throughout.",
    "Keep all spoken dialogue in Russian."
  ].join(" ");
  const prompt = buildLibraryDrivenDirectorPrompt(input);
  const payload = JSON.parse(prompt.user);

  assert.deepEqual(
    payload.sourceEventChecklist.map(event => event.id),
    ["SRC-001", "SRC-002", "SRC-003", "SRC-004", "SRC-005", "SRC-006", "SRC-007", "SRC-008"]
  );
  assert.deepEqual(
    payload.productionConstraintChecklist.map(item => item.id),
    ["REQ-001", "REQ-002"]
  );
  assert.match(payload.productionConstraintChecklist[0].text, /funny and expressive/);
  assert.match(payload.productionConstraintChecklist[1].text, /dialogue in Russian/);
  assert.match(prompt.system, /productionConstraintChecklist/);
});

test("retries an English-to-Russian screenplay when a source event ID is missing", async () => {
  const input = makeInput();
  input.story = "Petrovich sits on a wooden bench and eats a pie. Another pie is lying beside him. Kuzma sneaks toward the bench and tries to steal the second pie.";
  let calls = 0;
  let repairPrompt = "";

  const result = await directLibraryStory(input, async prompt => {
    calls++;
    if (calls > 1) repairPrompt = prompt.system;
    const interpretation = makeInterpretation(input);
    interpretation.scenes[0].beats[0].description += " Рядом на лавочке лежит второй пирожок.";
    interpretation.scenes[0].beats[0].sourceEventIds = calls === 1
      ? ["SRC-001", "SRC-003"]
      : ["SRC-001", "SRC-002", "SRC-003"];
    return interpretation;
  });

  assert.equal(calls, 2);
  assert.match(repairPrompt, /SRC-002: Another pie is lying beside him/);
  assert.ok(result.directorNotes.some(note => note.includes("повторную генерацию")));
});

test("splits Russian story sentences and clauses into independent coverage events", () => {
  const input = makeInput();
  input.story = [
    "Петрович сидит на деревянной лавочке во дворе деревни и ест пирожок.",
    "Рядом с ним на лавочке лежит второй пирожок.",
    "Петрович замечает Кузьму, сердито поворачивается к нему и кричит: «Кузьма, ты опять за своё?!»",
    "Петрович смотрит ему вслед и недоумённо качает головой."
  ].join(" ");
  const prompt = buildLibraryDrivenDirectorPrompt(input);
  const events = prompt.sourceEventUnits;

  assert.ok(events.some(event => /второй пирожок/.test(event)));
  assert.ok(events.some(event => /сердито поворачивается/.test(event)));
  assert.ok(events.some(event => /^кричит/.test(event)));
  assert.ok(events.some(event => /недоумённо качает головой/.test(event)));
  assert.ok(events.length >= 7);
});

test("accepts a Russian screenplay that preserves events through close semantic equivalents", async () => {
  const input = makeInput();
  input.story = [
    "Петрович сидит на деревянной лавочке во дворе деревни и ест пирожок.",
    "Рядом с ним на лавочке лежит второй пирожок.",
    "Кузьма — белый гусь в коричневой клетчатой кепке и заплатанном коричневом жилете — тихонько подкрадывается к лавочке.",
    "Он замечает второй пирожок и пытается незаметно стащить его.",
    "Петрович замечает Кузьму, сердито поворачивается к нему и кричит: «Кузьма, ты опять за своё?!»",
    "Кузьма пугается, хватает пирожок и убегает.",
    "Петрович смотрит ему вслед и недоумённо качает головой.",
    "Сцена должна быть смешной и выразительной.",
    "Покажи эмоции персонажей, естественные движения всего тела и сохраняй их внешность неизменной во всех сценах.",
    "Все реплики должны быть на русском языке."
  ].join(" ");
  const interpretation = makeInterpretation(input);
  interpretation.scenes[0].description = "Петрович устроился на скамейке и кушает пирожок. Второе угощение лежит рядом. Белый гусь Кузьма в коричневой клетчатой кепке и заплатанном жилете осторожно крадётся к скамье, замечает второе угощение и пытается его украсть. Петрович замечает его, сердито оборачивается и громко окликает: «Кузьма, ты опять за своё?!». Испуганный Кузьма хватает угощение и бросается прочь. Петрович провожает его взглядом и удивлённо мотает головой.";
  interpretation.scenes[0].beats = [{
    type: "action",
    description: interpretation.scenes[0].description,
    action: interpretation.scenes[0].description,
    characterIds: input.selectedCharacterIds,
    emotion: "surprised",
    durationSeconds: 30,
    dialogue: []
  }];
  let result;
  try {
    result = await directLibraryStory(input, async () => interpretation);
  } catch (error) {
    assert.fail(error?.details?.cause || error.message);
  }
  assert.equal(result.screenplay.scenes.length, 1);
  assert.ok(result.directorNotes.some(note => note.includes("Проверено покрытие ключевых событий")));
});

test("restores an omitted object interaction from the original story", async () => {
  const input = makeInput();
  input.story = "Кузьма пугается, хватает пирожок и убегает.";
  const interpretation = makeInterpretation(input);
  interpretation.scenes[0].description = "Кузьма пугается и убегает.";
  interpretation.scenes[0].beats[0].description = "Кузьма пугается и убегает.";
  interpretation.scenes[0].beats[0].action = "Кузьма пугается и убегает.";
  const result = await directLibraryStory(input, async () => interpretation);
  assert.ok(result.screenplay.scenes.some(scene =>
    scene.beats.some(beat => /хватает пирожок/u.test(beat.description || beat.action || ""))
  ));
});


test("does not let scene description hide an action missing from every beat", async () => {
  const input = makeInput();
  input.story = "Кузьма пугается, хватает пирожок и убегает.";
  const interpretation = makeInterpretation(input);
  interpretation.scenes[0].description = "Кузьма пугается, хватает пирожок и убегает.";
  interpretation.scenes[0].beats = [{
    type: "action",
    description: "Кузьма пугается и убегает.",
    action: "Кузьма пугается и убегает.",
    characterIds: [input.characters[1].id],
    emotion: "afraid",
    durationSeconds: 10,
    dialogue: []
  }];

  const result = await directLibraryStory(input, async () => interpretation);
  assert.ok(result.screenplay.scenes.some(scene =>
    scene.beats.some(beat => /хватает пирожок/u.test(beat.description || beat.action || ""))
  ));
});

test("corrects a disgusted emotion on a playful theft attempt", async () => {
  const input = makeInput();
  input.story = "Кузьма пытается стащить пирожок.";
  const interpretation = makeInterpretation(input);
  interpretation.scenes[0].description = "Кузьма пытается стащить пирожок.";
  interpretation.scenes[0].beats = [{
    type: "action",
    description: "Кузьма пытается незаметно стащить пирожок.",
    action: "пытается стащить пирожок",
    characterIds: [input.characters[1].id],
    emotion: "disgusted",
    durationSeconds: 10,
    dialogue: []
  }];

  const result = await directLibraryStory(input, async () => interpretation);
  assert.equal(result.screenplay.scenes[0].beats[0].emotion, "curious");
});

test("adds explicit pie continuity states to scenes that show the pie", async () => {
  const input = makeInput();
  input.story = "Петрович ест первый пирожок. Рядом на лавочке лежит второй пирожок.";
  const interpretation = makeInterpretation(input);
  interpretation.scenes[0].description = "Петрович ест первый пирожок, второй лежит рядом на лавочке.";
  interpretation.scenes[0].beats[0].description = "Петрович ест первый пирожок, второй лежит рядом на лавочке.";
  interpretation.scenes[0].beats[0].action = "Петрович ест первый пирожок, второй лежит рядом на лавочке.";

  const result = await directLibraryStory(input, async () => interpretation);
  assert.ok(result.screenplay.scenes[0].continuity.some(item =>
    item.type === "object_state" && /второй пирожок лежит рядом/.test(item.value)
  ));
});

test("keeps title headings and comma-linked Russian clauses out of false missing-event fragments", () => {
  const input = makeInput();
  input.story = [
    "Тестовый сюжет для KinoMaster AI - который всех перехитрил»",
    "Однажды утром Петрович вышел во двор и заметил, что возле лавочки стоит Кузьма — белый гусь в коричневой клетчатой кепке и заплатанном коричневом жилете.",
    "Возле лавочки стояла корзина, которую Петрович оставил возле лавочки.",
    "Петрович заметил гуся, нахмурился и сердито крикнул: «Кузьма, ты опять за своё?!»",
    "Кузьма сделал невинный вид и отвернулся, словно вообще не имел никакого отношения к корзине.",
    "Петрович подошёл поближе — возмутился Петрович.",
    "Однако Кузьма не убежал прочь."
  ].join("\n");

  const prompt = buildLibraryDrivenDirectorPrompt(input);
  const payload = JSON.parse(prompt.user);
  const events = prompt.sourceEventUnits;

  assert.ok(!events.some(event => /Тестовый сюжет для KinoMaster AI/u.test(event)));
  assert.ok(events.some(event => /корзина, которую Петрович оставил возле лавочки/u.test(event)));
  assert.ok(!events.some(event => /^которую Петрович оставил/u.test(event)));
  assert.ok(events.some(event => /Петрович заметил гуся/u.test(event)));
  assert.ok(events.some(event => /сердито крикнул/u.test(event)));
  assert.ok(events.some(event => /Кузьма не убежал прочь/u.test(event)));
});


test("keeps relative clauses together and excludes standalone dialogue attribution fragments", () => {
  const input = makeInput();
  input.story = "Рядом стояла корзина с пирожками, которую Петрович оставил возле лавочки. Петрович крикнул: «Кузьма, стой!» — возмутился Петрович.";
  const prompt = buildLibraryDrivenDirectorPrompt(input);
  const payload = JSON.parse(prompt.user);
  const events = prompt.sourceEventUnits;

  assert.ok(events.some(event => /корзина с пирожками, которую Петрович оставил возле лавочки/u.test(event)));
  assert.ok(!events.some(event => /^—?\\s*возмутился Петрович/u.test(event)));
});

test("accepts a source fact represented across separate beats in the same scene", async () => {
  const input = makeInput();
  input.story = "Рядом стояла корзина с пирожками, которую Петрович оставил возле лавочки.";
  const interpretation = makeInterpretation(input);
  interpretation.scenes[0].beats = [
    {
      type: "action",
      description: "Возле лавочки стоит корзина с пирожками.",
      action: "Показать корзину с пирожками рядом с лавочкой.",
      characterIds: input.selectedCharacterIds,
      emotion: "neutral",
      durationSeconds: 5,
      dialogue: []
    },
    {
      type: "action",
      description: "Петрович ранее оставил эту корзину возле лавочки.",
      action: "Показать, что корзину оставил Петрович.",
      characterIds: input.selectedCharacterIds,
      emotion: "neutral",
      durationSeconds: 5,
      dialogue: []
    }
  ];

  const result = await directLibraryStory(input, async () => interpretation);
  assert.equal(result.screenplay.scenes.length, 1);
  assert.ok(result.directorNotes.some(note => note.includes("Проверено покрытие ключевых событий")));
});


test("covers the complete 'Который всех перехитрил' story across multiple screenplay scenes", async () => {
  const input = makeInput();
  input.story = [
    "Однажды утром Петрович вышел во двор и заметил, что возле лавочки стоит Кузьма — белый гусь в коричневой клетчатой кепке и заплатанном коричневом жилете.",
    "Рядом стояла корзина с пирожками, которую Петрович оставил возле лавочки.",
    "Петрович заметил гуся, нахмурился и сердито крикнул: «Кузьма! Ты опять возле моих пирожков крутишься?»",
    "Кузьма сделал невинный вид и отвернулся, словно вообще не имел никакого отношения к корзине.",
    "Петрович подошёл поближе и увидел, что крышка корзины приоткрыта, а одного пирожка уже нет.",
    "«Так это ты у меня пирожок стащил!» — возмутился Петрович.",
    "Однако Кузьма не убежал прочь. Он спокойно достал из-за спины другой пирожок, протянул его Петровичу и хитро улыбнулся.",
    "Петрович удивился, взял пирожок и спросил: «А этот откуда?»",
    "Кузьма показал крылом на соседнюю лавочку, где стояла ещё одна корзина.",
    "Петрович посмотрел на неё, потом на Кузьму и понял, что гусь всё это время незаметно переставил корзины местами.",
    "«Ах ты ж хитрец пернатый!» — рассмеялся Петрович.",
    "А Кузьма довольно закивал и принялся уплетать пирожки."
  ].join("\\n\\n");

  const interpretation = makeInterpretation(input);
  const storyParts = input.story.split(/\\n\\n/);
  interpretation.scenes = storyParts.map((part, index) => ({
    title: `Сцена ${index + 1}`,
    description: "Короткий монтажный план.",
    characterIds: input.selectedCharacterIds,
    durationSeconds: 5,
    environment: { location: "Двор", timeOfDay: "Утро", atmosphere: "Комическая" },
    beats: [{
      type: "action",
      description: part,
      action: part,
      characterIds: input.selectedCharacterIds,
      emotion: "neutral",
      durationSeconds: 5,
      dialogue: []
    }],
    continuity: []
  }));

  const result = await directLibraryStory(input, async () => interpretation);
  assert.ok(result.screenplay.scenes.length <= 8);
  assert.ok(result.screenplay.scenes.flatMap(scene => scene.beats).length >= storyParts.length);
  assert.ok(result.directorNotes.some(note => note.includes("Проверено покрытие ключевых событий")));
});

test("covers the concise Petrovich and Kuzma story using scene setting plus screenplay beats", async () => {
  const input = makeInput();
  input.story = [
    "Утро.",
    "Петрович выходит во двор.",
    "Возле лавочки стоит корзина с пирожками.",
    "Петрович замечает гуся, хмурится и сердито кричит: «Кузьма! Ты опять возле моих пирожков крутишься?»",
    "Кузьма делает невинный вид и отворачивается, словно не имеет отношения к корзине.",
    "Петрович подходит поближе и замечает, что крышка корзины приоткрыта, а одного пирожка уже нет.",
    "«Так это ты у меня пирожок стащил!» — возмущается Петрович.",
    "Однако Кузьма не убегает. Он достаёт из-за спины другой пирожок, протягивает его Петровичу и хитро улыбается.",
    "Петрович удивляется, берёт пирожок и спрашивает: «А этот откуда?»",
    "Кузьма показывает крылом на соседнюю лавочку, где стоит ещё одна корзина.",
    "Петрович понимает, что гусь незаметно переставил корзины местами.",
    "Петрович смеётся: «Ах ты ж хитрец пернатый!»",
    "Кузьма довольно кивает и принимается уплетать пирожки."
  ].join("\\n\\n");

  const interpretation = makeInterpretation(input);
  const paragraphs = input.story.split(/\\n\\n/);
  interpretation.scenes = paragraphs.slice(1).map((part, index) => ({
    title: `Сцена ${index + 1}`,
    description: "План сцены.",
    characterIds: input.selectedCharacterIds,
    durationSeconds: 5,
    environment: {
      location: "Двор у дома",
      timeOfDay: "Утро",
      atmosphere: "Комическая",
      visualDetails: index === 0 ? ["Корзина с пирожками возле лавочки"] : []
    },
    beats: [{
      type: "action",
      description: part,
      action: part,
      characterIds: input.selectedCharacterIds,
      emotion: "neutral",
      durationSeconds: 5,
      dialogue: []
    }],
    continuity: []
  }));

  const result = await directLibraryStory(input, async () => interpretation);
  assert.ok(result.screenplay.scenes.length <= 8);
  assert.ok(result.screenplay.scenes.flatMap(scene => scene.beats).length >= paragraphs.length - 1);
  assert.ok(result.directorNotes.some(note => note.includes("Проверено покрытие ключевых событий")));
});

test("fallback excludes production instructions and negative future constraints from story beats", async () => {
  const input = makeInput();
  input.story = [
    "Настройки: русский язык, вертикальный формат 9:16. Действие обеих сцен происходит только во дворе возле дома. Использовать персонажей из библиотеки.",
    "В первой сцене Петрович ставит пирог на стол.",
    "В первой сцене Петрович ставит пирог на стол.",
    "Во второй сцене Кузьма замечает пирог и забирается на скамейку. Пока не ворует и не ест пирог."
  ].join("\n\n");

  const interpretation = makeInterpretation(input);
  interpretation.scenes[0].beats = [{
    type: "action",
    description: "Петрович ставит пирог на стол.",
    action: "Петрович ставит пирог на стол.",
    characterIds: [input.characters[0].id],
    emotion: "neutral",
    durationSeconds: 8,
    dialogue: []
  }];

  let result;
  try {
    result = await directLibraryStory(input, async () => structuredClone(interpretation));
  } catch (error) {
    assert.fail("Fallback rejected: " + JSON.stringify(error.details));
  }
  const beats = result.screenplay.scenes.flatMap(scene => scene.beats);
  const beatText = beats.map(beat => [beat.description, beat.action].filter(Boolean).join(" ")).join(" ");
  const sceneText = result.screenplay.scenes.map(scene => scene.description).join(" ");

  assert.ok(result.directorNotes.some(note => note.includes("резервный сценарий непосредственно по исходному тексту")));
  assert.equal(result.screenplay.scenes.length, 2);
  assert.equal((beatText.match(/Петрович ставит пирог на стол/giu) || []).length, 2);
  assert.match(beatText, /Кузьма замечает пирог и забирается на скамейку/u);
  assert.doesNotMatch(beatText, /Использовать персонажей из библиотеки|Пока не ворует и не ест пирог/u);
  assert.doesNotMatch(sceneText, /Настройки:|Использовать персонажей из библиотеки|Пока не ворует и не ест пирог/u);
});

test("builds a source-preserving fallback when the model repeatedly omits a story action", async () => {
  const input = makeInput();
  input.story = "Петрович подходит к корзине. Кузьма переставляет корзины местами.";
  const interpretation = makeInterpretation(input);
  interpretation.scenes[0].beats = [{
    type: "action",
    description: "Петрович подходит к корзине.",
    action: "Петрович подходит к корзине.",
    characterIds: input.selectedCharacterIds,
    emotion: "neutral",
    durationSeconds: 10,
    dialogue: []
  }];
  let calls = 0;
  const result = await directLibraryStory(input, async () => {
    calls++;
    return structuredClone(interpretation);
  });
  assert.equal(calls, 3);
  assert.ok(result.directorNotes.some(note => note.includes("резервный сценарий непосредственно по исходному тексту")));
  assert.ok(result.screenplay.scenes.some(scene =>
    scene.beats.some(beat => /Кузьма переставляет корзины местами/u.test(beat.description || beat.action || ""))
  ));
});


test("repairs title-only scenes, actor IDs, pronouns and dialogue attribution", async () => {
  const input = makeInput();
  input.story = [
    "Который всех перехитрил",
    "Петрович выходит во двор.",
    "Кузьма спокойно стоит рядом.",
    "Он достаёт пирожок и протягивает его Петровичу.",
    "Петрович понимает, что Кузьма поменял корзины местами.",
    "«Ах ты ж хитрец пернатый!» — смеётся Петрович."
  ].join("\n\n");
  const [petrovich, kuzma] = input.characters;
  const interpretation = makeInterpretation(input);
  const sourceLines = input.story.split(/\n\n/);
  interpretation.scenes = sourceLines.map((line, index) => ({
    title: "Сцена " + index,
    description: line,
    characterIds: input.selectedCharacterIds,
    durationSeconds: 5,
    environment: { location: "Двор у дома", timeOfDay: "Утро", atmosphere: "Комическая" },
    beats: [{
      type: index === 5 ? "dialogue" : "action",
      description: line,
      action: line,
      characterIds: input.selectedCharacterIds,
      emotion: "neutral",
      durationSeconds: 5,
      dialogue: index === 5 ? [{
        characterId: kuzma.id,
        text: "Ах ты ж хитрец пернатый! — смеётся Петрович.",
        emotion: "happy"
      }] : []
    }],
    continuity: []
  }));

  let result;
  try {
    result = await directLibraryStory(input, async () => interpretation);
  } catch (error) {
    assert.fail(error?.details?.cause || error.message);
  }
  assert.ok(result.screenplay.scenes.every(scene =>
    !scene.beats.some(beat => /Который всех перехитрил/u.test(beat.description || ""))
  ));
  const kuzmaAction = result.screenplay.scenes.flatMap(scene => scene.beats)
    .find(beat => /достаёт пирожок/u.test(beat.description || ""));
  assert.ok(kuzmaAction.characterIds.includes(kuzma.id));
  assert.ok(kuzmaAction.characterIds.includes(petrovich.id));
  assert.equal(new Set(kuzmaAction.characterIds).size, kuzmaAction.characterIds.length);
  const realization = result.screenplay.scenes.flatMap(scene => scene.beats)
    .find(beat => /понимает/u.test(beat.description || ""));
  assert.deepEqual(realization.characterIds, [petrovich.id]);
  const finalDialogue = result.screenplay.scenes.flatMap(scene => scene.beats)
    .find(beat => beat.dialogue?.some(line => /хитрец пернатый/u.test(line.text)));
  assert.equal(finalDialogue.dialogue[0].characterId, petrovich.id);
  assert.equal(finalDialogue.dialogue[0].text, "Ах ты ж хитрец пернатый!");
  assert.ok(result.screenplay.scenes.length < sourceLines.length);
  assert.ok(result.screenplay.scenes.length <= 8);
  assert.ok(result.screenplay.scenes.flatMap(scene => scene.beats)
    .some(beat => /Кузьма незаметно меняет корзины местами/u.test(beat.description || "")));
});


test("does not preserve unsupported model-invented goals or motives", async () => {
  const input = makeInput();
  const interpretation = makeInterpretation(input);
  interpretation.storyAnalysis.goals = [
    { characterId: input.characters[1].id, goal: "Кузьма хочет завладеть пирожками и избежать поимки.", motivation: "Он жадный." }
  ];
  const result = await directLibraryStory(input, async () => interpretation);
  const kuzmaGoal = result.screenplay.metadata.analysis.goals.find(item =>
    item.characterId === input.characters[1].id
  );
  assert.match(kuzmaGoal.goal, /не сформулирована в исходном сюжете/u);
  assert.match(kuzmaGoal.motivation, /не указана в исходном сюжете/u);
});


test("splits a multi-action trip into ordered beats with per-beat locations", async () => {
  const input = makeInput();
  input.story = "Кузьма побежал в сарай, взял корзину и отдал её Петровичу.";
  const [petrovich, kuzma] = input.characters;
  const interpretation = makeInterpretation(input);
  interpretation.scenes = [{
    title: "Корзина",
    description: input.story,
    characterIds: [petrovich.id, kuzma.id],
    durationSeconds: 30,
    environment: { location: "Во дворе", timeOfDay: "День", atmosphere: "Комическая" },
    beats: [{
      id: "compound-basket-action",
      type: "action",
      description: input.story,
      action: input.story,
      characterIds: [petrovich.id, kuzma.id],
      durationSeconds: 30,
      emotion: "neutral",
      dialogue: []
    }],
    continuity: []
  }];
  const result = await directLibraryStory(input, async () => interpretation);
  const beats = result.screenplay.scenes.flatMap(scene => scene.beats);
  assert.equal(beats.length, 3);
  assert.match(beats[0].description, /побежал в сарай/u);
  assert.match(beats[1].description, /взял корзину/u);
  assert.match(beats[2].description, /отдал её Петровичу/u);
  assert.equal(beats[0].environment.location, "В сарае");
  assert.equal(beats[1].environment.location, "В сарае");
  assert.equal(beats[2].environment.location, "Место передачи не уточнено");
  assert.equal(beats[0].characterIds[0], kuzma.id);
  assert.equal(beats[1].characterIds[0], kuzma.id);
  assert.equal(beats[2].characterIds[0], kuzma.id);
  assert.ok(beats[2].characterIds.includes(petrovich.id));
  assert.ok(beats[2].characterIds.includes(kuzma.id));
});


test("preserves an explicitly stated character goal from the source story", async () => {
  const input = makeInput();
  input.story = "Кузьма хочет покормить кур.";
  const interpretation = makeInterpretation(input);
  interpretation.scenes = [{
    title: "Кузьма кормит кур",
    description: input.story,
    characterIds: [input.characters[1].id],
    durationSeconds: 30,
    environment: { location: "Двор", timeOfDay: "День", atmosphere: "Спокойная" },
    beats: [{
      type: "action",
      description: input.story,
      action: input.story,
      characterIds: [input.characters[1].id],
      durationSeconds: 30,
      dialogue: []
    }],
    continuity: []
  }];
  const result = await directLibraryStory(input, async () => interpretation);
  const goal = result.screenplay.metadata.analysis.goals.find(item =>
    item.characterId === input.characters[1].id
  );
  assert.equal(goal.goal, input.story);
});


test("repairs malformed environment objects and strips punctuation from screenplay titles", async () => {
  const input = makeInput();
  const interpretation = makeInterpretation(input);
  interpretation.title = "  : Кузьма и корзина";
  interpretation.scenes[0].environment = { ",": null };
  for (const beat of interpretation.scenes[0].beats) {
    beat.environment = { ",": null };
  }

  const result = await directLibraryStory(input, async () => interpretation);
  assert.equal(result.screenplay.title, "Кузьма и корзина");

  for (const scene of result.screenplay.scenes) {
    for (const environment of [
      scene.environment,
      ...scene.beats.map(beat => beat.environment)
    ]) {
      assert.equal(typeof environment.location, "string");
      assert.ok(environment.location.length > 0);
      assert.equal(typeof environment.timeOfDay, "string");
      assert.equal(environment.timeOfDay, "Не указано");
      assert.equal(typeof environment.atmosphere, "string");
      assert.equal(environment.atmosphere, "Не указано");
      assert.ok(Array.isArray(environment.visualDetails));
      assert.equal(Object.hasOwn(environment, ","), false);
    }
  }
});


test("replaces a scene summary that says refusal when its beats show task completion", async () => {
  const input = makeInput();
  input.story = "Кузьма побежал в сарай, взял корзину и отдал её Петровичу.";
  const [petrovich, kuzma] = input.characters;
  const interpretation = makeInterpretation(input);
  interpretation.scenes = [{
    title: "Кузьма не хочет выполнять просьбу Петровича",
    description: "Кузьма не хочет выполнять просьбу Петровича.",
    characterIds: [petrovich.id, kuzma.id],
    durationSeconds: 30,
    environment: { location: "Во дворе" },
    beats: [{
      type: "action",
      description: input.story,
      action: input.story,
      characterIds: [petrovich.id, kuzma.id],
      durationSeconds: 30,
      emotion: "neutral",
      dialogue: []
    }],
    continuity: []
  }];

  const result = await directLibraryStory(input, async () => interpretation);
  const scene = result.screenplay.scenes[0];
  assert.equal(scene.description, input.story);
  assert.doesNotMatch(scene.description, /не хочет/u);
  assert.doesNotMatch(scene.title, /не хочет/u);
  assert.match(scene.title, /отдал/u);
});


test("does not infer an indoor location without an explicit story transition", async () => {
  const input = makeInput();
  input.story = "Петрович и Кузьма остаются во дворе. Петрович отодвинул занавеску и обнаружил Кузьму рядом с остатками пирога.";
  const [petrovich, kuzma] = input.characters;
  const interpretation = makeInterpretation(input);
  interpretation.scenes = [
    {
      title: "Во дворе",
      description: "Петрович и Кузьма находятся во дворе.",
      characterIds: [petrovich.id, kuzma.id],
      durationSeconds: 10,
      environment: { location: "Во дворе" },
      beats: [{
        type: "action",
        description: "Петрович и Кузьма находятся во дворе.",
        action: "Петрович стоит во дворе.",
        characterIds: [petrovich.id, kuzma.id],
        durationSeconds: 10,
        dialogue: []
      }]
    },
    {
      title: "У окна",
      description: "Петрович отодвинул занавеску и обнаружил Кузьму рядом с остатками пирога.",
      characterIds: [petrovich.id, kuzma.id],
      durationSeconds: 10,
      environment: { location: "Кухня дома" },
      beats: [{
        type: "action",
        description: "Петрович отодвинул занавеску и обнаружил Кузьму рядом с остатками пирога.",
        action: "Петрович отодвигает занавеску и обнаруживает Кузьму.",
        characterIds: [petrovich.id, kuzma.id],
        durationSeconds: 10,
        dialogue: []
      }]
    }
  ];
  const result = await directLibraryStory(input, async () => interpretation);
  const outdoorBeat = result.screenplay.scenes.flatMap(scene => scene.beats)
    .find(beat => /отодвинул занавеску/u.test(beat.description || ""));
  assert.ok(outdoorBeat, "the curtain action must remain in the screenplay");
  assert.equal(outdoorBeat.environment.location, "Во дворе");
  const discoveryBeat = result.screenplay.scenes.flatMap(scene => scene.beats)
    .find(beat => /обнаружил Кузьму/u.test(beat.description || ""));
  assert.ok(discoveryBeat, "the discovery action must be a separate ordered beat");
  assert.ok(discoveryBeat.characterIds.includes(petrovich.id));
  assert.ok(discoveryBeat.characterIds.includes(kuzma.id));
  assert.equal(discoveryBeat.environment.location, "Во дворе");
  assert.ok(result.screenplay.scenes.every(scene => scene.environment.location !== "Кухня дома"));
});

test("keeps both actor and explicitly named recipient in a handoff shot", async () => {
  const input = makeInput();
  const [petrovich, kuzma] = input.characters;
  input.story = "Кузьма виновато посмотрел на Петровича и протянул ему уцелевший кусочек.";
  const interpretation = makeInterpretation(input);
  interpretation.scenes = [{
    title: "Кузьма отдаёт кусочек",
    description: input.story,
    characterIds: [petrovich.id, kuzma.id],
    durationSeconds: 5,
    environment: { location: "Во дворе" },
    beats: [{
      type: "action",
      description: input.story,
      action: input.story,
      characterIds: [kuzma.id],
      durationSeconds: 5,
      dialogue: []
    }]
  }];
  const result = await directLibraryStory(input, async () => interpretation);
  const beat = result.screenplay.scenes.flatMap(scene => scene.beats)
    .find(item => /протянул ему уцелевший кусочек/u.test(item.description));
  assert.ok(beat, "handoff action must remain in the screenplay");
  assert.ok(beat.characterIds.includes(kuzma.id));
  assert.ok(beat.characterIds.includes(petrovich.id));
});


test("splits a frown and laugh into ordered beats with separate emotions", async () => {
  const input = makeInput();
  const [petrovich] = input.characters;
  input.story = "Петрович сначала нахмурился, но затем не выдержал и рассмеялся.";
  const interpretation = makeInterpretation(input);
  interpretation.scenes = [{
    title: "Реакция Петровича",
    description: input.story,
    characterIds: [petrovich.id],
    durationSeconds: 6,
    environment: { location: "Во дворе" },
    beats: [{
      type: "reaction",
      description: input.story,
      action: input.story,
      characterIds: [petrovich.id],
      emotion: "happy",
      durationSeconds: 6,
      dialogue: []
    }]
  }];
  const result = await directLibraryStory(input, async () => interpretation);
  const beats = result.screenplay.scenes.flatMap(scene => scene.beats);
  assert.equal(beats.length, 2);
  assert.match(beats[0].description, /нахмурился/u);
  assert.match(beats[1].description, /рассмеялся/u);
  assert.equal(beats[0].emotion, "angry");
  assert.equal(beats[1].emotion, "happy");
  assert.deepEqual(beats.map(beat => beat.characterIds), [[petrovich.id], [petrovich.id]]);
});

test("bounds oversized character passports without changing stored library records", () => {
  const input = makeInput();
  const originalAppearance = "Крепкий мужчина с густыми усами. " + "подробная деталь ".repeat(700);
  input.characters[0].visualIdentity.appearanceDescription = originalAppearance;
  input.characters[0].promptProfile.visualPrompt = "Сохранять внешность Петровича. " + "лишняя техническая деталь ".repeat(700);
  input.characters[0].promptProfile.motionPrompt = "Естественные движения. " + "движение ".repeat(700);

  const prompt = buildLibraryDrivenDirectorPrompt(input);

  assert.match(prompt.user, /Крепкий мужчина с густыми усами/);
  assert.match(prompt.user, /Сохранять внешность Петровича/);
  assert.ok(prompt.user.length < 12000, `character prompt too large: ${prompt.user.length}`);
  assert.equal(prompt.bundle.characterContext.characters[0].visualIdentity.appearanceDescription, originalAppearance);
  assert.ok(prompt.bundle.characterContext.characters[0].promptProfile.motionPrompt.length > 5000);
});


test("separates scene headings and production instructions from the Russian plot", () => {
  const input = makeInput();
  input.story = [
    "Петрович и Кузьма: Пропавший пирог",
    "",
    "Сцена 1. Пирог во дворе",
    "",
    "Во дворе возле дома Петрович ставит на деревянный стол свежий румяный пирог. Он поправляет тарелку, довольно потирает руки и осматривает угощение.",
    "",
    "Петрович: «Вот это пирог получился! Пусть пока остывает».",
    "",
    "Петрович отходит от стола, оставляя пирог во дворе.",
    "",
    "Сцена 2. Появление Кузьмы",
    "",
    "Из-за угла дома появляется Кузьма — белый гусёнок в коричневой клетчатой кепке и залатанном коричневом жилете.",
    "",
    "Он замечает пирог на столе, останавливается и оглядывается по сторонам. Убедившись, что Петровича рядом нет, Кузьма хитро улыбается.",
    "",
    "Кузьма: «Ох, какой пирожок! Только попробую кусочек…»",
    "",
    "Кузьма подходит к столу и осторожно забирается на скамейку, чтобы дотянуться до пирога.",
    "",
    "Настройки: русский язык, вертикальный формат 9:16. Действие обеих сцен происходит только во дворе возле дома. Использовать персонажей из библиотеки. В первой сцене Петрович ставит пирог на стол. Во второй сцене Кузьма замечает пирог и забирается на скамейку. Пока не ворует и не ест пирог."
  ].join("\n");

  const prompt = buildLibraryDrivenDirectorPrompt(input);
  const payload = JSON.parse(prompt.user);

  assert.doesNotMatch(payload.story, /Сцена 1|Сцена 2|Настройки:|Пока не ворует|В первой сцене|Во второй сцене/u);
  assert.match(JSON.stringify(payload.productionConstraintChecklist), /русский язык/u);
  assert.match(JSON.stringify(payload.productionConstraintChecklist), /Пока не ворует и не ест пирог/u);

  const placement = prompt.sourceSemanticAnalysis.events.find(event => /ставит на деревянный стол/u.test(event.sourceText));
  assert.ok(placement);
  assert.match(placement.sourceText, /^Во дворе возле дома Петрович ставит на деревянный стол свежий румяный пирог\.$/u);
  assert.ok(placement.actions.some(action => action.id === "placement.put"));

  const quotedLine = prompt.sourceSemanticAnalysis.events.find(event => event.sourceText.startsWith("Петрович:"));
  assert.ok(quotedLine);
  assert.match(quotedLine.sourceText, /Вот это пирог получился! Пусть пока остывает/u);

  const negativeInstruction = prompt.sourceSemanticAnalysis.events.find(event => /не ворует и не ест/u.test(event.sourceText));
  assert.equal(negativeInstruction, undefined);
});

test("repairs split dialogue, false scene beats and premature pie acquisition in the supplied story", async () => {
  const input = makeInput();
  input.targetDurationSeconds = 60;
  input.story = [
    "Петрович и Кузьма: Пропавший пирог",
    "",
    "Сцена 1. Пирог во дворе",
    "",
    "Во дворе возле дома Петрович ставит на деревянный стол свежий румяный пирог. Он поправляет тарелку, довольно потирает руки и осматривает угощение.",
    "",
    "Петрович: «Вот это пирог получился! Пусть пока остывает».",
    "",
    "Петрович отходит от стола, оставляя пирог во дворе.",
    "",
    "Сцена 2. Появление Кузьмы",
    "",
    "Из-за угла дома появляется Кузьма — белый гусёнок в коричневой клетчатой кепке и залатанном коричневом жилете.",
    "",
    "Он замечает пирог на столе, останавливается и оглядывается по сторонам. Убедившись, что Петровича рядом нет, Кузьма хитро улыбается.",
    "",
    "Кузьма: «Ох, какой пирожок! Только попробую кусочек…»",
    "",
    "Кузьма подходит к столу и осторожно забирается на скамейку, чтобы дотянуться до пирога.",
    "",
    "Настройки: русский язык, вертикальный формат 9:16. Действие обеих сцен происходит только во дворе возле дома. Использовать персонажей из библиотеки. В первой сцене Петрович ставит пирог на стол. Во второй сцене Кузьма замечает пирог и забирается на скамейку. Пока не ворует и не ест пирог."
  ].join("\n");
  const [petrovich, kuzma] = input.characters;
  const interpretation = makeInterpretation(input);
  interpretation.storyAnalysis.conflict = "Кузьма украл пирог, но Петрович его не дал.";
  interpretation.storyAnalysis.ending = "Кузьма не смог попробовать пирог, но Петрович его не дал.";
  interpretation.scenes = [{
    title: "Двор и огород — эпизод 1",
    description: "Сцена 1. Пирог во дворе Во дворе возле дома Петрович ставит на деревянный стол свежий румяный пирог.",
    characterIds: [petrovich.id, kuzma.id],
    durationSeconds: 60,
    environment: { location: "Во дворе" },
    beats: [
      { type: "action", description: "Сцена 1.", action: "Сцена 1.", characterIds: [petrovich.id, kuzma.id], emotion: "neutral", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "Пирог во дворе", action: "Пирог во дворе", characterIds: [petrovich.id, kuzma.id], emotion: "neutral", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "Во дворе возле дома Петрович ставит на деревянный стол свежий румяный пирог.", action: "Во дворе возле дома Петрович ставит на деревянный стол свежий румяный пирог.", characterIds: [petrovich.id, kuzma.id], emotion: "angry", durationSeconds: 3, dialogue: [] },
      { type: "action", description: "Он поправляет тарелку, довольно потирает руки и осматривает угощение.", action: "Он поправляет тарелку, довольно потирает руки и осматривает угощение.", characterIds: [petrovich.id, kuzma.id], emotion: "neutral", durationSeconds: 3, dialogue: [] },
      { type: "action", description: "Петрович: «Вот это пирог получился!", action: "Петрович: «Вот это пирог получился!", characterIds: [petrovich.id], emotion: "neutral", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "Пусть пока остывает».", action: "Пусть пока остывает».", characterIds: [petrovich.id], emotion: "neutral", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "Петрович отходит от стола, оставляя пирог во дворе.", action: "Петрович отходит от стола, оставляя пирог во дворе.", characterIds: [petrovich.id], emotion: "neutral", durationSeconds: 3, dialogue: [] },
      { type: "action", description: "Сцена 2.", action: "Сцена 2.", characterIds: [kuzma.id], emotion: "neutral", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "Появление Кузьмы", action: "Появление Кузьмы", characterIds: [kuzma.id], emotion: "neutral", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "Из-за угла дома появляется Кузьма — белый гусёнок в коричневой клетчатой кепке и залатанном коричневом жилете.", action: "Из-за угла дома появляется Кузьма — белый гусёнок в коричневой клетчатой кепке и залатанном коричневом жилете.", characterIds: [kuzma.id], emotion: "neutral", durationSeconds: 3, dialogue: [] },
      { type: "reaction", description: "Он замечает пирог на столе, останавливается и оглядывается по сторонам.", action: "Он замечает пирог на столе, останавливается и оглядывается по сторонам.", characterIds: [petrovich.id, kuzma.id], emotion: "neutral", durationSeconds: 3, dialogue: [] },
      { type: "reaction", description: "Убедившись, что Петровича рядом нет, Кузьма хитро улыбается.", action: "Убедившись, что Петровича рядом нет, Кузьма хитро улыбается.", characterIds: [petrovich.id, kuzma.id], emotion: "happy", durationSeconds: 3, dialogue: [] },
      { type: "action", description: "Кузьма: «Ох, какой пирожок!", action: "Кузьма: «Ох, какой пирожок!", characterIds: [kuzma.id], emotion: "neutral", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "Только попробую кусочек…", action: "Только попробую кусочек…", characterIds: [kuzma.id], emotion: "neutral", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "»", action: "»", characterIds: [kuzma.id], emotion: "neutral", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "Кузьма подходит к столу и осторожно забирается на скамейку, чтобы дотянуться до пирога.", action: "Кузьма подходит к столу и осторожно забирается на скамейку, чтобы дотянуться до пирога.", characterIds: [kuzma.id], emotion: "neutral", durationSeconds: 4, dialogue: [] },
      { type: "action", description: "Настройки: русский язык, вертикальный формат 9:16.", action: "Настройки: русский язык, вертикальный формат 9:16.", characterIds: [petrovich.id, kuzma.id], emotion: "neutral", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "Действие обеих сцен происходит только во дворе возле дома.", action: "Действие обеих сцен происходит только во дворе возле дома.", characterIds: [petrovich.id, kuzma.id], emotion: "angry", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "Использовать персонажей из библиотеки.", action: "Использовать персонажей из библиотеки.", characterIds: [petrovich.id, kuzma.id], emotion: "neutral", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "В первой сцене Петрович ставит пирог на стол.", action: "В первой сцене Петрович ставит пирог на стол.", characterIds: [petrovich.id], emotion: "neutral", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "Во второй сцене Кузьма замечает пирог и забирается на скамейку.", action: "Во второй сцене Кузьма замечает пирог и забирается на скамейку.", characterIds: [kuzma.id], emotion: "neutral", durationSeconds: 2, dialogue: [] },
      { type: "action", description: "Пока не ворует и не ест пирог.", action: "Пока не ворует и не ест пирог.", characterIds: [petrovich.id, kuzma.id], emotion: "neutral", durationSeconds: 2, dialogue: [] }
    ],
    continuity: [{ type: "object_state", description: "Пирожок", value: "Кузьма держит второй пирожок; после захвата пирожок перемещается вместе с ним." }]
  }];

  const result = await directLibraryStory(input, async () => interpretation);
  const beats = result.screenplay.scenes.flatMap(scene => scene.beats);
  const allText = beats.map(beat => [beat.description, beat.action].join(" ")).join(" ");

  assert.doesNotMatch(allText, /Сцена 1\.|Сцена 2\.|Пирог во дворе|Появление Кузьмы|Настройки:|Действие обеих сцен|Использовать персонажей|Пока не ворует|В первой сцене|Во второй сцене/u);
  assert.equal(beats.filter(beat => beat.dialogue?.length).length, 2);
  const petrovichLine = beats.find(beat => beat.dialogue?.some(line => line.characterId === petrovich.id));
  const kuzmaLine = beats.find(beat => beat.dialogue?.some(line => line.characterId === kuzma.id));
  assert.equal(petrovichLine.dialogue[0].text, "Вот это пирог получился! Пусть пока остывает");
  assert.equal(kuzmaLine.dialogue[0].text, "Ох, какой пирожок! Только попробую кусочек…");
  assert.deepEqual(beats.find(beat => /Он замечает пирог/u.test(beat.description)).characterIds, [kuzma.id]);
  assert.equal(beats.find(beat => /ставит на деревянный стол/u.test(beat.description)).emotion, "neutral");
  assert.ok(result.screenplay.scenes.every(scene => scene.continuity.every(item => !/Кузьма держит второй пирожок/u.test(item.value))));
  assert.doesNotMatch(result.screenplay.metadata.analysis.conflict, /украл пирог|не дал/u);
  assert.doesNotMatch(result.screenplay.metadata.analysis.ending, /не смог попробовать|не дал/u);
});


test("semantic analysis preserves quoted sentences, action order and negative polarity", () => {
  const story = [
    "Во дворе возле дома Петрович ставит на деревянный стол свежий румяный пирог.",
    "Петрович: «Вот это пирог получился! Пусть пока остывает».",
    "Из-за угла дома появляется Кузьма.",
    "Он замечает пирог, останавливается и оглядывается по сторонам.",
    "Пока не ворует и не ест пирог."
  ].join("\n");
  const analysis = analyzeStoryMeaning(story);

  const dialogueEvent = analysis.events.find(event => event.sourceText.startsWith("Петрович:"));
  const placementEvent = analysis.events.find(event => /ставит на деревянный стол/u.test(event.sourceText));
  const appearanceEvent = analysis.events.find(event => /появляется Кузьма/u.test(event.sourceText));
  const noticeEvent = analysis.events.find(event => /Он замечает пирог/u.test(event.sourceText));
  const negativeEvents = analysis.events.filter(event => /не ворует|не ест/u.test(event.clauseText || event.sourceText));
  assert.equal(dialogueEvent.sourceText, "Петрович: «Вот это пирог получился! Пусть пока остывает».");
  assert.ok(placementEvent.actions.some(action => action.id === "placement.put"));
  assert.ok(appearanceEvent.actions.some(action => action.id === "movement.appear"));
  assert.ok(noticeEvent.actions.some(action => action.id === "perception.notice"));
  assert.equal(noticeEvent.actions.find(action => action.id === "perception.notice").actorPhrase, "Кузьма");
  assert.ok(negativeEvents.length >= 1);
  assert.ok(negativeEvents.every(event => event.negated));
  assert.ok(negativeEvents.some(event => event.actions.some(action => action.id === "consumption.eat")));
});
