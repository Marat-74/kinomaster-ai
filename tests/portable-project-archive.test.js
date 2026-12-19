import test from "node:test";
import assert from "node:assert/strict";
import {
  PortableProjectArchiveError,
  validateProjectSnapshots,
  mergeProjectSnapshots
} from "../core/portable-project-archive.js";

function snapshot(jobId = "job-1") {
  return {
    jobId,
    sourceStory: "Петрович и Кузьма делят пирожок.",
    projectSettings: { targetDurationSeconds: 60, aspectRatio: "9:16" },
    project: { id: "project-1", title: "Тестовый мультфильм" },
    screenplay: { scenes: [{ id: "scene-1" }] },
    semanticAnalysis: { version: "2.1" },
    productionPlan: {
      projectId: "project-1",
      scenes: [{ id: "scene-1", sequence: 1, shots: [{ id: "shot-1", shotDescription: "Герои у стола" }] }]
    },
    directorNotes: ["Сохранять непрерывность."]
  };
}

test("archive validation accepts a complete production plan", () => {
  const projects = validateProjectSnapshots({ projects: [snapshot()] });
  assert.equal(projects.length, 1);
  assert.equal(projects[0].productionPlan.scenes[0].shots[0].id, "shot-1");
});

test("archive validation accepts legacy archives without project snapshots", () => {
  assert.deepEqual(validateProjectSnapshots({ format: "kinomaster-project-archive", schemaVersion: 1, scenes: [] }), []);
});

test("archive validation rejects incomplete or malformed production plans", () => {
  assert.throws(
    () => validateProjectSnapshots({ projects: [{ ...snapshot(), screenplay: null }] }),
    PortableProjectArchiveError
  );
  assert.throws(
    () => validateProjectSnapshots({ projects: [{ ...snapshot(), productionPlan: { scenes: [{}] } }] }),
    /повреждена сцена/i
  );
});

test("archive validation rejects duplicate project job IDs", () => {
  assert.throws(
    () => validateProjectSnapshots({ projects: [snapshot(), snapshot()] }),
    /повторяется ID сценария/i
  );
});

test("project snapshots merge without overwriting existing projects", () => {
  const existing = [snapshot("job-existing")];
  const result = mergeProjectSnapshots(existing, [snapshot("job-existing"), snapshot("job-new")]);
  assert.equal(result.imported, 1);
  assert.equal(result.skipped, 1);
  assert.deepEqual(result.projects.map(item => item.jobId), ["job-existing", "job-new"]);
});

test("full screenplay survives JSON export/import round trip without losing production details", () => {
  const original = {
    ...snapshot("job-roundtrip"),
    sourceStory: "Петрович оставил пирожки на столе, а Кузьма решил стащить один.",
    projectSettings: {
      language: "ru",
      targetDurationSeconds: 60,
      selectedCharacterIds: ["petrovich", "kuzma"],
      visualStyle: "Добрый семейный 3D-мультфильм",
      aspectRatio: "9:16",
      productionPreferences: { dialogueOnly: true }
    },
    screenplay: {
      title: "Пирожок для Кузьмы",
      scenes: [{
        id: "scene-1",
        location: "Кухня",
        action: "Пирожки лежат на столе; Кузьма осторожно приближается.",
        dialogue: [{ characterId: "kuzma", text: "Я только посмотрю!" }]
      }]
    },
    productionPlan: {
      projectId: "project-1",
      scenes: [{
        id: "scene-1",
        sequence: 1,
        shots: [{
          id: "shot-1",
          shotDescription: "Общий план кухни, пирожки на столе.",
          action: "Кузьма делает шаг к столу.",
          dialogue: [{ characterId: "kuzma", text: "Я только посмотрю!" }],
          camera: { shot: "wide", movement: "static" }
        }]
      }]
    },
    directorNotes: ["Не менять расположение пирожков между кадрами."]
  };
  const exported = JSON.stringify({ format: "kinomaster-project-archive", schemaVersion: 2, projects: [original], scenes: [] });
  const importedArchive = JSON.parse(exported);
  const imported = validateProjectSnapshots(importedArchive);
  const restored = mergeProjectSnapshots([], imported).projects[0];

  assert.equal(restored.sourceStory, original.sourceStory);
  assert.deepEqual(restored.projectSettings, original.projectSettings);
  assert.deepEqual(restored.screenplay, original.screenplay);
  assert.deepEqual(restored.productionPlan, original.productionPlan);
  assert.deepEqual(restored.directorNotes, original.directorNotes);
  assert.equal(restored.productionPlan.scenes[0].shots[0].dialogue[0].text, "Я только посмотрю!");
});
