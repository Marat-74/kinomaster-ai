
import test from "node:test";
import assert from "node:assert/strict";

import {
  STORY_DIRECTOR_VERSION,
  StoryDirectorError,
  buildDirectorPrompt,
  createStructuredScreenplay,
  directStory
} from "../core/story-director.js";

function makeInput() {
  return {
    story: "Кузьма нашёл пирожок во дворе и решил поделиться им с Петровичем.",
    language: "ru",
    targetDurationSeconds: 30,
    characters: [
      {
        id: "kuzma",
        name: "Кузьма",
        visualIdentity: {
          appearanceDescription: "Белый гусь",
          clothing: ["коричневый жилет", "клетчатая кепка"],
          distinctiveFeatures: ["оранжевый клюв"]
        },
        personality: {
          characterDescription: "Любопытный и озорной",
          behavior: "Любит пирожки",
          speakingStyle: "Весёлый"
        }
      },
      {
        id: "petrovich",
        name: "Петрович",
        visualIdentity: {
          appearanceDescription: "Крепкий мужчина с усами",
          clothing: ["клетчатая рубашка"],
          distinctiveFeatures: ["густые усы"]
        },
        personality: {
          characterDescription: "Добродушный хитрец",
          behavior: "Любит шутить",
          speakingStyle: "Разговорный"
        }
      }
    ]
  };
}

function makeInterpretation() {
  return {
    title: "Пирожок для Петровича",
    logline: "Кузьма находит пирожок и решает поделиться им.",
    storyAnalysis: {
      premise: "Маленькая находка становится поводом для дружеского поступка.",
      protagonistIds: ["kuzma"],
      goals: [{
        characterId: "kuzma",
        goal: "Поделиться пирожком",
        motivation: "Он хочет порадовать Петровича."
      }],
      conflict: "Кузьма сомневается, хватит ли пирожка на двоих.",
      turningPoints: ["Кузьма замечает Петровича."],
      ending: "Герои делят пирожок.",
      semanticEvents: [
        {
          id: "EVT-001",
          sourceText: "Кузьма нашёл пирожок во дворе и решил поделиться им с Петровичем.",
          actor: "Кузьма",
          actionConcept: "perception.find",
          patient: "пирожок",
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
          sourceText: "Кузьма нашёл пирожок во дворе и решил поделиться им с Петровичем.",
          actor: "Кузьма",
          actionConcept: "transfer.give",
          patient: "пирожок",
          recipient: "Петрович",
          source: null,
          destination: null,
          instrument: null,
          manner: null,
          negation: false,
          embeddedNegation: false,
          modality: "intention",
          temporalOrder: 2,
          unresolvedReferences: []
        }
      ]
    },
    scenes: [
      {
        title: "Находка во дворе",
        description: "Кузьма замечает пирожок возле крыльца.",
        characterIds: ["kuzma"],
        durationSeconds: 8,
        environment: {
          location: "двор фермы",
          timeOfDay: "утро",
          atmosphere: "спокойная"
        },
        beats: [{
          type: "action",
          description: "Кузьма замечает пирожок и подходит к нему.",
          characterIds: ["kuzma"],
          action: "approaches the pie",
          emotion: "curious",
          durationSeconds: 4,
          dialogue: []
        }],
        continuity: [{
          type: "object_state",
          description: "Пирожок остаётся возле крыльца.",
          value: "лежит возле крыльца"
        }],
        transition: {
          type: "cut",
          description: "Переход к встрече с Петровичем."
        }
      },
      {
        title: "Угощение",
        description: "Кузьма предлагает пирожок Петровичу.",
        characterIds: ["kuzma", "petrovich"],
        durationSeconds: 12,
        environment: {
          location: "двор фермы",
          timeOfDay: "утро"
        },
        beats: [{
          type: "dialogue",
          description: "Кузьма протягивает пирожок Петровичу.",
          characterIds: ["kuzma", "petrovich"],
          emotion: "happy",
          durationSeconds: 5,
          dialogue: [
            {
              characterId: "kuzma",
              text: "Петрович, давай пополам!",
              emotion: "happy",
              delivery: "радостно"
            },
            {
              characterId: "petrovich",
              text: "Вот это по-дружески!",
              emotion: "happy",
              delivery: "добродушно"
            }
          ]
        }],
        continuity: [],
        transition: {
          type: "end",
          description: "Завершение истории."
        }
      }
    ]
  };
}

test("exports story director API and version", () => {
  assert.equal(STORY_DIRECTOR_VERSION, "1.0");
  assert.equal(typeof buildDirectorPrompt, "function");
  assert.equal(typeof createStructuredScreenplay, "function");
  assert.equal(typeof directStory, "function");
  assert.equal(typeof StoryDirectorError, "function");
});

test("builds a Russian directing prompt with character identity", () => {
  const prompt = buildDirectorPrompt(makeInput());

  assert.match(prompt.system, /драматургию/);
  assert.match(prompt.system, /JSON/);
  assert.match(prompt.user, /Кузьма/);
  assert.match(prompt.user, /коричневый жилет/);
  assert.equal(
    prompt.responseFormat.scenes[0].beats[0].dialogue[0].characterId,
    "ID говорящего"
  );
  assert.equal(
    prompt.responseFormat.storyAnalysis.semanticEvents[0].actionConcept,
    "normalized.action_concept"
  );
});

test("creates a validated multi-scene screenplay", () => {
  const result = createStructuredScreenplay(
    makeInput(),
    makeInterpretation()
  );

  assert.equal(result.version, STORY_DIRECTOR_VERSION);
  assert.equal(result.project.language, "ru");
  assert.equal(result.project.status, "planning");
  assert.equal(result.screenplay.scenes.length, 2);
  assert.equal(result.semanticEvents.length, 2);
  assert.equal(result.semanticEvents[1].modality, "intention");
  assert.equal(result.screenplay.scenes[1].beats[0].dialogue.length, 2);
  assert.equal(
    result.screenplay.scenes[1].beats[0].dialogue[0].characterId,
    "kuzma"
  );
  assert.equal(result.screenplay.targetDurationSeconds, 20);
  assert.equal(
    result.screenplay.metadata.source,
    "language_model_interpretation"
  );
  assert.ok(result.directorNotes.some(note => note.includes("не запускалась")));
});

test("directStory passes the prompt to an injected interpreter", async () => {
  let receivedPrompt;

  const result = await directStory(makeInput(), async prompt => {
    receivedPrompt = prompt;
    return makeInterpretation();
  });

  assert.ok(receivedPrompt.system.includes("профессиональный сценарист"));
  assert.equal(result.screenplay.title, "Пирожок для Петровича");
});

test("accepts JSON string from the interpreter", async () => {
  const result = await directStory(makeInput(), async () =>
    JSON.stringify(makeInterpretation())
  );

  assert.equal(result.screenplay.scenes.length, 2);
});

test("rejects malformed JSON", async () => {
  await assert.rejects(
    () => directStory(makeInput(), async () => "{broken json"),
    error => error instanceof StoryDirectorError
      && /valid JSON/.test(error.message)
  );
});

test("rejects unknown character references", () => {
  const interpretation = makeInterpretation();
  interpretation.scenes[0].characterIds = ["unknown-character"];

  assert.throws(
    () => createStructuredScreenplay(makeInput(), interpretation),
    error => error instanceof StoryDirectorError
      && /unknown character ID/.test(error.message)
  );
});

test("rejects unsupported emotions", () => {
  const interpretation = makeInterpretation();
  interpretation.scenes[0].beats[0].emotion = "ecstatic";

  assert.throws(
    () => createStructuredScreenplay(makeInput(), interpretation),
    error => error instanceof StoryDirectorError
      && /emotion is not supported/.test(error.message)
  );
});

test("rejects empty stories and missing interpreters", async () => {
  assert.throws(
    () => buildDirectorPrompt({ story: "   " }),
    StoryDirectorError
  );

  await assert.rejects(
    () => directStory(makeInput()),
    error => error instanceof StoryDirectorError
      && /interpreter must be provided/.test(error.message)
  );
});

test("rejects stories exceeding the length limit", async () => {
  const input = makeInput();
  input.story = "x".repeat(20001);

  await assert.rejects(
    () => directStory(input, async () => makeInterpretation()),
    RangeError
  );
});

test("rejects malformed structured semantic events", () => {
  const interpretation = makeInterpretation();
  delete interpretation.storyAnalysis.semanticEvents[0].recipient;
  assert.throws(
    () => createStructuredScreenplay(makeInput(), interpretation),
    error => error instanceof StoryDirectorError
      && /semanticEvents failed contract validation/.test(error.message)
  );
});

test("preserves semantic events and reports a warning when source text is not an original sentence", () => {
  const interpretation = makeInterpretation();
  interpretation.storyAnalysis.semanticEvents[0].sourceText = "Петрович украл золотую корону.";

  const result = createStructuredScreenplay(makeInput(), interpretation);

  assert.equal(result.semanticEvents.length, 2);
  assert.equal(result.semanticEvents[0].sourceText, "Петрович украл золотую корону.");
  assert.equal(result.semanticSourceWarnings.length, 1);
  assert.equal(result.semanticSourceWarnings[0].eventId, "EVT-001");
  assert.equal(result.semanticSourceWarnings[0].sourceText, "Петрович украл золотую корону.");
  assert.equal(result.screenplay.metadata.semanticSourceWarnings.length, 1);
  assert.ok(result.directorNotes.some(note => note.includes("события сохранены")));
});

test("keeps semantic source validation strict for malformed event structures", () => {
  const interpretation = makeInterpretation();
  delete interpretation.storyAnalysis.semanticEvents[0].recipient;

  assert.throws(
    () => createStructuredScreenplay(makeInput(), interpretation),
    error => error instanceof StoryDirectorError
      && /semanticEvents failed contract validation/.test(error.message)
  );
});


test("accepts semantic source sentences containing quoted dialogue and punctuation", () => {
  const input = makeInput();
  input.story = "Петрович сказал: «Вот пирог!» — и отошёл от стола. Кузьма улыбнулся.";
  const interpretation = makeInterpretation();
  interpretation.storyAnalysis.semanticEvents = interpretation.storyAnalysis.semanticEvents.map((event, index) => ({
    ...event,
    id: `EVT-${String(index + 1).padStart(3, "0")}`,
    sourceText: index === 0
      ? "Петрович сказал: «Вот пирог!» — и отошёл от стола."
      : "Кузьма улыбнулся."
  }));
  assert.doesNotThrow(() => createStructuredScreenplay(input, interpretation));
});

test("accepts exact source sentences with parenthetical punctuation", () => {
  const input = makeInput();
  input.story = "Кузьма увидел пирог (он был ещё горячим). Петрович отошёл.";
  const interpretation = makeInterpretation();
  interpretation.storyAnalysis.semanticEvents = interpretation.storyAnalysis.semanticEvents.map((event, index) => ({
    ...event,
    id: `EVT-${String(index + 1).padStart(3, "0")}`,
    sourceText: index === 0
      ? "Кузьма увидел пирог (он был ещё горячим)."
      : "Петрович отошёл."
  }));
  assert.doesNotThrow(() => createStructuredScreenplay(input, interpretation));
});
