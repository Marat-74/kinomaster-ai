
import test from "node:test";
import assert from "node:assert/strict";

import {
  CHARACTER_LIBRARY_CONTEXT_VERSION,
  CharacterLibraryContextError,
  buildDirectorCharacterContext,
  buildDirectorInputBundle
} from "../core/character-library-context.js";

import { createCharacter } from "../core/engine-contracts.js";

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
    referenceAssets: [],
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
    preferredLanguage: "ru",
    referenceAssets: []
  });
}

test("exports the character library context API", () => {
  assert.equal(CHARACTER_LIBRARY_CONTEXT_VERSION, "1.0");
  assert.equal(typeof CharacterLibraryContextError, "function");
  assert.equal(typeof buildDirectorCharacterContext, "function");
  assert.equal(typeof buildDirectorInputBundle, "function");
});

test("passes selected characters from the library to the director", () => {
  const petrovich = makePetrovich();
  const kuzma = makeKuzma();

  const context = buildDirectorCharacterContext({
    characters: [petrovich, kuzma],
    selectedCharacterIds: [petrovich.id, kuzma.id]
  });

  assert.deepEqual(
    context.selectedCharacterIds,
    [petrovich.id, kuzma.id]
  );

  assert.equal(context.characters.length, 2);
  assert.equal(context.characters[0].name, "Петрович");
  assert.equal(context.characters[1].name, "Кузьма");
});

test("preserves appearance, personality, voice and prompt profiles", () => {
  const petrovich = makePetrovich();

  const context = buildDirectorCharacterContext({
    characters: [petrovich],
    selectedCharacterIds: [petrovich.id]
  });

  const character = context.characters[0];

  assert.match(
    character.visualIdentity.appearanceDescription,
    /густыми усами/
  );

  assert.match(character.personality.behavior, /пирожки/);
  assert.equal(character.preferredVoice, "male_russian");

  assert.equal(
    character.promptProfile.visualPrompt,
    "Сохранять внешность Петровича"
  );

  assert.deepEqual(
    character.negativeVisualConstraints,
    ["не менять усы"]
  );
});

test("normalizes legacy library records without referenceAssets", () => {
  const petrovich = makePetrovich();
  const kuzma = makeKuzma();

  // Records saved by older UI versions do not contain this newer field.
  delete petrovich.referenceAssets;
  kuzma.referenceAssets = null;

  const context = buildDirectorCharacterContext({
    characters: [petrovich, kuzma],
    selectedCharacterIds: [petrovich.id, kuzma.id]
  });

  assert.deepEqual(
    context.characters.map(character => character.referenceAssets),
    [[], []]
  );

  // Compatibility normalization must not rewrite the browser's stored records.
  assert.equal(Object.hasOwn(petrovich, "referenceAssets"), false);
  assert.equal(kuzma.referenceAssets, null);
});

test("rejects malformed non-array referenceAssets instead of silently dropping data", () => {
  const petrovich = makePetrovich();
  petrovich.referenceAssets = { image: "unexpected" };

  assert.throws(
    () => buildDirectorCharacterContext({ characters: [petrovich] }),
    error => error instanceof CharacterLibraryContextError
      && /referenceAssets must be an array/.test(error.message)
  );
});

test("uses all library characters when selection is omitted", () => {
  const petrovich = makePetrovich();
  const kuzma = makeKuzma();

  const context = buildDirectorCharacterContext({
    characters: [petrovich, kuzma]
  });

  assert.equal(context.characters.length, 2);
});

test("uses only explicitly selected characters", () => {
  const petrovich = makePetrovich();
  const kuzma = makeKuzma();

  const context = buildDirectorCharacterContext({
    characters: [petrovich, kuzma],
    selectedCharacterIds: [kuzma.id]
  });

  assert.equal(context.characters.length, 1);
  assert.equal(context.characters[0].name, "Кузьма");
});

test("rejects a selected character missing from the library", () => {
  const petrovich = makePetrovich();

  assert.throws(
    () => buildDirectorCharacterContext({
      characters: [petrovich],
      selectedCharacterIds: ["missing_character"]
    }),
    CharacterLibraryContextError
  );
});

test("rejects duplicate library IDs and duplicate selections", () => {
  const petrovich = makePetrovich();

  assert.throws(
    () => buildDirectorCharacterContext({
      characters: [petrovich, petrovich]
    }),
    CharacterLibraryContextError
  );

  assert.throws(
    () => buildDirectorCharacterContext({
      characters: [petrovich],
      selectedCharacterIds: [petrovich.id, petrovich.id]
    }),
    CharacterLibraryContextError
  );
});

test("rejects invalid prompt profile fields", () => {
  const petrovich = makePetrovich();

  petrovich.promptProfile = {
    visualPrompt: 123
  };

  assert.throws(
    () => buildDirectorCharacterContext({
      characters: [petrovich]
    }),
    CharacterLibraryContextError
  );
});

test("builds a complete director input bundle", () => {
  const petrovich = makePetrovich();
  const kuzma = makeKuzma();

  const bundle = buildDirectorInputBundle({
    story: "Петрович сидит на лавочке и ест пирожок. Кузьма пытается стащить второй.",
    language: "ru",
    targetDurationSeconds: 60,
    visualStyle: "мультяшный 3D",
    aspectRatio: "9:16",
    characters: [petrovich, kuzma],
    selectedCharacterIds: [petrovich.id, kuzma.id],
    productionPreferences: {
      voiceLanguage: "ru"
    }
  });

  assert.equal(bundle.language, "ru");
  assert.equal(bundle.targetDurationSeconds, 60);
  assert.equal(bundle.aspectRatio, "9:16");
  assert.equal(bundle.characterContext.characters.length, 2);

  assert.match(bundle.story, /Петрович/);
  assert.ok(bundle.directorRequirements.length > 0);

  assert.ok(
    bundle.directorRequirements.some(
      item => item.includes("cause-and-effect")
    )
  );
});

test("does not modify original character records", () => {
  const petrovich = makePetrovich();
  const originalName = petrovich.name;

  buildDirectorCharacterContext({
    characters: [petrovich]
  });

  assert.equal(petrovich.name, originalName);
});

test("rejects an empty story and an oversized story", () => {
  const petrovich = makePetrovich();

  assert.throws(
    () => buildDirectorInputBundle({
      story: "   ",
      characters: [petrovich]
    }),
    CharacterLibraryContextError
  );

  assert.throws(
    () => buildDirectorInputBundle({
      story: "x".repeat(20001),
      characters: [petrovich]
    }),
    CharacterLibraryContextError
  );
});



  
