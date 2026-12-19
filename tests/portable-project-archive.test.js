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
