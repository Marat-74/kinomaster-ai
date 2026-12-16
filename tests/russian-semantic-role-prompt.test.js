import test from "node:test";
import assert from "node:assert/strict";
import { buildDirectorPrompt } from "../core/story-director.js";

test("director prompt defines canonical Russian speaker and addressee roles", () => {
  const prompt = buildDirectorPrompt({
    story: "Петрович, ты чего опять пирожки без меня уплёл?",
    language: "ru",
    characters: [{ id: "petrovich", name: "Петрович" }]
  });

  assert.match(prompt.system, /actor="speaker"/);
  assert.match(prompt.system, /addressee:ИМЯ/);
  assert.match(prompt.system, /addressee:unknown/);
  assert.match(prompt.system, /грамматическим субъектом является предмет или животное/);
  assert.match(prompt.system, /короткими каноническими обозначениями/);
  assert.ok(Array.isArray(prompt.responseFormat.storyAnalysis.semanticEvents));
});
