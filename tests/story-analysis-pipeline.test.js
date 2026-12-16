import test from "node:test";
import assert from "node:assert/strict";

import { createCharacter } from "../core/engine-contracts.js";

import {
  STORY_ANALYSIS_PIPELINE_VERSION,
  StoryAnalysisPipelineError,
  buildStoryAnalysisPipelinePrompt,
  directStoryWithSemanticAnalysis
} from "../core/story-analysis-pipeline.js";

function makeCharacters() {
  const petrovich = createCharacter({
    name: "Петрович",
    visualIdentity: {
      appearanceDescription: "Крепкий мужчина с густыми усами",
      bodyType: "Крепкий",
      faceDescription: "Круглое лицо",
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
    }
  });

  return [petrovich, kuzma];
}

function makeInput() {
  const characters = makeCharacters();

  return {
    story: [
      "Петрович сидит на лавочке и ест пирожок.",
      "Кузьма подкрадывается к нему.",
      "Кузьма пытается стащить второй пирожок.",
      "Петрович замечает Кузьму и сердито оборачивается.",
      "Кузьма пугается и убегает."
    ].join(" "),

    language: "ru",
    targetDurationSeconds: 30,
    visualStyle: "мультяшный 3D",
    aspectRatio: "9:16",
    characters,
    selectedCharacterIds: characters.map(character => character.id)
  };
}

test("exports the semantic analysis pipeline API", () => {
  assert.equal(STORY_ANALYSIS_PIPELINE_VERSION, "1.0");
  assert.equal(typeof StoryAnalysisPipelineError, "function");
  assert.equal(typeof buildStoryAnalysisPipelinePrompt, "function");
  assert.equal(typeof directStoryWithSemanticAnalysis, "function");
});

test("builds semantic analysis from the complete story", () => {
  const prompt = buildStoryAnalysisPipelinePrompt(makeInput());

  assert.equal(prompt.version, "1.0");
  assert.equal(prompt.reasoningVersion, "2.1");
  assert.equal(prompt.semanticAnalysis.events.length, 5);
  assert.equal(prompt.semanticAnalysis.analysis.eventCount, 5);
  assert.equal(prompt.semanticAnalysis.source.text, makeInput().story);
  assert.equal(prompt.semanticAnalysis.source.unitCount, 5);
  assert.equal(JSON.parse(prompt.user).semanticAnalysis.source.text, undefined);
});

test("recognizes actions and emotions in the story", () => {
  const prompt = buildStoryAnalysisPipelinePrompt(makeInput());
  const events = prompt.semanticAnalysis.events;

  assert.ok(events[0].actions.includes("sitting"));
  assert.ok(events[0].actions.includes("eating"));
  assert.ok(events[2].intents.includes("steal"));
  assert.equal(events[3].emotion, "angry");
  assert.equal(events[4].emotion, "afraid");
});

test("includes semantic analysis in the director input", () => {
  const prompt = buildStoryAnalysisPipelinePrompt(makeInput());

  assert.match(prompt.system, /предварительного смыслового анализа/i);
  assert.match(prompt.system, /исходный текст/i);

  const user = JSON.parse(prompt.user);

  assert.equal(
    user.semanticAnalysis.events.length,
    5
  );

  assert.ok(user.characterContext.characters.length === 2);
});

test("does not duplicate the semantic analysis JSON in the system prompt", () => {
  const prompt = buildStoryAnalysisPipelinePrompt(makeInput());
  const user = JSON.parse(prompt.user);

  assert.equal(user.semanticAnalysis.events.length, 5);
  assert.match(prompt.system, /передан в поле semanticAnalysis/i);
  assert.doesNotMatch(prompt.system, /"eventCount"\s*:/);
});

test("keeps reference assets out of the model payload while retaining them for production", () => {
  const input = makeInput();
  input.characters[0].additionalReferences = [
    { url: "https://private.example/petrovich.jpg", label: "portrait" }
  ];
  input.characters[0].referenceAssets = [
    { assetUrl: "https://private.example/petrovich.bin" }
  ];

  const prompt = buildStoryAnalysisPipelinePrompt(input);
  const user = JSON.parse(prompt.user);

  assert.match(prompt.user, /густыми усами/);
  assert.doesNotMatch(prompt.user, /private\.example|petrovich\.bin/);
  assert.equal(prompt.bundle.characterContext.characters[0].additionalReferences.length, 1);
  assert.equal(prompt.bundle.characterContext.characters[0].referenceAssets.length, 1);
  assert.equal(user.semanticAnalysis.events.length, 5);
});

test("preserves the original story and selected characters", () => {
  const input = makeInput();
  const prompt = buildStoryAnalysisPipelinePrompt(input);

  assert.equal(prompt.bundle.story, input.story);

  assert.deepEqual(
    prompt.bundle.selectedCharacterIds,
    input.selectedCharacterIds
  );

  assert.deepEqual(
    input.characters.map(character => character.name),
    ["Петрович", "Кузьма"]
  );
});

test("passes semantic analysis to the language model interpreter", async () => {
  const input = makeInput();
  let receivedPrompt = null;

  await assert.rejects(
    () => directStoryWithSemanticAnalysis(
      input,
      async prompt => {
        receivedPrompt = prompt;
        throw new Error("Intentional test stop");
      }
    ),
    StoryAnalysisPipelineError
  );

  assert.ok(receivedPrompt);
  assert.match(
    receivedPrompt.system,
    /предварительного смыслового анализа/i
  );

  const user = JSON.parse(receivedPrompt.user);

  assert.equal(user.semanticAnalysis.events.length, 5);
  assert.ok(user.semanticAnalysis.analysis.eventCount === 5);
});

test("rejects an invalid input", () => {
  assert.throws(
    () => buildStoryAnalysisPipelinePrompt(null),
    StoryAnalysisPipelineError
  );
});

test("rejects a missing interpreter", async () => {
  await assert.rejects(
    () => directStoryWithSemanticAnalysis(makeInput()),
    StoryAnalysisPipelineError
  );
});

test("does not start external generation", () => {
  const prompt = buildStoryAnalysisPipelinePrompt(makeInput());

  assert.ok(prompt.semanticAnalysis);
  assert.ok(prompt.responseFormat);
  assert.equal(prompt.bundle.story.length > 0, true);
});

test("passes embedded-negation scope from the local analyzer to the model", async () => {
  const input = makeInput();
  input.story = "Петрович попросил Кузьму не шуметь.";
  let receivedPrompt;

  await assert.rejects(
    () => directStoryWithSemanticAnalysis(input, async prompt => {
      receivedPrompt = prompt;
      throw new Error("Intentional test stop");
    }),
    StoryAnalysisPipelineError
  );

  const user = JSON.parse(receivedPrompt.user);
  const event = user.sourceSemanticAnalysis.events[0];
  assert.equal(event.negated, false);
  assert.equal(event.embeddedNegation, true);
  assert.equal(event.modality, "request");
  assert.equal(user.semanticRelationRegistryVersion, "0.2.0");
  assert.equal(user.semanticAnalysis.source.text, undefined);
  assert.equal(user.sourceSemanticAnalysis.events[0].sourceText, undefined);
  assert.equal(user.semanticRelationRegistry, undefined);
  assert.equal(user.semanticRelationRegistryVersion, "0.2.0");
});
