
import test from "node:test";
import assert from "node:assert/strict";

import { createCharacter } from "../core/engine-contracts.js";
import { directLibraryStory } from "../core/library-driven-director.js";
import { createStoryInterpreter } from "../core/story-interpreter.js";

function makeCharacters() {
  const petrovich = createCharacter({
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

  const kuzma = createCharacter({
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

  return [petrovich, kuzma];
}

function makeInput() {
  const characters = makeCharacters();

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
    characters,
    selectedCharacterIds: characters.map(character => character.id),
    productionPreferences: {
      voiceLanguage: "ru"
    }
  };
}

function makeModelAnswer(input) {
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

test(
  "connects character library, director and interpreter without external AI",
  async () => {
    const input = makeInput();
    let capturedUrl;
    let capturedRequest;

    const interpreter = createStoryInterpreter({
      baseUrl: "http://localhost:1234/v1",
      model: "local-test-model",

      fetchImpl: async (url, options) => {
        capturedUrl = url;
        capturedRequest = JSON.parse(options.body);

        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify(makeModelAnswer(input))
                }
              }
            ]
          })
        };
      }
    });

    const result = await directLibraryStory(input, interpreter);

    assert.equal(
      capturedUrl,
      "http://localhost:1234/v1/chat/completions"
    );

    assert.equal(
      capturedRequest.model,
      "local-test-model"
    );

    assert.equal(
      capturedRequest.response_format.type,
      "json_object"
    );

    assert.match(
      capturedRequest.messages[0].content,
      /полные текстовые паспорта выбранных персонажей/i
    );

    assert.match(
      capturedRequest.messages[1].content,
      /густыми усами/
    );

    assert.match(
      capturedRequest.messages[1].content,
      /коричневый жилет/
    );

    assert.equal(
      result.screenplay.title,
      "Второй пирожок"
    );

    assert.equal(
      result.screenplay.scenes.length,
      1
    );

    assert.equal(
      result.screenplay.scenes[0].beats.length,
      2
    );

    assert.deepEqual(
      result.screenplay.characterIds,
      input.selectedCharacterIds
    );

    assert.ok(
      result.directorNotes.some(
        note => note.includes("Полные паспорта")
      )
    );
  }
);
