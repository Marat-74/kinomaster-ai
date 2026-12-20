import test from "node:test";
import assert from "node:assert/strict";

import { createCharacter } from "../core/engine-contracts.js";

import {
  STORY_ANALYSIS_PIPELINE_VERSION,
  StoryAnalysisPipelineError,
  buildStoryAnalysisPipelinePrompt,
  directStoryWithSemanticAnalysis
} from "../core/story-analysis-pipeline.js";

import { reasonAboutStory } from "../core/story-reasoning-v2.js";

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

test("sends the compact measured payload to the actual director call", async () => {
  const input = makeInput();
  let receivedPrompt;

  await assert.rejects(
    () => directStoryWithSemanticAnalysis(input, async prompt => {
      receivedPrompt = prompt;
      const user = JSON.parse(prompt.user);
      assert.equal(user.sourceSemanticAnalysis, undefined);
      assert.equal(user.sourceEventChecklist, undefined);
      assert.ok(user.semanticAnalysis.events.length > 0);
      assert.ok(prompt.user.length < 19000, `runtime director payload too large: ${prompt.user.length}`);
      throw Object.assign(new Error("Intentional context-stop test"), { retryable: false });
    }),
    StoryAnalysisPipelineError
  );

  assert.ok(receivedPrompt);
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
  const event = user.semanticAnalysis.events[0];
  assert.equal(event.negated, false);
  assert.equal(event.embeddedNegation, true);
  assert.equal(event.modality, "request");
  assert.equal(user.semanticAnalysis.source.text, undefined);
  assert.equal(user.sourceSemanticAnalysis, undefined);
  assert.equal(user.sourceEventChecklist, undefined);
  assert.equal(user.semanticRelationRegistry, undefined);
  assert.equal(user.semanticRelationRegistryVersion, "0.2.0");
});


test("resolves actors, separates action ownership, and grounds pronouns in the complete Petrovich-Kuzma story", () => {
  const [petrovich, kuzma] = makeCharacters();
  const story = [
    "Петрович позвал Кузьму во двор и попросил принести корзину из сарая.",
    "Кузьма сказал, что сначала покормит кур, а потом принесёт её.",
    "Петрович рассердился и ответил, что кур уже покормили.",
    "Тогда Кузьма побежал в сарай, взял корзину и отдал её Петровичу.",
    "Но тот обнаружил, что корзина пустая, и спросил, куда делись яблоки.",
    "Кузьма признался, что отнёс их соседу, потому что тот вчера угостил его пирожками."
  ].join(" ");
  const analysis = reasonAboutStory({
    text: story,
    language: "ru",
    characters: [
      { id: petrovich.id, name: petrovich.name },
      { id: kuzma.id, name: kuzma.name }
    ]
  });

  assert.equal(analysis.events.length, 6);
  assert.equal(analysis.events[0].actorCharacterId, petrovich.id);
  assert.equal(analysis.events[1].actorCharacterId, kuzma.id);
  assert.equal(analysis.events[2].actorCharacterId, petrovich.id);
  assert.equal(analysis.events[3].actorCharacterId, kuzma.id);
  assert.equal(analysis.events[4].actorCharacterId, petrovich.id);
  assert.equal(analysis.events[5].actorCharacterId, kuzma.id);

  assert.deepEqual(analysis.events[3].actionSequence.map(item => item.action), [
    "running", "taking_object", "giving_object"
  ]);
  assert.ok(analysis.events[1].embeddedPropositions[0].actions.includes("feeding"));
  assert.ok(analysis.events[1].embeddedPropositions[0].actions.includes("carrying_object"));
  assert.equal(analysis.events[2].embeddedPropositions[0].actorCharacterId, null);
  assert.ok(analysis.events[5].resolvedReferences.some(ref =>
    ref.pronoun === "их" && ref.referent === "яблоки"
  ));
  assert.ok(analysis.events[5].resolvedReferences.some(ref =>
    ref.pronoun === "тот" && ref.referent === "сосед"
  ));
  assert.ok(analysis.events[5].resolvedReferences.some(ref =>
    ref.pronoun === "его" && ref.characterId === kuzma.id
  ));

  const petrovichSummary = analysis.characters.find(character => character.id === petrovich.id);
  const kuzmaSummary = analysis.characters.find(character => character.id === kuzma.id);
  assert.ok(petrovichSummary.actions.includes("requesting"));
  assert.ok(petrovichSummary.actions.includes("discovering"));
  assert.ok(!petrovichSummary.actions.includes("feeding"));
  assert.ok(!petrovichSummary.actions.includes("running"));
  assert.ok(kuzmaSummary.actions.includes("running"));
  assert.ok(kuzmaSummary.actions.includes("taking_object"));
  assert.ok(!kuzmaSummary.actions.includes("discovering"));
});


test("keeps the director prompt compact without discarding the full API analysis", () => {
  const input = makeInput();
  const prompt = buildStoryAnalysisPipelinePrompt(input);
  const user = JSON.parse(prompt.user);

  assert.equal(user.sourceSemanticAnalysis, undefined);
  assert.equal(user.sourceEventChecklist, undefined);
  assert.equal(user.semanticAnalysis.events.length, prompt.semanticAnalysis.events.length);
  assert.equal(user.semanticAnalysis.events[0].sourceText, undefined);
  assert.equal(user.semanticAnalysis.events[0].actions, undefined);
  assert.equal(user.semanticAnalysis.events[0].embeddedPropositions, undefined);
  assert.ok("action" in user.semanticAnalysis.events[0]);
  assert.equal(user.semanticAnalysis.events[0].resolvedReferences.length, 0);
  assert.equal(prompt.semanticAnalysis.source.text, input.story);
  assert.match(prompt.semanticAnalysis.events[0].text, /Петрович/);
  assert.equal(prompt.semanticAnalysis.characters.length, 2);
});

test("keeps a longer Russian story inside a bounded director input", () => {
  const input = makeInput();
  input.story = [
    "Утром Петрович вышел во двор и увидел Кузьму возле сарая.",
    "Кузьма держал корзину и посмотрел на Петровича.",
    "Петрович спросил, куда тот собирается.",
    "Кузьма ответил, что хочет отнести яблоки соседу.",
    "Вчера сосед угостил Кузьму горячими пирожками.",
    "Поэтому гусёнок решил отблагодарить соседа.",
    "Петрович удивился и попросил показать корзину.",
    "Кузьма осторожно поставил корзину на землю.",
    "В корзине лежали красные яблоки из сада.",
    "Петрович улыбнулся и одобрил задумку.",
    "В этот момент сосед вошёл во двор.",
    "Он принёс пустую тарелку и поздоровался.",
    "Кузьма протянул соседу одно яблоко.",
    "Сосед поблагодарил гусёнка и рассмеялся.",
    "Петрович пригласил всех выпить чаю.",
    "Герои вместе направились к дому."
  ].join(" ");

  const prompt = buildStoryAnalysisPipelinePrompt(input);
  const user = JSON.parse(prompt.user);

  assert.equal(user.semanticAnalysis.events.length, prompt.semanticAnalysis.events.length);
  assert.equal(user.sourceSemanticAnalysis, undefined);
  assert.equal(user.sourceEventChecklist, undefined);
  assert.equal(prompt.semanticAnalysis.source.text, input.story);
  assert.deepEqual(user.semanticAnalysis.events.map(event => event.sequence), Array.from({ length: 16 }, (_, index) => index + 1));
  assert.ok(user.semanticAnalysis.events.every(event => event.sourceText === undefined));
  assert.ok(user.semanticAnalysis.events.every(event => event.actionSequence.length <= 3));
});

test("preserves the underlying model provider failure and repair attempt count", async () => {
  const providerFailure = "Cloudflare Workers AI structured-output request failed: schema validation rejected response_format";
  await assert.rejects(
    () => directStoryWithSemanticAnalysis(makeInput(), async () => {
      throw new Error(providerFailure);
    }),
    error => {
      assert.ok(error instanceof StoryAnalysisPipelineError);
      assert.match(error.message, /semantic analysis and directing pipeline failed/i);
      assert.match(error.details.cause, /Cloudflare Workers AI structured-output request failed/);
      assert.match(error.details.cause, /schema validation rejected response_format/);
      assert.equal(error.details.directorAttempts, 3);
      return true;
    }
  );
});

test("bounds semantic hints for long stories while preserving the complete source story", () => {
  const input = makeInput();
  input.story = Array.from(
    { length: 75 },
    (_, index) => `Кузьма смотрит на Петровича и улыбается в эпизоде номер ${index + 1}.`
  ).join(" ");
  const prompt = buildStoryAnalysisPipelinePrompt(input);
  const user = JSON.parse(prompt.user);

  assert.equal(prompt.semanticAnalysis.events.length, 75);
  assert.equal(user.story, input.story);
  assert.equal(user.semanticAnalysis.events.length, 75);
  assert.equal(user.semanticAnalysis.omittedEventCount, 0);
  assert.equal(user.semanticAnalysis.events.at(-1).sequence, 75);
  assert.deepEqual(user.semanticAnalysis.events.map(event => event.sequence), Array.from({ length: 75 }, (_, index) => index + 1));
});


test("keeps two- and four-scene story payloads within the message context budget", () => {
  const scenes = [
    "Петрович ставит пирог на стол во дворе.",
    "Кузьма замечает пирог и подходит к столу.",
    "Кузьма забирается на скамейку и берёт кусочек.",
    "Петрович замечает пропажу и зовёт Кузьму."
  ];

  for (const sceneCount of [2, 4]) {
    const input = {
      ...makeInput(),
      story: scenes.slice(0, sceneCount).join(" "),
      targetDurationSeconds: 60
    };
    const prompt = buildStoryAnalysisPipelinePrompt(input);
    const estimatedMessageTokens = Math.ceil(
      (prompt.system.length + prompt.user.length) / 2
    );
    const user = JSON.parse(prompt.user);

    assert.equal(prompt.semanticAnalysis.events.length, sceneCount);
    assert.equal(user.semanticAnalysis.events.length, sceneCount);
    assert.equal(user.semanticAnalysis.omittedEventCount, 0);
    assert.ok(
      estimatedMessageTokens <= 20000,
      `${sceneCount} scenes estimated at ${estimatedMessageTokens} message tokens`
    );
  }
});
