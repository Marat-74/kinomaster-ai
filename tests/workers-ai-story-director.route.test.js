import test from "node:test";
import assert from "node:assert/strict";

import worker from "../worker.js";
import { createCharacter } from "../core/engine-contracts.js";

function makeCharacter(name, appearance, personality) {
  return createCharacter({
    name,
    visualIdentity: {
      appearanceDescription: appearance,
      bodyType: "мультяшный",
      faceDescription: appearance,
      clothing: [],
      colors: [],
      distinctiveFeatures: [],
      visualStyle: "мультяшный 3D"
    },
    personality: {
      characterDescription: personality,
      behavior: personality,
      speakingStyle: "разговорный",
      emotionalTraits: ["добрый"]
    },
    preferredVoice: "male_russian",
    preferredLanguage: "ru"
  });
}

function makeModelAnswer(character) {
  return {
    title: "Пирожок для Кузьмы",
    logline: "Петрович делится пирожком с Кузьмой.",
    storyAnalysis: {
      premise: "Два героя встречаются во дворе.",
      protagonistIds: [character.id],
      goals: [
        {
          characterId: character.id,
          goal: "Поделиться пирожком",
          motivation: "Петрович хочет порадовать друга."
        }
      ],
      conflict: "Кузьма сначала думает, что пирожок ему не дадут.",
      turningPoints: ["Петрович протягивает пирожок."],
      ending: "Герои мирятся и едят вместе.",
      semanticEvents: [
        {
          id: "EVT-001",
          sourceText: "Петрович сидит во дворе и предлагает Кузьме пирожок.",
          actor: "Петрович",
          actionConcept: "posture.sit",
          patient: null,
          recipient: null,
          source: null,
          destination: "во дворе",
          instrument: null,
          manner: null,
          negation: false,
          embeddedNegation: false,
          modality: "completed",
          temporalOrder: 1,
          unresolvedReferences: []
        },
        {
          id: "EVT-002",
          sourceText: "Петрович сидит во дворе и предлагает Кузьме пирожок.",
          actor: "Петрович",
          actionConcept: "transfer.give",
          patient: "пирожок",
          recipient: "Кузьма",
          source: null,
          destination: null,
          instrument: null,
          manner: null,
          negation: false,
          embeddedNegation: false,
          modality: "completed",
          temporalOrder: 2,
          unresolvedReferences: []
        }
      ]
    },
    scenes: [
      {
        title: "У лавочки",
        description: "Петрович сидит на лавочке и зовёт Кузьму.",
        characterIds: [character.id],
        durationSeconds: 8,
        environment: {
          location: "двор",
          timeOfDay: "день",
          atmosphere: "добрая"
        },
        beats: [
          {
            type: "dialogue",
            description: "Петрович сидит во дворе и предлагает Кузьме пирожок.",
            characterIds: [character.id],
            action: "Петрович протягивает пирожок.",
            emotion: "happy",
            durationSeconds: 8,
            dialogue: [
              {
                characterId: character.id,
                text: "Кузьма, держи пирожок!",
                emotion: "happy",
                delivery: "доброжелательно"
              }
            ],
            camera: {
              framing: "medium",
              angle: "eye_level",
              movement: "slow_push_in",
              focus: "Петрович",
              composition: "balanced"
            }
          }
        ],
        continuity: [
          {
            type: "object_state",
            description: "Пирожок находится у Петровича.",
            value: "Петрович протягивает пирожок."
          }
        ],
        transition: {
          type: "end",
          description: "Сцена завершается."
        }
      }
    ]
  };
}

test("story director route requires the KinoMaster access key", async () => {
  let modelCalled = false;

  const response = await worker.fetch(
    new Request("https://kinomaster.test/api/story/direct", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ story: "Петрович встречает Кузьму." })
    }),
    {
      KINOMASTER_ACCESS_KEY: "test-secret",
      AI: {
        run: async () => {
          modelCalled = true;
          return { response: "{}" };
        }
      }
    }
  );

  assert.equal(response.status, 401);
  assert.equal(modelCalled, false);
});

test("image generation route requires the KinoMaster access key", async () => {
  let imageModelCalled = false;

  const response = await worker.fetch(
    new Request("https://kinomaster.test/api/image/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "Ключевой кадр мультфильма" })
    }),
    {
      KINOMASTER_ACCESS_KEY: "test-secret",
      AI: {
        run: async () => {
          imageModelCalled = true;
          return { image: new Uint8Array([1, 2, 3]) };
        }
      }
    }
  );

  assert.equal(response.status, 401);
  assert.equal(imageModelCalled, false);
});

test("image generation route returns a generated keyframe for an authorized request", async () => {
  let capturedModel;
  let capturedPrompt;

  const response = await worker.fetch(
    new Request("https://kinomaster.test/api/image/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-KinoMaster-Key": "test-secret"
      },
      body: JSON.stringify({ prompt: "Вертикальный мультяшный кадр: Петрович во дворе." })
    }),
    {
      KINOMASTER_ACCESS_KEY: "test-secret",
      AI: {
        run: async (model, input) => {
          capturedModel = model;
          capturedPrompt = input.prompt;
          return { image: new Uint8Array([1, 2, 3, 4]) };
        }
      }
    }
  );

  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.provider, "cloudflare");
  assert.equal(data.model, "@cf/black-forest-labs/flux-1-schnell");
  assert.equal(capturedModel, "@cf/black-forest-labs/flux-1-schnell");
  assert.match(capturedPrompt, /Петрович во дворе/);
  assert.equal(data.used_reference, false);
  assert.match(data.image_data_url, /^data:image\/jpeg;base64,/);
});

test("story director route calls Workers AI and returns a validated screenplay", async () => {
  const petrovich = makeCharacter(
    "Петрович",
    "Крепкий мужчина с густыми усами и клетчатой рубашкой",
    "Добрый и хитрый мужчина, любит шутить и пирожки"
  );

  const modelAnswer = makeModelAnswer(petrovich);
  let capturedModel;
  let capturedMessages;

  const response = await worker.fetch(
    new Request("https://kinomaster.test/api/story/direct", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-KinoMaster-Key": "test-secret"
      },
      body: JSON.stringify({
        story: "Петрович сидит во дворе и предлагает Кузьме пирожок.",
        language: "ru",
        targetDurationSeconds: 8,
        characters: [petrovich],
        selectedCharacterIds: [petrovich.id],
        visualStyle: "мультяшный 3D",
        aspectRatio: "9:16"
      })
    }),
    {
      KINOMASTER_ACCESS_KEY: "test-secret",
      AI: {
        run: async (model, input) => {
          capturedModel = model;
          capturedMessages = input.messages;
          return {
            response: JSON.stringify(modelAnswer),
            usage: { prompt_tokens: 1200, completion_tokens: 700 }
          };
        }
      }
    }
  );

  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.provider, "cloudflare-workers-ai");
  assert.equal(data.model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
  assert.equal(capturedModel, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
  assert.equal(capturedMessages.length, 2);
  assert.match(capturedMessages[0].content, /паспорта выбранных персонажей/i);
  assert.match(capturedMessages[1].content, /густыми усами/);
  assert.equal(data.screenplay.title, "Пирожок для Кузьмы");
  assert.equal(data.semanticAnalysis.version, "2.1");
  assert.equal(data.semanticEvents.length, 2);
  assert.equal(data.semanticEvents[1].recipient, "Кузьма");
  assert.equal(data.semanticEvents[1].actionConcept, "transfer.give");
  assert.equal(data.semanticAnalysis.source.text, "Петрович сидит во дворе и предлагает Кузьме пирожок.");
  assert.equal(data.semanticAnalysis.analysis.eventCount, 1);
  assert.equal(data.screenplay.scenes.length, 1);
  assert.equal(data.screenplay.scenes[0].beats[0].dialogue[0].text, "Кузьма, держи пирожок!");
  assert.equal(data.productionReady, true);
  assert.equal(data.mediaGenerationStarted, false);
  assert.equal(data.productionPlan.summary.sceneCount, 1);
  assert.equal(data.productionPlan.summary.shotCount, 1);
  assert.match(data.productionPlan.scenes[0].shots[0].visualPrompt, /Петрович сидит на лавочке/);
  assert.deepEqual(data.productionPlan.scenes[0].shots[0].characterIds, [petrovich.id]);
});

test("story director route rejects requests without characters before inference", async () => {
  let modelCalled = false;

  const response = await worker.fetch(
    new Request("https://kinomaster.test/api/story/direct", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-KinoMaster-Key": "test-secret"
      },
      body: JSON.stringify({
        story: "Петрович сидит на лавочке.",
        characters: []
      })
    }),
    {
      KINOMASTER_ACCESS_KEY: "test-secret",
      AI: {
        run: async () => {
          modelCalled = true;
          return { response: "{}" };
        }
      }
    }
  );

  assert.equal(response.status, 400);
  assert.equal(modelCalled, false);
});
