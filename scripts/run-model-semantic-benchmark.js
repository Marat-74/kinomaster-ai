#!/usr/bin/env node

import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createCharacter } from "../core/engine-contracts.js";
import { validateSemanticEvents } from "../core/semantic-event-contracts.js";

const FIXTURE_COUNT = 5;
const DEFAULT_LIMIT = 5;
const DEFAULT_DELAY_MS = 1000;

function readOption(name, fallback) {
  const index = process.argv.indexOf(name);
  return index < 0 ? fallback : process.argv[index + 1];
}

function hasFlag(name) {
  return process.argv.includes(name);
}

function makeCharacters() {
  const petrovich = createCharacter({
    name: "Петрович",
    visualIdentity: {
      appearanceDescription: "Крепкий мужчина с густыми усами и растрёпанными волосами",
      bodyType: "Крепкий",
      faceDescription: "Круглое лицо, густые усы",
      clothing: ["клетчатая рубашка", "тёмные брюки", "домашние тапочки"],
      colors: ["коричневый", "тёмный"],
      distinctiveFeatures: ["густые усы"],
      visualStyle: "мультяшный 3D"
    },
    personality: {
      characterDescription: "Добрый, хитрый мужчина",
      behavior: "Любит шутить и пирожки",
      speakingStyle: "Разговорный русский",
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
      faceDescription: "Белая голова и оранжевый клюв",
      clothing: ["клетчатая кепка", "коричневый заплатанный жилет"],
      colors: ["белый", "коричневый", "оранжевый"],
      distinctiveFeatures: ["оранжевый клюв"],
      visualStyle: "мультяшный 3D"
    },
    personality: {
      characterDescription: "Озорной, хитрый гусь",
      behavior: "Любит пирожки и приключения",
      speakingStyle: "Весёлый разговорный русский",
      emotionalTraits: ["любопытный", "озорной"]
    },
    preferredVoice: "young_male_russian",
    preferredLanguage: "ru"
  });

  return [petrovich, kuzma];
}

async function loadGoldCases() {
  const cases = [];
  for (let phase = 1; phase <= FIXTURE_COUNT; phase += 1) {
    const path = new URL(
      `../tests/fixtures/russian-semantic-gold-phase-${phase}.json`,
      import.meta.url
    );
    const fixture = JSON.parse(await readFile(path, "utf8"));
    cases.push(...fixture.cases);
  }
  return cases;
}

function parseEndpoint(value) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("KINOMASTER_API_URL must use HTTP or HTTPS.");
  }
  if (url.pathname.endsWith("/api/story/direct")) return url.toString();
  return new URL("/api/story/direct", url.origin).toString();
}

async function run() {
  if (hasFlag("--help")) {
    console.log([
      "Usage:",
      "  KINOMASTER_API_URL=https://preview-worker.example KINOMASTER_ACCESS_KEY=... node scripts/run-model-semantic-benchmark.js --dry-run",
      "  KINOMASTER_API_URL=... KINOMASTER_ACCESS_KEY=... node scripts/run-model-semantic-benchmark.js --limit 5",
      "  KINOMASTER_API_URL=... KINOMASTER_ACCESS_KEY=... node scripts/run-model-semantic-benchmark.js --all",
      "",
      "Options: --limit 1..100 (default 5), --offset 0..99 (default 0), --all, --delay-ms 0..60000 (default 1000),",
      "--output <path>, --dry-run, --help.",
      "A live run sends one request per case to /api/story/direct and consumes model quota."
    ].join("\n"));
    return;
  }

  const outputPath = resolve(readOption("--output", "model-semantic-events.json"));
  const limit = hasFlag("--all")
    ? 100
    : Number(readOption("--limit", String(DEFAULT_LIMIT)));
  const offset = Number(readOption("--offset", "0"));
  const delayMs = Number(readOption("--delay-ms", String(DEFAULT_DELAY_MS)));

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error("--limit must be an integer from 1 to 100.");
  }
  if (!Number.isInteger(offset) || offset < 0 || offset > 99) {
    throw new Error("--offset must be an integer from 0 to 99.");
  }
  if (!Number.isInteger(delayMs) || delayMs < 0 || delayMs > 60000) {
    throw new Error("--delay-ms must be an integer from 0 to 60000.");
  }

  const goldCases = await loadGoldCases();
  const selectedCases = goldCases.slice(offset, hasFlag("--all") ? undefined : offset + limit);

  if (hasFlag("--dry-run")) {
    console.log(JSON.stringify({
      dryRun: true,
      selectedCases: selectedCases.map(item => ({ id: item.id, text: item.text })),
      requestCount: selectedCases.length,
      note: "No network requests were made."
    }, null, 2));
    return;
  }

  const apiUrlValue = process.env.KINOMASTER_API_URL;
  const accessKey = process.env.KINOMASTER_ACCESS_KEY;
  if (!apiUrlValue || !accessKey) {
    throw new Error("Set KINOMASTER_API_URL and KINOMASTER_ACCESS_KEY. Never put the access key in source code or command history.");
  }

  const endpoint = parseEndpoint(apiUrlValue);
  const characters = makeCharacters();
  const selectedCharacterIds = characters.map(character => character.id);
  const semanticEvents = [];
  const requestResults = [];

  for (let index = 0; index < selectedCases.length; index += 1) {
    const item = selectedCases[index];
    const startedAt = new Date().toISOString();

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-KinoMaster-Key": accessKey
        },
        body: JSON.stringify({
          story: item.text,
          language: "ru",
          targetDurationSeconds: 30,
          visualStyle: "мультяшный 3D",
          aspectRatio: "9:16",
          characters,
          selectedCharacterIds,
          productionPreferences: { voiceLanguage: "ru" }
        }),
        signal: AbortSignal.timeout(180000)
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${payload.details || payload.error || "Unknown API error"}`);
      }

      if (!Array.isArray(payload.semanticEvents) || payload.semanticEvents.length === 0) {
        throw new Error("API response did not contain semanticEvents.");
      }

      const validated = validateSemanticEvents(payload.semanticEvents);
      for (const event of validated) {
        semanticEvents.push({
          ...event,
          id: `${item.id}:${event.id}`
        });
      }

      requestResults.push({
        caseId: item.id,
        status: "success",
        eventCount: validated.length,
        provider: payload.provider || null,
        model: payload.model || null,
        startedAt,
        completedAt: new Date().toISOString()
      });
      console.log(`[${index + 1}/${selectedCases.length}] ${item.id}: ${validated.length} semantic event(s)`);
    } catch (error) {
      requestResults.push({
        caseId: item.id,
        status: "failed",
        error: String(error?.message || error),
        startedAt,
        completedAt: new Date().toISOString()
      });
      console.error(`[${index + 1}/${selectedCases.length}] ${item.id}: ${error.message}`);
    }

    if (index < selectedCases.length - 1 && delayMs > 0) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, delayMs));
    }
  }

  const output = {
    semanticEvents,
    metadata: {
      benchmark: "KinoMaster Russian Semantic Gold",
      totalGoldCases: goldCases.length,
      requestedCases: selectedCases.length,
      completedCases: requestResults.filter(item => item.status === "success").length,
      failedCases: requestResults.filter(item => item.status === "failed").length,
      generatedEventCount: semanticEvents.length,
      provider: [...new Set(requestResults.map(item => item.provider).filter(Boolean))],
      model: [...new Set(requestResults.map(item => item.model).filter(Boolean))],
      generatedAt: new Date().toISOString()
    },
    requestResults
  };

  await writeFile(outputPath, JSON.stringify(output, null, 2) + "\n", "utf8");
  console.log(JSON.stringify({ outputPath, ...output.metadata }, null, 2));

  if (output.metadata.failedCases > 0 || output.metadata.completedCases !== selectedCases.length) {
    process.exitCode = 1;
  }
}

run().catch(error => {
  console.error(`Model semantic benchmark failed: ${error.message}`);
  process.exitCode = 2;
});
